/**
 * REG-882 — «Situazione Candidati» (SUPE): parser, raccolta, mappatura sulle
 * pratiche, sezione della vista. Dati inventati; colonne ipotizzate (🟡).
 */
import { addTables, emptyReading, summarizeReading } from "@/lib/portale/reading/collect";
import { mapPortaleReading, sectionsFromReading } from "@/lib/portale/reading/map";
import { candidateStatus, parseCandidateSituation, parseExamBookings } from "@/lib/portale/reading/parse";

import { SITUAZIONE_HEADERS, SITUAZIONE_ROWS } from "../../helpers/portale/portale-finto";

const TABLE = { headers: SITUAZIONE_HEADERS, rows: SITUAZIONE_ROWS };

describe("parseCandidateSituation", () => {
  it("legge le righe: tipo, data, ora, ufficio, persona, stato", () => {
    const rows = parseCandidateSituation(TABLE);
    expect(rows).toHaveLength(4);
    expect(rows[0]).toEqual({
      kind: "driving",
      examRaw: "PROVA PRATICA DI GUIDA",
      date: "2027-01-12",
      time: "09:30",
      office: "TO",
      lastName: "ESEMPIO",
      firstName: "UNO",
      taxCode: "XMPNUO80A01L219X",
      status: "booked",
      statusRaw: "PRENOTATO",
      requestStatusRaw: "ATTIVA",
    });
    expect(rows.map((r) => r.status)).toEqual(["booked", "booked", "cancelled", "passed"]);
    expect(rows[3].time).toBeNull();
  });

  it("nomi di colonna alternativi: «Data Seduta», «Stato Candidati», «CF»", () => {
    const rows = parseCandidateSituation({
      headers: ["CF", "Cognome", "Data Seduta", "Esame", "Stato Candidati"],
      rows: [["XMPNUO80A01L219X", "Esempio", "3-2-2027", "Quiz", "Non idoneo"]],
    });
    expect(rows).toEqual([expect.objectContaining({ kind: "theory", date: "2027-02-03", lastName: "ESEMPIO", status: "failed" })]);
  });

  it("senza stato o senza persona non è la Situazione candidati", () => {
    expect(parseCandidateSituation({ headers: ["Cognome", "Data Sess."], rows: [["A", "12/01/2027"]] })).toEqual([]);
    expect(parseCandidateSituation({ headers: ["Data Sess.", "Stato"], rows: [["12/01/2027", "PRENOTATO"]] })).toEqual([]);
  });

  it("stati: elenco riconosciuto, il resto resta grezzo", () => {
    expect(["Prenotato", "AMMESSO", "Annullata", "Idoneo", "NON IDONEO", "Assente", "IN ATTESA"].map(candidateStatus)).toEqual([
      "booked",
      "booked",
      "cancelled",
      "passed",
      "failed",
      "absent",
      null,
    ]);
  });
});

describe("raccolta e riepilogo", () => {
  it("la tabella va nei candidati, non nelle prenotazioni; il riepilogo ha solo numeri", () => {
    const reading = addTables(emptyReading("2027-01-02T10:00:00.000Z"), [TABLE]);
    expect(reading.candidates).toHaveLength(4);
    expect(reading.bookings).toHaveLength(0);
    const s = summarizeReading(reading, (h) => h.replace(/[A-Z]/g, "A"), new Date("2027-01-02T10:00:00Z"));
    expect(s).toMatchObject({
      candidates: 4,
      candidatesByStatus: { booked: 2, cancelled: 1, passed: 1 },
      candidateStatusesRaw: { PRENOTATO: 2, ANNULLATO: 1, IDONEO: 1 },
    });
    const out = JSON.stringify(s);
    for (const v of ["ESEMPIO", "XMPNUO80A01L219X", "2027-01-12"]) expect(out).not.toContain(v);
    // Una tabella di prenotazioni senza stato resta alle prenotazioni.
    expect(parseExamBookings({ headers: ["Cognome", "Data Esame", "Esito"], rows: [["A", "12/01/2027", ""]] })).toHaveLength(1);
  });
});

describe("mappatura sulle pratiche", () => {
  const cases = [
    { id: "p1", marcaOperativa: null, status: "pink_sheet", student: { taxCode: "XMPNUO80A01L219X", firstName: "Uno", lastName: "Esempio" } },
    { id: "p3", marcaOperativa: null, status: "pink_sheet", student: { taxCode: "XMPTRE82C03L219X", firstName: "Tre", lastName: "Esempio" } },
  ];

  it("seduta prenotata → data d'esame; seduta annullata → niente; chi non è in Reglo resta fuori", () => {
    const reading = { requests: [], pinkSheets: [], bookings: [], candidates: parseCandidateSituation(TABLE), readAt: "2027-01-02T10:00:00.000Z" };
    const { patches, unmatched } = mapPortaleReading(reading, cases);
    expect(patches).toEqual([{ caseId: "p1", drivingExamAt: "2027-01-12T09:30:00" }]);
    expect(unmatched.candidates).toBe(2);
  });

  it("sezione «Situazione candidati» nella vista", () => {
    const reading = { requests: [], pinkSheets: [], bookings: [], candidates: parseCandidateSituation(TABLE), readAt: "2027-01-02T10:00:00.000Z" };
    const sec = sectionsFromReading(reading).find((x) => x.key === "candidati")!;
    expect(sec.title).toBe("Situazione candidati");
    expect(sec.rows[0]).toMatchObject({ title: "ESEMPIO UNO", sub: "Guida · 12/01/2027 alle 09:30 · Prenotato" });
    expect(sec.rows[2].sub).toContain("Annullato");
  });
});
