/**
 * Tabelle FINTE del Portale (REG-882, piano 014): nessun dato vero. Campi e
 * formati dai WSDL Richiesta Patenti v1.7; le intestazioni sono ipotesi (🟡) da
 * sostituire in W0 con quelle salvate dalle pagine vere col PIN.
 */
import type { PortaleTable } from "@/lib/portale/reading/parse";

/** `ricercaRichiestaEsame` → `DettaglioRichiestaType`. */
export const RICERCA_RICHIESTE: PortaleTable = {
  headers: ["Marca operativa / Protocollo", "Codice pagamento", "Stato richiesta", "Data inserimento", "Codice operatore", "Cognome", "Nome", "Foto", "Firma"],
  rows: [
    ["98TOA12345", "C-0001", "ATTIVO", "02/12/2026", "A123", "Rossi", "Giulia", "S", "S"],
    ["EATO000123", "", "Pagamento da ripetere", "05/12/2026", "A123", "BIANCHI", "MARCO", "S", "N"],
    ["98TOB54321", "C-0002", "BLOCCATO_REVERSIBILE", "2026-12-07", "A123", "Verdi", "Anna", "N", "N"],
    ["", "", "", "", "", "", "", "", ""],
  ],
};

/** Variante con colonne separate e una colonna sanitaria che non va letta. */
export const RICERCA_RICHIESTE_B: PortaleTable = {
  headers: ["Marca", "Protocollo", "Stato", "Inserita il", "Codice fiscale", "Cognome", "Nome", "Visita medica"],
  rows: [["98TOA12345", "EATO000777", "Attivo", "02.12.2026", "rssglu05a41l219x", "Rossi", "Giulia", "lenti obbligatorie"]],
};

/** `ricercaFoglioRosaStampa` → `DettaglioFoglioRosaType` (+ scadenza da `DatiFoglioRosaType`). */
export const FOGLI_ROSA: PortaleTable = {
  headers: ["Marca operativa foglio rosa", "Statino", "Data emissione", "Data scadenza", "Cognome", "Nome"],
  rows: [
    ["98TOA12345", "AB12CD", "10/12/2026", "10/12/2027", "ROSSI", "GIULIA"],
    ["98TOZ99999", "XX", "11/12/2026", "", "ESTRANEO", "MARIO"],
  ],
};

/** `dettaglioEsercitazioniGuida` → `EsercitazioniType`. */
export const ESERCITAZIONI: PortaleTable = {
  headers: ["Tipo esercitazione", "Ora", "Targa veicolo", "Data esercitazione", "Ora inizio", "Durata", "Istruttore"],
  rows: [
    ["A", "1", "GA 123 BC", "15/12/2026", "9.00", "60", "Luca De Santis"],
    ["B", "2", "GA123BC", "16/12/2026", "14:30", "45", "Luca De Santis"],
  ],
};

/** SUPE (nessun WSDL): colonne ipotizzate. */
export const PRENOTAZIONI: PortaleTable = {
  headers: ["Tipo prova", "Data esame", "Ora", "Sede", "Cognome", "Nome", "Codice fiscale", "Esito"],
  rows: [
    ["Teoria", "20/01/2027", "08:30", "Torino", "Rossi", "Giulia", "RSSGLU05A41L219X", ""],
    ["Guida", "03/03/2027", "10.15", "Torino", "Bianchi", "Marco", "", "Idoneo"],
  ],
};

/**
 * SUPE, sedute d'esame: intestazioni VERE (W0 23/12, 19 colonne, comprese le
 * tre senza nome), valori inventati con la stessa forma.
 */
const SESSION_HEADERS = ["Sel.", "", "", "Data Ses.", "Limite Pren.", "Esame", "F.O", "Ufficio Prov.", "Loc.", "Aula", "Turni", "Turno perAssenti", "Esam.", "Cand. Poss.", "Cand. Pren.", "Cand. Poss. Aut.", "Cand. Pren. Aut.", "Desc. Località", "Stato"];
export const SEDUTE_ESAME: PortaleTable = {
  headers: SESSION_HEADERS,
  rows: [
    ["", "", "XY", "12/01/2027", "05/01/2027", "GUIDA", "N", "to", "12345", "1", "2", "", "1", "12", "7", "4", "1", "VIA DI PROVA 1 TORINO", "APERTA"],
    ["", "", "XY", "14/01/2027", "07/01/2027", "QUIZ", "N", "TO", "12", "3", "1", "", "2", "30", "30", "6", "6", "SEDE DI PROVA 99 TORINO", "CHIUSA"],
    ["", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", ""],
  ],
};
