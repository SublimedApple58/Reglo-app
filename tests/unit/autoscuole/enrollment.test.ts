/**
 * REG-848 — genitore (link), contratto a versioni, firme, consensi.
 */
import {
  currentConsents,
  currentTemplate,
  hashGuardianToken,
  isGuardianComplete,
  isGuardianLinkValid,
  missingRequiredConsents,
  needsSignature,
  nextTemplateVersion,
  pdfFingerprint,
  stableGuardianLink,
} from "@/lib/autoscuole/enrollment";

const NOW = new Date("2026-12-09T10:00:00Z");

describe("link del genitore", () => {
  const input = { guardianId: "g-1", issuedAt: new Date("2026-12-01T09:00:00Z"), secret: "segreto" };

  it("si salva solo l'impronta; il token vale 30 giorni", () => {
    const link = stableGuardianLink(input, NOW);
    expect(link.hash).toBe(hashGuardianToken(link.token));
    expect(link.hash).not.toContain(link.token);
    expect(link.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(link.expiresAt.toISOString()).toBe("2027-01-08T10:00:00.000Z");
    const stored = { linkTokenHash: link.hash, linkExpiresAt: link.expiresAt };
    expect(isGuardianLinkValid(link.token, stored, NOW)).toBe(true);
    expect(isGuardianLinkValid("altro", stored, NOW)).toBe(false);
    expect(isGuardianLinkValid(link.token, stored, new Date("2027-01-09T00:00:00Z"))).toBe(false);
    expect(isGuardianLinkValid(link.token, { linkTokenHash: null, linkExpiresAt: null }, NOW)).toBe(false);
  });

  it("ricondiviso è lo stesso link; cambia con un altro genitore, un'altra emissione o un altro segreto", () => {
    const token = stableGuardianLink(input, NOW).token;
    expect(stableGuardianLink(input, new Date("2026-12-20T10:00:00Z")).token).toBe(token);
    expect(stableGuardianLink({ ...input, guardianId: "g-2" }, NOW).token).not.toBe(token);
    expect(stableGuardianLink({ ...input, issuedAt: NOW }, NOW).token).not.toBe(token);
    expect(stableGuardianLink({ ...input, secret: "altro" }, NOW).token).not.toBe(token);
  });
});

describe("contratto a versioni", () => {
  const templates = [
    { kind: "contract", version: 1, publishedAt: new Date("2026-01-01") },
    { kind: "contract", version: 2, publishedAt: new Date("2026-06-01") },
    { kind: "contract", version: 3, publishedAt: null },
    { kind: "privacy", version: 1, publishedAt: new Date("2026-01-01") },
  ];
  it("in vigore = l'ultima pubblicata; la bozza prende il numero dopo", () => {
    expect(currentTemplate(templates, "contract")?.version).toBe(2);
    expect(nextTemplateVersion(templates, "contract")).toBe(4);
    expect(nextTemplateVersion([], "privacy")).toBe(1);
  });

  it("si rifirma se è uscita una versione nuova", () => {
    expect(needsSignature([], "contract", { version: 2 })).toBe(true);
    expect(needsSignature([{ subject: "contract", templateVersion: 1 }], "contract", { version: 2 })).toBe(true);
    expect(needsSignature([{ subject: "contract", templateVersion: 2 }], "contract", { version: 2 })).toBe(false);
    expect(needsSignature([], "contract", null)).toBe(false);
  });

  it("impronta del PDF", () => {
    expect(pdfFingerprint(Buffer.from("abc"))).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});

describe("consensi", () => {
  it("vale l'ultima scelta per tipo; privacy obbligatoria e aggiornata", () => {
    const state = currentConsents([
      { kind: "whatsapp", granted: true, policyVersion: 1, createdAt: new Date("2026-01-01") },
      { kind: "whatsapp", granted: false, policyVersion: 1, createdAt: new Date("2026-02-01") },
      { kind: "privacy", granted: true, policyVersion: 1, createdAt: new Date("2026-01-01") },
    ]);
    expect(state.whatsapp.granted).toBe(false);
    expect(missingRequiredConsents(state, 1)).toEqual([]);
    expect(missingRequiredConsents(state, 2)).toEqual(["privacy"]);
    expect(missingRequiredConsents({}, null)).toEqual(["privacy"]);
  });
});

describe("genitore completo", () => {
  it("servono dati, telefono, documento e firma", () => {
    const g = { firstName: "Luca", lastName: "Bianchi", taxCode: "X", phone: "+39", hasIdentityDocument: true, hasSignedContract: true };
    expect(isGuardianComplete(g)).toBe(true);
    expect(isGuardianComplete({ ...g, hasSignedContract: false })).toBe(false);
    expect(isGuardianComplete({ ...g, taxCode: " " })).toBe(false);
  });
});
