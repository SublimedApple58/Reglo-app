/**
 * REG-882 — chi blocca? (piano 013, giro del 24/12 ore 15). Quando il Portale
 * risponde 403/429 si registrano SOLO: codice, URL senza query e frammento, e
 * le intestazioni HTTP di risposta che dicono quale server o firewall ha
 * risposto. Lista chiusa di nomi: niente cookie, niente Location (può avere una
 * query), niente intestazioni sconosciute. Valori corti e senza a capo.
 */
export type PortaleBlockInfo = {
  status: number;
  url: string;
  headers: Record<string, string>;
  /** Primi 300 caratteri del testo della pagina d'errore; `null` se potrebbero esserci dati personali. */
  corpo: string | null;
};

const CF = /\b[A-Z]{6}\d{2}[A-Z]\d{2}[A-Z]\d{3}[A-Z]\b/i;
const EMAIL = /[^\s@]+@[^\s@]+\.[a-z]{2,}/i;
const PHONE = /(?:\+39\s?)?\b3\d{2}[\s.-]?\d{6,7}\b/;
const DATE = /\b\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\b/;
/** Parole che in una pagina del Portale accompagnano dati di una persona. */
const PERSON_WORDS = /codice fiscale|cognome|nome:|nato|nata|residen|patente n|candidat|benvenut/i;

/**
 * Testo della pagina d'errore (HTML → testo), primi 300 caratteri. Si scarta
 * tutto se compare qualcosa che può essere un dato personale: codice
 * fiscale, email, telefono, data, parole come «cognome» o «benvenuto».
 */
export function safeErrorExcerpt(html: string): string | null {
  const text = html
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return null;
  if (CF.test(text) || EMAIL.test(text) || PHONE.test(text) || DATE.test(text) || PERSON_WORDS.test(text)) return null;
  return text.slice(0, 300);
}

/** Nomi ammessi (esatti) e prefissi ammessi dei firewall/CDN noti. */
const SAFE_NAMES = new Set([
  "server",
  "via",
  "date",
  "content-type",
  "content-length",
  "retry-after",
  "x-cache",
  "x-served-by",
  "x-powered-by",
  "x-iinfo",
  "x-cdn",
  "cf-ray",
  "cf-cache-status",
  "x-amz-cf-id",
  "x-amz-cf-pop",
  "x-azure-ref",
  "x-sucuri-id",
  "x-sucuri-block",
  "x-protected-by",
  "x-waf-event-info",
  "x-request-id",
  "x-backside-transport",
  "x-global-transaction-id",
  "akamai-grn",
  "strict-transport-security",
]);
const SAFE_PREFIXES = ["x-akamai-", "x-f5-", "x-bigip-", "x-asm-", "x-imperva-", "x-fortiweb-", "x-ws-"];
const UNSAFE = /cookie|auth|token|session|location|referer|csrf|user/i;

export function portaleBlockInfo(status: number, url: string, headers: Record<string, string>, body = ""): PortaleBlockInfo {
  let clean = "?";
  try {
    const u = new URL(url);
    clean = u.origin + u.pathname;
  } catch {
    /* URL non valida: resta «?» */
  }
  const out: Record<string, string> = {};
  for (const [rawName, rawValue] of Object.entries(headers)) {
    const name = rawName.toLowerCase();
    if (UNSAFE.test(name)) continue;
    if (!SAFE_NAMES.has(name) && !SAFE_PREFIXES.some((p) => name.startsWith(p))) continue;
    out[name] = String(rawValue).replace(/[\r\n]+/g, " ").slice(0, 160);
  }
  return { status, url: clean, headers: out, corpo: safeErrorExcerpt(body) };
}
