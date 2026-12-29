/**
 * REG-882 I4 — regole del bottone «Invia al Portale» (state.ts) e guardia della
 * route d'invio. Registro in memoria, dati inventati.
 */
const subs: Record<string, unknown>[] = [];
const created: Record<string, unknown>[] = [];
jest.mock("@/db/prisma", () => ({
  prisma: {
    portaleOperazione: { findMany: async () => [] },
    portaleInterruttore: { findUnique: async () => null },
    portaleSubmission: {
      findMany: async () => subs,
      findFirst: async ({ where }: { where: { OR: { status?: string | { in: string[] }; kind?: string }[] } }) =>
        subs.find((s) =>
          where.OR.some((c) =>
            typeof c.status === "string" ? s.status === c.status : c.status?.in.includes(String(s.status)) && (!c.kind || s.kind === c.kind),
          ),
        ) ?? null,
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const r = { id: `n${created.length}`, ...data };
        created.push(r);
        return r;
      },
    },
    user: {
      findMany: async () => [],
      findUnique: async () => ({ firstName: "GIULIA", lastName: "FERRI" }),
    },
  },
}));
jest.mock("next/server", () => ({
  NextResponse: { json: (body: unknown, init?: { status?: number }) => ({ status: init?.status ?? 200, body }) },
  after: jest.fn(),
}));
jest.mock("@/lib/gestionale/route-guard", () => ({
  guardGestionaleRoute: async () => ({ denied: null, context: { company: { id: "c1" }, membership: { autoscuolaRole: role, userId: "u1" } } }),
}));
jest.mock("@/lib/gestionale/student-access", () => ({ resolveStudentAccess: async () => ({ ok: true, studentId: "s1" }) }));
jest.mock("@/lib/portale/exam-request/load", () => ({ loadPortalePreviews: async () => ({ previews: [ready()] }) }));
jest.mock("@/lib/portale/submit/run", () => ({
  previewHash: jest.requireActual("@/lib/portale/submit/hash").previewHash,
  runPortaleSubmission: jest.fn(),
}));

import { POST } from "@/app/api/students/[studentUserId]/portale-pratica/invio/route";
import { previewHash } from "@/lib/portale/submit/hash";
import { withSubmissions } from "@/lib/portale/submit/state";
import type { PortalePreview } from "@/lib/portale/preview";

let role = "OWNER";
function ready(value = "CM1"): PortalePreview {
  return {
    kind: "exam_request",
    ready: true,
    sent: null,
    send: { enabled: false, reason: "L'invio dal fascicolo arriva dopo la prova sul Portale." },
    groups: [{ key: "medical", title: "Certificato medico", fields: [{ key: "medicalProtocol", label: "Protocollo del certificato", value, state: "ok" }] }],
  } as unknown as PortalePreview;
}
const sub = (o: Record<string, unknown>) => ({
  id: "x",
  kind: "exam_request",
  status: "pending",
  steps: [],
  startedAt: new Date("2026-12-22T16:00:00Z"),
  finishedAt: null,
  marcaOperativa: null,
  protocollo: null,
  portaleStatus: null,
  errorCode: null,
  errorMessage: null,
  confirmedById: null,
  receiptKey: null,
  dataHash: previewHash(ready()),
  ...o,
});
const call = (kind = "exam_request") =>
  POST({ json: async () => ({ kind }) } as unknown as Request, { params: Promise.resolve({ studentUserId: "s1" }) }) as unknown as Promise<{ status: number }>;

const env = { ...process.env };
beforeEach(() => {
  subs.length = 0;
  created.length = 0;
  role = "OWNER";
  process.env = { ...env, PORTALE_FINTO_ORIGIN: "http://127.0.0.1:3883" };
  delete process.env.VERCEL;
  delete process.env.APP_ENV;
});
afterAll(() => {
  process.env = env;
});

describe("bottone «Invia al Portale»", () => {
  it("spento senza Portale finto, acceso col Portale finto su una pratica pronta", async () => {
    delete process.env.PORTALE_FINTO_ORIGIN;
    expect((await withSubmissions("c1", "s1", [ready()], "decurtazione"))[0].send.enabled).toBe(false);
    process.env.PORTALE_FINTO_ORIGIN = "http://127.0.0.1:3883";
    const [p] = await withSubmissions("c1", "s1", [ready()], "decurtazione");
    expect(p.send.enabled).toBe(true);
    expect(p.sendLine?.lead).toBe("Parte ora e scala € 26,20");
    expect(p.studentName).toBe("Giulia Ferri");
  });

  it("spento con un invio in corso o da verificare; dopo la ricevuta la pratica risulta inviata", async () => {
    subs.push(sub({ status: "pending" }));
    expect((await withSubmissions("c1", "s1", [ready()], null))[0].send.enabled).toBe(false);
    subs[0] = sub({ status: "unknown" });
    expect((await withSubmissions("c1", "s1", [ready()], null))[0].send.enabled).toBe(false);
    subs[0] = sub({ status: "sent", marcaOperativa: "26TOA00001", portaleStatus: "ATTIVO", finishedAt: new Date("2026-12-22T16:01:00Z") });
    const [p] = await withSubmissions("c1", "s1", [ready()], null);
    expect(p.send.enabled).toBe(false);
    expect(p.sent?.label).toMatch(/^Inviata il 22\/12 · marca 26TOA00001/);
  });

  it("un rifiuto vale finché i dati non cambiano: corretto il dato, la pratica torna pronta", async () => {
    subs.push(sub({ status: "rejected", errorMessage: "EP2104 - Certificato medico non trovato" }));
    const [same] = await withSubmissions("c1", "s1", [ready()], null);
    expect(same.submission?.status).toBe("rejected");
    expect(same.submission?.field?.key).toBe("medicalProtocol");
    const [changed] = await withSubmissions("c1", "s1", [ready("CM2")], null);
    expect(changed.submission).toBeNull();
    expect(changed.send.enabled).toBe(true);
  });
});

describe("route d'invio", () => {
  it("409 senza Portale finto, prima di qualsiasi altra cosa", async () => {
    delete process.env.PORTALE_FINTO_ORIGIN;
    expect((await call()).status).toBe(409);
    expect(created).toHaveLength(0);
  });

  it("solo il titolare", async () => {
    role = "INSTRUCTOR";
    expect((await call()).status).toBe(403);
    expect(created).toHaveLength(0);
  });

  it("un invio alla volta per autoscuola e mai di nuovo una pratica da verificare", async () => {
    subs.push(sub({ status: "pending", kind: "driving_lessons", studentId: "altro" }));
    expect((await call()).status).toBe(409);
    subs[0] = sub({ status: "unknown" });
    expect((await call()).status).toBe(409);
    expect(created).toHaveLength(0);
  });

  it("registra l'invio come «finto» con l'impronta dei dati", async () => {
    expect((await call()).status).toBe(200);
    expect(created[0]).toMatchObject({ mode: "finto", status: "pending", dataHash: previewHash(ready()), confirmedById: "u1" });
  });
});
