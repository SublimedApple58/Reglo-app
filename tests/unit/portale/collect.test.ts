import { addTables, emptyReading, summarizeReading } from "@/lib/portale/reading/collect";
import { isSafeHeader, isSafeLabel, shape } from "@/lib/portale/structure";

import { ESERCITAZIONI, FOGLI_ROSA, PRENOTAZIONI, RICERCA_RICHIESTE, SEDUTE_ESAME } from "./fixtures/portale-tables";

const mask = (h: string) => (isSafeLabel(h) || isSafeHeader(h) ? h : shape(h));

describe("lettura raccolta dalle pagine", () => {
  it("ogni tabella al suo parser, le altre sconosciute; il riepilogo ha solo numeri", () => {
    const r = emptyReading("2026-12-22T10:00:00.000Z");
    addTables(r, [RICERCA_RICHIESTE, FOGLI_ROSA, ESERCITAZIONI, PRENOTAZIONI, SEDUTE_ESAME, { headers: ["Avviso", "ROSSI 12"], rows: [["x", "y"]] }]);
    const s = summarizeReading(r, mask, new Date("2026-12-22T10:00:00Z"));
    expect(s.requests).toBeGreaterThan(0);
    expect(s.pinkSheets).toBeGreaterThan(0);
    expect(s.drivingLessons).toBeGreaterThan(0);
    expect(s.bookings).toBeGreaterThan(0);
    expect(s).toMatchObject({ examSessions: 2, examSessionsByKind: { driving: 1, theory: 1 }, examSessionsWithSchoolSeats: 1 });
    expect(s).toMatchObject({ examSessionStatuses: { APERTA: 1, CHIUSA: 1 }, examSessionFo: { N: 2 }, examSessionsRange: ["2027-01-12", "2027-01-14"] });
    expect(s.unknownTables).toEqual([{ headers: ["Avviso", "AAAAA 99"], rowCount: 1 }]);
    const text = JSON.stringify(s);
    for (const t of [RICERCA_RICHIESTE, FOGLI_ROSA, PRENOTAZIONI])
      for (const row of t.rows) for (const c of row) if (c.length > 3 && !/^[A-Z_]+$/.test(c)) expect(text).not.toContain(c);
  });
});
