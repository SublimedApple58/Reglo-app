/**
 * REG-981 — il via anche a fascicolo incompleto, e la revoca del via
 * (decisioni di Tiziano, 17/12/2026). Prima (REG-965) il server rifiutava il
 * via a fascicolo incompleto: ora passa da tutte e tre le strade.
 *
 * - `approveStudentsDossier` («Dai il via», singolo e in blocco): passa
 *   sempre; cambia solo il testo della push (`incomplete`).
 * - `updateStudentPhase` (cambio fase dal Riepilogo): apre il cancello anche a
 *   fascicolo incompleto, senza leggerlo.
 * - `revokeStudentDossierGo` («Togli il via»): cancello chiuso, approvazione
 *   svuotata, quando/chi/nota, push `fascicolo_revoked`. Solo a chi ha il via
 *   e il fascicolo attivo (REG-872).
 */

const COMPANY = "00000000-0000-4000-8000-0000000000c1";
const OWNER = "00000000-0000-4000-8000-0000000000a1";
const COMPLETE = "00000000-0000-4000-8000-0000000000b1";
const INCOMPLETE = "00000000-0000-4000-8000-0000000000b2";
const INCOMPLETE_WITH_PHASE = "00000000-0000-4000-8000-0000000000b3";
const INSIDE = "00000000-0000-4000-8000-0000000000b4";
const NEVER_GATED = "00000000-0000-4000-8000-0000000000b5";
const REVOKED = "00000000-0000-4000-8000-0000000000b6";

const INCOMPLETE_BODY = "Puoi entrare nell'app. Nel fascicolo manca ancora qualcosa: lo trovi in home.";
const COMPLETE_BODY = "L'autoscuola ha approvato il tuo fascicolo: puoi entrare nell'app.";
const REVOKED_BODY = "L'autoscuola ha sospeso il tuo accesso: completa il fascicolo per rientrare.";

type Member = {
  userId: string;
  studentPhase: string;
  dossierGate: string | null;
  quizSeatGrantedAt: Date | null;
  /** REG-872: senza data = iscritto dopo l'accensione del modulo. */
  createdAt?: Date;
};
const AFTER_SWITCH_ON = new Date("2026-12-16T10:00:00.000Z");
const BEFORE_SWITCH_ON = new Date("2026-11-01T10:00:00.000Z");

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
  // REG-981: incompleto = manca qualcosa (serve a «Blocca app»).
  assembleStaffFascicolo: jest.fn((_id: string, rows: { ready: boolean }) => ({
    ready: rows.ready,
    missing: rows.ready ? [] : ["medical_certificate"],
    sentBack: [],
  })),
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

import { approveStudentsDossier, revokeStudentDossierGo } from "@/lib/actions/autoscuole-fascicolo.actions";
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
type Notice = { recipient: { userId: string }; kind: string; body: string; data: Record<string, unknown> };
const notices = () => (notifyAutoscuolaUser as jest.Mock).mock.calls.map(([input]) => input as Notice);
const pushedTo = () => notices().map((n) => n.recipient.userId);
/** I dati scritti sul membro dall'ultima updateMany di `companyMember`. */
const memberData = (studentId: string) =>
  (writesAbout(studentId).filter((w) => w.call === "companyMember.updateMany").pop()?.args as { data: Record<string, unknown> })
    ?.data;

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
    member(INSIDE, "PRATICA", "approved"),
    member(NEVER_GATED, "PRATICA", null),
    member(REVOKED, "TEORIA", "pending_review"),
  ];
  world.ready = new Map([
    [COMPLETE, true],
    [INCOMPLETE, false],
    [INCOMPLETE_WITH_PHASE, false],
    [INSIDE, false],
    [NEVER_GATED, false],
    [REVOKED, false],
  ]);
});

describe("«Dai il via» anche a fascicolo incompleto (REG-981)", () => {
  it("un allievo solo, incompleto: il via passa e apre il cancello", async () => {
    const result = await approveStudentsDossier({ studentIds: [INCOMPLETE], phase: "AWAITING" });

    expect(result).toEqual({ success: true, data: { done: [INCOMPLETE], failed: [], phase: "AWAITING" } });
    expect(memberData(INCOMPLETE)).toMatchObject({ dossierGate: "approved", dossierApprovedById: OWNER });
  });

  it("la push dice che nel fascicolo manca ancora qualcosa", async () => {
    await approveStudentsDossier({ studentIds: [COMPLETE, INCOMPLETE], phase: "AWAITING" });

    const byStudent = Object.fromEntries(notices().map((n) => [n.recipient.userId, n]));
    expect(byStudent[INCOMPLETE]).toMatchObject({ kind: "fascicolo_approved", body: INCOMPLETE_BODY });
    expect(byStudent[INCOMPLETE].data).toMatchObject({ companyId: COMPANY, incomplete: true });
    expect(byStudent[COMPLETE]).toMatchObject({ kind: "fascicolo_approved", body: COMPLETE_BODY });
    expect(byStudent[COMPLETE].data).toMatchObject({ incomplete: false });
  });

  it("chi ha già una fase la tiene anche a fascicolo incompleto", async () => {
    const result = await approveStudentsDossier({ studentIds: [INCOMPLETE_WITH_PHASE] });

    expect(result.success && result.data.done).toEqual([INCOMPLETE_WITH_PHASE]);
    expect(JSON.stringify(writesAbout(INCOMPLETE_WITH_PHASE))).not.toContain("studentPhase");
  });

  it("in blocco con una fase: passano tutti, completi e no", async () => {
    const result = await approveStudentsDossier({ studentIds: [COMPLETE, INCOMPLETE], phase: "PRATICA" });

    expect(result.success && result.data.done).toEqual([COMPLETE, INCOMPLETE]);
    expect(result.success && result.data.failed).toEqual([]);
    expect(JSON.stringify(writesAbout(INCOMPLETE))).toContain('"studentPhase":"PRATICA"');
  });

  it("dopo una revoca il via si ridà anche a fascicolo incompleto, e la revoca si svuota", async () => {
    const result = await approveStudentsDossier({ studentIds: [REVOKED] });

    expect(result.success && result.data.done).toEqual([REVOKED]);
    expect(memberData(REVOKED)).toMatchObject({
      dossierGate: "approved",
      dossierRevokedAt: null,
      dossierRevokedById: null,
      dossierRevokeNote: null,
    });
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

describe("cambio fase dal Riepilogo (REG-981)", () => {
  // La Teoria vuole anche una licenza quiz (controllo a parte, qui non c'è).
  it.each(["PRATICA", "PATENTATO"] as const)(
    "cancello chiuso e fascicolo incompleto: «%s» passa e apre il cancello, senza leggere il fascicolo",
    async (phase) => {
      const result = await updateStudentPhase({ studentId: INCOMPLETE, phase });

      expect(result).toMatchObject({ success: true });
      const about = JSON.stringify(writesAbout(INCOMPLETE));
      expect(about).toContain(`"studentPhase":"${phase}"`);
      expect(about).toContain('"dossierGate":"approved"');
      expect(readinessAskedFor).toEqual([]);
    },
  );

  it("a modulo spento resta tutto com'era: il cancello non si tocca", async () => {
    world.moduleOn = false;
    const result = await updateStudentPhase({ studentId: INCOMPLETE, phase: "PRATICA" });

    expect(result.success).toBe(true);
    expect(JSON.stringify(writes)).not.toContain("dossierGate");
  });

  it("REG-872, già iscritto con «Fascicolo a tutti»: il cambio fase gli dà il via", async () => {
    world.limits = { ...world.limits, gestionaleExistingStudents: "dossier" };
    world.members = [{ ...member(NEVER_GATED, "TEORIA", null), createdAt: BEFORE_SWITCH_ON }];

    const result = await updateStudentPhase({ studentId: NEVER_GATED, phase: "PRATICA" });

    expect(result.success).toBe(true);
    expect(JSON.stringify(writesAbout(NEVER_GATED))).toContain('"dossierGate":"approved"');
  });
});

describe("data dell'esame di teoria dal foglio «Fase»", () => {
  const phaseWritten = () => JSON.stringify(writes).includes('"studentPhase"');

  it("senza pratica e a modulo spento la pratica nasce col percorso e la data si scrive", async () => {
    world.moduleOn = false;
    const result = await updateStudentPhase({ studentId: NEVER_GATED, phase: "PRATICA", theoryExamDate: "2027-01-12T00:00:00.000Z" });

    expect(result).toMatchObject({ success: true, data: { theoryExamAt: "2027-01-12T00:00:00.000Z" } });
    expect(writes.map((w) => w.call)).toEqual(expect.arrayContaining(["autoscuolaLicensePath.create", "autoscuolaCase.create"]));
    const update = writes.find((w) => w.call === "autoscuolaCase.update");
    expect(update?.args).toMatchObject({ data: { theoryExamAt: new Date("2027-01-12T00:00:00.000Z") } });
  });

  it.each([
    ["data non valida", "PRATICA", "domani"],
    ["percorso finito e nessuna pratica", "PATENTATO", "2027-01-12"],
  ] as const)("%s: errore, e la fase non cambia", async (_label, phase, theoryExamDate) => {
    const result = await updateStudentPhase({ studentId: NEVER_GATED, phase, theoryExamDate });

    expect(result.success).toBe(false);
    expect(phaseWritten()).toBe(false);
  });

  it("togliere la data a chi non ha una pratica non crea niente", async () => {
    const result = await updateStudentPhase({ studentId: NEVER_GATED, phase: "PRATICA", theoryExamDate: null });

    expect(result).toMatchObject({ success: true, data: { theoryExamAt: null } });
    expect(writes.some((w) => w.call.startsWith("autoscuolaCase."))).toBe(false);
  });
});

describe("«Blocca app» (REG-981)", () => {
  it("chiude il cancello, svuota l'approvazione e scrive quando, chi e la nota", async () => {
    const result = await revokeStudentDossierGo({ studentId: INSIDE, note: "  Rimanda il certificato medico.  " });

    expect(result.success).toBe(true);
    expect(memberData(INSIDE)).toMatchObject({
      dossierGate: "pending_review",
      dossierApprovedAt: null,
      dossierApprovedById: null,
      dossierRevokedById: OWNER,
      dossierRevokeNote: "Rimanda il certificato medico.",
    });
    expect(memberData(INSIDE).dossierRevokedAt).toBeInstanceOf(Date);
  });

  it("non tocca la fase né la pratica", async () => {
    await revokeStudentDossierGo({ studentId: INSIDE });

    const calls = writesAbout(INSIDE).map((w) => w.call);
    expect(calls).toEqual(["companyMember.updateMany"]);
    expect(JSON.stringify(writesAbout(INSIDE))).not.toContain("studentPhase");
  });

  it("push `fascicolo_revoked` all'allievo, con la nota (vuota = null)", async () => {
    await revokeStudentDossierGo({ studentId: INSIDE, note: "   " });

    expect(notices()).toHaveLength(1);
    expect(notices()[0]).toMatchObject({ kind: "fascicolo_revoked", body: REVOKED_BODY, recipient: { userId: INSIDE } });
    expect(notices()[0].data).toMatchObject({ companyId: COMPANY, note: null });
    expect(memberData(INSIDE)).toMatchObject({ dossierRevokeNote: null });
  });

  it("vale anche per chi non è mai passato dal cancello ma è dentro", async () => {
    const result = await revokeStudentDossierGo({ studentId: NEVER_GATED });

    expect(result.success).toBe(true);
    expect(memberData(NEVER_GATED)).toMatchObject({ dossierGate: "pending_review" });
  });

  it("a chi non ha il via non si toglie niente", async () => {
    for (const studentId of [INCOMPLETE, REVOKED]) {
      expect(await revokeStudentDossierGo({ studentId })).toEqual({ success: false, message: "Non ha ancora il via." });
    }
    expect(writes).toEqual([]);
    expect(notifyAutoscuolaUser).not.toHaveBeenCalled();
  });

  it("REG-872: già iscritto con «Lasciali come sono» (o scelta non fatta): rifiutata", async () => {
    world.members = [{ ...member(INSIDE, "PRATICA", null), createdAt: BEFORE_SWITCH_ON }];

    expect(await revokeStudentDossierGo({ studentId: INSIDE })).toEqual({
      success: false,
      message: "Per questo allievo il fascicolo non è attivo.",
    });
    expect(writes).toEqual([]);
  });

  it("REG-872: già iscritto con «Fascicolo a tutti» e il via dato: si toglie", async () => {
    world.limits = { ...world.limits, gestionaleExistingStudents: "dossier" };
    world.members = [{ ...member(INSIDE, "PRATICA", "approved"), createdAt: BEFORE_SWITCH_ON }];

    expect((await revokeStudentDossierGo({ studentId: INSIDE })).success).toBe(true);
    expect(memberData(INSIDE)).toMatchObject({ dossierGate: "pending_review" });
  });

  it("a fascicolo completo l'app non si blocca (decisione di Tiziano, 17/12/2026)", async () => {
    world.ready.set(INSIDE, true);
    const result = await revokeStudentDossierGo({ studentId: INSIDE });

    expect(result.success).toBe(false);
    expect(writes).toEqual([]);
    expect(notices()).toHaveLength(0);
  });

  it("nota troppo lunga: rifiutata senza scrivere", async () => {
    const result = await revokeStudentDossierGo({ studentId: INSIDE, note: "x".repeat(301) });

    expect(result.success).toBe(false);
    expect(writes).toEqual([]);
  });

  it("allievo di un'altra autoscuola o inesistente: rifiutata", async () => {
    world.members = [];
    expect(await revokeStudentDossierGo({ studentId: INSIDE })).toEqual({ success: false, message: "Allievo non trovato." });
    expect(writes).toEqual([]);
  });

  it("riservata a titolare e admin, e al modulo acceso", async () => {
    world.membership = instructor;
    expect(await revokeStudentDossierGo({ studentId: INSIDE })).toMatchObject({ success: false });

    world.membership = owner;
    world.moduleOn = false;
    expect(await revokeStudentDossierGo({ studentId: INSIDE })).toEqual({
      success: false,
      message: "Modulo Gestionale non attivo.",
    });
    expect(writes).toEqual([]);
    expect(notifyAutoscuolaUser).not.toHaveBeenCalled();
  });
});
