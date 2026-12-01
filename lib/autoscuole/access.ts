import { isInstructor, isOwner } from "./roles";

/**
 * REG-822 — guardie di ruolo condivise dalle server action e dalle rotte
 * `api/autoscuole/*`. `requireServiceAccess` dice solo che l'utente è un membro
 * dell'autoscuola: allievi compresi. Chi è «staff» e chi «titolare» si decide
 * qui, una volta sola.
 *
 * Le guardie stanno nelle action (non nelle rotte) perché le stesse action
 * sono raggiungibili sia dalle rotte mobile sia come server action dal web.
 */
export const ROLE_FORBIDDEN_MESSAGE = "Operazione non consentita.";

type RoleMember = { role: string; autoscuolaRole: string | null };

/** Titolare, istruttore-titolare o admin della company. */
export const isOwnerMember = (m: RoleMember): boolean =>
  m.role === "admin" || isOwner(m.autoscuolaRole);

/** Titolare, istruttore o admin: tutti tranne l'allievo (e chi non ha ruolo). */
export const isStaffMember = (m: RoleMember): boolean =>
  isOwnerMember(m) || isInstructor(m.autoscuolaRole);

/** L'allievo «vero»: un admin non viene mai trattato da allievo. */
export const isStudentMember = (m: RoleMember): boolean =>
  m.role !== "admin" && m.autoscuolaRole === "STUDENT";

/**
 * Stato HTTP per le rotte sottili che girano il risultato di una action:
 * 403 quando la action ha rifiutato per ruolo, altrimenti 200/400 come prima.
 */
export const actionHttpStatus = (res: { success: boolean; message?: string | null }): number =>
  res.success ? 200 : res.message === ROLE_FORBIDDEN_MESSAGE ? 403 : 400;
