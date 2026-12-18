/**
 * Consenso WhatsApp e destino delle risposte (REG-500).
 *
 * Due cose che il livello di invio puro non può fare, perché richiedono il DB:
 *  - **non scrivere a chi ha detto STOP**;
 *  - **far leggere a qualcuno** quello che l'allievo risponde.
 *
 * La seconda è la più trascurata: finché non esisteva un webhook, un allievo che
 * rispondeva "posso spostare?" parlava nel vuoto. Peggio del silenzio: lui crede
 * di aver avvisato l'autoscuola.
 */
import { prisma } from "@/db/prisma";
import { normalizeToE164 } from "@/lib/phone-e164";
import {
  sendWhatsAppTemplate,
  type WhatsAppSendInput,
  type WhatsAppSendResult,
} from "@/lib/autoscuole/whatsapp-sender";

/**
 * Le forme, in sole cifre, in cui può essere salvato un numero.
 *
 * In anagrafica convivono `+39 333 123 4567`, `333-1234567`, `393331234567`,
 * `0039…`: si confrontano le sole cifre, quindi spazi, trattini e `+` non
 * contano, e il prefisso italiano si cerca con e senza (`39`, `0039`, niente).
 * `null` se il numero non è normalizzabile.
 */
export function phoneDigitCandidates(phone: string): string[] | null {
  const normalized = normalizeToE164(phone);
  if (!normalized.ok) return null;
  const digits = normalized.e164.slice(1);
  const candidates = [digits, `00${digits}`];
  if (digits.startsWith("39")) candidates.push(digits.slice(2));
  return candidates;
}

/**
 * Tutti gli utenti con quel numero, dal più vecchio. Lo stesso telefono può
 * stare su più account (un allievo iscritto in due autoscuole, un genitore,
 * un account rifatto): il consenso è del NUMERO, non del singolo account.
 */
export async function findUsersByPhone(phone: string) {
  const candidates = phoneDigitCandidates(phone);
  if (!candidates) return [];
  const rows = await prisma.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM "User"
    WHERE phone IS NOT NULL
      AND regexp_replace(phone, '[^0-9]', '', 'g') = ANY(${candidates})
    ORDER BY "createdAt" ASC`;
  if (!rows.length) return [];
  const users = await prisma.user.findMany({
    where: { id: { in: rows.map((row) => row.id) } },
    select: { id: true, name: true, whatsappOptOutAt: true },
  });
  const order = new Map(rows.map((row, index) => [row.id, index]));
  return users.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
}

/** Il primo utente con quel numero (per le risposte da girare all'autoscuola). */
export async function findUserByPhone(phone: string) {
  const [first] = await findUsersByPhone(phone);
  return first ?? null;
}

/**
 * Vero se il numero ha una revoca attiva su uno qualsiasi dei suoi account.
 * Prudente apposta: scrivere a chi ha detto STOP costa la quality rating Meta.
 */
export async function isPhoneOptedOut(phone: string): Promise<boolean> {
  const users = await findUsersByPhone(phone);
  return users.some((user) => Boolean(user.whatsappOptOutAt));
}

/**
 * Registra la revoca su TUTTI gli account con quel numero. Idempotente: una
 * seconda STOP non sposta la data di chi l'aveva già.
 */
export async function recordWhatsAppOptOut(phone: string): Promise<boolean> {
  const users = await findUsersByPhone(phone);
  if (!users.length) return false;
  await prisma.user.updateMany({
    where: { id: { in: users.map((user) => user.id) }, whatsappOptOutAt: null },
    data: { whatsappOptOutAt: new Date() },
  });
  return true;
}

/**
 * L'utente ha scritto START (o UNSTOP) a Reglo: torna a ricevere. È l'unica
 * strada che toglie anche la revoca su Telnyx, quindi è quella che usa anche
 * l'interruttore dell'app (apre WhatsApp con «START» già scritto). Vale per
 * TUTTI gli account con quel numero: l'app mostra quello in sessione, che non
 * è per forza il primo trovato.
 */
export async function recordWhatsAppOptIn(phone: string): Promise<boolean> {
  const users = await findUsersByPhone(phone);
  if (!users.length) return false;
  await prisma.user.updateMany({
    where: { id: { in: users.map((user) => user.id) } },
    data: {
      whatsappOptOutAt: null,
      whatsappConsentAt: new Date(),
      whatsappConsentSource: "whatsapp_start",
    },
  });
  return true;
}

/** L'allievo torna a ricevere: lo sblocca la segreteria, o un suo "START". */
export async function clearWhatsAppOptOut(userId: string): Promise<void> {
  await prisma.user.update({ where: { id: userId }, data: { whatsappOptOutAt: null } });
}

/**
 * Unico punto da cui passano gli invii WhatsApp dell'app.
 *
 * Controlla la revoca **prima** di spendere un messaggio: scrivere a chi ha
 * detto STOP non è solo scortese, fa scendere la quality rating di Meta e alla
 * lunga fa bloccare il mittente per tutte le autoscuole insieme.
 */
export async function sendWhatsAppToPhone(
  input: WhatsAppSendInput,
): Promise<WhatsAppSendResult & { optedOut?: true }> {
  if (await isPhoneOptedOut(input.to)) {
    return {
      ok: false,
      reason: "l'utente ha chiesto di non ricevere messaggi WhatsApp",
      retriable: false,
      optedOut: true,
    };
  }
  return sendWhatsAppTemplate(input);
}

export type WhatsAppConsentSource =
  | "app_registrazione"
  | "app_profilo"
  | "autoscuola"
  | "whatsapp_start";

/**
 * La scelta esplicita dell'utente (o dell'autoscuola per lui) sugli avvisi
 * WhatsApp (REG-500). `true` registra il consenso e toglie un'eventuale
 * revoca; `false` registra la revoca, che è il cancello vero degli invii.
 */
export async function setWhatsAppPreference(
  userId: string,
  enabled: boolean,
  source: WhatsAppConsentSource,
): Promise<void> {
  const now = new Date();
  await prisma.user.update({
    where: { id: userId },
    data: enabled
      ? { whatsappOptOutAt: null, whatsappConsentAt: now, whatsappConsentSource: source }
      : { whatsappOptOutAt: now },
  });
}

/** I campi da scrivere alla creazione di un utente, data la sua scelta. */
export function whatsAppConsentFields(
  consent: boolean | undefined,
  source: WhatsAppConsentSource,
): { whatsappConsentAt?: Date; whatsappConsentSource?: string; whatsappOptOutAt?: Date } {
  if (consent === undefined) return {};
  const now = new Date();
  return consent
    ? { whatsappConsentAt: now, whatsappConsentSource: source }
    : { whatsappOptOutAt: now };
}
