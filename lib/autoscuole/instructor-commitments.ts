import type { Prisma, PrismaClient } from "@prisma/client";

/**
 * Impegni di un istruttore (guide, anche da accompagnatore, e blocchi: lezioni teoriche, ferie,
 * malattia, blocchi liberi). Un solo posto per il controllo delle sovrapposizioni: lo usano la
 * creazione dei blocchi dall'agenda e l'avvio delle lezioni da Aula (lezioni v2, §7).
 */

type Db = PrismaClient | Prisma.TransactionClient;

export type CommitmentKind = "guida" | "blocco" | "lezione" | "ferie" | "malattia";

export type Commitment = {
  kind: CommitmentKind;
  startsAt: Date;
  endsAt: Date;
  /** Solo per i blocchi: il `reason` grezzo (titolo libero o sentinella). */
  reason?: string | null;
  blockId?: string;
};

export function blockKind(reason: string | null | undefined): CommitmentKind {
  const r = reason?.trim();
  if (r === "theory_lesson") return "lezione";
  if (r === "ferie") return "ferie";
  if (r === "sick_leave") return "malattia";
  return "blocco";
}

/** Primo impegno dell'istruttore che si sovrappone a `[start, end)`, guide prima dei blocchi. */
export async function findInstructorConflict(
  db: Db,
  input: { companyId: string; instructorId: string; start: Date; end: Date; excludeBlockId?: string },
): Promise<Commitment | null> {
  const appointment = await db.autoscuolaAppointment.findFirst({
    where: {
      companyId: input.companyId,
      // REG-591: conta anche quello che l'istruttore accompagna.
      OR: [
        { instructorId: input.instructorId },
        { coInstructors: { some: { instructorId: input.instructorId } } },
      ],
      status: { notIn: ["cancelled"] },
      startsAt: { lt: input.end },
      endsAt: { gt: input.start },
    },
    orderBy: { startsAt: "asc" },
    select: { startsAt: true, endsAt: true },
  });
  if (appointment) {
    return {
      kind: "guida",
      startsAt: appointment.startsAt,
      endsAt: appointment.endsAt ?? appointment.startsAt,
    };
  }
  const block = await db.autoscuolaInstructorBlock.findFirst({
    where: {
      companyId: input.companyId,
      instructorId: input.instructorId,
      startsAt: { lt: input.end },
      endsAt: { gt: input.start },
      ...(input.excludeBlockId ? { id: { not: input.excludeBlockId } } : {}),
    },
    orderBy: { startsAt: "asc" },
    select: { id: true, startsAt: true, endsAt: true, reason: true },
  });
  if (block) {
    return {
      kind: blockKind(block.reason),
      startsAt: block.startsAt,
      endsAt: block.endsAt,
      reason: block.reason,
      blockId: block.id,
    };
  }
  return null;
}

/** Tutti gli impegni di più istruttori in `[from, to)`, ordinati per inizio. Due query in tutto. */
export async function listInstructorCommitments(
  db: Db,
  input: { companyId: string; instructorIds: string[]; from: Date; to: Date; excludeBlockId?: string },
): Promise<Map<string, Commitment[]>> {
  const out = new Map<string, Commitment[]>();
  for (const id of input.instructorIds) out.set(id, []);
  if (input.instructorIds.length === 0) return out;

  const [appointments, blocks] = await Promise.all([
    db.autoscuolaAppointment.findMany({
      where: {
        companyId: input.companyId,
        OR: [
          { instructorId: { in: input.instructorIds } },
          { coInstructors: { some: { instructorId: { in: input.instructorIds } } } },
        ],
        status: { notIn: ["cancelled"] },
        startsAt: { lt: input.to },
        endsAt: { gt: input.from },
      },
      select: {
        startsAt: true,
        endsAt: true,
        instructorId: true,
        coInstructors: { select: { instructorId: true } },
      },
    }),
    db.autoscuolaInstructorBlock.findMany({
      where: {
        companyId: input.companyId,
        instructorId: { in: input.instructorIds },
        startsAt: { lt: input.to },
        endsAt: { gt: input.from },
        ...(input.excludeBlockId ? { id: { not: input.excludeBlockId } } : {}),
      },
      select: { id: true, instructorId: true, startsAt: true, endsAt: true, reason: true },
    }),
  ]);

  for (const a of appointments) {
    const owners = new Set<string>();
    if (a.instructorId) owners.add(a.instructorId);
    for (const c of a.coInstructors) owners.add(c.instructorId);
    for (const id of owners) {
      out.get(id)?.push({ kind: "guida", startsAt: a.startsAt, endsAt: a.endsAt ?? a.startsAt });
    }
  }
  for (const b of blocks) {
    out.get(b.instructorId)?.push({
      kind: blockKind(b.reason),
      startsAt: b.startsAt,
      endsAt: b.endsAt,
      reason: b.reason,
      blockId: b.id,
    });
  }
  for (const list of out.values()) list.sort((x, y) => x.startsAt.getTime() - y.startsAt.getTime());
  return out;
}

export type AvailabilityNow = {
  /** Impegno che copre adesso; `until` = fine della catena di impegni attaccati. */
  busy: { kind: CommitmentKind; until: Date } | null;
  /** Inizio del prossimo impegno entro `horizon`, oppure null («per tutta la sera»). */
  freeUntil: Date | null;
};

/**
 * Disponibilità di un istruttore adesso, dagli impegni ordinati. Pura, così si testa da sola.
 * Ferie e malattia contano come occupato per tutta la loro durata.
 */
export function availabilityAt(commitments: Commitment[], now: Date, horizon: Date): AvailabilityNow {
  const t = now.getTime();
  const covering = commitments.find((c) => c.startsAt.getTime() <= t && c.endsAt.getTime() > t);
  if (covering) {
    let until = covering.endsAt.getTime();
    // Impegni attaccati (o sovrapposti) allungano l'occupato: «In guida fino alle 19:00» è la fine vera.
    for (const c of commitments) {
      if (c.startsAt.getTime() <= until && c.endsAt.getTime() > until) until = c.endsAt.getTime();
    }
    return { busy: { kind: covering.kind, until: new Date(until) }, freeUntil: null };
  }
  const next = commitments.find((c) => c.startsAt.getTime() > t && c.startsAt.getTime() < horizon.getTime());
  return { busy: null, freeUntil: next ? next.startsAt : null };
}
