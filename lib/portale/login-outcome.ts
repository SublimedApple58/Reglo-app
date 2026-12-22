/**
 * REG-882 — cosa dice il Portale dopo il login o il PIN (file puro, testato).
 *
 * Ogni esito che non è «entrato» ferma il giro SENZA nuovi tentativi: tre
 * errori di password o di PIN possono bloccare l'utenza dell'autoscuola.
 * L'ordine conta: «utenza bloccata» e «password scaduta» prima di «credenziali
 * errate», perché i messaggi del Portale possono contenere anche «password».
 */

export type PortaleAuthFailure =
  | "account-locked"
  | "password-expired"
  | "credentials-rejected"
  | "pin-locked"
  | "pin-rejected";

const RULES: { outcome: PortaleAuthFailure; re: RegExp; scope: "login" | "pin" | "both" }[] = [
  { outcome: "pin-locked", scope: "pin", re: /pin\b[^.]{0,40}\b(bloccat|disabilitat|revocat|sospes)|(bloccat|disabilitat)[^.]{0,40}\bpin\b|numero massimo di tentativi/i },
  { outcome: "account-locked", scope: "both", re: /utenz[ae]\s+(è\s+|e'\s+|risulta\s+)?(bloccat|disabilitat|sospes|revocat|non attiv|disattivat)|account\s+(bloccat|disabilitat|sospes|locked)|utente\s+(è\s+|e'\s+|risulta\s+)?(bloccat|disabilitat|sospes|disattivat)|troppi tentativi|numero massimo di tentativi/i },
  { outcome: "password-expired", scope: "login", re: /password\s+(scadut|expired)|password\s+[^.]{0,30}\bscadut|cambio (della )?password obbligatori|(deve|necessario|occorre)\s+(cambiare|modificare|aggiornare) la (propria )?password|modifica password obbligatori/i },
  { outcome: "pin-rejected", scope: "pin", re: /\bpin\b[^.]{0,30}?\b(errat|non (è |e' )?valid|non (è |e' )?corrett|sbagliat|inesatt)/i },
  { outcome: "credentials-rejected", scope: "login", re: /(credenziali|utente o password|username o password|nome utente o password|user ?id o password)\s+(errat|non valid|non corrett|sbagliat|inesatt)|(password|utente)\s+(errat|non valid|non corrett)|autenticazione (fallita|non riuscita)|login (fallito|non riuscito)|accesso negato/i },
];

/** Esito d'errore riconosciuto nel testo visibile della pagina, oppure null. */
export function classifyPortaleAuthText(text: string, step: "login" | "pin"): PortaleAuthFailure | null {
  const t = text.replace(/\s+/g, " ");
  for (const r of RULES) {
    if (r.scope !== "both" && r.scope !== step) continue;
    if (r.re.test(t)) return r.outcome;
  }
  return null;
}

export const PORTALE_AUTH_FAILURE_LABEL: Record<PortaleAuthFailure | "timeout" | "unknown", string> = {
  "account-locked": "Utenza del Portale bloccata o disattivata",
  "password-expired": "Password del Portale scaduta: va cambiata dal titolare sul Portale",
  "credentials-rejected": "Il Portale ha rifiutato utente o password",
  "pin-locked": "PIN bloccato sul Portale",
  "pin-rejected": "Il Portale ha rifiutato il PIN",
  timeout: "Il Portale non ha risposto in tempo dopo l'invio: esito sconosciuto",
  unknown: "Pagina inattesa dopo l'invio",
};
