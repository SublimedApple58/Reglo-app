import { buildExamRequest, type ExamRequestInput } from "@/lib/portale/exam-request/build";

const base = (): ExamRequestInput => ({
  today: "2026-12-22",
  student: {
    firstName: "Giulia",
    lastName: "Rossi",
    taxCode: "RSSGLI05A41L219X",
    sex: "F",
    birthDate: "2005-01-01",
    birthPlace: { kind: "italy", municipality: "Torino", province: "TO" },
    residence: { province: "TO", municipality: "Torino", streetType: "VIA", street: "Roma", number: "12", postalCode: "10121" },
    hasPhoto: true,
    hasSignature: true,
  },
  practice: {
    caseId: "c1",
    category: "B",
    transmission: "manual",
    enrolledAt: "2026-12-01",
    medicalProtocol: "AB123456",
    medicalVisitAt: "2026-12-10",
    medicalExpiresAt: "2027-03-10",
    medicalRestrictionCodes: [],
    marcaOperativa: null,
    ministryStatus: null,
  },
  previousLicenses: [],
  identity: { label: "Carta d'identità", number: "CA00000AA", expiresAt: "2030-01-01" },
  codes: { officeCode: "TO", operatorCode: "A123", ciaProvince: "TO", ciaCode: "X123", paymentMode: "decurtazione" },
  portale: { consent: true, configured: true, hasPin: false },
});

describe("richiesta d'esame dal fascicolo", () => {
  it("con il certificato online e tutto a posto è pronta, ma l'invio resta spento senza PIN", () => {
    const r = buildExamRequest(base());
    expect(r.variant).toBe("medical_online");
    expect(r.service).toBe("inserimentoRichiestaEsameCertificatoMedicoDecurtazione");
    expect(r.issues).toEqual([]);
    expect(r.ready).toBe(true);
    expect(r.filled).toBe(r.total);
    expect(r.send).toEqual({ enabled: false, reason: "Si attiva con il PIN del Portale." });
  });

  it("senza codici dell'autoscuola: righe per il titolare, in testa", () => {
    const input = base();
    input.codes = { officeCode: null, operatorCode: null, ciaProvince: null, ciaCode: null, paymentMode: "pagopa" };
    const r = buildExamRequest(input);
    expect(r.ready).toBe(false);
    expect(r.service).toBe("inserimentoRichiestaEsameCertificatoMedicoPagoPA");
    expect(r.issues.slice(0, 3).map((i) => [i.text, i.owner, i.fix])).toEqual([
      ["Manca l'ufficio operativo dell'autoscuola", "owner", "settings"],
      ["Manca il codice operatore dell'autoscuola", "owner", "settings"],
      ["Manca il codice CIA dell'autoscuola", "owner", "settings"],
    ]);
  });

  it("senza protocollo passa alla strada completa e chiede ciò che non raccogliamo", () => {
    const input = base();
    input.practice.medicalProtocol = null;
    const r = buildExamRequest(input);
    expect(r.variant).toBe("full");
    expect(r.service).toBe("inserimentoRichiestaEsameDecurtazione");
    const texts = r.issues.filter((i) => i.blocking).map((i) => i.text);
    expect(texts).toContain("Manca il codice del medico o dell'ente sanitario");
    expect(texts).toContain("Manca la validità della patente indicata dal medico");
  });

  it("rispetta le lunghezze dei WSDL e i formati", () => {
    const input = base();
    input.student.residence.street = "Corso Vittorio Emanuele Secondo di Savoia";
    input.student.residence.postalCode = "1012";
    const r = buildExamRequest(input);
    const res = r.groups.find((g) => g.key === "residence")!;
    expect(res.fields.find((f) => f.key === "residenceStreet")).toMatchObject({ state: "invalid" });
    expect(res.fields.find((f) => f.key === "residencePostalCode")).toMatchObject({ state: "invalid", note: "Il CAP ha 5 cifre." });
    // la residenza è una riga sola nel controllo
    expect(r.issues.filter((i) => i.key.startsWith("residence"))).toHaveLength(1);
  });

  it("certificato scaduto e documento scaduto bloccano", () => {
    const input = base();
    input.practice.medicalExpiresAt = "2026-12-01";
    input.identity = { label: "Passaporto", number: "YA1", expiresAt: "2026-11-30" };
    const r = buildExamRequest(input);
    expect(r.ready).toBe(false);
    expect(r.issues.map((i) => i.key)).toEqual(expect.arrayContaining(["medicalVisitAt", "identity"]));
  });

  it("cambio automatico = annotazione 78; maiuscole come sul Portale", () => {
    const input = base();
    input.practice.transmission = "automatic";
    const r = buildExamRequest(input);
    const lic = r.groups.find((g) => g.key === "license")!;
    expect(lic.fields.find((f) => f.key === "annotations")?.value).toBe("78 · cambio automatico");
    expect(r.groups.find((g) => g.key === "applicant")!.fields[0].value).toBe("ROSSI");
  });

  it("già inviata: mostra la marca operativa", () => {
    const input = base();
    input.practice.marcaOperativa = "EATO123456";
    input.practice.ministryStatus = "ATTIVO";
    const r = buildExamRequest(input);
    expect(r.sent?.label).toBe("Inviata · marca operativa EATO123456 · Attiva");
    expect(r.send.reason).toBe("Già inviata al Portale.");
  });
});
