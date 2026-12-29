import { mapPortaleReading, regloStatusFor, sectionsFromReading, sessionsSection, type CaseForMatch } from "@/lib/portale/reading/map";
import {
  ministryStatus,
  parseDrivingLessons,
  parseExamBookings,
  parseExamRequests,
  parseExamSessions,
  parsePinkSheets,
  portaleDate,
} from "@/lib/portale/reading/parse";

import { ESERCITAZIONI, FOGLI_ROSA, PRENOTAZIONI, RICERCA_RICHIESTE, RICERCA_RICHIESTE_B, SEDUTE_ESAME } from "./fixtures/portale-tables";

describe("lettore del Portale: parser", () => {
  it("sedute d'esame SUPE: intestazioni vere, posti dell'autoscuola, righe vuote scartate", () => {
    const rows = parseExamSessions(SEDUTE_ESAME);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ date: "2027-01-12", bookingDeadline: "2027-01-05", kind: "driving", office: "TO", seats: 12, booked: 7, schoolSeats: 4, schoolBooked: 1, schoolFree: 3, statusRaw: "APERTA" });
    expect(rows[1]).toMatchObject({ kind: "theory", examiners: 2, schoolFree: 0 });
    // Le colonne senza nome non si leggono.
    expect(JSON.stringify(rows)).not.toContain("XY");
    // Non scambiata per altre tabelle.
    expect(parseExamBookings(SEDUTE_ESAME)).toEqual([]);
  });

  it("W1 sedute: sezione della vista in ordine di data, posti dell'autoscuola, niente colonne senza significato", () => {
    const rows = parseExamSessions(SEDUTE_ESAME);
    const sec = sessionsSection([...rows].reverse(), "2027-01-02T10:00:00.000Z");
    expect(sec.key).toBe("sedute");
    expect(sec.rows.map((r) => r.title)).toEqual(["Guida · 12/01/2027", "Teoria · 14/01/2027"]);
    expect(sec.rows[0].sub).toBe("3 posti liberi per l'autoscuola su 4 · prenotabile fino al 05/01 · VIA DI PROVA 1 TORINO");
    expect(sec.rows[1].sub).toMatch(/^nessun posto libero per l'autoscuola/);
    const reading = { requests: [], pinkSheets: [], bookings: [], examSessions: rows, readAt: "2027-01-02T10:00:00.000Z" };
    // Nella vista solo dopo la tavola di design.
    expect(sectionsFromReading(reading).map((x) => x.key)).not.toContain("sedute");
    // Le sedute non toccano le pratiche.
    expect(mapPortaleReading(reading, []).patches).toEqual([]);
  });

  it("date e stati nei formati del Portale", () => {
    expect(portaleDate("2/1/2027")).toBe("2027-01-02");
    expect(portaleDate("2027-01-02T00:00")).toBe("2027-01-02");
    expect(portaleDate("ieri")).toBeNull();
    expect(ministryStatus("Pagamento da ripetere")).toBe("PAGAMENTO_DA_RIPETERE");
    expect(ministryStatus("Annullato AG-AU con credito")).toBe("ANNULLATO_AG-AU_CON_CREDITO");
    expect(ministryStatus("Sconosciuto")).toBeNull();
  });

  it("richieste d'esame: marca o protocollo nella stessa colonna, righe vuote scartate", () => {
    const rows = parseExamRequests(RICERCA_RICHIESTE);
    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatchObject({ marcaOperativa: "98TOA12345", status: "ATTIVO", insertedAt: "2026-12-02", hasPhoto: true });
    expect(rows[1]).toMatchObject({ protocollo: "EATO000123", status: "PAGAMENTO_DA_RIPETERE", lastName: "BIANCHI", hasSignature: false });
    expect(rows[2]).toMatchObject({ status: "BLOCCATO_REVERSIBILE", insertedAt: "2026-12-07" });
  });

  it("colonne con altri nomi; la colonna sanitaria non si legge mai", () => {
    const [r] = parseExamRequests(RICERCA_RICHIESTE_B);
    expect(r).toMatchObject({ marcaOperativa: "98TOA12345", protocollo: "EATO000777", status: "ATTIVO", taxCode: "RSSGLU05A41L219X" });
    expect(JSON.stringify(r)).not.toMatch(/lenti/i);
  });

  it("fogli rosa: statino di 6 caratteri, altrimenti la riga non vale", () => {
    const rows = parsePinkSheets(FOGLI_ROSA);
    expect(rows).toEqual([
      { marcaOperativa: "98TOA12345", statino: "AB12CD", issuedAt: "2026-12-10", expiresAt: "2027-12-10", lastName: "ROSSI", firstName: "GIULIA" },
    ]);
  });

  it("esercitazioni: targa senza spazi, durate solo 30/60/90/120, istruttore diviso", () => {
    const rows = parseDrivingLessons(ESERCITAZIONI);
    expect(rows[0]).toEqual({
      module: "A",
      hour: 1,
      plate: "GA123BC",
      date: "2026-12-15",
      startTime: "09:00",
      minutes: 60,
      instructorFirstName: "Luca De",
      instructorLastName: "Santis",
    });
    expect(rows[1].minutes).toBeNull();
  });

  it("prenotazioni d'esame: tipo ed esito", () => {
    const rows = parseExamBookings(PRENOTAZIONI);
    expect(rows[0]).toMatchObject({ kind: "theory", date: "2027-01-20", time: "08:30", outcome: null });
    expect(rows[1]).toMatchObject({ kind: "driving", time: "10:15", outcome: "passed" });
  });

  it("tabella che non è quella giusta = nessuna riga", () => {
    expect(parseExamRequests({ headers: ["Avviso", "Data"], rows: [["x", "1/1/2026"]] })).toEqual([]);
    expect(parsePinkSheets(RICERCA_RICHIESTE)).toEqual([]);
  });
});

describe("lettore del Portale: mappatura sulle pratiche", () => {
  const cases: CaseForMatch[] = [
    { id: "c-rossi", marcaOperativa: null, status: "ready", student: { taxCode: "RSSGLU05A41L219X", firstName: "Giulia", lastName: "Rossi" } },
    { id: "c-bianchi", marcaOperativa: null, status: "ready", student: { taxCode: null, firstName: "Marco", lastName: "Bianchi" } },
    { id: "c-verdi-1", marcaOperativa: null, status: "ready", student: { taxCode: null, firstName: "Anna", lastName: "Verdi" } },
    { id: "c-verdi-2", marcaOperativa: null, status: "ready", student: { taxCode: null, firstName: "Anna", lastName: "Verdi" } },
  ];
  const reading = {
    requests: parseExamRequests(RICERCA_RICHIESTE),
    pinkSheets: parsePinkSheets(FOGLI_ROSA),
    bookings: parseExamBookings(PRENOTAZIONI),
    readAt: "2026-12-22T10:00:00.000Z",
  };

  it("stati Reglo dallo stato del Ministero", () => {
    expect(regloStatusFor("ATTIVO")).toBe("sent");
    expect(regloStatusFor("DA_PAGARE")).toBe("payment_retry");
    expect(regloStatusFor("BLOCCATO_PRESENZA_OSTATIVO")).toBe("blocked");
    expect(regloStatusFor("ANNULLATO_UP_CON_CREDITO")).toBe("to_fix");
  });

  it("abbina per nome solo se l'allievo è uno solo; il foglio rosa porta a pink_sheet", () => {
    const { patches, unmatched } = mapPortaleReading(reading, cases);
    const rossi = patches.find((p) => p.caseId === "c-rossi");
    // ricerca per codice fiscale assente qui: Rossi si abbina per nome (unico), anche il foglio rosa
    expect(rossi).toMatchObject({
      marcaOperativa: "98TOA12345",
      ministryStatus: "ATTIVO",
      pinkSheetStatino: "AB12CD",
      pinkSheetExpiresAt: "2027-12-10",
      theoryExamAt: "2027-01-20T08:30:00",
      status: "pink_sheet",
    });
    expect(patches.find((p) => p.caseId === "c-bianchi")).toMatchObject({
      ministryProtocol: "EATO000123",
      status: "payment_retry",
      drivingExamAt: "2027-03-03T10:15:00",
    });
    // due Anna Verdi: non si tocca nessuna delle due
    expect(patches.some((p) => p.caseId.startsWith("c-verdi"))).toBe(false);
    expect(unmatched).toEqual({ requests: 1, pinkSheets: 0, bookings: 0, candidates: 0 });
  });

  it("le sezioni della vista sono leggibili e senza dati sanitari", () => {
    const sections = sectionsFromReading({ ...reading, requests: parseExamRequests(RICERCA_RICHIESTE_B) });
    expect(sections.map((s) => s.key)).toEqual(["pratiche", "foglio-rosa", "esami", "candidati"]);
    expect(sections[0].rows[0]).toEqual({ id: "98TOA12345", title: "ROSSI GIULIA", sub: "Attiva · marca 98TOA12345 · inserita il 02/12/2026" });
    expect(sections[1].rows[0].sub).toBe("statino AB12CD · emesso il 10/12/2026 · scade il 10/12/2027");
    expect(JSON.stringify(sections)).not.toMatch(/lenti/i);
  });
});
