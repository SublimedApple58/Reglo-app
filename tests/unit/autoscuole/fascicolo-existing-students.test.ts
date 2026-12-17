/** @jest-environment node */
import {
  GESTIONALE_SINCE_FALLBACK,
  contractOnPaperFor,
  dossierActiveFor,
  effectiveDossierGate,
  existingStudentsChoice,
  existingStudentsPolicy,
  isExistingStudent,
} from "@/lib/autoscuole/fascicolo/existing-students";
import { awaitsApproval } from "@/lib/autoscuole/fascicolo/gate";

jest.mock("@/db/prisma", () => ({ prisma: {} }));

/**
 * REG-872 — allievi già iscritti all'accensione del modulo Gestionale
 * (decisioni di Tiziano, 17/12/2026).
 */
const SINCE = "2026-12-15T09:00:00.000Z";
const before = new Date("2026-12-01T10:00:00Z");
const after = new Date("2026-12-16T10:00:00Z");
const policyOf = (mode?: "skip" | "dossier") =>
  existingStudentsPolicy({ gestionaleSince: SINCE, ...(mode ? { gestionaleExistingStudents: mode } : {}) });

describe("già iscritti (REG-872)", () => {
  it("già iscritto = creato prima dell'accensione; senza data vale l'8/12", () => {
    const policy = policyOf("skip");
    expect(isExistingStudent({ createdAt: before }, policy)).toBe(true);
    expect(isExistingStudent({ createdAt: after }, policy)).toBe(false);
    expect(existingStudentsPolicy({}).since).toEqual(GESTIONALE_SINCE_FALLBACK);
    expect(existingStudentsPolicy({ gestionaleSince: "non-una-data" }).since).toEqual(GESTIONALE_SINCE_FALLBACK);
  });

  it("scelta non ancora fatta = «non disturbarli»", () => {
    expect(existingStudentsChoice({})).toBeNull();
    expect(existingStudentsChoice({ gestionaleExistingStudents: "altro" })).toBeNull();
    expect(policyOf()).toMatchObject({ mode: "skip", chosen: false });
    expect(policyOf("dossier")).toMatchObject({ mode: "dossier", chosen: true });
  });

  it("«non disturbarli»: cancello sempre aperto, fascicolo spento, niente «Via in sospeso»", () => {
    const policy = policyOf("skip");
    for (const dossierGate of [null, "pending_review", "approved"]) {
      expect(effectiveDossierGate({ dossierGate, createdAt: before }, policy)).toBe("approved");
    }
    expect(dossierActiveFor({ createdAt: before }, policy)).toBe(false);
    const gate = effectiveDossierGate({ dossierGate: null, createdAt: before }, policy);
    expect(awaitsApproval({ dossierGate: gate, studentPhase: "AWAITING" })).toBe(false);
  });

  it("«fascicolo a tutti»: bloccati finché la segreteria non dà il via", () => {
    const policy = policyOf("dossier");
    expect(effectiveDossierGate({ dossierGate: null, createdAt: before }, policy)).toBe("pending_review");
    expect(effectiveDossierGate({ dossierGate: "approved", createdAt: before }, policy)).toBe("approved");
    expect(dossierActiveFor({ createdAt: before }, policy)).toBe(true);
    const gate = effectiveDossierGate({ dossierGate: null, createdAt: before }, policy);
    expect(awaitsApproval({ dossierGate: gate, studentPhase: "PRATICA" })).toBe(true);
  });

  it("chi si iscrive dopo l'accensione segue le regole di sempre, con tutte e due le scelte", () => {
    for (const mode of ["skip", "dossier"] as const) {
      const policy = policyOf(mode);
      expect(effectiveDossierGate({ dossierGate: null, createdAt: after }, policy)).toBeNull();
      expect(effectiveDossierGate({ dossierGate: "pending_review", createdAt: after }, policy)).toBe("pending_review");
      expect(dossierActiveFor({ createdAt: after }, policy)).toBe(true);
      expect(contractOnPaperFor({ createdAt: after }, policy)).toBe(false);
    }
  });

  it("contratto su carta: vale per tutti i già iscritti, con tutte e due le scelte", () => {
    expect(contractOnPaperFor({ createdAt: before }, policyOf("skip"))).toBe(true);
    expect(contractOnPaperFor({ createdAt: before }, policyOf("dossier"))).toBe(true);
  });
});

describe("contratto su carta nel fascicolo dell'app (REG-872)", () => {
  // Import qui: il modulo legge la cache delle impostazioni solo in `loadAppDossier`.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { appDossierFromRows } = require("@/lib/autoscuole/student-checks/load-app-dossier");
  const rows = { user: null, currentCase: null, documents: [], guardian: null, templates: [], signatures: [], consents: [] };
  const contractOf = (contractOnPaper: boolean) =>
    appDossierFromRows(rows, { studentId: "s1", licenseCategory: "B", contractOnPaper }, new Date("2026-12-17T10:00:00Z"))
      .items.find((item: { key: string }) => item.key === "contract");

  it("già iscritto: «Contratto e privacy» fatta senza firmare quello di Reglo", () => {
    expect(contractOf(true)?.state).toBe("done");
  });

  it("gli altri: da firmare come sempre", () => {
    expect(contractOf(false)?.state).toBe("todo");
  });
});
