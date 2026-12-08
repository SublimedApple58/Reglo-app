/**
 * REG-852 — libreria comune dei controlli sui dati dell'allievo.
 */
jest.mock("@/db/prisma", () => ({ prisma: {} }));
jest.mock("@/lib/autoscuole/cached-service", () => ({
  getCachedCompanyServiceLimits: jest.fn(async () => ({})),
}));

import {
  addMonths,
  ageOn,
  checkBirthPlace,
  checkMinimumAge,
  compareTaxCode,
  decodeOmocode,
  evaluateDossier,
  nameCode,
  needsResidencePermit,
  parseTaxCode,
  surnameCode,
  taxCodeCheckChar,
  type StudentDossier,
} from "@/lib/autoscuole/student-checks";
import { applyCaseReadiness } from "@/lib/autoscuole/student-checks/readiness";

/** Codice valido con l'ultimo carattere ricalcolato. */
const withCheck = (first15: string) => first15 + taxCodeCheckChar(first15);

describe("codice fiscale", () => {
  it("riconosce un codice valido e ne legge le parti", () => {
    const r = parseTaxCode(" rssmra85t10a562s ");
    expect(r).toEqual({
      ok: true,
      parts: expect.objectContaining({
        canonical: "RSSMRA85T10A562S",
        isOmocode: false,
        year2: "85",
        month: 12,
        day: 10,
        sex: "M",
        placeCode: "A562",
      }),
    });
  });

  it("forma sbagliata e carattere di controllo sbagliato sono errori diversi", () => {
    expect(parseTaxCode("RSSMRA85T10A562")).toEqual({ ok: false, error: "tax_code_format" });
    expect(parseTaxCode("RSSMRA85T10A562X")).toEqual({ ok: false, error: "tax_code_check_char" });
    expect(parseTaxCode(withCheck("RSSMRA85T72A562"))).toEqual({ ok: false, error: "tax_code_format" });
  });

  it("donne: giorno + 40", () => {
    const r = parseTaxCode(withCheck("BNCLRA80A41H501"));
    expect(r.ok && r.parts).toMatchObject({ sex: "F", day: 1, month: 1 });
  });

  it("omocodia: lettere al posto delle cifre, poi risolte", () => {
    const omo = withCheck("RSSMRA85T10A56N"); // 2 → N
    const r = parseTaxCode(omo);
    expect(r.ok && r.parts.isOmocode).toBe(true);
    expect(r.ok && r.parts.canonical.slice(0, 15)).toBe("RSSMRA85T10A562");
    expect(decodeOmocode("RSSMRAURT10A562S")).toBe("RSSMRA85T10A562S");
  });

  it("codici di cognome e nome (consonanti, vocali, X; nome con 4+ consonanti)", () => {
    expect(surnameCode("Rossi")).toBe("RSS");
    expect(surnameCode("Fo")).toBe("FOX");
    expect(surnameCode("D'Angelo")).toBe("DNG");
    expect(surnameCode("Müller")).toBe("MLL");
    expect(nameCode("Mario")).toBe("MRA");
    expect(nameCode("Gianfranco")).toBe("GFR");
    expect(nameCode("Luca")).toBe("LCU");
  });

  it("confronto con i dati", () => {
    const r = parseTaxCode("RSSMRA85T10A562S");
    if (!r.ok) throw new Error();
    expect(
      compareTaxCode(r.parts, { firstName: "Mario", lastName: "Rossi", birthDate: "1985-12-10", sex: "M" }),
    ).toEqual([]);
    expect(
      compareTaxCode(r.parts, { firstName: "Giulia", lastName: "Bianchi", birthDate: "1985-12-11", sex: "F" }),
    ).toEqual([
      "tax_code_surname_mismatch",
      "tax_code_name_mismatch",
      "tax_code_birth_date_mismatch",
      "tax_code_sex_mismatch",
    ]);
  });
});

describe("luogo di nascita (elenco REG-879)", () => {
  it("comune valido alla data e uguale al codice fiscale: nessun rilievo", () => {
    expect(checkBirthPlace({ birthMunicipalityCode: "A562", birthDate: "1985-12-10", taxCodePlace: "A562" })).toEqual([]);
  });

  it("codice fiscale con un altro luogo: da guardare", () => {
    expect(checkBirthPlace({ birthMunicipalityCode: "A562", birthDate: "1985-12-10", taxCodePlace: "H501" })).toEqual([
      expect.objectContaining({ code: "tax_code_place_mismatch", severity: "review" }),
    ]);
  });

  it("Rossano nel 1995 è valido; codice inesistente è un errore", () => {
    expect(checkBirthPlace({ birthMunicipalityCode: "H579", birthDate: "1995-05-05" })).toEqual([]);
    expect(checkBirthPlace({ birthMunicipalityCode: "Q999", birthDate: "1995-05-05" })).toEqual([
      expect.objectContaining({ code: "birth_place_unknown", severity: "error" }),
    ]);
  });

  it("comune cessato senza «oggi» (Castegnero, 2026): AVVISO, non errore", () => {
    expect(checkBirthPlace({ birthMunicipalityCode: "C056", birthDate: "2000-01-01" })).toEqual([
      expect.objectContaining({ code: "birth_place_ceased_without_successor", severity: "notice" }),
    ]);
  });

  it("stato estero che non esiste più (Jugoslavia Z118): AVVISO, non errore", () => {
    expect(checkBirthPlace({ birthCountry: "Z118", birthDate: "1980-01-01", taxCodePlace: "Z118" })).toEqual([
      expect.objectContaining({ code: "birth_country_not_in_list", severity: "notice" }),
    ]);
    // stato scelto di oggi (Serbia), codice fiscale con lo stato di allora
    expect(checkBirthPlace({ birthCountry: "Z158", birthDate: "1980-01-01", taxCodePlace: "Z118" })).toEqual([
      expect.objectContaining({ code: "tax_code_place_historic_country", severity: "notice" }),
    ]);
  });
});

describe("età per categoria (art. 115, solo avviso)", () => {
  it("età compiuta", () => {
    expect(ageOn("2008-12-09", "2026-12-08")).toBe(17);
    expect(ageOn("2008-12-08", "2026-12-08")).toBe(18);
  });

  it("sotto il minimo è un avviso con l'eccezione di legge; qualificazioni senza età", () => {
    expect(checkMinimumAge({ licenseCategory: "B", birthDate: "2009-06-01", today: "2026-12-08" })).toEqual([
      expect.objectContaining({ code: "age_below_category_minimum", severity: "notice", params: expect.objectContaining({ minAge: 18, age: 17 }) }),
    ]);
    expect(checkMinimumAge({ licenseCategory: "C", birthDate: "2006-01-01", today: "2026-12-08" })[0].params).toMatchObject({
      minAge: 21,
      exception: "18 anni con la CQC",
    });
    expect(checkMinimumAge({ licenseCategory: "AM", birthDate: "2012-01-01", today: "2026-12-08" })).toEqual([]);
    expect(checkMinimumAge({ licenseCategory: "CQC", birthDate: "2012-01-01", today: "2026-12-08" })).toEqual([]);
  });
});

describe("evaluateDossier", () => {
  const TODAY = "2026-12-08";
  const okPhoto = { bytes: 20_000, width: 260, height: 315, dpi: 200 };
  const okSignature = { bytes: 5_000, width: 236, height: 47, dpi: 200 };
  const full: StudentDossier = {
    firstName: "Mario",
    lastName: "Rossi",
    taxCode: "RSSMRA85T10A562S",
    sex: "M",
    birthDate: "1985-12-10",
    birthMunicipalityCode: "A562",
    citizenship: "ITA",
    residenceProvince: "RM",
    residenceMunicipalityCode: "H501",
    residenceStreetType: "VIA",
    residenceStreet: "Roma",
    residenceNumber: "1",
    residencePostalCode: "00100",
    identityDocument: { number: "CA00000AA", expiresAt: "2030-01-01" },
    medical: { protocol: "P1", visitAt: "2026-11-01", doctorType: "monocratic", expiresAt: "2036-11-01" },
    photo: okPhoto,
    signature: okSignature,
    licenseCategory: "B",
  };

  it("fascicolo completo: pronto, tutte le voci ok, niente genitore né permesso", () => {
    const e = evaluateDossier(full, { today: TODAY });
    expect(e.ready).toBe(true);
    expect(e.issues).toEqual([]);
    expect(e.items.map((i) => i.key)).toEqual([
      "personal_data", "tax_code", "residence", "identity_document",
      "medical_certificate", "photo", "signature", "license_path",
    ]);
    expect([e.done, e.total]).toEqual([8, 8]);
  });

  it("documento scaduto e visita oltre i 3 mesi: errori; con la commissione valgono 6 mesi", () => {
    const e = evaluateDossier(
      { ...full, identityDocument: { number: "X", expiresAt: "2026-12-07" }, medical: { ...full.medical, visitAt: "2026-08-01" } },
      { today: TODAY },
    );
    expect(e.ready).toBe(false);
    expect(e.issues.map((i) => i.code)).toEqual(["identity_document_expired", "medical_visit_too_old"]);
    const cml = evaluateDossier(
      { ...full, medical: { ...full.medical, visitAt: "2026-08-01", doctorType: "commission" } },
      { today: TODAY },
    );
    expect(cml.ready).toBe(true);
  });

  it("nome diverso dal codice fiscale: 🟡 che la segreteria può confermare", () => {
    const d = { ...full, firstName: "Marco" };
    const e = evaluateDossier(d, { today: TODAY });
    expect(e.ready).toBe(false);
    expect(e.items.find((i) => i.key === "tax_code")?.state).toBe("review");
    expect(e.issues[0]).toMatchObject({ code: "tax_code_name_mismatch", actor: "school", field: "taxCode" });
    expect(evaluateDossier(d, { today: TODAY, confirmedCodes: ["tax_code_name_mismatch"] }).ready).toBe(true);
  });

  it("minorenne: serve il genitore; gli avvisi d'età non fermano il fascicolo", () => {
    const minor: StudentDossier = {
      ...full,
      firstName: "Luca",
      lastName: "Bianchi",
      birthDate: "2009-03-01",
      taxCode: withCheck("BNCLCU09C01H501"),
      birthMunicipalityCode: "H501",
    };
    const noGuardian = evaluateDossier(minor, { today: TODAY });
    expect(noGuardian.ready).toBe(false);
    expect(noGuardian.issues.map((i) => [i.code, i.actor])).toEqual([
      ["guardian_missing", "student"],
      ["age_below_category_minimum", "school"],
    ]);
    const pending = evaluateDossier({ ...minor, guardian: { status: "invited" } }, { today: TODAY });
    expect(pending.issues[0]).toMatchObject({ code: "guardian_pending", actor: "guardian" });
    const done = evaluateDossier({ ...minor, guardian: { status: "completed" } }, { today: TODAY });
    expect(done.ready).toBe(true);
    expect(done.issues.map((i) => i.severity)).toEqual(["notice"]);
  });

  it("extra-UE: serve il permesso di soggiorno", () => {
    expect(needsResidencePermit("ITA")).toBe(false);
    expect(needsResidencePermit("Z404")).toBe(true);
    const e = evaluateDossier({ ...full, citizenship: "ALB" }, { today: TODAY });
    expect(e.items.find((i) => i.key === "residence_permit")?.state).toBe("missing");
    expect(e.total).toBe(9);
  });

  it("foto e firma fuori dalle misure del Portale; dati mancanti", () => {
    const e = evaluateDossier(
      { ...full, photo: { ...okPhoto, bytes: 40_000 }, signature: null, residenceStreet: "x".repeat(35) },
      { today: TODAY },
    );
    expect(e.issues.map((i) => i.code)).toEqual(["residence_too_long", "photo_not_compliant", "signature_missing"]);
    expect(evaluateDossier({}, { today: TODAY }).done).toBe(0);
  });

  it("addMonths tiene il giorno nel mese", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2026-11-15", 3)).toBe("2027-02-15");
  });
});

describe("applyCaseReadiness", () => {
  const makeDb = (status: string, readyAt: Date | null = null) => {
    const autoscuolaCase = {
      findFirst: jest.fn(async () => ({ status, readyAt })),
      update: jest.fn(async () => ({})),
    };
    return { db: { autoscuolaCase } as never, autoscuolaCase };
  };
  const on = { isGestionaleEnabled: async () => true };
  const now = new Date("2026-12-08T10:00:00Z");
  const ids = { caseId: "k1", companyId: "c1" };

  it("modulo spento: non scrive niente", async () => {
    const { db, autoscuolaCase } = makeDb("incomplete");
    await expect(applyCaseReadiness(db, ids, { ready: true, issues: [] })).resolves.toEqual({ written: false });
    expect(autoscuolaCase.findFirst).not.toHaveBeenCalled();
  });

  it("incomplete → ready con readyAt; ready → incomplete azzera readyAt", async () => {
    const a = makeDb("incomplete");
    await applyCaseReadiness(a.db, ids, { ready: true, issues: [] }, { ...on, now });
    expect(a.autoscuolaCase.update).toHaveBeenCalledWith({
      where: { id: "k1" },
      data: { status: "ready", readinessIssues: [], readyAt: now },
    });
    const b = makeDb("ready", new Date("2026-12-01"));
    await applyCaseReadiness(b.db, ids, { ready: false, issues: [] }, { ...on, now });
    expect(b.autoscuolaCase.update).toHaveBeenCalledWith({
      where: { id: "k1" },
      data: { status: "incomplete", readinessIssues: [], readyAt: null },
    });
  });

  it("già pronta: tiene la prima readyAt; stato di F3: solo readinessIssues", async () => {
    const first = new Date("2026-12-01");
    const a = makeDb("ready", first);
    await applyCaseReadiness(a.db, ids, { ready: true, issues: [] }, { ...on, now });
    expect(a.autoscuolaCase.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ readyAt: first }) }),
    );
    const b = makeDb("sent");
    await applyCaseReadiness(b.db, ids, { ready: false, issues: [] }, { ...on, now });
    expect(b.autoscuolaCase.update).toHaveBeenCalledWith({ where: { id: "k1" }, data: { readinessIssues: [] } });
  });
});
