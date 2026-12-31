/**
 * REG-882 — cosa vede l'utente di un'operazione in coda (piano 018 §5, fase 5). Funzioni pure: dall'operazione
 * e dall'interruttore alla riga di stato, una sola frase. Regole UI: niente numero di tentativi, solo l'orario
 * del prossimo («Riproviamo alle 14:30»); la riga è grigia e calma, diventa nera con UNA azione solo quando
 * c'è qualcosa da fare (credenziali).
 */
import type { Operazione } from "@/lib/portale/coda/repo";

export type StatoInterruttoreVista = { stato: "chiuso" | "pausa" | "riapertura"; finoA: Date | null };

export type RigaDiStato =
  /** In corso sul Portale: la vista dice «ci pensa Reglo, puoi chiudere» (mai un bottone in attesa). */
  | { tipo: "in-corso" }
  | { tipo: "calma"; testo: string; annullabile: boolean }
  | { tipo: "azione"; testo: string; cta: { label: string; href: "impostazioni-portale" } }
  /** Finita bene o chiusa altrove (es. «da correggere» ha già la sua vista): niente riga. */
  | { tipo: "nessuna" };

const FUSO = "Europe/Rome";
const oraFmt = new Intl.DateTimeFormat("it-IT", { timeZone: FUSO, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const giornoFmt = new Intl.DateTimeFormat("it-IT", { timeZone: FUSO, year: "numeric", month: "2-digit", day: "2-digit" });
const giornoNomeFmt = new Intl.DateTimeFormat("it-IT", { timeZone: FUSO, weekday: "short", day: "numeric", month: "short" });

/** «alle 14:30», «domani alle 9:00», «lun 4 gen alle 9:00» (ora di Roma). */
export function quando(d: Date, now: Date): string {
  const ora = oraFmt.format(d).replace(/^0(\d)/, "$1");
  const g = giornoFmt.format(d);
  if (g === giornoFmt.format(now)) return `alle ${ora}`;
  if (g === giornoFmt.format(new Date(now.getTime() + 24 * 3_600_000))) return `domani alle ${ora}`;
  return `${giornoNomeFmt.format(d).replace(".", "")} alle ${ora}`;
}

export function rigaDiStato(op: Pick<Operazione, "stato" | "tentativi" | "prossimoTentativo" | "ultimaFamiglia" | "ultimoEsito">, sw: StatoInterruttoreVista | null, now: Date): RigaDiStato {
  switch (op.stato) {
    case "in-corso":
      return { tipo: "in-corso" };
    case "in-coda": {
      const pausa = sw && sw.stato !== "chiuso";
      // Mai provata e niente pausa: sta per partire, come «in corso».
      if (!pausa && op.tentativi === 0 && (!op.prossimoTentativo || op.prossimoTentativo <= now)) return { tipo: "in-corso" };
      const prossimo = [op.prossimoTentativo, sw?.stato === "pausa" ? sw.finoA : null].filter((x): x is Date => Boolean(x)).sort((a, b) => b.getTime() - a.getTime())[0];
      const coda = prossimo && prossimo > now ? `Riproviamo ${quando(prossimo, now)}.` : "Riproviamo appena possibile.";
      const testo = pausa ? `Il Portale dell'Automobilista è in difficoltà. ${coda}` : `Il Portale dell'Automobilista non risponde. ${coda}`;
      return { tipo: "calma", testo, annullabile: true };
    }
    case "da-verificare":
      return { tipo: "calma", testo: "Stiamo controllando sul Portale se l'invio è arrivato.", annullabile: false };
    case "da-sistemare":
      return { tipo: "azione", testo: "La password del Portale non è più valida. Aggiornala per far ripartire le operazioni.", cta: { label: "Aggiorna la password", href: "impostazioni-portale" } };
    case "ferma":
      return {
        tipo: "calma",
        testo:
          op.ultimaFamiglia === "A" || op.ultimaFamiglia === "B"
            ? "Il Portale non ha risposto per troppo tempo: puoi farla dal Portale o chiamare il Call Center."
            : "Il Portale ha mostrato una pagina che non conosciamo: la controlliamo noi.",
        annullabile: false,
      };
    case "scaduta":
      return {
        tipo: "calma",
        testo: op.ultimoEsito === "scaduta-forse-arrivata" ? "Scaduta mentre controllavamo l'invio: verificalo sul Portale." : "Scaduta prima che il Portale tornasse disponibile.",
        annullabile: false,
      };
    default:
      return { tipo: "nessuna" };
  }
}

/** Cosa è, per l'elenco «Operazioni in attesa» (una parola o due, niente codici). */
const COSA: Record<string, string> = {
  servizi: "Lettura dei servizi",
  sedute: "Sedute d'esame",
  "situazione-candidati": "Situazione dei candidati",
  verbali: "Verbali",
  pagamenti: "Pagamenti",
  "dettaglio-seduta": "Dettaglio della seduta",
  "candidato-seduta": "Candidato di una seduta",
  "candidato-gruppo": "Candidato da prenotare",
  exam_request: "Richiesta d'esame",
  driving_lessons: "Guide obbligatorie",
  exam_booking: "Prenotazione d'esame",
  pagamento: "Pagamento",
};
export function cosaE(tipo: string): string {
  return COSA[tipo] ?? "Operazione sul Portale";
}

/** Riscritture delle frasi del bot in italiano normale (solo per il backoffice, piano 020 fase 5). */
const RISCRITTURE: [RegExp, string][] = [
  [/né la tabella dei pagamenti né una risposta «nessun risultato» nota/, "la pagina non mostra né la tabella né la frase «nessun risultato»"],
  [/né «nessun dato» né una tabella riconoscibile/, "la pagina non mostra né la frase «nessun dato» né una tabella che conosciamo"],
  [/risultati con colonne mai ricognite/, "ci sono risultati con colonne mai viste prima"],
  [/^tabella (.+) non trovata$/, "la pagina non mostra la tabella $1"],
  [/^elenco (.+) non trovato/, "la pagina non mostra l'elenco $1"],
  [/\(mai visto sul vero\)/, "(mai visto finora)"],
  [/\s*\(caso dubbio\)/, ""],
];

/**
 * Il motivo di un'escalation in italiano normale: «Pagamenti: la pagina non mostra …» invece di
 * «1 ricerca 2: né la tabella …». Toglie i prefissi dei passi del bot («1 pagamenti:», «2:»).
 */
export function motivoLeggibile(tipo: string, motivo: string): string {
  let m = motivo.trim();
  for (let i = 0; i < 3; i++) m = m.replace(/^\d+(?: [^:«»]{0,40})?:\s*/, "");
  for (const [re, con] of RISCRITTURE) m = m.replace(re, con);
  m = m.trim();
  if (!m) return cosaE(tipo);
  return `${cosaE(tipo)}: ${m.charAt(0).toLowerCase()}${m.slice(1)}`;
}

export type MotivoAvvisoVista = "troppo-a-lungo" | "tetto" | "scaduta" | "da-sistemare" | "da-correggere" | "dati-cambiati" | "sospesa" | "verifica-a-mano";

/** Testo dell'avviso nella campanella del Gestionale (uno per operazione). */
export function testoAvviso(motivo: MotivoAvvisoVista | string, cosa: string, perChi: string | null): string {
  const di = perChi ? ` di ${perChi}` : "";
  const oggetto = `${cosa.charAt(0).toLowerCase()}${cosa.slice(1)}${di}`;
  switch (motivo) {
    case "da-sistemare":
      return "La password del Portale non è più valida: le operazioni sono ferme finché non la aggiorni.";
    case "da-correggere":
      return `Il Portale ha rifiutato ${oggetto}: c'è un dato da correggere.`;
    case "dati-cambiati":
      return `I dati${di} sono cambiati dopo la conferma, quindi l'invio non è partito: ${oggetto}. Controlla e conferma di nuovo.`;
    case "sospesa":
    case "verifica-a-mano":
      return `Non riusciamo a capire se l'invio è arrivato al Portale: ${oggetto}. Controlla sul Portale prima di rifarlo.`;
    case "scaduta":
      return `${cosa}${di}: la scadenza è passata prima che il Portale tornasse disponibile.`;
    default:
      return `Il Portale dell'Automobilista non risponde da tempo: ${oggetto}, ancora in attesa. Se è urgente, puoi farla dal Portale o chiamare il Call Center (lun–ven 8–20, sab 8–14).`;
  }
}
