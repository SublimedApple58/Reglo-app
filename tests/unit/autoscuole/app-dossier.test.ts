import { buildAppDossier, italianDate } from "@/lib/autoscuole/student-checks/app-dossier";

const TODAY = "2026-12-08";

const base = {
  hasPhoto: false,
  hasSignature: false,
  displayName: "Sara Bianchi",
  today: TODAY,
};

describe("buildAppDossier (REG-862)", () => {
  it("maggiorenne senza dati: 7 voci, tutte da fare, contratto «Da firmare»", () => {
    const d = buildAppDossier({ ...base, dossier: { birthDate: "1990-01-01", licenseCategory: "B" } });
    expect(d.total).toBe(7);
    expect(d.done).toBe(0);
    expect(d.complete).toBe(false);
    expect(d.items.map((i) => i.key)).toEqual([
      "personal_data",
      "tax_code",
      "identity_document",
      "residence",
      "photo_signature",
      "medical_certificate",
      "contract",
    ]);
    expect(d.items.every((i) => i.state === "todo")).toBe(true);
    expect(d.items.find((i) => i.key === "contract")?.value).toBe("Da firmare");
  });

  it("minorenne: c'è la firma del genitore, ottava voce", () => {
    const d = buildAppDossier({ ...base, dossier: { birthDate: "2010-04-12", licenseCategory: "B" } });
    expect(d.total).toBe(8);
    expect(d.items.at(-1)).toMatchObject({ key: "guardian", state: "todo", title: "Firma del genitore" });
  });

  it("compie 18 anni a metà (REG-860): dal compleanno la voce del genitore sparisce, anche se il link è partito", () => {
    const invited = { birthDate: "2008-12-08", licenseCategory: "B", guardian: { status: "invited" as const } };
    const theDayBefore = buildAppDossier({ ...base, today: "2026-12-07", dossier: invited });
    expect(theDayBefore.items.some((i) => i.key === "guardian")).toBe(true);
    expect(theDayBefore.total).toBe(8);
    const birthday = buildAppDossier({ ...base, today: "2026-12-08", dossier: invited });
    expect(birthday.items.some((i) => i.key === "guardian")).toBe(false);
    expect(birthday.total).toBe(7);
  });

  it("genitore invitato: «In attesa» con il nome", () => {
    const d = buildAppDossier({
      ...base,
      guardianName: "Marco",
      dossier: { birthDate: "2010-04-12", guardian: { status: "invited" } },
    });
    expect(d.items.find((i) => i.key === "guardian")).toMatchObject({
      state: "waiting",
      value: "In attesa",
      detail: "In attesa della firma di Marco",
    });
  });

  it("foto e firma: fatte solo se ci sono tutte e due, ogni campo col suo link", () => {
    const half = buildAppDossier({ ...base, hasPhoto: true, dossier: { birthDate: "1990-01-01" } });
    const item = half.items.find((i) => i.key === "photo_signature")!;
    expect(item.state).toBe("todo");
    expect(item.issues.map((i) => i.field)).toEqual(["signature"]);
    const full = buildAppDossier({ ...base, hasPhoto: true, hasSignature: true, dossier: { birthDate: "1990-01-01" } });
    expect(full.items.find((i) => i.key === "photo_signature")?.state).toBe("done");
  });

  it("dati completi: righe di dettaglio come nell'anteprima", () => {
    const d = buildAppDossier({
      ...base,
      hasPhoto: true,
      hasSignature: true,
      contractSigned: true,
      identityDocumentLabel: "Carta d'identità",
      residenceLabel: "Via Giuseppe Verdi 14, Milano",
      dossier: {
        firstName: "Sara",
        lastName: "Bianchi",
        sex: "F",
        birthDate: "1990-04-12",
        birthMunicipalityCode: "F205",
        citizenship: "ITA",
        taxCode: "BNCSRA90D52F205X",
        residenceMunicipalityCode: "F205",
        residenceStreet: "Giuseppe Verdi",
        residenceNumber: "14",
        residencePostalCode: "20121",
        identityDocument: { number: "CA12345AB", expiresAt: "2031-04-12" },
        medical: { protocol: "P1", visitAt: "2026-12-01", doctorType: "monocratic", expiresAt: "2027-03-01" },
        licenseCategory: "B",
      },
    });
    const byKey = Object.fromEntries(d.items.map((i) => [i.key, i]));
    expect(byKey.personal_data.detail).toBe("Sara Bianchi · 12 aprile 1990");
    expect(byKey.identity_document).toMatchObject({ state: "done", detail: "Carta d'identità · scade nel 2031" });
    expect(byKey.residence.detail).toBe("Via Giuseppe Verdi 14, Milano");
    expect(byKey.medical_certificate).toMatchObject({ state: "done", detail: "Vale fino al 1 marzo 2027" });
  });

  it("date in italiano", () => {
    expect(italianDate("2010-04-12")).toBe("12 aprile 2010");
  });
});
