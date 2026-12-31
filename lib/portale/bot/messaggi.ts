/**
 * REG-882 — riscontro all'utente per gli esiti del bot del Portale (piano 015).
 *
 * Non è ancora collegato a nessuna schermata: lo useranno le schermate del Gestionale quando il bot
 * verrà collegato. Testi decisi da Tiziano il 25/12 per il Portale non disponibile; gli orari del
 * Call Center sono quelli scritti sulla pagina vera [VERO 25/12 10:57].
 */
import type { CodiceEsito } from "./esiti";

export const CALL_CENTER_PORTALE = "Call Center del Portale dell'Automobilista: dal lunedì al venerdì 8–20, il sabato 8–14.";

export type RiscontroBot = {
  /** Titolo breve, una riga. */
  titolo: string;
  testo: string;
  /** Il bot riproverà da solo: nell'interfaccia niente «Riprova» da premere. */
  riprovaDaSolo: boolean;
  /** Serve che qualcuno di Reglo guardi (errore nostro o pagina che non conosciamo). */
  daGuardare: boolean;
};

/** Il riscontro di un esito non riuscito. Mai dettagli tecnici né dati del Portale nel testo. */
export function riscontroBot(tipo: CodiceEsito): RiscontroBot {
  const portale = (titolo: string, testo: string): RiscontroBot => ({ titolo, testo, riprovaDaSolo: true, daGuardare: false });
  const titolare = (titolo: string, testo: string): RiscontroBot => ({ titolo, testo, riprovaDaSolo: false, daGuardare: false });
  const noi = (titolo: string, testo: string): RiscontroBot => ({ titolo, testo, riprovaDaSolo: false, daGuardare: true });
  switch (tipo) {
    case "portale-non-disponibile":
      return portale("Portale dell'Automobilista non disponibile", `Il Portale dell'Automobilista al momento non è disponibile. Non dipende da Reglo: riproveremo in automatico. ${CALL_CENTER_PORTALE}`);
    case "sistema":
      return portale("Portale dell'Automobilista con problemi", "Il Portale dell'Automobilista ha risposto con un errore. Non dipende da Reglo: riproveremo in automatico.");
    case "dettaglio-non-aperto":
      return portale("Portale dell'Automobilista con problemi", "Il Portale dell'Automobilista non ha aperto il dettaglio richiesto. Non dipende da Reglo: riproveremo più tardi.");
    case "sessione":
    case "app-scaduta":
      return portale("Accesso al Portale da rinnovare", "L'accesso al Portale è scaduto. Riproveremo in automatico.");
    case "app-non-disponibili":
      return noi("Servizi del Portale non raggiungibili", "Il Portale dell'Automobilista accetta l'accesso ma rimanda alla pagina iniziale invece di aprire i servizi. Non dipende da Reglo: lo stiamo controllando.");
    case "servizio-assente":
      return noi("Servizio del Portale non disponibile", "Il Portale dell'Automobilista oggi non mostra il servizio che serve (per esempio la prenotazione degli esami). Non dipende da Reglo: lo stiamo controllando.");
    case "credenziali":
      return titolare("Credenziali del Portale rifiutate", "Il Portale dell'Automobilista ha rifiutato utente o password. Controllale nelle impostazioni del Gestionale.");
    case "utenza-bloccata":
      return titolare("Utenza del Portale bloccata", "L'utenza del Portale dell'Automobilista risulta bloccata o disattivata. Va sbloccata sul Portale.");
    case "password-scaduta":
      return titolare("Password del Portale scaduta", "La password del Portale dell'Automobilista è scaduta: cambiala sul Portale e aggiornala nel Gestionale.");
    case "pin-errato":
      return titolare("PIN del Portale rifiutato", "Il Portale dell'Automobilista ha rifiutato il PIN. Controllalo nelle impostazioni del Gestionale.");
    case "pin-bloccato":
      return titolare("PIN del Portale bloccato", "Il PIN del Portale dell'Automobilista è bloccato. Va sbloccato sul Portale.");
    case "pin-mancante":
      return titolare("Manca il PIN del Portale", "Per questa operazione serve il PIN del Portale dell'Automobilista: inseriscilo nelle impostazioni del Gestionale.");
    case "blocco":
      return noi("Portale in pausa", "Il Portale dell'Automobilista ha messo in pausa le richieste. Ci fermiamo per un po' e ti avvisiamo quando riprendiamo.");
    case "non-prenotabile":
      return titolare("Candidato già prenotato", "Il candidato ha già una prenotazione sul Portale: non se ne può aprire un'altra da qui.");
    case "criteri-insufficienti":
    case "unita-contabile-non-98":
    case "finestra-troppo-lunga":
    case "vietato":
    case "captcha":
    case "login":
    case "escalation":
      return noi("Lettura dal Portale non riuscita", "La lettura dal Portale non è andata a buon fine. Ci stiamo guardando noi.");
  }
}
