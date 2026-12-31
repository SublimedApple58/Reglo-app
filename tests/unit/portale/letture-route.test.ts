/**
 * REG-882 piano 020 fase 2 — letture salvate della coda verso il gestionale: GET `/letture` (solo tipi senza
 * persone, modulo acceso) e «Sedute d'esame» che preferisce le sedute lette dalla coda alla lettura vecchia.
 */
let gestionaleOn = true;
let letture: { tipo: string; parametri: unknown; valore: unknown; lettoAt: Date; companyId: string }[] = [];
let snapshot: unknown = null;

jest.mock("server-only", () => ({}));
jest.mock("next/server", () => ({
  NextResponse: { json: (body: unknown, init?: { status?: number }) => ({ status: init?.status ?? 200, body }) },
}));
jest.mock("@/lib/gestionale/route-guard", () => ({
  guardGestionaleRoute: async () =>
    gestionaleOn ? { context: { company: { id: "c1" } } } : { denied: { status: 403, body: { error: "Modulo Gestionale non attivo" } } },
}));
jest.mock("@/db/prisma", () => ({
  prisma: {
    portaleLettura: {
      findMany: async (a: { where: { companyId: string; tipo: string } }) =>
        letture.filter((l) => l.companyId === a.where.companyId && l.tipo === a.where.tipo).sort((x, y) => y.lettoAt.getTime() - x.lettoAt.getTime()),
      findFirst: async () => null,
      upsert: async () => null,
    },
    portaleCredential: { findUnique: async () => ({ snapshot }) },
    portaleOperazione: { findMany: async () => [] },
  },
}));

import { GET as getLetture } from "@/app/api/autoscuole/portale/letture/route";
import { GET as getSedute } from "@/app/api/autoscuole/portale/sedute/route";
import { dataIso, rigaDaSedutaApprovata, seduteDaLetture } from "@/lib/portale/reading/sedute-da-letture";

type R = { status: number; body: { data?: Record<string, unknown>; error?: string } };
const letturePer = (tipo: string) => getLetture(new Request(`http://x/api?tipo=${encodeURIComponent(tipo)}`)) as unknown as Promise<R>;

const seduta = (o: Partial<Record<string, string>> = {}) => ({
  indice: 0,
  data: "15/01/2027",
  limitePrenotazione: "08/01/2027",
  esame: "GUIDA",
  fascia: "M",
  ufficio: "TO",
  localita: "123",
  aula: "1",
  turni: "2",
  esaminatori: "1",
  candidatiPossibili: "16",
  candidatiPrenotati: "7",
  descrizioneLocalita: "SEDE DI PROVA",
  stato: "APPROVATA",
  ...o,
});

beforeEach(() => {
  gestionaleOn = true;
  letture = [];
  snapshot = null;
});

describe("conversione delle sedute lette dalla coda", () => {
  it("riga della pagina: date ISO, tipo, posti = possibili, liberi = possibili − prenotati", () => {
    expect(dataIso("15/01/2027")).toBe("2027-01-15");
    expect(dataIso("2027-01-15")).toBeNull();
    expect(rigaDaSedutaApprovata(seduta())).toEqual(
      expect.objectContaining({ date: "2027-01-15", bookingDeadline: "2027-01-08", kind: "driving", shifts: 2, seats: 16, booked: 7, schoolSeats: 16, schoolFree: 9, place: "SEDE DI PROVA" }),
    );
    expect(rigaDaSedutaApprovata(seduta({ esame: "QUIZ", candidatiPrenotati: "20" })).kind).toBe("theory");
    expect(rigaDaSedutaApprovata(seduta({ candidatiPrenotati: "20" })).schoolFree).toBe(0);
    expect(rigaDaSedutaApprovata(seduta({ candidatiPossibili: "" })).schoolFree).toBeNull();
  });

  it("più letture: righe uniche, vince la più recente; nessuna riga valida = null", () => {
    const vecchia = { valore: [seduta({ candidatiPrenotati: "1" }), seduta({ data: "16/01/2027" })], lettoAt: new Date("2026-12-31T08:00:00Z") };
    const nuova = { valore: [seduta({ candidatiPrenotati: "5" })], lettoAt: new Date("2026-12-31T09:00:00Z") };
    const r = seduteDaLetture([vecchia, nuova])!;
    expect(r.readAt).toBe("2026-12-31T09:00:00.000Z");
    expect(r.rows.map((x) => [x.date, x.booked])).toEqual([["2027-01-15", 5], ["2027-01-16", 7]]);
    expect(seduteDaLetture([{ valore: [], lettoAt: new Date() }, { valore: { x: 1 }, lettoAt: new Date() }])).toBeNull();
  });
});

describe("GET /api/autoscuole/portale/letture", () => {
  it("modulo spento: 403", async () => {
    gestionaleOn = false;
    expect((await letturePer("pagamenti")).status).toBe(403);
  });

  it("tipi con persone o sconosciuti: 400", async () => {
    for (const t of ["candidato-seduta", "dettaglio-seduta", "servizi", "", "__proto__"]) expect((await letturePer(t)).status).toBe(400);
  });

  it("solo le letture dell'autoscuola, dal più recente, date ISO", async () => {
    letture = [
      { companyId: "c1", tipo: "situazione-candidati", parametri: { statoCandidati: "DA PRENOTARE" }, valore: [{ candidati: 3 }], lettoAt: new Date("2026-12-31T08:00:00Z") },
      { companyId: "c1", tipo: "situazione-candidati", parametri: { statoCandidati: "PRENOTATI" }, valore: [], lettoAt: new Date("2026-12-31T09:00:00Z") },
      { companyId: "c2", tipo: "situazione-candidati", parametri: {}, valore: [{ candidati: 99 }], lettoAt: new Date("2026-12-31T10:00:00Z") },
    ];
    const r = await letturePer("situazione-candidati");
    expect(r.status).toBe(200);
    expect(r.body.data).toEqual({
      tipo: "situazione-candidati",
      letture: [
        { parametri: { statoCandidati: "PRENOTATI" }, lettoAt: "2026-12-31T09:00:00.000Z", valore: [] },
        { parametri: { statoCandidati: "DA PRENOTARE" }, lettoAt: "2026-12-31T08:00:00.000Z", valore: [{ candidati: 3 }] },
      ],
    });
  });
});

describe("GET /api/autoscuole/portale/sedute", () => {
  it("con letture `sedute` della coda usa quelle (non la lettura vecchia)", async () => {
    letture = [{ companyId: "c1", tipo: "sedute", parametri: {}, valore: [seduta()], lettoAt: new Date("2026-12-31T09:00:00Z") }];
    snapshot = { version: 1, offices: [], sections: [], examSessions: { readAt: "2026-12-01T00:00:00.000Z", rows: [] } };
    const r = (await getSedute()) as unknown as R;
    const d = r.body.data as { readAt: string; sedute: { date: string; free: number }[] };
    expect(d.readAt).toBe("2026-12-31T09:00:00.000Z");
    expect(d.sedute.map((s) => [s.date, s.free])).toEqual([["2027-01-15", 9]]);
  });

  it("senza letture della coda resta la lettura vecchia", async () => {
    snapshot = { version: 1, offices: [], sections: [], examSessions: { readAt: "2026-12-01T00:00:00.000Z", rows: [] } };
    const r = (await getSedute()) as unknown as R;
    expect((r.body.data as { readAt: string }).readAt).toBe("2026-12-01T00:00:00.000Z");
  });
});
