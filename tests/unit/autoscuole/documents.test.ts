/**
 * REG-846 — documenti del fascicolo: documenti richiesti per allievo e patente, stati.
 */
jest.mock("@/db/prisma", () => ({ prisma: {} }));
jest.mock("@/lib/autoscuole/cached-service", () => ({
  getCachedCompanyServiceLimits: jest.fn(async () => ({})),
}));

import {
  DEFAULT_DOCUMENT_SETTINGS,
  documentFor,
  documentRequirements,
  documentSettings,
  documentStatus,
  toDossierDocument,
} from "@/lib/autoscuole/documents";

const TODAY = "2026-12-09";
const keys = (r: ReturnType<typeof documentRequirements>) => r.map((x) => `${x.key}${x.required ? "" : "?"}`);

describe("documentSettings", () => {
  it("valori di base se mancano o sono scritti male", () => {
    expect(documentSettings(undefined)).toEqual(DEFAULT_DOCUMENT_SETTINGS);
    expect(documentSettings({ medicalCertificateAt: "boh" })).toEqual(DEFAULT_DOCUMENT_SETTINGS);
    expect(documentSettings({ medicalCertificateAt: "enrollment" }).medicalCertificateAt).toBe("enrollment");
  });
});

describe("documentRequirements", () => {
  it("maggiorenne italiano: identità, tessera, certificato rimandabile", () => {
    const r = documentRequirements({ settings: DEFAULT_DOCUMENT_SETTINGS, citizenship: "ITA", birthDate: "2000-01-01", today: TODAY });
    expect(keys(r)).toEqual(["identity", "health_card", "medical_receipt?"]);
  });

  it("extra-UE minorenne, certificato all'iscrizione", () => {
    const r = documentRequirements({
      settings: { ...DEFAULT_DOCUMENT_SETTINGS, medicalCertificateAt: "enrollment" },
      citizenship: "ALB",
      birthDate: "2010-04-12",
      today: TODAY,
    });
    expect(keys(r)).toEqual(["identity", "health_card", "residence_permit", "medical_receipt", "guardian:identity"]);
    expect(r.find((x) => x.key === "guardian:identity")?.holder).toBe("guardian");
  });

  it("documenti aggiuntivi solo per le patenti indicate", () => {
    const settings = documentSettings({
      extra: [
        { key: "patente_b", label: "Patente B già posseduta", categories: ["A2", "A"] },
        { key: "delega", label: "Delega", deferrable: true },
      ],
    });
    expect(keys(documentRequirements({ settings, licenseCategory: "a2", today: TODAY }))).toEqual([
      "identity",
      "health_card",
      "medical_receipt?",
      "other:patente_b",
      "other:delega?",
    ]);
    expect(keys(documentRequirements({ settings, licenseCategory: "B", today: TODAY }))).toContain("other:delega?");
    expect(keys(documentRequirements({ settings, licenseCategory: "B", today: TODAY }))).not.toContain("other:patente_b");
  });
});

describe("documentStatus", () => {
  const base = { kind: "identity", holder: "student", requirementKey: null, frontKey: "k", number: "CA1", expiresAt: null, confirmedAt: null };
  it("mancante, da guardare, ok, scaduto", () => {
    expect(documentStatus(null, TODAY)).toBe("missing");
    expect(documentStatus({ ...base, frontKey: null, number: null }, TODAY)).toBe("missing");
    expect(documentStatus(base, TODAY)).toBe("review");
    expect(documentStatus({ ...base, confirmedAt: new Date() }, TODAY)).toBe("ok");
    expect(documentStatus({ ...base, confirmedAt: new Date(), expiresAt: new Date("2026-12-08T00:00:00Z") }, TODAY)).toBe("expired");
  });

  it("trova il documento della voce, il più recente", () => {
    const old = { ...base, updatedAt: new Date("2026-01-01") };
    const recent = { ...base, number: "CA2", updatedAt: new Date("2026-06-01") };
    const guardian = { ...base, holder: "guardian", updatedAt: new Date("2026-07-01") };
    const req = documentRequirements({ settings: DEFAULT_DOCUMENT_SETTINGS, today: TODAY })[0];
    expect(documentFor(req, [old, recent, guardian])?.number).toBe("CA2");
    expect(toDossierDocument({ ...base, expiresAt: new Date("2031-04-12T00:00:00Z") })).toEqual({ number: "CA1", expiresAt: "2031-04-12" });
  });
});
