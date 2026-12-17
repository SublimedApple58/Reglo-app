/**
 * Group MOTORCYCLE lessons — decision logic (Vehicles module).
 *
 * A `kind="moto"` group lesson differs from a standard one: instead of a single
 * shared vehicle + single category, the instructor reserves a FLEET of motos
 * (chosen by hand) plus ONE shared follow car ("auto al seguito"). Participants
 * may pursue DIFFERENT moto categories (A1/A2/A together); when a student joins,
 * the system auto-assigns one moto from the fleet that serves their license and
 * is not already taken by a sibling participant. Eligibility is therefore
 * dynamic — a student can enrol only while a compatible moto remains free.
 *
 * This module is intentionally pure (no server imports) so the rules are unit
 * testable in isolation, mirroring `follow-car.ts` / `appointment-vehicles.ts`.
 * The follow car is reserved at the GROUP level only (see schema
 * `AutoscuolaGroupLesson.followVehicleId`), never on participant join rows.
 */

import { isMotoLicenseCategory, vehicleServesLicense, MOTO_LICENSE_CATEGORIES } from "./license";
import { FOLLOW_CAR_CATEGORY, requiresFollowCar, type FollowCarRules } from "./follow-car";

/** A vehicle as seen by the fleet/assignment logic (category + transmission). */
export type FleetVehicle = {
  id: string;
  licenseCategory: string | null;
  transmission: string | null;
};

/**
 * Whether an instructor may actually use a vehicle (so the moto fleet / follow
 * car can only be drawn from vehicles they have access to): exclusively assigned
 * to them, or open / in a shared pool they belong to. A vehicle exclusive to a
 * DIFFERENT instructor is not accessible. Mirrors the vehicle-resolution rules.
 */
export const instructorCanUseVehicle = (
  v: { assignedInstructorId: string | null; poolInstructorIds: string[] },
  instructorId: string,
): boolean => {
  if (v.assignedInstructorId) return v.assignedInstructorId === instructorId;
  return v.poolInstructorIds.length === 0 || v.poolInstructorIds.includes(instructorId);
};

/** The license a participant pursues. */
export type StudentLicense = {
  licenseCategory: string | null;
  transmission: string | null;
};

/** Position of a moto category in the hierarchy (AM<A1<A2<A); -1 if not moto. */
const motoCategoryRank = (category: string | null): number =>
  (MOTO_LICENSE_CATEGORIES as readonly string[]).indexOf(category ?? "");

/**
 * Pick a moto from the fleet for a student: among the vehicles that serve their
 * license (category + transmission) and are not already taken by a sibling, the
 * one whose category is CLOSEST to the student's own — i.e. the HIGHEST
 * compatible category, since eligibility already guarantees category ≤ student
 * (moto hierarchy). Fleet order breaks ties between equal categories. So an A1
 * student is given the fleet's A1 moto rather than a still-compatible AM 50cc
 * that happened to come first in the list. Returns the vehicle id, or null when
 * none is FREE. Since 2026-07-06 a null assignment no longer blocks enrolment
 * (students may outnumber motos and ride in turns): eligibility is
 * `eligibleForMotoGroup` (hierarchy-only), the assignment is best-effort.
 */
export const assignMotoForStudent = (args: {
  fleet: FleetVehicle[];
  takenVehicleIds: Iterable<string>;
  student: StudentLicense;
}): string | null => {
  const taken = new Set(args.takenVehicleIds);
  let bestId: string | null = null;
  let bestRank = -Infinity;
  for (const moto of args.fleet) {
    if (taken.has(moto.id)) continue;
    if (!vehicleServesLicense(moto, args.student)) continue;
    const rank = motoCategoryRank(moto.licenseCategory);
    if (rank > bestRank) {
      bestRank = rank;
      bestId = moto.id;
    }
  }
  return bestId;
};

/**
 * A student may enrol in a moto group iff AT LEAST ONE fleet moto serves their
 * license (moto hierarchy + transmission) — regardless of how many siblings
 * already ride it. Participants may outnumber motos (they take turns); the
 * only seat limit is the lesson capacity. (Rule change 2026-07-06: previously
 * a compatible moto also had to be FREE.)
 */
export const eligibleForMotoGroup = (args: {
  fleet: FleetVehicle[];
  student: StudentLicense;
}): boolean => args.fleet.some((moto) => vehicleServesLicense(moto, args.student));

/**
 * Stricter eligibility used ONLY for self-booking when the autoscuola turns on
 * `motoGroupExactCategoryOnly` (REG-419): the student may self-enrol only if a
 * still-FREE fleet moto of their EXACT license category is available — never a
 * lower one (no rotation, no "moto a rotazione"). `takenVehicleIds` are the motos
 * already assigned to current participants. Transmission must still be compatible
 * (`vehicleServesLicense`, which with equal category reduces to a transmission
 * match). Does NOT affect the staff enrolment paths. When the fleet has no moto
 * of the student's own category at all, this is (correctly) never satisfiable.
 */
export const hasFreeExactMoto = (args: {
  fleet: FleetVehicle[];
  takenVehicleIds: Iterable<string>;
  student: StudentLicense;
}): boolean => {
  const taken = new Set(args.takenVehicleIds);
  const studentCategory = args.student.licenseCategory;
  if (!studentCategory) return false;
  return args.fleet.some(
    (moto) =>
      !taken.has(moto.id) &&
      moto.licenseCategory === studentCategory &&
      vehicleServesLicense(moto, args.student),
  );
};

/**
 * Whether a student may SELF-join (and so be invited to / shown) a moto group:
 * hierarchy eligibility (`eligibleForMotoGroup`) plus, when the autoscuola turns
 * on `motoGroupExactCategoryOnly` (REG-419), a still-free moto of their exact
 * category. Single source for the push broadcast, the in-app discovery list and
 * the inbox recovery (REG-980: the recovery skipped moto groups entirely).
 */
export const studentCanSelfJoinMotoGroup = (args: {
  fleet: FleetVehicle[];
  takenVehicleIds: Iterable<string>;
  student: StudentLicense;
  exactCategoryOnly: boolean;
}): boolean => {
  if (!eligibleForMotoGroup({ fleet: args.fleet, student: args.student })) return false;
  if (
    args.exactCategoryOnly &&
    !hasFreeExactMoto({ fleet: args.fleet, takenVehicleIds: args.takenVehicleIds, student: args.student })
  ) {
    return false;
  }
  return true;
};

/**
 * Assign motos to an ordered list of students (e.g. pre-added at creation),
 * best-effort: each student gets a distinct still-free compatible fleet moto
 * when one remains, `vehicleId: null` otherwise (they ride in turns). Fails
 * only when a student has NO compatible moto in the whole fleet (hierarchy),
 * returning that student's id so the caller can surface a clear error.
 */
export const assignMotosToStudents = (args: {
  fleet: FleetVehicle[];
  students: Array<{ studentId: string; license: StudentLicense }>;
}):
  | { ok: true; assignments: Array<{ studentId: string; vehicleId: string | null }> }
  | { ok: false; incompatibleStudentId: string } => {
  const taken = new Set<string>();
  const assignments: Array<{ studentId: string; vehicleId: string | null }> = [];
  for (const s of args.students) {
    if (!eligibleForMotoGroup({ fleet: args.fleet, student: s.license })) {
      return { ok: false, incompatibleStudentId: s.studentId };
    }
    const vehicleId = assignMotoForStudent({
      fleet: args.fleet,
      takenVehicleIds: taken,
      student: s.license,
    });
    if (vehicleId) taken.add(vehicleId);
    assignments.push({ studentId: s.studentId, vehicleId });
  }
  return { ok: true, assignments };
};

/**
 * True when the moto group needs a shared follow car: any fleet category whose
 * follow-car rule is enabled forces an auto al seguito for the whole group.
 */
export const groupMotoFollowCarRequired = (
  rules: FollowCarRules,
  fleetCategories: Array<string | null | undefined>,
): boolean => fleetCategories.some((c) => requiresFollowCar(rules, c));

/** Why a proposed moto-group setup is invalid (first failing rule). */
export type MotoGroupSetupError =
  | "empty_fleet"
  | "duplicate_fleet_vehicle"
  | "non_moto_in_fleet"
  | "follow_car_not_b"
  | "follow_car_in_fleet";

export const MOTO_GROUP_SETUP_MESSAGES: Record<MotoGroupSetupError, string> = {
  empty_fleet: "Seleziona almeno una moto per la guida di gruppo.",
  duplicate_fleet_vehicle: "Una moto è stata selezionata più volte.",
  non_moto_in_fleet: "La flotta può contenere solo moto (categorie AM, A1, A2, A).",
  follow_car_not_b: "L'auto al seguito dev'essere un'auto (categoria B).",
  follow_car_in_fleet: "L'auto al seguito non può essere anche una moto della flotta.",
};

/**
 * Validate the setup of a moto group: a non-empty, distinct, all-moto fleet
 * and — IF a follow car is picked — a category-B car distinct from the fleet.
 * The follow car is always OPTIONAL at creation (2026-07-06): when the rules
 * require one, it gets auto-assigned lazily at the first enrolment (see
 * `findFreeGroupFollowCar`). Capacity is free (participants may outnumber
 * motos and ride in turns). Returns the first failing rule, or null.
 */
export const validateMotoGroupSetup = (args: {
  fleet: FleetVehicle[];
  followVehicle: FleetVehicle | null;
  /** Kept for signature stability — the follow car is no longer required here. */
  followCarRules?: FollowCarRules;
  capacity?: number;
}): MotoGroupSetupError | null => {
  const { fleet, followVehicle } = args;

  if (fleet.length === 0) return "empty_fleet";

  const ids = new Set<string>();
  for (const moto of fleet) {
    if (ids.has(moto.id)) return "duplicate_fleet_vehicle";
    ids.add(moto.id);
    if (!isMotoLicenseCategory(moto.licenseCategory)) return "non_moto_in_fleet";
  }

  if (followVehicle) {
    if (followVehicle.licenseCategory !== FOLLOW_CAR_CATEGORY) return "follow_car_not_b";
    if (ids.has(followVehicle.id)) return "follow_car_in_fleet";
  }

  return null;
};

/**
 * REG-636 — a participant's seat as seen by the per-participant moto picker:
 * its current moto (null = "a rotazione") and the license the student pursues.
 */
export type MotoSeat = {
  appointmentId: string;
  vehicleId: string | null;
  license: StudentLicense;
};

/**
 * Outcome of moving a participant onto a given moto (or onto rotation with
 * `vehicleId: null`) inside a moto group, computed the same way by the web
 * preview, the mobile preview and the server transaction:
 * - `noop`   — the seat already has that moto;
 * - `assign` — the moto is free (or rotation): only this seat changes;
 * - `swap`   — the moto belongs to `otherAppointmentId`, who takes the mover's
 *   current moto when their license allows it, otherwise goes to rotation
 *   (`otherNextVehicleId: null`). `otherBlockedVehicleId` is the mover's moto
 *   the other could NOT ride (null when the mover had none), so the confirm
 *   can say why.
 * Errors: the moto is not in the group fleet, or doesn't serve the license.
 */
export type MotoChangePlan =
  | { ok: false; reason: "seat_not_found" | "not_in_fleet" | "incompatible" }
  | { ok: true; kind: "noop" | "assign" }
  | {
      ok: true;
      kind: "swap";
      otherAppointmentId: string;
      otherNextVehicleId: string | null;
      otherBlockedVehicleId: string | null;
    };

export const MOTO_CHANGE_MESSAGES: Record<"seat_not_found" | "not_in_fleet" | "incompatible", string> = {
  seat_not_found: "Allievo non trovato in questa guida.",
  not_in_fleet: "La moto non fa parte di questa guida di gruppo.",
  incompatible: "La patente dell'allievo non è compatibile con questa moto.",
};

export const planMotoChange = (args: {
  fleet: FleetVehicle[];
  seats: MotoSeat[];
  appointmentId: string;
  vehicleId: string | null;
}): MotoChangePlan => {
  const seat = args.seats.find((s) => s.appointmentId === args.appointmentId);
  if (!seat) return { ok: false, reason: "seat_not_found" };
  if (seat.vehicleId === args.vehicleId) return { ok: true, kind: "noop" };
  if (args.vehicleId === null) return { ok: true, kind: "assign" };

  const moto = args.fleet.find((m) => m.id === args.vehicleId);
  if (!moto) return { ok: false, reason: "not_in_fleet" };
  if (!vehicleServesLicense(moto, seat.license)) return { ok: false, reason: "incompatible" };

  const holder = args.seats.find(
    (s) => s.appointmentId !== seat.appointmentId && s.vehicleId === args.vehicleId,
  );
  if (!holder) return { ok: true, kind: "assign" };

  const moverMoto = seat.vehicleId ? args.fleet.find((m) => m.id === seat.vehicleId) ?? null : null;
  const holderCanRide = moverMoto ? vehicleServesLicense(moverMoto, holder.license) : false;
  return {
    ok: true,
    kind: "swap",
    otherAppointmentId: holder.appointmentId,
    otherNextVehicleId: holderCanRide ? moverMoto!.id : null,
    otherBlockedVehicleId: moverMoto && !holderCanRide ? moverMoto.id : null,
  };
};

/**
 * The motos a participant may pick: fleet motos serving their license, in the
 * order the picker shows them — current moto, free motos, motos held by a
 * sibling (swap) — plus how many fleet motos were left out as incompatible.
 */
export const motoChoicesForSeat = (args: {
  fleet: FleetVehicle[];
  seats: MotoSeat[];
  appointmentId: string;
}): {
  choices: Array<{ vehicleId: string; state: "current" | "free" | "taken"; holderAppointmentId: string | null }>;
  incompatibleVehicleIds: string[];
} => {
  const seat = args.seats.find((s) => s.appointmentId === args.appointmentId);
  if (!seat) return { choices: [], incompatibleVehicleIds: [] };
  const current: ReturnType<typeof motoChoicesForSeat>["choices"] = [];
  const free: typeof current = [];
  const taken: typeof current = [];
  const incompatibleVehicleIds: string[] = [];
  for (const moto of args.fleet) {
    if (!vehicleServesLicense(moto, seat.license)) {
      incompatibleVehicleIds.push(moto.id);
      continue;
    }
    if (moto.id === seat.vehicleId) {
      current.push({ vehicleId: moto.id, state: "current", holderAppointmentId: seat.appointmentId });
      continue;
    }
    const holder = args.seats.find((s) => s.appointmentId !== seat.appointmentId && s.vehicleId === moto.id);
    if (holder) taken.push({ vehicleId: moto.id, state: "taken", holderAppointmentId: holder.appointmentId });
    else free.push({ vehicleId: moto.id, state: "free", holderAppointmentId: null });
  }
  return { choices: [...current, ...free, ...taken], incompatibleVehicleIds };
};
