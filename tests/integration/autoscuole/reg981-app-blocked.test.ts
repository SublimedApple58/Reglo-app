/**
 * REG-981 — «Blocca app»: con l'app bloccata dalla segreteria il server
 * rifiuta le azioni nuove dell'allievo che gli danno una guida (codice
 * `APP_BLOCKED`). Qui la regola: quando l'app è bloccata e quando no.
 */
const world = {
  moduleOn: true,
  limits: {} as Record<string, unknown>,
  member: null as null | { dossierGate: string | null; dossierRevokedAt: Date | null; createdAt: Date },
};

jest.mock("@/lib/autoscuole/cached-service", () => ({
  getCachedCompanyServiceLimits: jest.fn(async () => world.limits),
}));
jest.mock("@/lib/autoscuole/gestionale", () => ({
  isGestionaleEnabledInLimits: jest.fn(() => world.moduleOn),
}));
jest.mock("@/db/prisma", () => ({
  prisma: { companyMember: { findFirst: jest.fn(async () => world.member) } },
}));

import { APP_BLOCKED_CODE, isStudentAppBlocked } from "@/lib/autoscuole/fascicolo/app-block";

const AFTER_SWITCH_ON = new Date("2026-12-16T10:00:00.000Z");
const BEFORE_SWITCH_ON = new Date("2026-11-01T10:00:00.000Z");
const REVOKED_AT = new Date("2026-12-17T10:00:00.000Z");

beforeEach(() => {
  world.moduleOn = true;
  world.limits = { gestionaleSince: "2026-12-01" };
  world.member = { dossierGate: "pending_review", dossierRevokedAt: REVOKED_AT, createdAt: AFTER_SWITCH_ON };
});

describe("app bloccata (REG-981)", () => {
  it("via tolto: bloccata, con il codice per l'app", async () => {
    expect(await isStudentAppBlocked("c1", "s1")).toBe(true);
    expect(APP_BLOCKED_CODE).toBe("APP_BLOCKED");
  });

  it("via ridato (la revoca si svuota): non bloccata", async () => {
    world.member = { dossierGate: "approved", dossierRevokedAt: null, createdAt: AFTER_SWITCH_ON };
    expect(await isStudentAppBlocked("c1", "s1")).toBe(false);
  });

  it("mai avuto il via (attesa di conferma): non è un blocco, ci pensano fase e cancello", async () => {
    world.member = { dossierGate: "pending_review", dossierRevokedAt: null, createdAt: AFTER_SWITCH_ON };
    expect(await isStudentAppBlocked("c1", "s1")).toBe(false);
  });

  it("a modulo spento niente cambia", async () => {
    world.moduleOn = false;
    expect(await isStudentAppBlocked("c1", "s1")).toBe(false);
  });

  it("REG-872: già iscritto con «Lasciali come sono», il fascicolo non c'è: non bloccata", async () => {
    world.limits = { gestionaleSince: "2026-12-01", gestionaleExistingStudents: "skip" };
    world.member = { dossierGate: "pending_review", dossierRevokedAt: REVOKED_AT, createdAt: BEFORE_SWITCH_ON };
    expect(await isStudentAppBlocked("c1", "s1")).toBe(false);
  });

  it("allievo non trovato: non bloccata", async () => {
    world.member = null;
    expect(await isStudentAppBlocked("c1", "s1")).toBe(false);
  });
});
