/**
 * REG-850 — lettura dei documenti senza AI: MRZ, codice fiscale, patente.
 */
jest.mock("@/db/prisma", () => ({ prisma: {} }));
jest.mock("@/lib/autoscuole/cached-service", () => ({
  getCachedCompanyServiceLimits: jest.fn(async () => ({})),
}));

import {
  findMrz,
  findTaxCodes,
  mrzCheckDigit,
  namesMatchingTaxCode,
  readDocument,
  readDrivingLicenseFields,
  romeToday,
  taxCodeBirthDate,
  titleCaseName,
} from "@/lib/autoscuole/document-reading";
import { parseTaxCode, taxCodeCheckChar } from "@/lib/autoscuole/student-checks";

const TODAY = "2026-12-08";

/** Codice fiscale valido dai primi 15 caratteri. */
const cf = (first15: string) => first15 + taxCodeCheckChar(first15);
/** Sara Bianchi, nata il 12/04/2010 a Milano (F205). */
const SARA = cf("BNCSRA10D52F205");

const cd = mrzCheckDigit;

/** TD1 (carta d'identità elettronica) con le cifre di controllo giuste. */
function td1(o: {
  code?: string;
  number: string;
  birth: string;
  sex: "M" | "F";
  expiry: string;
  nationality?: string;
  names: string;
}) {
  const number = o.number.padEnd(9, "<");
  const l1 = `${(o.code ?? "CI").padEnd(2, "<")}ITA${number}${cd(number)}`.padEnd(30, "<");
  const nat = o.nationality ?? "ITA";
  const l2head = `${o.birth}${cd(o.birth)}${o.sex}${o.expiry}${cd(o.expiry)}${nat}`;
  const optional2 = "<".repeat(11);
  const compositeValue = l1.slice(5, 30) + l2head.slice(0, 7) + l2head.slice(8, 15) + optional2;
  const l2 = `${l2head}${optional2}${cd(compositeValue)}`;
  const l3 = o.names.padEnd(30, "<");
  return [l1, l2, l3];
}

describe("mrzCheckDigit", () => {
  it("dà le cifre dell'esempio ICAO 9303", () => {
    expect(cd("L898902C3")).toBe("6");
    expect(cd("740812")).toBe("2");
    expect(cd("120415")).toBe("9");
  });
});

describe("findMrz", () => {
  it("legge il passaporto d'esempio ICAO (TD3)", () => {
    const r = findMrz(
      [
        "PASSPORT",
        "P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<",
        "L898902C36UTO7408122F1204159ZE184226B<<<<<10",
      ],
      TODAY,
    )!;
    expect(r.format).toBe("TD3");
    expect(r.documentNumber).toEqual({ value: "L898902C3", checked: true });
    expect(r.birthDate).toEqual({ value: "1974-08-12", checked: true });
    expect(r.expiresAt).toEqual({ value: "2012-04-15", checked: true });
    expect(r.sex).toBe("F");
    expect(r.lastName).toBe("ERIKSSON");
    expect(r.firstName).toBe("ANNA MARIA");
    expect(r.compositeChecked).toBe(true);
  });

  it("legge la carta d'identità d'esempio ICAO (TD1)", () => {
    const r = findMrz(
      ["I<UTOD231458907<<<<<<<<<<<<<<<", "7408122F1204159UTO<<<<<<<<<<<6", "ERIKSSON<<ANNA<MARIA<<<<<<<<<<"],
      TODAY,
    )!;
    expect(r.format).toBe("TD1");
    expect(r.documentNumber?.value).toBe("D23145890");
    expect(r.compositeChecked).toBe(true);
    expect(r.nationality).toBe("UTO");
  });

  it("corregge gli errori tipici dell'OCR grazie alle cifre di controllo", () => {
    const [l1, l2, l3] = td1({ number: "CA12345BB", birth: "100412", sex: "F", expiry: "310412", names: "BIANCHI<<SARA" });
    const noisy = [
      l1.replace("12345", "I2345").replace(/</g, "«"), // 1 → I, «
      l2.replace("100412", "1OO412"), // 0 → O
      `${l3.slice(0, 13)}KKKKKKKKKKKKKKKKK`, // < → K in coda
      "REPUBBLICA ITALIANA",
    ];
    const r = findMrz(noisy, TODAY)!;
    expect(r.documentNumber).toEqual({ value: "CA12345BB", checked: true });
    expect(r.birthDate).toEqual({ value: "2010-04-12", checked: true });
    expect(r.compositeChecked).toBe(true);
    expect(r.firstName).toBe("SARA");
  });

  it("segna i campi che non tornano invece di inventarli", () => {
    const [l1, l2, l3] = td1({ number: "CA12345BB", birth: "100412", sex: "F", expiry: "310412", names: "BIANCHI<<SARA" });
    const r = findMrz([l1, l2.replace("310412", "310413"), l3], TODAY)!;
    expect(r.expiresAt).toEqual({ value: "2031-04-13", checked: false });
    expect(r.compositeChecked).toBe(false);
  });

  it("null se non c'è una MRZ", () => {
    expect(findMrz(["CARTA D'IDENTITÀ", "BIANCHI SARA"], TODAY)).toBeNull();
  });
});

describe("findTaxCodes", () => {
  it("legge il Code 39 della tessera, anche con gli asterischi", () => {
    expect(findTaxCodes({ barcodes: [`*${SARA}*`] })[0]).toMatchObject({ source: "barcode", parts: { code: SARA } });
  });

  it("trova il codice nel testo correggendo lettere e cifre per posizione", () => {
    const noisy = SARA.replace("10", "1O").replace("205", "2O5");
    const [found] = findTaxCodes({ lines: ["Codice fiscale", noisy.slice(0, 8) + " " + noisy.slice(8)] });
    expect(found.parts.code).toBe(SARA);
    expect(found.source).toBe("text");
  });

  it("scarta i codici col carattere di controllo sbagliato", () => {
    const wrong = SARA.slice(0, 15) + (SARA[15] === "A" ? "B" : "A");
    expect(findTaxCodes({ barcodes: [wrong] })).toEqual([]);
  });
});

describe("nomi e date", () => {
  const parts = (parseTaxCode(SARA) as { ok: true; parts: Parameters<typeof namesMatchingTaxCode>[1] }).parts;

  it("prende nome e cognome stampati che tornano col codice fiscale", () => {
    const lines = ["TESSERA SANITARIA", "Cognome", "BIANCHI", "Nome", "SARA", "Luogo di nascita", "MILANO"];
    expect(namesMatchingTaxCode(lines, parts)).toEqual({ lastName: "Bianchi", firstName: "Sara" });
  });

  it("mette le maiuscole giuste", () => {
    expect(titleCaseName("D'ANGELO")).toBe("D'Angelo");
    expect(titleCaseName("de luca")).toBe("De Luca");
    expect(titleCaseName("ANNA-MARIA")).toBe("Anna-Maria");
  });

  it("sceglie il secolo dell'anno del codice fiscale", () => {
    expect(taxCodeBirthDate(parts, TODAY)).toBe("2010-04-12");
    const old = (parseTaxCode(cf("RSSMRA20A01H501")) as { ok: true; parts: typeof parts }).parts;
    expect(taxCodeBirthDate(old, TODAY)).toBe("1920-01-01"); // 2020 darebbe 6 anni
    expect(taxCodeBirthDate(parts, TODAY, ["1910-04-12"])).toBe("1910-04-12"); // il dato noto vince
  });

  it("oggi nel fuso di Roma", () => {
    expect(romeToday(new Date("2026-12-31T23:30:00Z"))).toBe("2027-01-01");
  });
});

describe("readDrivingLicenseFields", () => {
  it("legge i campi numerati della patente UE", () => {
    const r = readDrivingLicenseFields(
      ["PATENTE DI GUIDA", "1. BIANCHI", "2. SARA", "3. 12/04/10 MILANO (MI)", "4a. 15/05/2018", "4b.", "15/05/2038", "4c. MIT-UCO", "5. U1AB12345C"],
      TODAY,
    );
    expect(r).toEqual({
      lastName: "Bianchi",
      firstName: "Sara",
      birthDate: "2010-04-12",
      issuedAt: "2018-05-15",
      expiresAt: "2038-05-15",
      issuer: "MIT-UCO",
      number: "U1AB12345C",
    });
  });
});

describe("readDocument", () => {
  it("tessera sanitaria: dal codice a barre sesso, nascita e comune; nomi dal fronte", () => {
    const r = readDocument({
      kind: "health_card",
      barcodes: [SARA],
      lines: ["Cognome", "BIANCHI", "Nome", "SARA"],
      today: TODAY,
    });
    expect(r.fields.taxCode).toEqual({ value: SARA, confidence: "high", source: "barcode" });
    expect(r.fields.lastName).toEqual({ value: "Bianchi", confidence: "high", source: "text" });
    expect(r.fields.firstName?.value).toBe("Sara");
    expect(r.fields.sex).toEqual({ value: "F", confidence: "high", source: "tax_code" });
    expect(r.fields.birthDate?.value).toBe("2010-04-12");
    expect(r.fields.birthPlace?.value).toMatchObject({ kind: "municipality", code: "F205", name: "Milano", province: "MI" });
    expect(r.findings).toEqual([]);
    expect(r.mrz).toBeNull();
  });

  it("tessera senza codice a barre leggibile: avviso, niente inventato", () => {
    const r = readDocument({ kind: "health_card", lines: ["TESSERA SANITARIA"], today: TODAY });
    expect(r.fields).toEqual({});
    expect(r.findings.map((f) => f.code)).toEqual(["tax_code_not_read"]);
    expect(r.findings[0].message).toMatch(/scrivilo a mano/);
  });

  it("nato all'estero: lo stato dall'elenco", () => {
    const albania = cf("BNCSRA10D52Z100");
    const r = readDocument({ kind: "health_card", barcodes: [albania], today: TODAY });
    expect(r.fields.birthPlace?.value).toEqual({ kind: "country", code: "Z100", name: "Albania" });
  });

  it("carta d'identità elettronica che torna col codice fiscale già confermato", () => {
    const lines = td1({ number: "CA12345BB", birth: "100412", sex: "F", expiry: "310412", names: "BIANCHI<<SARA" });
    const r = readDocument({ kind: "identity_card", lines, known: { taxCode: SARA }, today: TODAY });
    expect(r.mrz).toEqual({ documentKind: "identity_card", fullyChecked: true });
    expect(r.fields.documentNumber).toEqual({ value: "CA12345BB", confidence: "high", source: "mrz" });
    expect(r.fields.expiresAt?.value).toBe("2031-04-12");
    expect(r.fields.birthDate).toEqual({ value: "2010-04-12", confidence: "high", source: "mrz" });
    expect(r.fields.lastName).toEqual({ value: "Bianchi", confidence: "medium", source: "mrz" });
    expect(r.fields.citizenship?.value).toBe("ITA");
    expect(r.fields.birthPlace?.value).toMatchObject({ code: "F205" });
    expect(r.fields.taxCode).toBeUndefined(); // non letto da questo documento
    expect(r.findings).toEqual([]);
  });

  it("MRZ diversa dal codice fiscale: da guardare, e il dato scende a low", () => {
    const lines = td1({ number: "CA12345BB", birth: "100413", sex: "F", expiry: "310412", names: "ROSSI<<SARA" });
    const r = readDocument({ kind: "identity_card", lines, known: { taxCode: SARA }, today: TODAY });
    const codes = r.findings.map((f) => f.code);
    expect(codes).toEqual(expect.arrayContaining(["tax_code_surname_mismatch", "tax_code_birth_date_mismatch"]));
    expect(r.findings.find((f) => f.code === "tax_code_surname_mismatch")?.severity).toBe("review");
    expect(r.fields.lastName?.confidence).toBe("low");
    expect(r.fields.birthDate?.confidence).toBe("low");
  });

  it("documento scaduto e tipo diverso da quello scelto", () => {
    const lines = td1({ number: "CA12345BB", birth: "100412", sex: "F", expiry: "250101", names: "BIANCHI<<SARA" });
    const r = readDocument({ kind: "passport", lines, today: TODAY });
    const codes = r.findings.map((f) => f.code);
    expect(codes).toContain("identity_document_expired");
    expect(codes).toContain("document_kind_mismatch");
  });

  it("permesso di soggiorno elettronico (codice IR)", () => {
    const lines = td1({ code: "IR", number: "XA1234567", birth: "050101", sex: "M", expiry: "290101", nationality: "ALB", names: "HOXHA<<ARBEN" });
    const r = readDocument({ kind: "residence_permit", lines, today: TODAY });
    expect(r.mrz?.documentKind).toBe("residence_permit");
    expect(r.fields.citizenship?.value).toBe("ALB");
    expect(r.findings).toEqual([]);
  });

  it("documento con MRZ illeggibile: avviso", () => {
    const r = readDocument({ kind: "identity_card", lines: ["CARTA DI IDENTITÀ"], today: TODAY });
    expect(r.findings.map((f) => f.code)).toEqual(["mrz_not_found"]);
  });

  it("patente: campi da confermare, nomi alti se tornano col codice", () => {
    const r = readDocument({
      kind: "driving_license",
      lines: ["1. BIANCHI", "2. SARA", "4b. 15/05/2038", "5. U1AB12345C"],
      known: { taxCode: SARA },
      today: TODAY,
    });
    expect(r.fields.lastName?.confidence).toBe("high");
    expect(r.fields.expiresAt).toEqual({ value: "2038-05-15", confidence: "low", source: "text" });
    expect(r.fields.documentNumber?.confidence).toBe("low");
  });

  it("codice letto diverso da quello già inserito: da guardare", () => {
    const other = cf("RSSMRA80A01H501");
    const r = readDocument({ kind: "health_card", barcodes: [other], known: { taxCode: SARA }, today: TODAY });
    expect(r.findings.map((f) => f.code)).toContain("tax_code_differs_from_known");
  });
});
