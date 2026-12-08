/**
 * REG-845 — anagrafica del fascicolo: limiti, comuni dall'elenco, divisione del nome.
 */
jest.mock("@/db/prisma", () => ({ prisma: {} }));
jest.mock("@/lib/autoscuole/cached-service", () => ({
  getCachedCompanyServiceLimits: jest.fn(async () => ({})),
}));

import {
  personalDataPatchSchema,
  personalDataView,
  resolvePersonalDataPatch,
  suggestNameSplit,
  type PersonalDataRow,
} from "@/lib/autoscuole/personal-data";
import { taxCodeCheckChar } from "@/lib/autoscuole/student-checks";

const SARA = "BNCSRA10D52F205" + taxCodeCheckChar("BNCSRA10D52F205");
const ctx = { actorUserId: "u-1", now: new Date("2026-12-09T10:00:00Z") };
const resolve = (raw: unknown, extra: Partial<typeof ctx & { currentBirthDate: string }> = {}) => {
  const parsed = personalDataPatchSchema.parse(raw);
  return resolvePersonalDataPatch(parsed, { ...ctx, ...extra });
};

describe("personalDataPatchSchema", () => {
  it("applica i limiti del Ministero", () => {
    expect(personalDataPatchSchema.safeParse({ firstName: "x".repeat(36) }).success).toBe(false);
    expect(personalDataPatchSchema.safeParse({ residenceStreetType: "VIALETTO" }).success).toBe(false);
    expect(personalDataPatchSchema.safeParse({ residenceStreet: "x".repeat(35) }).success).toBe(false);
    expect(personalDataPatchSchema.safeParse({ residenceNumber: "1234567" }).success).toBe(false);
    expect(personalDataPatchSchema.safeParse({ residencePostalCode: "2010" }).success).toBe(false);
    expect(personalDataPatchSchema.safeParse({ sex: "X" }).success).toBe(false);
    expect(personalDataPatchSchema.safeParse({ birthProvince: "MI" }).success).toBe(false); // si ricava, non si scrive
  });

  it("ripulisce gli spazi e tratta il vuoto come cancellazione", () => {
    expect(personalDataPatchSchema.parse({ firstName: "  Anna   Maria " }).firstName).toBe("Anna Maria");
    expect(personalDataPatchSchema.parse({ lastName: "   " }).lastName).toBeNull();
  });
});

describe("resolvePersonalDataPatch", () => {
  it("normalizza il codice fiscale e rifiuta quelli non validi", () => {
    expect(resolve({ taxCode: SARA.toLowerCase() })).toEqual({ ok: true, update: { taxCode: SARA } });
    expect(resolve({ taxCode: SARA.slice(0, 15) + "A" === SARA ? SARA.slice(0, 15) + "B" : SARA.slice(0, 15) + "A" })).toEqual({
      ok: false,
      error: "tax_code_check_char",
    });
    expect(resolve({ taxCode: "ABC" })).toEqual({ ok: false, error: "tax_code_format" });
  });

  it("ricava la provincia dal comune di nascita alla data, e toglie lo stato estero", () => {
    const r = resolve({ birthMunicipalityCode: "h579", birthDate: "1995-04-12" });
    expect(r).toEqual({
      ok: true,
      update: {
        birthDate: new Date("1995-04-12T00:00:00.000Z"),
        birthMunicipalityCode: "H579",
        birthProvince: "CS",
        birthCountry: null,
        birthForeignPlace: null,
      },
    });
  });

  it("nato all'estero: stato dall'elenco, il comune si toglie", () => {
    const r = resolve({ birthCountry: "z100", birthForeignPlace: "Tirana" });
    expect(r).toEqual({
      ok: true,
      update: { birthForeignPlace: "Tirana", birthCountry: "Z100", birthMunicipalityCode: null, birthProvince: null },
    });
    expect(resolve({ birthCountry: "Z999" })).toEqual({ ok: false, error: "birth_country_unknown" });
    expect(resolve({ birthMunicipalityCode: "H501", birthCountry: "Z100" })).toEqual({ ok: false, error: "birth_place_conflict" });
  });

  it("residenza solo in un comune di oggi", () => {
    expect(resolve({ residenceMunicipalityCode: "H501" })).toEqual({
      ok: true,
      update: { residenceMunicipalityCode: "H501", residenceProvince: "RM" },
    });
    expect(resolve({ residenceMunicipalityCode: "H579" })).toEqual({ ok: false, error: "residence_municipality_invalid" });
    expect(resolve({ residenceMunicipalityCode: "X000" })).toEqual({ ok: false, error: "residence_municipality_invalid" });
  });

  it("la conferma scrive quando e chi", () => {
    expect(resolve({ confirm: true })).toEqual({
      ok: true,
      update: { personalDataConfirmedAt: ctx.now, personalDataConfirmedById: "u-1" },
    });
  });
});

describe("suggestNameSplit", () => {
  it("propone nome e cognome dal nome di oggi", () => {
    expect(suggestNameSplit("Sara Bianchi")).toEqual({ firstName: "Sara", lastName: "Bianchi" });
    expect(suggestNameSplit("Anna Maria De Luca")).toEqual({ firstName: "Anna Maria", lastName: "De Luca" });
    expect(suggestNameSplit("Marco Della Valle")).toEqual({ firstName: "Marco", lastName: "Della Valle" });
    expect(suggestNameSplit("Sara")).toBeNull();
    expect(suggestNameSplit("NO_NAME")).toBeNull();
  });
});

describe("personalDataView", () => {
  const empty: PersonalDataRow = {
    id: "s-1",
    name: "Sara Bianchi",
    birthDate: null,
    firstName: null,
    lastName: null,
    taxCode: null,
    sex: null,
    birthMunicipalityCode: null,
    birthProvince: null,
    birthCountry: null,
    birthForeignPlace: null,
    citizenship: null,
    residenceProvince: null,
    residenceMunicipalityCode: null,
    residenceStreetType: null,
    residenceStreet: null,
    residenceNumber: null,
    residencePostalCode: null,
    personalDataConfirmedAt: null,
    personalDataConfirmedById: null,
  };

  it("vuota: propone la divisione e dice cosa manca", () => {
    const v = personalDataView(empty, "2026-12-09");
    expect(v.suggestedSplit).toEqual({ firstName: "Sara", lastName: "Bianchi" });
    expect(v.checks.map((c) => [c.key, c.state])).toEqual([
      ["personal_data", "missing"],
      ["tax_code", "missing"],
      ["residence", "missing"],
    ]);
  });

  it("completa: tutto ok, con i nomi dei luoghi", () => {
    const v = personalDataView(
      {
        ...empty,
        firstName: "Sara",
        lastName: "Bianchi",
        taxCode: SARA,
        sex: "F",
        birthDate: new Date("2010-04-12T00:00:00Z"),
        birthMunicipalityCode: "F205",
        birthProvince: "MI",
        citizenship: "ITA",
        residenceMunicipalityCode: "F205",
        residenceProvince: "MI",
        residenceStreetType: "VIA",
        residenceStreet: "Roma",
        residenceNumber: "1",
        residencePostalCode: "20121",
      },
      "2026-12-09",
    );
    expect(v.suggestedSplit).toBeNull();
    expect(v.fields.birthMunicipality).toEqual({ code: "F205", name: "Milano", province: "MI" });
    expect(v.checks.every((c) => c.state === "ok")).toBe(true);
  });
});
