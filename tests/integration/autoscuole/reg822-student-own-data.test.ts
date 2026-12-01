/**
 * REG-822 — rotte che l'app allievo usa davvero e che non possono rispondere
 * 403: l'allievo riceve solo i propri dati, lo staff tutto come prima.
 *  - GET students      → solo la riga dell'allievo
 *  - GET instructors   → nome e stato, niente telefono/impostazioni
 *  - GET settings      → senza i dati interni dell'autoscuola
 *  - swap/*            → l'allievo è quello della sessione, non quello del body
 */

const FORBIDDEN = "Operazione non consentita.";
const ME = "00000000-0000-4000-8000-0000000000a1";
const OTHER = "00000000-0000-4000-8000-0000000000b2";
const OFFER = "00000000-0000-4000-8000-0000000000c3";

let membership: Record<string, unknown> = {};
type DbCall = { model: string; op: string; args: { where?: Record<string, unknown> } };
const dbCalls: DbCall[] = [];
let offerRow: Record<string, unknown> | null = null;

jest.mock("next/server", () => ({ after: jest.fn() }));
jest.mock("@/lib/utils", () => ({ formatError: (e: unknown) => String(e), cn: () => "" }));
jest.mock("@/lib/service-access", () => ({
  requireServiceAccess: jest.fn(async () => ({ membership })),
}));
jest.mock("@/lib/autoscuole/cache", () => ({
  AUTOSCUOLE_CACHE_SEGMENTS: { AGENDA: "agenda", PAYMENTS: "payments", SETTINGS: "settings" },
  invalidateAutoscuoleCache: jest.fn(),
}));
jest.mock("@/lib/autoscuole/cached-service", () => ({
  getCachedCompanyServiceLimits: jest.fn(async () => ({
    swapEnabled: true,
    stripeConnectedAccountId: "acct_1TESTtest",
    ficVatTypeId: "12",
    ficPaymentMethodId: "34",
    studentWelcomeWhatsappTemplate: "Benvenuto {nome}",
  })),
}));
jest.mock("@/lib/autoscuole/notify", () => ({
  EVENT_CHANNELS_WITH_WHATSAPP: [],
  PUSH_ONLY: [],
  notifyAutoscuolaUser: jest.fn(),
  notifyAutoscuolaUsers: jest.fn(),
}));
jest.mock("@/db/prisma", () => {
  const instructorRow = {
    id: "i1",
    companyId: "c1",
    userId: "u-i",
    name: "Marco Bianchi",
    phone: "+39 333 1112223",
    color: null,
    status: "active",
    autonomousMode: false,
    settings: { bookingSlotDurations: [60] },
    createdAt: new Date("2026-01-01T00:00:00Z"),
    updatedAt: new Date("2026-01-01T00:00:00Z"),
    _count: { assignedStudents: 7 },
  };
  const model = (name: string) =>
    new Proxy(
      {},
      {
        get: (_t, op: string) =>
          jest.fn(async (args: DbCall["args"] = {}) => {
            dbCalls.push({ model: name, op, args });
            if (name === "autoscuolaInstructor" && op === "findMany") return [instructorRow];
            if (name === "autoscuolaSwapOffer" && op === "findFirst") return offerRow;
            if (op === "findMany") return [];
            return null;
          }),
      },
    );
  const cache: Record<string, unknown> = {};
  return { prisma: new Proxy(cache, { get: (t, k: string) => t[k] ?? (t[k] = model(k)) }) };
});

import { getAutoscuolaInstructors, getAutoscuolaStudents } from "@/lib/actions/autoscuole.actions";
import { getAutoscuolaSettings } from "@/lib/actions/autoscuole-settings.actions";
import {
  cancelSwapOffer,
  getMyAcceptedSwaps,
  getMySwapOffers,
  getSwapOffers,
  respondSwapOffer,
} from "@/lib/actions/autoscuole-swap.actions";

const student = { companyId: "c1", userId: ME, role: "member", autoscuolaRole: "STUDENT" };
const instructor = { companyId: "c1", userId: "u-i", role: "member", autoscuolaRole: "INSTRUCTOR" };
const owner = { companyId: "c1", userId: "u-o", role: "admin", autoscuolaRole: "OWNER" };

const wheres = (model: string, op: string) =>
  dbCalls.filter((c) => c.model === model && c.op === op).map((c) => c.args.where ?? {});
const everyStudentIdSeen = () => JSON.stringify(dbCalls.map((c) => c.args.where ?? {}));

beforeEach(() => {
  dbCalls.length = 0;
  offerRow = null;
});

describe("GET students", () => {
  it("allievo: la query è ristretta alla sua riga, anche se cerca altro", async () => {
    membership = student;
    const res = await getAutoscuolaStudents("rossi");
    expect(res.success).toBe(true);
    expect(wheres("companyMember", "findMany")[0]).toEqual({
      companyId: "c1",
      autoscuolaRole: "STUDENT",
      userId: ME,
    });
  });

  it.each([
    ["istruttore", instructor],
    ["titolare", owner],
  ])("%s: elenco della scuola, nessun filtro sull'utente", async (_role, who) => {
    membership = who;
    const res = await getAutoscuolaStudents();
    expect(res.success).toBe(true);
    const where = wheres("companyMember", "findMany")[0];
    expect(where).toMatchObject({ companyId: "c1", autoscuolaRole: "STUDENT" });
    expect(where).not.toHaveProperty("userId");
  });
});

describe("GET instructors", () => {
  it("allievo: nome e stato, senza telefono, impostazioni e conteggi", async () => {
    membership = student;
    const res = await getAutoscuolaInstructors();
    expect(res.success).toBe(true);
    expect(res.data).toEqual([
      expect.objectContaining({
        id: "i1",
        name: "Marco Bianchi",
        status: "active",
        phone: null,
        settings: null,
        _count: { assignedStudents: 0 },
      }),
    ]);
  });

  it("istruttore: scheda completa", async () => {
    membership = instructor;
    const res = await getAutoscuolaInstructors();
    expect(res.data?.[0]).toMatchObject({ phone: "+39 333 1112223", _count: { assignedStudents: 7 } });
  });
});

describe("GET settings", () => {
  it("allievo: le impostazioni che usa l'app sì, i dati interni no", async () => {
    membership = student;
    const res = await getAutoscuolaSettings();
    expect(res.success).toBe(true);
    expect(res.data).toMatchObject({
      swapEnabled: true,
      stripeConnectedAccountId: null,
      ficVatTypeId: null,
      ficPaymentMethodId: null,
      studentWelcomeWhatsappTemplate: null,
    });
  });

  it("titolare: tutto", async () => {
    membership = owner;
    const res = await getAutoscuolaSettings();
    expect(res.data).toMatchObject({ stripeConnectedAccountId: "acct_1TESTtest", ficVatTypeId: "12" });
  });
});

describe("Passaguida: l'allievo è quello della sessione", () => {
  it("rispondere a nome di un altro: il server usa comunque chi chiama", async () => {
    membership = student;
    await respondSwapOffer({ offerId: OFFER, studentId: OTHER, response: "accept" });
    expect(wheres("companyMember", "findFirst")[0]).toMatchObject({ userId: ME });
    expect(everyStudentIdSeen()).not.toContain(OTHER);
  });

  it("annullare l'offerta di un altro mandando il suo id: rifiutato, nessuna modifica", async () => {
    membership = student;
    offerRow = { id: OFFER, requestingStudentId: OTHER, status: "broadcasted" };
    const res = await cancelSwapOffer({ offerId: OFFER, studentId: OTHER });
    expect(res).toMatchObject({ success: false, message: "Non sei il titolare di questa richiesta." });
    expect(dbCalls.filter((c) => c.op === "update")).toHaveLength(0);
  });

  it("annullare la propria offerta: sì, anche senza mandare l'id", async () => {
    membership = student;
    offerRow = { id: OFFER, requestingStudentId: ME, status: "broadcasted" };
    const res = await cancelSwapOffer({ offerId: OFFER });
    expect(res).toMatchObject({ success: true });
    expect(dbCalls.filter((c) => c.model === "autoscuolaSwapOffer" && c.op === "update")).toHaveLength(1);
  });

  it("le letture con l'id di un altro tornano le proprie", async () => {
    membership = student;
    await getMySwapOffers({ studentId: OTHER });
    await getMyAcceptedSwaps({ studentId: OTHER });
    await getSwapOffers({ studentId: OTHER });
    expect(wheres("autoscuolaSwapOffer", "findMany")[0]).toMatchObject({ requestingStudentId: ME });
    expect(everyStudentIdSeen()).not.toContain(OTHER);
  });

  it.each([
    ["istruttore", instructor],
    ["titolare", owner],
  ])("%s: gli scambi tra allievi non sono suoi", async (_role, who) => {
    membership = who;
    const results = await Promise.all([
      respondSwapOffer({ offerId: OFFER, studentId: OTHER, response: "accept" }),
      cancelSwapOffer({ offerId: OFFER, studentId: OTHER }),
      getSwapOffers({ studentId: OTHER }),
      getMySwapOffers({ studentId: OTHER }),
      getMyAcceptedSwaps({ studentId: OTHER }),
    ]);
    for (const res of results) expect(res).toMatchObject({ success: false, message: FORBIDDEN });
    expect(dbCalls).toHaveLength(0);
  });
});
