/**
 * REG-860 — genitore dei minorenni: nome, testo da condividere, stato.
 */
import { guardianLinkUrl, guardianShareText, guardianView, splitFullName } from "@/lib/autoscuole/enrollment/guardian";

describe("genitore (REG-860)", () => {
  it("nome e cognome", () => {
    expect(splitFullName("  Marco   Bianchi ")).toEqual({ firstName: "Marco", lastName: "Bianchi" });
    expect(splitFullName("Maria De Luca")).toEqual({ firstName: "Maria", lastName: "De Luca" });
    expect(splitFullName("Marco")).toBeNull();
    expect(splitFullName("A B")).toBeNull();
  });

  it("link e testo da condividere: parla l'allievo", () => {
    const url = guardianLinkUrl("https://app.reglo.it/", "tok");
    expect(url).toBe("https://app.reglo.it/genitore/tok");
    expect(guardianShareText({ schoolName: " Autoscuola  Esempio ", url })).toBe(
      "Per la mia iscrizione a Autoscuola Esempio serve la tua firma: https://app.reglo.it/genitore/tok",
    );
  });

  it("stato: tutto ciò che non è firmato è «in attesa»", () => {
    const row = {
      firstName: "Marco",
      lastName: "Bianchi",
      status: "invited",
      linkExpiresAt: new Date("2027-01-08T10:00:00Z"),
      completedAt: null,
    };
    expect(guardianView(row)).toEqual({
      name: "Marco Bianchi",
      status: "invited",
      linkExpiresAt: "2027-01-08T10:00:00.000Z",
      completedAt: null,
    });
    expect(guardianView({ ...row, status: "pending" }).status).toBe("invited");
    expect(guardianView({ ...row, status: "completed" }).status).toBe("completed");
  });
});
