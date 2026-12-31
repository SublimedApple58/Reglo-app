/**
 * REG-882 — regole della coda delle operazioni sul Portale (piano 018, fase 1).
 *
 * Regole FISSE, decise da noi, non configurabili dall'autoscuola: sono un
 * comportamento di sicurezza verso il Portale. Fonte: piano 018 §2 (famiglie) e
 * §6 (decisioni di Tiziano, 29/12/2026). Funzioni pure, provate negli unitari.
 *
 * Questo file dice COSA fare di un esito; l'esecutore del worker (fase 2) lo usa
 * per riprogrammare, fermare, avvisare. Gli orari sono sull'ora di Roma (Europe/Rome).
 */
import type { CodiceEsito } from "@/lib/portale/bot/esiti";
import { ESITI } from "@/lib/portale/bot/esiti";
import type { NaturaOperazione } from "@/lib/portale/coda/chiave";

export type Famiglia = "A" | "B" | "C" | "D" | "E";

/**
 * Esito del bot → famiglia della coda (piano 018 §2). Il `Record` su `CodiceEsito`
 * garantisce a compilazione che OGNI esito del catalogo abbia una famiglia.
 */
export const FAMIGLIA_DI: Record<CodiceEsito, Famiglia> = {
  // A. Portale giù o instabile → riprogramma con attesa crescente.
  "portale-non-disponibile": "A",
  sistema: "A",
  "app-scaduta": "A",
  "app-non-disponibili": "A",
  "servizio-assente": "D",
  "dettaglio-non-aperto": "A",
  sessione: "A", // caso di confine: il tentativo dopo fa UN login (login-dopo).
  // B. Blocco del Portale su di noi (403/429) → riprogramma + eventuale interruttore.
  blocco: "B",
  // C. Sessione o utenza da sistemare → stop, serve il titolare.
  credenziali: "C",
  "utenza-bloccata": "C",
  "password-scaduta": "C",
  "pin-errato": "C",
  "pin-bloccato": "C",
  "pin-mancante": "C",
  // D. Errore nostro o dato sbagliato → non si riprogramma (rifarlo darebbe lo stesso esito).
  vietato: "D",
  "criteri-insufficienti": "D",
  "unita-contabile-non-98": "D",
  "finestra-troppo-lunga": "D",
  captcha: "D",
  login: "D",
  escalation: "D",
  // E. Esito previsto dei dati, non un errore → operazione finita.
  "non-prenotabile": "E",
};

/** Nel dubbio (esito fuori catalogo) → D: non si riprova mai (piano 018 §2, casi di confine). */
export function famigliaDi(codice: CodiceEsito | string | null | undefined): Famiglia {
  if (codice && Object.prototype.hasOwnProperty.call(FAMIGLIA_DI, codice)) {
    return FAMIGLIA_DI[codice as CodiceEsito];
  }
  return "D";
}

/** Solo A e B si riprogrammano da sole. */
export function riprogrammabile(f: Famiglia): boolean {
  return f === "A" || f === "B";
}

/**
 * Codici di famiglia D in cui il dato va corretto DAL TITOLARE («Da correggere»:
 * codice fiscale, foto, pratica rifiutata EP…). Oggi VUOTO: nessun esito del
 * catalogo rappresenta ancora un «dato da correggere» certo (la ricognizione non
 * ha ancora visto un rifiuto EP…). Finché è vuoto, ogni D va a noi («ferma»), non
 * al titolare. Ciò che non si è visto non si inventa.
 */
export const DATO_DA_CORREGGERE = new Set<CodiceEsito>([]);

export type StatoFinale = "fatta" | "da-sistemare" | "da-correggere" | "ferma";
export type AvvisoTitolare = "no" | "subito" | "se-urgente" | "se-dato";

export type Comportamento = {
  famiglia: Famiglia;
  /** Si rimette in coda con attesa crescente. */
  riprogramma: boolean;
  /** Ferma tutta la coda di quell'account (403, o credenziali da sistemare). */
  fermaAccount: boolean;
  /** Concorre all'interruttore generale (guasto del Portale, non dell'autoscuola). */
  contaPerInterruttore: boolean;
  /** Stato in cui finisce l'operazione quando NON si riprogramma. */
  statoFinale: StatoFinale | null;
  /** Chi avvisare, e quando. */
  avvisoTitolare: AvvisoTitolare;
};

/** Cosa fa la coda con un esito (piano 018 §2). */
export function comportamento(codice: CodiceEsito | string): Comportamento {
  const famiglia = famigliaDi(codice);
  switch (famiglia) {
    case "A":
      return { famiglia, riprogramma: true, fermaAccount: false, contaPerInterruttore: true, statoFinale: null, avvisoTitolare: "se-urgente" };
    case "B":
      return { famiglia, riprogramma: true, fermaAccount: true, contaPerInterruttore: true, statoFinale: null, avvisoTitolare: "se-urgente" };
    case "C":
      return { famiglia, riprogramma: false, fermaAccount: true, contaPerInterruttore: false, statoFinale: "da-sistemare", avvisoTitolare: "subito" };
    case "D": {
      const daTitolare = typeof codice === "string" && DATO_DA_CORREGGERE.has(codice as CodiceEsito);
      return { famiglia, riprogramma: false, fermaAccount: false, contaPerInterruttore: false, statoFinale: daTitolare ? "da-correggere" : "ferma", avvisoTitolare: daTitolare ? "se-dato" : "no" };
    }
    case "E":
      return { famiglia, riprogramma: false, fermaAccount: false, contaPerInterruttore: false, statoFinale: "fatta", avvisoTitolare: "no" };
  }
}

// ———————————————————————————————————————————————————————————————————————
// Attese a scalare (Tiziano #1, 29/12/2026): 5 → 5 → 10 → 15 → 30 → 60 min,
// cap a 60 min, poi stop e decisione a mano. Margine ±20% così le autoscuole
// non ripartono tutte insieme.
// ———————————————————————————————————————————————————————————————————————
export const ATTESE_MINUTI = [5, 5, 10, 15, 30, 60] as const;
export const ATTESA_MAX_MINUTI = 60;
/** Tetto ragionevole: percorsa tutta la scala (1 tentativo + 6 attese), stop. */
export const TETTO_TENTATIVI = ATTESE_MINUTI.length + 1; // 7
export const MARGINE = 0.2;

/**
 * Minuti da aspettare prima del prossimo tentativo, dati i tentativi GIÀ fatti
 * (1 = il primo è già fallito). `null` = tetto raggiunto, niente altro tentativo
 * automatico. `rnd` in [0,1) applica il margine ±20% (0.5 = nessuno scostamento).
 */
export function attesaMinuti(tentativiFatti: number, rnd = 0.5): number | null {
  if (tentativiFatti >= TETTO_TENTATIVI) return null;
  const idx = Math.max(0, tentativiFatti - 1);
  const base = idx < ATTESE_MINUTI.length ? ATTESE_MINUTI[idx] : ATTESA_MAX_MINUTI;
  const fattore = 1 + (rnd * 2 - 1) * MARGINE; // [0.8, 1.2)
  return Math.max(1, Math.round(base * fattore));
}

// ———————————————————————————————————————————————————————————————————————
// Orario del Portale (Tiziano #3, 29/12): attivo ~09:00–19:30, niente notte,
// letture di sfondo comprese.
// ———————————————————————————————————————————————————————————————————————
export const ORARIO = { apreOra: 9, apreMin: 0, chiudeOra: 19, chiudeMin: 30, fuso: "Europe/Rome" } as const;

const FMT_ROMA = new Intl.DateTimeFormat("it-IT", { timeZone: ORARIO.fuso, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** Ora e minuti di un istante sull'orologio di Roma (il worker può girare in UTC). */
export function oraRoma(d: Date): { h: number; m: number } {
  const parti = FMT_ROMA.formatToParts(d);
  const h = Number(parti.find((p) => p.type === "hour")?.value ?? 0);
  const m = Number(parti.find((p) => p.type === "minute")?.value ?? 0);
  return { h, m };
}

const APRE = ORARIO.apreOra * 60 + ORARIO.apreMin;
const CHIUDE = ORARIO.chiudeOra * 60 + ORARIO.chiudeMin;
const minutiRoma = (d: Date) => {
  const { h, m } = oraRoma(d);
  return h * 60 + m;
};

export function entroOrario(d: Date): boolean {
  const min = minutiRoma(d);
  return min >= APRE && min <= CHIUDE;
}

/**
 * Sposta un istante al prossimo momento in cui il Portale è attivo (apertura di oggi o di domani,
 * ora di Roma). Il salto si calcola sull'orologio di Roma; se una notte di cambio d'ora lo sposta di
 * un'ora, il secondo giro lo corregge.
 */
export function dentroOrario(d: Date): Date {
  let r = new Date(d);
  for (let i = 0; i < 3 && !entroOrario(r); i++) {
    const min = minutiRoma(r);
    const salto = min < APRE ? APRE - min : 24 * 60 - min + APRE;
    r = new Date(r.getTime() + salto * 60_000);
    r.setSeconds(0, 0);
  }
  return r;
}

/** Istante del prossimo tentativo: adesso + attesa a scalare, portato dentro l'orario. `null` = tetto. */
export function prossimoTentativo(now: Date, tentativiFatti: number, rnd = 0.5): Date | null {
  const minuti = attesaMinuti(tentativiFatti, rnd);
  if (minuti === null) return null;
  return dentroOrario(new Date(now.getTime() + minuti * 60_000));
}

// ———————————————————————————————————————————————————————————————————————
// Interruttore generale (Tiziano #2, 29/12): se TUTTE le autoscuole attive (>=2)
// falliscono (A/B) nella finestra → pausa globale 15 min. Una sola → ferma solo quella.
// ———————————————————————————————————————————————————————————————————————
export const INTERRUTTORE = {
  finestraMs: 15 * 60_000,
  pausaMs: 15 * 60_000,
  minAutoscuole: 2,
} as const;

export function interruttoreScatta(autoscuoleAttive: number, conProblemaAB: number): boolean {
  return autoscuoleAttive >= INTERRUTTORE.minAutoscuole && conProblemaAB >= autoscuoleAttive;
}

// ———————————————————————————————————————————————————————————————————————
// Urgenza (Tiziano #4, «entrambe le cose»): segnata dal titolare OPPURE
// automatica (scrittura o scadenza < 48 h). In cima alla coda, si prova subito.
// ———————————————————————————————————————————————————————————————————————
export const URGENZA_SCADENZA_MS = 48 * 60 * 60_000;

export function eUrgente(op: { natura: NaturaOperazione; urgente?: boolean | null; scadenza?: Date | null }, now: Date): boolean {
  if (op.urgente) return true;
  if (op.natura === "scrittura") return true;
  if (op.scadenza && op.scadenza.getTime() - now.getTime() <= URGENZA_SCADENZA_MS) return true;
  return false;
}

// ———————————————————————————————————————————————————————————————————————
// Avvisi al titolare (Tiziano #5): dopo 2 h (urgenti) / 24 h (altre), SOLO nel
// Gestionale. Niente mail, WhatsApp o push dell'app per questi avvisi.
// ———————————————————————————————————————————————————————————————————————
export const AVVISO = { urgenteMs: 2 * 60 * 60_000, normaleMs: 24 * 60 * 60_000, canale: "gestionale" as const };

// Trasparenza (Tiziano #9, non ha risposto → DEFAULT scelto da noi): all'utente
// mostriamo solo l'orario del prossimo tentativo, non il numero di tentativi fatti.
export const MOSTRA_NUMERO_TENTATIVI = false;

// Stati in cui l'operazione è «attiva» (occupa la chiave di unicità). Allineati
// all'indice unico parziale del DB.
export const STATI_ATTIVI = ["in-coda", "in-corso", "da-verificare"] as const;
export function statoAttivo(stato: string): boolean {
  return (STATI_ATTIVI as readonly string[]).includes(stato);
}

/** Belt-and-suspenders a runtime: ogni esito del catalogo ha una famiglia. */
export function famiglieCoprenoCatalogo(): boolean {
  return Object.keys(ESITI).every((c) => Object.prototype.hasOwnProperty.call(FAMIGLIA_DI, c));
}
