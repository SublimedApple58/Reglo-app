/**
 * REG-851 — certificato medico senza AI: scadenza 3/6 mesi, codici al posto della diagnosi.
 */
jest.mock("@/db/prisma", () => ({ prisma: {} }));
jest.mock("@/lib/autoscuole/cached-service", () => ({
  getCachedCompanyServiceLimits: jest.fn(async () => ({})),
}));

import {
  medicalCertificatePatchSchema,
  medicalCertificateView,
  medicalExpiry,
  resolveMedicalPatch,
  type MedicalFields,
} from "@/lib/autoscuole/medical-certificate";

const TODAY = "2026-12-09";
const empty: MedicalFields = {
  medicalProtocol: null,
  medicalVisitAt: null,
  medicalDoctorType: null,
  medicalExpiresAt: null,
  medicalRestrictions: null,
};

describe("schema", () => {
  it("protocollo ripulito; niente testo libero sulle prescrizioni", () => {
    expect(medicalCertificatePatchSchema.parse({ protocol: " ab 123/45 " }).protocol).toBe("AB123/45");
    expect(medicalCertificatePatchSchema.safeParse({ protocol: "x" }).success).toBe(false);
    expect(medicalCertificatePatchSchema.safeParse({ restrictionCodes: ["01.01", "78"] }).success).toBe(true);
    expect(medicalCertificatePatchSchema.safeParse({ restrictionCodes: ["miopia"] }).success).toBe(false);
    expect(medicalCertificatePatchSchema.safeParse({ diagnosis: "x" }).success).toBe(false);
  });
});

describe("scadenza", () => {
  it("3 mesi dal medico monocratico, 6 dalla commissione", () => {
    expect(medicalExpiry("2026-11-30", "monocratic")).toBe("2027-02-28");
    expect(medicalExpiry("2026-11-30", "commission")).toBe("2027-05-30");
  });

  it("si ricalcola da data e tipo, mai scritta a mano", () => {
    const r = resolveMedicalPatch({ protocol: "AB12345", visitAt: "2026-12-01", doctorType: "monocratic" }, empty, TODAY);
    expect(r).toEqual({
      ok: true,
      update: {
        medicalProtocol: "AB12345",
        medicalVisitAt: new Date("2026-12-01T00:00:00Z"),
        medicalDoctorType: "monocratic",
        medicalExpiresAt: new Date("2027-03-01T00:00:00Z"),
      },
    });
    const current = { ...empty, medicalVisitAt: new Date("2026-12-01T00:00:00Z"), medicalDoctorType: "monocratic" };
    const changed = resolveMedicalPatch({ doctorType: "commission" }, current, TODAY);
    expect(changed.ok && changed.update.medicalExpiresAt).toEqual(new Date("2027-06-01T00:00:00Z"));
    expect(resolveMedicalPatch({ visitAt: "2026-12-10" }, empty, TODAY)).toEqual({ ok: false, error: "visit_in_future" });
  });

  it("codici ordinati e senza doppioni", () => {
    const r = resolveMedicalPatch({ restrictionCodes: ["78", "01.01", "78"] }, empty, TODAY);
    expect(r.ok && r.update.medicalRestrictions).toEqual({ codes: ["01.01", "78"] });
  });
});

describe("vista", () => {
  it("mancante, poi ok, poi troppo vecchia", () => {
    const row = { ...empty, id: "case-1", licenseCategory: "B" };
    expect(medicalCertificateView(row, TODAY).state).toBe("missing");
    const ok = {
      ...row,
      medicalProtocol: "AB12345",
      medicalVisitAt: new Date("2026-12-01T00:00:00Z"),
      medicalDoctorType: "monocratic",
      medicalExpiresAt: new Date("2027-03-01T00:00:00Z"),
      medicalRestrictions: { codes: ["01.01"] },
    };
    const v = medicalCertificateView(ok, TODAY);
    expect(v).toMatchObject({ state: "ok", restrictionCodes: ["01.01"], lookupAvailable: false, expiresAt: "2027-03-01" });
    expect(medicalCertificateView(ok, "2027-03-05").issues.map((i) => i.code)).toContain("medical_visit_too_old");
  });
});
