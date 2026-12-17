/**
 * REG-965 — il via si dà solo a fascicolo completo, e lo rifiuta il SERVER.
 *
 * La pagina tiene già spento «Dai il via» quando al fascicolo manca qualcosa,
 * c'è qualcosa da confermare o qualcosa è stato rimandato. Qui si chiamano le
 * due server action direttamente, come farebbe chi aggira il bottone:
 *
 * - `approveStudentsDossier` («Dai il via», singolo e in blocco);
 * - `updateStudentPhase` (cambio fase dal Riepilogo), l'altra porta che apre
 *   il cancello.
 *
 * Il rifiuto non deve scrivere niente: né cancello, né fase, né notifica.
 * La regola di «fascicolo completo» (`StaffFascicolo.ready`) ha i suoi test in
 * `tests/unit/autoscuole/fascicolo-staff.test.ts`: qui è un dato d'ingresso.
 */

const COMPANY = "00000000-0000-4000-8000-0000000000c1";
const OWNER = "00000000-0000-4000-8000-0000000000a1";
const COMPLETE = "00000000-0000-4000-8000-0000000000b1";
const INCOMPLETE = "00000000-0000-4000-8000-0000000000b2";
const INCOMPLETE_WITH_PHASE = "00000000-0000-4000-8000-0000000000b3";
const NO_ROWS = "00000000-0000-4000-8000-0000000000b4";
const NEVER_GATED = "00000000-0000-4000-8000-0000000000b5";

const NOT_READY = "Il fascicolo non è completo: il via si dà quando è tutto a posto.";

type Member = {
  userId: string;
  studentPhase: string;
  dossierGate: string | null;
  quizSeatGrantedAt: Date | null;
  /** REG-872: senza data = iscritto dopo l'accensione del modulo. */
  createdAt?: Date;
};
const AFTER_SWITCH_ON = new Date("2026-12-16T10:00:00.000Z");

/** Stato della prova: chi è l'attore, il modulo, gli allievi e chi ha il fascicolo completo. */
const world = {
  membership: {} as Record<string, unknown>,
  moduleOn: true,
  limits: {} as Record<string, unknown>,
  members: [] as Member[],
  /** `true` = completo, `false` = incompleto; chi non c'è non ha righe. */
  ready: new Map<string, boolean>(),
};

/** Tutte le scritture arrivate al DB, con gli argomenti. */
const writes: Array<{ call: string; args: unknown }> = [];
const readinessAskedFor: string[][] = [];

const WRITE_OPS = new Set(["create", "createMany", "update", "updateMany", "upsert", "delete", "deleteMany"]);

jest.mock("next/server", () => ({ after: jest.fn() }));
jest.mock("@/lib/utils", () => ({ formatError: (e: unknown) => String(e), cn: () => "" }));
jest.mock("@/lib/service-access", () => {
  const GESTIONALE_NOT_ACTIVE = "GESTIONALE_NOT_ACTIVE";
  const context = () => ({
    membership: world.membership,
    activeCompanyId: COMPANY,
    company: { id: COMPANY, services: [] },
  });
  return {
    GESTIONALE_NOT_ACTIVE,
    requireServiceAccess: jest.fn(async () => context()),
    requireGestionaleAccess: jest.fn(async () => {
      if (!world.moduleOn) throw new Error(GESTIONALE_NOT_ACTIVE);
      return context();
    }),
  };
});
jest.mock("@/lib/autoscuole/gestionale", () => ({
  isGestionaleEnabled: jest.fn(async () => world.moduleOn),
  isGestionaleEnabledInLimits: jest.fn(() => world.moduleOn),
}));
jest.mock("@/lib/autoscuole/cache", () => ({
  AUTOSCUOLE_CACHE_SEGMENTS: { AGENDA: "agenda", PAYMENTS: "payments", SETTINGS: "settings" },
  invalidateAutoscuoleCache: jest.fn(),
  buildAutoscuoleCacheKey: jest.fn(async () => "k"),
  hashCacheInput: jest.fn(() => "h"),
  readAutoscuoleCache: jest.fn(async () => null),
  writeAutoscuoleCache: jest.fn(),
}));
jest.mock("@/lib/autoscuole/cached-service", () => ({
  getCachedCompanyServiceLimits: jest.fn(async () => world.limits),
}));
jest.mock("@/lib/autoscuole/push", () => ({
  sendAutoscuolaPushToUsers: jest.fn(async () => ({ sent: 0, failed: 0 })),
}));
jest.mock("@/lib/autoscuole/notify", () => ({
  EVENT_CHANNELS_WITH_WHATSAPP: [],
  PUSH_ONLY: [],
  notifyAutoscuolaUser: jest.fn(),
  notifyAutoscuolaUsers: jest.fn(),
}));
// Le righe del fascicolo: la lettura vera (`loadGoReadiness`) resta, cambia
// solo da dove arrivano i dati.
jest.mock("@/lib/autoscuole/fascicolo/staff-rows", () => ({
  reviewerIdsOf: () => [],
  fetchFascicoloRows: jest.fn(async (_company: unknown, studentIds: string[]) => {
    readinessAskedFor.push(studentIds);
    const students = new Map<string, { ready: boolean }>();
    for (const id of studentIds) {
      const ready = world.ready.get(id);
      if (ready !== undefined) students.set(id, { ready });
    }
    return { students, templates: [], settings: {} };
  }),
  assembleStaffFascicolo: jest.fn((_id: string, rows: { ready: boolean }) => ({ ready: rows.ready })),
}));
jest.mock("@/db/prisma", () => {
  const idsOf = (where: Record<string, unknown> | undefined): string[] | null => {
    const userId = where?.userId as string | { in?: string[] } | undefined;
    if (typeof userId === "string") return [userId];
    return userId?.in ?? null;
  };
  const read = (name: string, op: string, args: { where?: Record<string, unknown> } | undefined) => {
    if (name === "companyMember" && (op === "findMany" || op === "findFirst")) {
      const ids = idsOf(args?.where);
      const found = world.members
        .filter((m) => !ids || ids.includes(m.userId))
        .map((m) => ({ ...m, createdAt: m.createdAt ?? AFTER_SWITCH_ON }));
      return op === "findMany" ? found : (found[0] ?? null);
    }
    if (name === "companyService" && op === "findFirst") return { limits: world.limits };
    if (op === "findMany" || op === "groupBy") return [];
    if (op === "count") return 0;
    return null;
  };
  const model = (name: string) =>
    new Proxy(
      {},
      {
        get: (_t, op: string) =>
          jest.fn(async (args: { where?: Record<string, unknown> } | undefined) => {
            if (WRITE_OPS.has(op)) {
              writes.push({ call: `${name}.${op}`, args });
              return op.endsWith("Many") ? { count: 1 } : {};
            }
            return read(name, op, args);
          }),
      },
    );
  const cache: Record<string, unknown> = {
    $queryRaw: jest.fn(async () => []),
    $executeRaw: jest.fn(async () => {
      writes.push({ call: "$executeRaw", args: null });
      return 0;
    }),
    $transaction: jest.fn(async (input: unknown) => {
      if (typeof input === "function") return (input as (tx: unknown) => unknown)(proxy);
      return [];
    }),
  };
  const proxy: unknown = new Proxy(cache, { get: (t, k: string) => t[k] ?? (t[k] = model(k)) });
  return { prisma: proxy };
});

import { approveStudentsDossier } from "@/lib/actions/autoscuole-fascicolo.actions";
import { updateStudentPhase } from "@/lib/actions/autoscuole.actions";
import { notifyAutoscuolaUser } from "@/lib/autoscuole/notify";

const owner = { companyId: COMPANY, userId: OWNER, role: "admin", autoscuolaRole: "OWNER" };
const instructor = { companyId: COMPANY, userId: OWNER, role: "member", autoscuolaRole: "INSTRUCTOR" };

const member = (userId: string, studentPhase: string, dossierGate: string | null): Member => ({
  userId,
  studentPhase,
  dossierGate,
  quizSeatGrantedAt: null,
});

/** Le scritture che toccano un allievo (per id, ovunque stia negli argomenti). */
const writesAbout = (studentId: string) => writes.filter((w) => JSON.stringify(w.args ?? null).includes(studentId));
const pushedTo = () =>
  (notifyAutoscuolaUser as jest.Mock).mock.calls.map(
    ([input]) => (input as { recipient: { userId: string } }).recipient.userId,
  );

beforeEach(() => {
  writes.length = 0;
  readinessAskedFor.length = 0;
  (notifyAutoscuolaUser as jest.Mock).mockClear();
  world.membership = owner;
  world.moduleOn = true;
  // Teoria attiva e «Chi si registra parte da: In attesa»: la fase la sceglie la segreteria.
  world.limits = { phasesEnabled: ["TEORIA", "PRATICA"], signupStartPhase: "AWAITING" };
  world.members = [
    member(COMPLETE, "AWAITING", "pending_review"),
    member(INCOMPLETE, "AWAITING", "pending_review"),
    member(INCOMPLETE_WITH_PHASE, "PRATICA", "pending_review"),
    member(NO_ROWS, "AWAITING", "pending_review"),
    member(NEVER_GATED, "AWAITING", null),
  ];
  world.ready = new Map([
    [COMPLETE, true],
    [INCOMPLETE, false],
    [INCOMPLETE_WITH_PHASE, false],
    [NEVER_GATED, false],
  ]);
});

describe("«Dai il via» a fascicolo incompleto: lo rifiuta il server (REG-965)", () => {
  it("un allievo solo: rifiutato con il motivo, e niente viene scritto", async () => {
    const result = await approveStudentsDossier({ studentIds: [INCOMPLETE], phase: "PRATICA" });

    expect(result).toEqual({
      success: true,
      data: { done: [], failed: [{ studentId: INCOMPLETE, message: NOT_READY }], phase: "PRATICA" },
    });
    expect(writes).toEqual([]);
    expect(notifyAutoscuolaUser).not.toHaveBeenCalled();
  });

  it("anche lasciandolo «In attesa»: approvare è già dare il via", async () => {
    const result = await approveStudentsDossier({ studentIds: [INCOMPLETE], phase: "AWAITING" });

    expect(result.success && result.data.done).toEqual([]);
    expect(result.success && result.data.failed).toEqual([{ studentId: INCOMPLETE, message: NOT_READY }]);
    expect(writes).toEqual([]);
    expect(notifyAutoscuolaUser).not.toHaveBeenCalled();
  });

  it("chi ha già una fase (creato dalla segreteria) non viene approvato finché manca qualcosa", async () => {
    const result = await approveStudentsDossier({ studentIds: [INCOMPLETE_WITH_PHASE] });

    expect(result.success && result.data.done).toEqual([]);
    expect(result.success && result.data.failed).toEqual([{ studentId: INCOMPLETE_WITH_PHASE, message: NOT_READY }]);
    expect(writes).toEqual([]);
    expect(notifyAutoscuolaUser).not.toHaveBeenCalled();
  });

  it("se il fascicolo non si riesce a leggere, il via non parte", async () => {
    const result = await approveStudentsDossier({ studentIds: [NO_ROWS], phase: "PRATICA" });

    expect(result.success && result.data.failed).toEqual([{ studentId: NO_ROWS, message: NOT_READY }]);
    expect(writes).toEqual([]);
  });

  it("in blocco: passa solo chi è completo, gli altri restano com'erano", async () => {
    const result = await approveStudentsDossier({
      studentIds: [COMPLETE, INCOMPLETE, INCOMPLETE_WITH_PHASE],
      phase: "AWAITING",
    });

    expect(result.success && result.data.done).toEqual([COMPLETE]);
    expect(result.success && result.data.failed).toEqual([
      { studentId: INCOMPLETE, message: NOT_READY },
      { studentId: INCOMPLETE_WITH_PHASE, message: NOT_READY },
    ]);
    // Il cancello si apre solo per chi è completo.
    expect(writesAbout(COMPLETE).map((w) => w.call)).toContain("companyMember.updateMany");
    expect(JSON.stringify(writesAbout(COMPLETE))).toContain('"dossierGate":"approved"');
    expect(writesAbout(INCOMPLETE)).toEqual([]);
    expect(writesAbout(INCOMPLETE_WITH_PHASE)).toEqual([]);
    expect(pushedTo()).toEqual([COMPLETE]);
  });

  it("in blocco con una fase: chi è incompleto non cambia fase", async () => {
    const result = await approveStudentsDossier({ studentIds: [COMPLETE, INCOMPLETE], phase: "PRATICA" });

    expect(result.success && result.data.done).toEqual([COMPLETE]);
    expect(result.success && result.data.failed).toEqual([{ studentId: INCOMPLETE, message: NOT_READY }]);
    expect(JSON.stringify(writesAbout(COMPLETE))).toContain('"studentPhase":"PRATICA"');
    expect(writesAbout(INCOMPLETE)).toEqual([]);
  });

  it("resta riservato a titolare e admin, e al modulo acceso", async () => {
    world.membership = instructor;
    expect(await approveStudentsDossier({ studentIds: [COMPLETE], phase: "PRATICA" })).toMatchObject({ success: false });
    expect(writes).toEqual([]);

    world.membership = owner;
    world.moduleOn = false;
    expect(await approveStudentsDossier({ studentIds: [COMPLETE], phase: "PRATICA" })).toEqual({
      success: false,
      message: "Modulo Gestionale non attivo.",
    });
    expect(writes).toEqual([]);
  });
});

describe("cambio fase dal Riepilogo: non è una scorciatoia per il via (REG-965)", () => {
  it.each(["TEORIA", "PRATICA", "PATENTATO"] as const)(
    "cancello chiuso e fascicolo incompleto: «%s» è rifiutata, niente viene scritto",
    async (phase) => {
      const result = await updateStudentPhase({ studentId: INCOMPLETE, phase, grantSeat: true });

      expect(result).toEqual({ success: false, message: NOT_READY });
      expect(writes).toEqual([]);
    },
  );

  it("vale anche per chi ha già una fase ma aspetta ancora la conferma", async () => {
    const result = await updateStudentPhase({ studentId: INCOMPLETE_WITH_PHASE, phase: "PATENTATO" });

    expect(result).toEqual({ success: false, message: NOT_READY });
    expect(writes).toEqual([]);
  });

  it("fascicolo completo: il via passa e apre il cancello", async () => {
    const result = await updateStudentPhase({ studentId: COMPLETE, phase: "PRATICA" });

    expect(result.success).toBe(true);
    const about = JSON.stringify(writesAbout(COMPLETE));
    expect(about).toContain('"studentPhase":"PRATICA"');
    expect(about).toContain('"dossierGate":"approved"');
  });

  it("rimetterlo «In attesa» non è un via: il fascicolo non viene nemmeno letto", async () => {
    const result = await updateStudentPhase({ studentId: INCOMPLETE_WITH_PHASE, phase: "AWAITING" });

    expect(result.message).not.toBe(NOT_READY);
    expect(readinessAskedFor).toEqual([]);
  });

  it("chi non è mai passato dal cancello non viene bloccato", async () => {
    const result = await updateStudentPhase({ studentId: NEVER_GATED, phase: "PRATICA" });

    expect(result.success).toBe(true);
    expect(readinessAskedFor).toEqual([]);
  });

  it("a modulo spento resta tutto com'era", async () => {
    world.moduleOn = false;
    const result = await updateStudentPhase({ studentId: INCOMPLETE, phase: "PRATICA" });

    expect(result.success).toBe(true);
    expect(readinessAskedFor).toEqual([]);
    expect(JSON.stringify(writes)).not.toContain("dossierGate");
  });
});

describe("REG-872: allievo già iscritto all'accensione del modulo", () => {
  const BEFORE_SWITCH_ON = new Date("2026-11-01T10:00:00.000Z");
  beforeEach(() => {
    world.members = [{ ...member(NEVER_GATED, "TEORIA", null), createdAt: BEFORE_SWITCH_ON }];
  });

  it("scelta «non disturbarli» (o non ancora fatta): il cambio fase passa, il fascicolo non si legge", async () => {
    const result = await updateStudentPhase({ studentId: NEVER_GATED, phase: "PRATICA" });

    expect(result.success).toBe(true);
    expect(readinessAskedFor).toEqual([]);
  });

  it("scelta «fascicolo a tutti»: bloccato come chi aspetta la conferma, finché il fascicolo non è completo", async () => {
    world.limits = { ...world.limits, gestionaleExistingStudents: "dossier" };
    const result = await updateStudentPhase({ studentId: NEVER_GATED, phase: "PRATICA" });

    expect(result).toEqual({ success: false, message: NOT_READY });
    expect(writes).toEqual([]);
  });
});
