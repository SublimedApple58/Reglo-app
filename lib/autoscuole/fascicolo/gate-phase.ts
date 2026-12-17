/**
 * File puro (lo usa anche il browser, nella finestra «Dai il via»): niente
 * import del server qui.
 */

/** Il cancello del fascicolo (REG-866): chiuso o aperto. */
export const DOSSIER_GATE_PENDING = "pending_review";
export const DOSSIER_GATE_APPROVED = "approved";
export type DossierGate = typeof DOSSIER_GATE_PENDING | typeof DOSSIER_GATE_APPROVED;

/**
 * All'approvazione tiene la fase che ha: è l'allievo creato dalla segreteria,
 * che una fase ce l'ha già e aspetta la conferma dopo il «Primo accesso»
 * (REG-965), oppure quello a cui il via è stato tolto (REG-981). La fase si
 * sceglie solo per chi è ancora «In attesa».
 */
export const keepsPhaseOnApproval = (member: { studentPhase: string | null }) =>
  member.studentPhase !== null && member.studentPhase !== "AWAITING";
