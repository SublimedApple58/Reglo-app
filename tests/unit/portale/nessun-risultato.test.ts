/**
 * REG-882 piano 018 (Hiro 30/12): «nessun risultato» è un esito normale SOLO con le frasi del Portale viste
 * sul vero, intere. Ogni altro testo resta un'escalation.
 */
import { FRASE_NESSUN_RISULTATO_NEL_TESTO, nessunRisultato } from "@/lib/portale/bot/regole";

describe("nessunRisultato", () => {
  it.each([
    "Nessun elemento presente in archivio per il criterio di ricerca selezionato",
    "Non è presente nessun dato in archivio per il criterio di ricerca selezionato.",
    "Non e' presente nessun dato in archivio per il criterio di ricerca selezionato",
    "Non ci sono verbali associati al candidato.",
    "  Nessun elemento presente in archivio   per il criterio di ricerca selezionato ",
  ])("riconosciuta: %s", (m) => expect(nessunRisultato(m)).not.toBeNull());

  it.each([
    "10 elementi trovati.",
    "0 elementi",
    "nessun dato",
    "Nessun candidato prenotato",
    "La ricerca non ha restituito richieste",
    "Errore: Nessun elemento presente in archivio per il criterio di ricerca selezionato",
    "Non è presente nessun dato in archivio per il criterio di ricerca selezionato. Riprovare più tardi",
  ])("NON riconosciuta (resta escalation): %s", (m) => expect(nessunRisultato(m)).toBeNull());

  it("nel testo della pagina si prende solo la frase intera", () => {
    expect(FRASE_NESSUN_RISULTATO_NEL_TESTO.exec("Ricerca\nNon è presente nessun dato in archivio per il criterio di ricerca selezionato.\nIndietro")?.[0]).toBe(
      "Non è presente nessun dato in archivio per il criterio di ricerca selezionato.",
    );
    expect(FRASE_NESSUN_RISULTATO_NEL_TESTO.exec("Non è presente nessun dato")).toBeNull();
  });
});
