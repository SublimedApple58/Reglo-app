/**
 * REG-882 — catalogo UNICO degli esiti del bot del Portale (piano 016, fase 2).
 *
 * Ogni esito che il bot conosce ha un codice, chi ne è la causa e cosa fa chi lo chiama. Regola
 * (decisione 9 del piano 015): il bot non improvvisa. Tutto ciò che non è in questo catalogo diventa
 * `escalation`, cioè un passaggio esplicito all'agente supervisore con contesto e cattura mascherata
 * (`BotEscalation` in `escalation.ts`).
 *
 * Ogni esito dice da dove viene: [VERO] visto sul Portale vero (con la data), [FINTO] solo sul finto.
 */

/** Cosa fa chi chiama il bot. */
export type AzioneEsito =
  /** Guasto del Portale: si riprova più tardi da soli, nessun segno sulle credenziali. */
  | "riprova-dopo"
  /** La sessione è finita: l'operazione dopo farà UN login. */
  | "login-dopo"
  /** Credenziali o PIN da sistemare: niente nuovi tentativi finché il titolare non interviene. */
  | "stop-credenziali"
  /** 403/429 Radware: stop di tutto per quell'account (sezione 403 del piano 015). */
  | "stop-tutto"
  /** Il bot ha chiesto una cosa che non doveva (errore nostro): niente tentativi, si corregge il codice. */
  | "errore-nostro"
  /** Esito previsto dei dati, non un errore (es. candidato già prenotato). */
  | "nessuna"
  /** Il bot non è competente: passa all'agente supervisore. */
  | "agente";

export type CodiceEsito =
  | "portale-non-disponibile"
  | "sistema"
  | "credenziali"
  | "utenza-bloccata"
  | "password-scaduta"
  | "pin-errato"
  | "pin-bloccato"
  | "pin-mancante"
  | "sessione"
  | "app-scaduta"
  | "app-non-disponibili"
  | "servizio-assente"
  | "blocco"
  | "criteri-insufficienti"
  | "unita-contabile-non-98"
  | "finestra-troppo-lunga"
  | "dettaglio-non-aperto"
  | "non-prenotabile"
  | "vietato"
  | "captcha"
  | "login"
  | "escalation";

export type DefinizioneEsito = { causa: "portale" | "autoscuola" | "reglo" | "dati" | "sconosciuta"; azione: AzioneEsito; descrizione: string };

export const ESITI: Record<CodiceEsito, DefinizioneEsito> = {
  "portale-non-disponibile": {
    causa: "portale",
    azione: "riprova-dopo",
    descrizione: "«Il Portale dell'Automobilista non è momentaneamente disponibile» [VERO 24/12 22:08, 22:40; 25/12 10:57]",
  },
  sistema: { causa: "portale", azione: "riprova-dopo", descrizione: "Errore del Portale: eccezione LDAP al login [VERO 24/12 21:23], risposta 5xx, servizio non disponibile" },
  credenziali: { causa: "autoscuola", azione: "stop-credenziali", descrizione: "Il Portale ha rifiutato utente o password" },
  "utenza-bloccata": { causa: "autoscuola", azione: "stop-credenziali", descrizione: "Utenza del Portale bloccata o disattivata" },
  "password-scaduta": { causa: "autoscuola", azione: "stop-credenziali", descrizione: "Password del Portale scaduta: la cambia il titolare sul Portale" },
  "pin-errato": { causa: "autoscuola", azione: "stop-credenziali", descrizione: "Il Portale ha rifiutato il PIN [FINTO]" },
  "pin-bloccato": { causa: "autoscuola", azione: "stop-credenziali", descrizione: "PIN bloccato sul Portale [FINTO]" },
  "pin-mancante": { causa: "autoscuola", azione: "stop-credenziali", descrizione: "Il PIN non è stato inserito in Reglo" },
  sessione: { causa: "portale", azione: "login-dopo", descrizione: "Login ricomparso o HOME su `/` con pagina bianca [VERO 24/12 mattina e 18:27]" },
  "app-scaduta": { causa: "portale", azione: "riprova-dopo", descrizione: "L'app rimanda alla home pubblica anche dopo il rientro (scade dopo 10–15 minuti) [VERO 24/12 19:53]" },
  "app-non-disponibili": {
    causa: "portale",
    azione: "agente",
    descrizione:
      "Login (e PIN) accettati ma l'app rimanda alla home pubblica anche dopo l'unico rientro: Portale instabile o utenza frenata [VERO 28/12 12:40–12:55, Tiziano a mano: ogni voce di «Accesso ai servizi» e SUPE dopo il PIN tornavano alla home]. Stop, escalation, nessun nuovo tentativo.",
  },
  "servizio-assente": {
    causa: "portale",
    azione: "agente",
    descrizione:
      "Login accettato, ma dopo «Accesso ai servizi» la voce dell'app (es. «Sistema Unico Prenotazione Esame») non c'è nell'area riservata [VERO 31/12 09:03 e 09:05]. Servizio fermo o percorso cambiato: stop, escalation all'agente col testo dell'eventuale avviso (pagina e «Comunicazione di servizio»), nessun nuovo tentativo.",
  },
  blocco: { causa: "portale", azione: "stop-tutto", descrizione: "403 Radware [VERO 24/12 12:38]" },
  "unita-contabile-non-98": {
    causa: "reglo",
    azione: "errore-nostro",
    descrizione:
      "Richiesta Esame → Gestione: «L'unita' contabile della marca operativa ricercata deve essere 98» [VERO 28/12 14:54]. Il bot rifà la ricerca UNA volta con «Estensione Ricerca Unita' Contabile Non 98» spuntata (filtro, non retry); se torna ancora, si ferma qui",
  },
  "criteri-insufficienti": {
    causa: "reglo",
    azione: "errore-nostro",
    descrizione: "Ricerca senza Marca Operativa, Patente, Codice Fiscale o dati anagrafici: il Portale la rifiuta [VERO 24/12, Richiesta Esame → Gestione]",
  },
  "finestra-troppo-lunga": {
    causa: "reglo",
    azione: "errore-nostro",
    descrizione:
      "Ricerca con più di 7 giorni: I miei pagamenti «… un intervallo di tempo di una settimana» [VERO 24/12]; Situazione Candidati PRENOTATI «… il range tra loro non può superare 7 giorni.» [VERO 30/12]",
  },
  "dettaglio-non-aperto": {
    causa: "portale",
    azione: "riprova-dopo",
    descrizione: "«Dettaglio» → `…viewErrorSelectingElement…` (guasto intermittente, causa non dimostrata) [VERO 24/12 20:43, Situazione con GUIDA]",
  },
  "non-prenotabile": { causa: "dati", azione: "nessuna", descrizione: "Il candidato ha già una prenotazione: nella riga c'è solo «Dettaglio Prenotazione» [VERO 24/12 13:54]" },
  vietato: { causa: "reglo", azione: "errore-nostro", descrizione: "Il flusso avrebbe toccato un tasto, un link o un invio fuori dalle regole" },
  captcha: { causa: "portale", azione: "agente", descrizione: "La pagina chiede un CAPTCHA (Tariffario dei pagamenti) [VERO 24/12]: il bot non lo affronta mai" },
  login: { causa: "sconosciuta", azione: "agente", descrizione: "Login non riuscito per un motivo che il bot non conosce (pagina inattesa, nessuna risposta)" },
  escalation: { causa: "sconosciuta", azione: "agente", descrizione: "Pagina, messaggio o tabella che il bot non conosce" },
};

/** Gli esiti che passano all'agente supervisore. */
export const daAgente = (c: CodiceEsito) => ESITI[c].azione === "agente";

/** Esito del login del reader (`PortaleLoginResult.outcome`) → codice del catalogo. */
export function esitoDelLogin(outcome: string | undefined, messaggio: string | null | undefined): CodiceEsito {
  switch (outcome) {
    case "portal-system-error":
      return /non (è|e') momentaneamente disponibile/i.test(messaggio ?? "") ? "portale-non-disponibile" : "sistema";
    case "firewall-blocked":
      return "blocco";
    case "credentials-rejected":
      return "credenziali";
    case "account-locked":
      return "utenza-bloccata";
    case "password-expired":
      return "password-scaduta";
    case "pin-rejected":
      return "pin-errato";
    case "pin-locked":
      return "pin-bloccato";
    case "pin-unavailable":
      return "pin-mancante";
    case "pin-timeout":
      return "sistema";
    default:
      return "login";
  }
}

/** Messaggi del Portale che il bot conosce, con il loro esito. Tutto il resto è `escalation`. */
export const MESSAGGI_NOTI: { re: RegExp; esito: CodiceEsito }[] = [
  // [VERO 24/12] Richiesta Esame → Gestione con le sole date.
  { re: /necessario popolare in alternativa o la Marca Operativa/i, esito: "criteri-insufficienti" },
  // [VERO 28/12 14:54] Richiesta Esame, ricerca per Marca Operativa.
  { re: /unita'? contabile della marca operativa ricercata deve essere 98/i, esito: "unita-contabile-non-98" },
  // [VERO 24/12] I miei pagamenti con 8 giorni o con i filtri di default.
  { re: /intervallo di tempo di una settimana/i, esito: "finestra-troppo-lunga" },
  // [VERO 30/12 13:46] Situazione Candidati PRENOTATI con ±7 giorni (15): testo semplice, niente tabella.
  { re: /il range tra loro non pu(ò|o'|o) superare 7 giorni/i, esito: "finestra-troppo-lunga" },
  { re: /Il Portale dell.Automobilista non (è|e') momentaneamente disponibile/i, esito: "portale-non-disponibile" },
  { re: /captcha/i, esito: "captcha" },
];

export function esitoDelMessaggio(testo: string): CodiceEsito | null {
  return MESSAGGI_NOTI.find((m) => m.re.test(testo))?.esito ?? null;
}
