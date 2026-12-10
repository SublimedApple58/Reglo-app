/** @jest-environment node */
jest.mock("@/db/prisma", () => ({ prisma: {} }));

import { approvalPhaseFromSettings, awaitsApproval, dossierGateOf } from "@/lib/autoscuole/fascicolo/gate";

describe("cancello del fascicolo (REG-866)", () => {
  it("chiuso solo per chi si è registrato con il modulo acceso; gli altri non si bloccano mai", () => {
    expect(dossierGateOf({ dossierGate: "pending_review" })).toBe("pending_review");
    expect(dossierGateOf({ dossierGate: "approved" })).toBe("approved");
    // Iscritto prima del modulo, o creato dalla segreteria.
    expect(dossierGateOf({ dossierGate: null })).toBe("approved");
    expect(dossierGateOf(null)).toBe("approved");
  });

  it("aspetta il via chi ha il cancello chiuso, o è «In attesa» senza esserci mai passato", () => {
    expect(awaitsApproval({ dossierGate: "pending_review", studentPhase: "AWAITING" })).toBe(true);
    expect(awaitsApproval({ dossierGate: null, studentPhase: "AWAITING" })).toBe(true);
    // Approvato e lasciato «In attesa»: è già dentro, non aspetta più.
    expect(awaitsApproval({ dossierGate: "approved", studentPhase: "AWAITING" })).toBe(false);
    expect(awaitsApproval({ dossierGate: null, studentPhase: "PRATICA" })).toBe(false);
  });

  it("la fase all'approvazione viene dall'impostazione; «In attesa» = la sceglie la segreteria", () => {
    const theory = { phasesEnabled: ["TEORIA", "PRATICA"] };
    expect(approvalPhaseFromSettings({ ...theory, signupStartPhase: "TEORIA" })).toBe("TEORIA");
    expect(approvalPhaseFromSettings({ ...theory, signupStartPhase: "PRATICA" })).toBe("PRATICA");
    expect(approvalPhaseFromSettings({ ...theory, signupStartPhase: "AWAITING" })).toBeNull();
    // Senza la Teoria attiva si parte sempre dal Foglio rosa.
    expect(approvalPhaseFromSettings({ phasesEnabled: ["PRATICA"], signupStartPhase: "AWAITING" })).toBe("PRATICA");
    expect(approvalPhaseFromSettings(null)).toBe("PRATICA");
  });
});
