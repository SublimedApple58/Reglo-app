/**
 * REG-861 — pagina del genitore: da dove riparte, dati e documento scritti a mano.
 */
import {
  birthDateFromTaxCode,
  checkGuardianData,
  checkGuardianDocument,
  contractPagesLabel,
  familyDossierComplete,
  guardianConsentText,
  introText,
  longDate,
  resumeStep,
  signedTextCanonical,
  stepBar,
} from "@/lib/autoscuole/enrollment/guardian-page";
import { taxCodeCheckChar } from "@/lib/autoscuole/student-checks";

const cf = (first15: string) => first15 + taxCodeCheckChar(first15);
const MARCO = cf("BNCMRC78C14F205");
const TODAY = "2026-12-09";

describe("resumeStep", () => {
  it("riparte dal primo passo non fatto", () => {
    expect(resumeStep({ dataDone: false, documentDone: false, documentConfirmed: false })).toBe("intro");
    expect(resumeStep({ dataDone: true, documentDone: false, documentConfirmed: false })).toBe("document");
    expect(resumeStep({ dataDone: true, documentDone: true, documentConfirmed: false })).toBe("review");
    expect(resumeStep({ dataDone: true, documentDone: true, documentConfirmed: true })).toBe("sign");
  });
  it("barra dei passi: g01 senza, documento e verifica sul secondo", () => {
    expect(stepBar("intro")).toBe(0);
    expect(stepBar("data")).toBe(1);
    expect(stepBar("document")).toBe(2);
    expect(stepBar("review")).toBe(2);
    expect(stepBar("sign")).toBe(3);
  });
});

describe("checkGuardianData", () => {
  it("accetta nome, cognome e codice coerenti; data e sesso dal codice", () => {
    const r = checkGuardianData({ firstName: " Marco ", lastName: "Bianchi", taxCode: MARCO.toLowerCase() }, TODAY);
    expect(r).toEqual({
      ok: true,
      value: { firstName: "Marco", lastName: "Bianchi", taxCode: MARCO, birthDate: "1978-03-14", sex: "M" },
    });
  });
  it("carattere di controllo sbagliato", () => {
    const wrong = MARCO.slice(0, 15) + (MARCO[15] === "A" ? "B" : "A");
    expect(checkGuardianData({ firstName: "Marco", lastName: "Bianchi", taxCode: wrong }, TODAY)).toMatchObject({
      ok: false,
      field: "taxCode",
      error: "tax_code_check_char",
    });
  });
  it("codice di un'altra persona", () => {
    expect(checkGuardianData({ firstName: "Luca", lastName: "Rossi", taxCode: MARCO }, TODAY)).toMatchObject({
      ok: false,
      error: "tax_code_name",
    });
  });
  it("il genitore deve essere maggiorenne", () => {
    expect(
      checkGuardianData({ firstName: "Marco", lastName: "Bianchi", taxCode: cf("BNCMRC10A01F205") }, TODAY),
    ).toMatchObject({ ok: false, error: "minor" });
  });
  it("campi vuoti", () => {
    expect(checkGuardianData({ firstName: " ", lastName: "Bianchi", taxCode: MARCO }, TODAY)).toMatchObject({
      field: "firstName",
    });
  });
  it("secolo dalla data di oggi", () => {
    expect(birthDateFromTaxCode({ year2: "26", month: 1, day: 2 }, TODAY)).toBe("2026-01-02");
    expect(birthDateFromTaxCode({ year2: "27", month: 1, day: 2 }, TODAY)).toBe("1927-01-02");
  });
});

describe("checkGuardianDocument", () => {
  const base = {
    documentType: "identity_card" as const,
    frontKey: "f.jpg",
    backKey: "b.jpg",
    number: " ca 98765 cd ",
    expiresAt: "2029-03-03",
  };
  it("normalizza il numero", () => {
    expect(checkGuardianDocument(base, TODAY)).toEqual({ ok: true, value: { ...base, number: "CA 98765 CD" } });
  });
  it("la carta vuole anche il retro, il passaporto no", () => {
    expect(checkGuardianDocument({ ...base, backKey: null }, TODAY)).toMatchObject({ ok: false, field: "back" });
    expect(checkGuardianDocument({ ...base, documentType: "passport", backKey: "b.jpg" }, TODAY)).toMatchObject({
      ok: true,
      value: { backKey: null },
    });
  });
  it("niente foto, numero corto, scaduto", () => {
    expect(checkGuardianDocument({ ...base, frontKey: null }, TODAY)).toMatchObject({ field: "front" });
    expect(checkGuardianDocument({ ...base, number: "12" }, TODAY)).toMatchObject({ field: "number" });
    expect(checkGuardianDocument({ ...base, expiresAt: "" }, TODAY)).toMatchObject({ error: "expires_missing" });
    expect(checkGuardianDocument({ ...base, expiresAt: "2026-12-08" }, TODAY)).toMatchObject({ error: "expired" });
    expect(checkGuardianDocument({ ...base, expiresAt: TODAY }, TODAY)).toMatchObject({ ok: true });
  });
});

describe("testi", () => {
  it("g01 con e senza patente", () => {
    expect(introText("Sara", "A1")).toBe(
      "Sara si sta iscrivendo per la patente A1. È minorenne, quindi serve anche la tua firma.",
    );
    expect(introText("Sara", null)).toBe("Sara si sta iscrivendo. È minorenne, quindi serve anche la tua firma.");
  });
  it("data lunga", () => {
    expect(longDate("2029-03-03")).toBe("3 marzo 2029");
  });
});

describe("firma (g03, g04)", () => {
  it("casella di conferma della variante approvata", () => {
    expect(guardianConsentText("Sara")).toBe(
      "Sono il genitore (o il tutore) di Sara, ho letto il contratto e acconsento all'iscrizione.",
    );
  });
  it("pagine del contratto", () => {
    expect(contractPagesLabel(["breve"])).toBe("1 pagina");
    expect(contractPagesLabel(["x".repeat(3000), "y".repeat(3000)])).toBe("3 pagine");
  });
  it("testo firmato: stesso risultato in qualunque ordine, cambia con la versione", () => {
    const c = { kind: "contract", version: 2, title: "Contratto", body: "A" };
    const p = { kind: "privacy", version: 1, title: "Privacy", body: "B" };
    expect(signedTextCanonical([p, c])).toBe(signedTextCanonical([c, p]));
    expect(signedTextCanonical([c, p])).not.toBe(signedTextCanonical([{ ...c, version: 3 }, p]));
  });
  it("g04 «completo» solo con tutte le voci fatte o in verifica", () => {
    expect(familyDossierComplete([{ state: "done" }, { state: "review" }])).toBe(true);
    expect(familyDossierComplete([{ state: "done" }, { state: "todo" }])).toBe(false);
    expect(familyDossierComplete([{ state: "done" }, { state: "waiting" }])).toBe(false);
    expect(familyDossierComplete([])).toBe(false);
  });
});
