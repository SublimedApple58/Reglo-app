/**
 * REG-882 — riscontro all'utente per gli esiti del bot del Portale (piano 015).
 *
 * Non è ancora collegato a nessuna schermata: lo useranno le schermate del Gestionale quando il bot
 * verrà collegato. Testi decisi da Tiziano il 25/12 per il Portale non disponibile; gli orari del
 * Call Center sono quelli scritti sulla pagina vera [VERO 25/12 10:57].
 */
import type { EsitoBot } from "./esegui";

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

type TipoKo = Extract<EsitoBot<unknown>, { ok: false }>["tipo"];

/** Il riscontro di un esito non riuscito. Mai dettagli tecnici né dati del Portale nel testo. */
export function riscontroBot(tipo: TipoKo): RiscontroBot {
  switch (tipo) {
    case "portale-non-disponibile":
      return {
        titolo: "Portale dell'Automobilista non disponibile",
        testo: `Il Portale dell'Automobilista al momento non è disponibile. Non dipende da Reglo: riproveremo in automatico. ${CALL_CENTER_PORTALE}`,
        riprovaDaSolo: true,
        daGuardare: false,
      };
    case "sistema":
      return {
        titolo: "Portale dell'Automobilista con problemi",
        testo: "Il Portale dell'Automobilista ha risposto con un errore. Non dipende da Reglo: riproveremo in automatico.",
        riprovaDaSolo: true,
        daGuardare: false,
      };
    case "sessione":
    case "app-scaduta":
      return { titolo: "Accesso al Portale da rinnovare", testo: "L'accesso al Portale è scaduto. Riproveremo in automatico.", riprovaDaSolo: true, daGuardare: false };
    case "login":
      return {
        titolo: "Accesso al Portale non riuscito",
        testo: "Non siamo riusciti ad accedere al Portale dell'Automobilista. Controlla le credenziali nelle impostazioni del Gestionale.",
        riprovaDaSolo: false,
        daGuardare: false,
      };
    case "blocco":
      return {
        titolo: "Portale in pausa",
        testo: "Il Portale dell'Automobilista ha messo in pausa le richieste. Ci fermiamo per un po' e ti avvisiamo quando riprendiamo.",
        riprovaDaSolo: false,
        daGuardare: true,
      };
    default:
      return { titolo: "Lettura dal Portale non riuscita", testo: "La lettura dal Portale non è andata a buon fine. Ci stiamo guardando noi.", riprovaDaSolo: false, daGuardare: true };
  }
}
