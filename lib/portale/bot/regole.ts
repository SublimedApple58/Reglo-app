/**
 * REG-882 — BOT del Portale, regole fisse (piano 015, fase 1). File puro.
 *
 * Il bot fa SOLO letture, tutte a clic, come una persona:
 * - nessun indirizzo digitato (il browser parte dalla home e da lì si clicca);
 * - mai un tasto o un link di scrittura, stampa o esportazione (elenco qui sotto);
 * - la rete del browser (`openPortaleBrowser`) blocca comunque ogni POST che non
 *   sia login, PIN, passaggio SSO o una ricerca/dettaglio ammessa per nome.
 *
 * Legenda dei commenti in tutta la cartella:
 * - [VERO gg/mm hh:mm] = passo visto e riuscito sul Portale vero (giro della ricognizione);
 * - [FINTO] = passo provato solo sul Portale finto (`tests/helpers/portale/portale-finto-bot.ts`).
 */

/**
 * Tasti e link che il bot non preme MAI, qualunque sia il flusso (piano 015, regole ferme).
 * Si confrontano con l'etichetta visibile (valore, testo, alt o title), senza maiuscole.
 * «Nuova Prenotazione» NON è qui: è un GET che apre l'elenco delle sessioni [VERO 24/12 17:14].
 */
export const TASTI_VIETATI: readonly RegExp[] = [
  /^conferma/i, // prenotazione (Create_saveNewElement), carrello, PIN escluso (lo invia `submitPin`)
  /salva/i,
  /invia|inoltra/i,
  /procedi con il pagamento|paga\b|pagamento$/i,
  /genera|crea\b|crea avviso/i,
  /^stampa|ristampa/i, // Foglio Rosa: «Stampa» ha chiuso la sessione [VERO 24/12 18:21]
  /elimina|cancella/i,
  /^modifica/i,
  /anteprima/i, // «Anteprima Patente» (creaAnteprima)
  /nuovo rec\.? credito|rec\. credito/i,
  /^visualizza$/i, // Prenotazione → Gestione «Visualizza»: apre il dettaglio con «Genera pdf TT2112» [VERO 28/12 10:56]; solo con un via apposito
  /esporta|excel|pdf|scarica/i,
  /aggiungi|carrello/i,
  /riscatta|adesione|voucher/i,
  /^storia$/i,
  /^annulla$/i, // svuota la ricerca: non serve al bot
  /logout|\besci\b/i,
];

/** Indirizzi di link che il bot non segue mai (anche se l'etichetta sembra innocua). */
// Nota: «/sistema-pagamenti/» è l'app dei pagamenti e si legge; vietati solo i suoi passi di pagamento.
export const LINK_VIETATI = /(stampa|ristampa|logout|logoff|esporta|export|excel|pdf|crea[A-Z_]|creaAnteprima|salva|save|elimin|delete|conferm|insert|inserimento|\/paga\b|pagamentoContoTerzi|\/pratica\/nuova|carrello|voucher|rimborsi)/i;

export function tastoVietato(etichetta: string): boolean {
  const t = etichetta.replace(/\s+/g, " ").trim();
  if (!t) return false;
  return TASTI_VIETATI.some((r) => r.test(t));
}

export function linkVietato(href: string): boolean {
  if (!href) return false;
  if (/^javascript:/i.test(href.trim())) return true;
  try {
    const u = new URL(href, "http://x");
    return LINK_VIETATI.test(u.pathname);
  } catch {
    return LINK_VIETATI.test(href);
  }
}

/**
 * Bottoni d'invio (Struts `action:…`) che il bot preme, uno per passo. Sono letture: ricerche,
 * dettagli e il passo «Avanti» verso il riepilogo della prenotazione, che non riserva posti
 * [VERO 24/12 17:4x]. Ognuno deve essere ammesso anche dalla rete (`SEARCH_SUBMIT`/`DETAIL_SUBMIT`
 * in `reader.ts`): qui c'è l'elenco chiuso di quelli che il codice usa.
 */
export const INVII_DEL_BOT = {
  situazioneRicerca: "action:ReadSituazioneCandidati_pagingSituazioneCandidati",
  situazioneDettaglio: "action:SelectSituazioneCandidati_viewElementSituazioneCandidati",
  approvateRicerca: "action:Read_paging",
  approvateDettaglio: "action:Select_listCandidati",
  prenCandidatoRicerca: "action:Read_paging",
  nuovaPrenotazioneAvanti: "action:SelectSessione_viewPrenotazioneToInsert",
  verbaliRicerca: "action:ReadConseguimento_pagingConseguimento",
  // [VERO 28/12] «Dettaglio» del verbale (sola lettura, via di Tiziano a armarlo). NON lo vieta INVII_VIETATI.
  verbaliDettaglio: "action:Select_viewDetailVerbale",
  praticaRicerca: "action:Read_paging",
  prenotazioniPatenteRicerca: "action:Read_paging",
  // [VERO 24/12] Sessioni Quiz Interne e Sessioni Guide - Orali - Scritti: «Ricerca» = `action:Read_paging`.
  quizInterneRicerca: "action:Read_paging",
  guideOraliRicerca: "action:Read_paging",
  // [VERO 25/12 giro 53] Esercitazioni di Guida: «Ricerca».
  esercitazioniRicerca: "action:SearchEsGuida_pagingEsercitazioniGuida",
} as const;

/** Invii che il bot NON fa mai: se il codice li cercasse, si ferma (difesa in più oltre alla rete). */
// [VERO 28/12 10:56] Nel dettaglio di «Visualizza»: «Genera pdf TT2112» = `Visualizza_stampaDocumentoAgenzia`
// (coperto da «stampa»), «Anteprima» = `Update_creaAnteprima` (coperto da «Update_»).
export const INVII_VIETATI = /^action:(Create_|Update_|Delete_|Insert|.*save|.*Save|.*stampa|.*Stampa|.*crea|.*Crea|Select_viewElement$|Select_newRecuperoCredito|Select_viewEditingElement|SelectCandidato_)/;

export function invioAmmesso(nome: string): boolean {
  return (Object.values(INVII_DEL_BOT) as string[]).includes(nome) && !INVII_VIETATI.test(nome);
}

/** Pagina di servizio del Portale: conta come errore di sistema (Tiziano, 24/12 22:10). */
export const SERVIZIO_NON_DISPONIBILE = /non (è|e') momentaneamente disponibile|momentaneamente non disponibile|servizio (temporaneamente |momentaneamente )?non disponibile/i;

/**
 * La pagina «Il Portale dell'Automobilista non è momentaneamente disponibile» [VERO 24/12 22:08, 22:40;
 * 25/12 10:57, vista anche da Tiziano a mano]: indirizzo `/prenotazione` senza menu, titolo
 * «Titolo pagina - Il portale dell'Automobilista», il rimando al Call Center e un solo link
 * («Vai a Ministero delle Infrastrutture e dei Trasporti»).
 * Decisione di Tiziano (25/12): è un problema DEL PORTALE, non nostro. Esito a sé
 * (`portale-non-disponibile`): non è un login fallito, non blocca le credenziali, si riprova più tardi.
 */
export const PORTALE_NON_DISPONIBILE = /Il Portale dell.Automobilista non (è|e') momentaneamente disponibile/i;

/** Si riconosce dal testo, oppure da `/prenotazione` (senza nient'altro nel percorso) senza menu e col rimando al Call Center. */
export function paginaPortaleNonDisponibile(p: { percorso: string; testo: string; conMenu: boolean }): boolean {
  if (PORTALE_NON_DISPONIBILE.test(p.testo)) return true;
  return /^\/prenotazione\/?$/.test(p.percorso) && !p.conMenu && /Call Center/i.test(p.testo) && SERVIZIO_NON_DISPONIBILE.test(p.testo);
}

/** Dopo quanto il bot riprova da solo quando il Portale non è disponibile. */
export const RIPROVA_PORTALE_NON_DISPONIBILE_MS = 30 * 60_000;

/**
 * Risposte «nessun risultato» del Portale: NON sono errori, la ricerca è andata e non ha trovato niente.
 * Valgono SOLO queste frasi, viste sul vero e intere (Hiro 30/12: «nessun risultato» è un esito normale
 * solo se il messaggio è riconosciuto con certezza; ogni altro testo resta un'escalation):
 * - [VERO 24/12] «Nessun elemento presente in archivio per il criterio di ricerca selezionato»
 *   (Esercitazioni di Guida, Richiesta Esame);
 * - [VERO 24/12, 28/12] «Non è presente nessun dato in archivio per il criterio di ricerca selezionato.»
 *   (sedute, Situazione Candidati PRENOTATI);
 * - [VERO 24/12] «Non ci sono verbali associati al candidato.» (Dettaglio Prenotazione).
 * Prima c'erano anche «nessun dato» e «0 elementi» da soli: troppo larghi («10 elementi trovati»).
 */
const FRASI_NESSUN_RISULTATO = [
  /^nessun elemento presente in archivio per il criterio di ricerca selezionato\.?$/i,
  /^non (è|e'|e`) presente nessun dato in archivio per il criterio di ricerca selezionato\.?$/i,
  /^non ci sono verbali associati al candidato\.?$/i,
];

/** La frase del Portale se il messaggio è, per intero, una risposta «nessun risultato» nota; sennò null. */
export function nessunRisultato(messaggio: string): string | null {
  const m = messaggio.replace(/\s+/g, " ").trim();
  return FRASI_NESSUN_RISULTATO.some((r) => r.test(m)) ? m : null;
}

/** Dove cercare la frase anche fuori dai riquadri dei messaggi (un semplice paragrafo [VERO 24/12]). */
export const FRASE_NESSUN_RISULTATO_NEL_TESTO =
  /nessun elemento presente in archivio per il criterio di ricerca selezionato\.?|non (è|e'|e`) presente nessun dato in archivio per il criterio di ricerca selezionato\.?|non ci sono verbali associati al candidato\.?/i;

/** Data in formato del Portale (gg/mm/aaaa), nel fuso di Roma. */
export function dataPortale(d: Date): string {
  const p = new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", day: "2-digit", month: "2-digit", year: "numeric" }).formatToParts(d);
  const v = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  return `${v("day")}/${v("month")}/${v("year")}`;
}

/** Data ISO (aaaa-mm-gg) nel fuso di Roma, per i campi `type=date` del Portale dei pagamenti. */
export function dataIso(d: Date): string {
  const [g, m, a] = dataPortale(d).split("/");
  return `${a}-${m}-${g}`;
}

export function piuGiorni(d: Date, giorni: number): Date {
  return new Date(d.getTime() + giorni * 86_400_000);
}

/**
 * I miei pagamenti accetta al massimo 7 giorni compresi gli estremi [VERO 24/12: 18→24 ok, 17→24 rifiutato].
 * Restituisce le finestre [da, a] che coprono l'intervallo, dalla più recente.
 */
/** [VERO 30/12 13:46] Situazione Candidati PRENOTATI: «… il range tra loro non può superare 7 giorni.» (testo semplice). */
export const RANGE_OLTRE_SETTE_GIORNI = /il range tra loro non pu(ò|o'|o) superare 7 giorni/i;

export function finestreDiSetteGiorni(da: Date, a: Date): { da: Date; a: Date }[] {
  const out: { da: Date; a: Date }[] = [];
  let fine = a;
  const inizio = dataIso(da);
  while (dataIso(fine) >= inizio) {
    const iniz = piuGiorni(fine, -6);
    out.push({ da: dataIso(iniz) < inizio ? da : iniz, a: fine });
    fine = piuGiorni(iniz, -1);
  }
  return out;
}
