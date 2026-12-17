import type { DossierGate } from "./gate";

/**
 * REG-872 — gli allievi «già iscritti» quando si accende il modulo Gestionale
 * (decisioni di Tiziano, 17/12/2026). File puro: niente import del server.
 *
 * - **Già iscritto** = allievo dell'autoscuola creato prima dell'accensione
 *   (`CompanyMember.createdAt` < `limits.gestionaleSince`). Conta solo la data:
 *   niente segni scritti sugli allievi, quindi tutto si ricava alla lettura e
 *   cambiare la scelta non lascia tracce da ripulire.
 * - **La scelta** è per autoscuola (`limits.gestionaleExistingStudents`):
 *   - `skip` → i già iscritti non si bloccano né si disturbano: per loro
 *     l'app non mostra il fascicolo, il Primo accesso non chiude il cancello,
 *     la segreteria non li trova in «Via in sospeso», il nome resta libero;
 *   - `dossier` → compilano tutti il fascicolo e restano bloccati finché la
 *     segreteria non dà il via (cancello `pending_review` ricavato).
 *   Finché nessuno sceglie vale `skip`: come prima del modulo.
 * - **Il contratto su carta** dei già iscritti vale come firmato, con
 *   tutte e due le scelte: non si chiede di firmare quello di Reglo.
 * - Chi si iscrive dopo l'accensione segue le regole di sempre (REG-866/965).
 */
export type ExistingStudentsMode = "skip" | "dossier";

export type ExistingStudentsPolicy = {
  /** Da quando il modulo è acceso: chi è allievo da prima è «già iscritto». */
  since: Date;
  mode: ExistingStudentsMode;
  /** false = l'autoscuola non ha ancora scelto (vale `skip`). */
  chosen: boolean;
};

/**
 * Le autoscuole accese prima del REG-872 non hanno la data di accensione:
 * vale il giorno del rilascio del modulo in produzione (REG-961, 8/12/2026).
 */
export const GESTIONALE_SINCE_FALLBACK = new Date("2026-12-07T23:00:00.000Z");

type Limits = Record<string, unknown> | null | undefined;

/** La scelta scritta, oppure null se l'autoscuola non ha ancora scelto. */
export function existingStudentsChoice(limits: Limits): ExistingStudentsMode | null {
  const value = limits?.gestionaleExistingStudents;
  return value === "skip" || value === "dossier" ? value : null;
}

/** La data di accensione scritta, oppure null se manca o non è valida. */
export function gestionaleSinceOf(limits: Limits): Date | null {
  const value = limits?.gestionaleSince;
  if (typeof value !== "string") return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function existingStudentsPolicy(limits: Limits): ExistingStudentsPolicy {
  const choice = existingStudentsChoice(limits);
  return {
    since: gestionaleSinceOf(limits) ?? GESTIONALE_SINCE_FALLBACK,
    mode: choice ?? "skip",
    chosen: choice !== null,
  };
}

type MemberDates = { createdAt: Date };

export const isExistingStudent = (member: MemberDates, policy: ExistingStudentsPolicy): boolean =>
  member.createdAt.getTime() < policy.since.getTime();

/**
 * Il fascicolo vale per questo allievo? No solo per un già iscritto con la
 * scelta `skip`: per lui l'app e il nome restano come prima del modulo.
 */
export const dossierActiveFor = (member: MemberDates, policy: ExistingStudentsPolicy): boolean =>
  !isExistingStudent(member, policy) || policy.mode === "dossier";

/**
 * Il contratto su carta vale come firmato: tutti i già iscritti.
 *
 * APERTO (17/12): la «Firma del genitore» dei minorenni già iscritti resta
 * com'è finché Tiziano non decide. Se anche quella vale su carta, la regola
 * va QUI (accanto a questa) e arriva al fascicolo dallo stesso giro di
 * `contractOnPaper` (`appDossierFromRows`, voce `guardian`).
 */
export const contractOnPaperFor = (member: MemberDates, policy: ExistingStudentsPolicy): boolean =>
  isExistingStudent(member, policy);

/**
 * Il cancello come va letto, al posto di `dossierGate` scritto. Per chi non è
 * già iscritto è quello scritto. Per un già iscritto: con `dossier` è chiuso
 * finché la segreteria non approva; con `skip` è sempre aperto (anche se un
 * Primo accesso di prima del REG-872 l'aveva chiuso).
 */
export function effectiveDossierGate(
  member: { dossierGate: string | null } & MemberDates,
  policy: ExistingStudentsPolicy,
): string | null {
  if (!isExistingStudent(member, policy)) return member.dossierGate;
  const approved: DossierGate = "approved";
  const pending: DossierGate = "pending_review";
  if (policy.mode === "dossier") return member.dossierGate === approved ? approved : pending;
  return approved;
}

/** Lo stesso membro con il cancello già letto secondo la scelta. */
export const withEffectiveGate = <T extends { dossierGate: string | null } & MemberDates>(
  member: T,
  policy: ExistingStudentsPolicy,
): T => ({ ...member, dossierGate: effectiveDossierGate(member, policy) });
