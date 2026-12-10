/**
 * File puro (lo usa anche il browser, nella finestra «Dai il via»): niente
 * import del server qui.
 *
 * All'approvazione tiene la fase che ha: è l'allievo creato dalla segreteria,
 * che una fase ce l'ha già e aspetta la conferma dopo il «Primo accesso»
 * (REG-965). La fase si sceglie solo per chi è ancora «In attesa».
 */
/** Il via rifiutato perché il fascicolo non è completo (REG-965). */
export const DOSSIER_NOT_READY_MESSAGE = "Il fascicolo non è completo: il via si dà quando è tutto a posto.";

export const keepsPhaseOnApproval = (member: { studentPhase: string | null }) =>
  member.studentPhase !== null && member.studentPhase !== "AWAITING";
