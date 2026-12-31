/**
 * REG-882 — pagine FINTE per il BOT del Portale (piano 015, fase 1), dentro `startPortaleFinto`
 * con lo scenario `bot: true`.
 *
 * Etichette, percorsi e nomi dei bottoni sono quelli delle strutture mascherate della ricognizione
 * del 24/12 (`plans/gestionale/ricognizione/*`). I nomi dei campi del dettaglio della pratica e
 * l'HTML esatto sono inventati (sul vero non si sono salvati). Dati tutti inventati.
 *
 * Trappole: ogni invio di scrittura (Conferma, Modifica, Anteprima, Visualizza…) viene annotato in
 * `scritture` e risponde 500; «Stampa» del Foglio Rosa chiude la sessione, come sul vero.
 */
export type BotFintoCtx = {
  method: string;
  path: string;
  query: URLSearchParams;
  body: URLSearchParams | null;
  pinOk: boolean;
  /** Chiude la sessione del Portale (come «Stampa» del Foglio Rosa sul vero). */
  chiudiSessione: () => void;
  scritture: string[];
  /** Scenario del bot. */
  opzioni: BotFintoOpzioni;
};

export type BotFintoOpzioni = {
  /** [VERO 31/12 09:03] l'elenco di «Accesso ai servizi» senza la voce SUPE; l'avviso sta in «Comunicazione di servizio». */
  supeAssente?: boolean;
  /** SUPE chiusa: pagina di servizio [VERO 24/12 22:08]. */
  supeChiusa?: boolean;
  /** Il Dettaglio di Situazione Candidati va sempre in errore (come sul vero il 24/12 20:43). */
  dettaglioSituazioneKo?: boolean;
  /** La ricerca di Situazione Candidati risponde con un messaggio d'errore mai visto (con un nome dentro, per la maschera). */
  messaggioIgnoto?: boolean;
  /** Sessioni Quiz Interne / Guide - Orali - Scritti ed Esercitazioni di Guida rispondono con righe (colonne mai viste sul vero). */
  righeMaiViste?: boolean;
  /** Tabelle su più pagine: Verifica Pagamenti «Pagina 1 di 2» [VERO 24/12, 11 righe], Situazione Candidati «Pagina 1 di 3» [FINTO]. */
  piuPagine?: boolean;
  /** I Miei Pagamenti: i campi data compaiono solo nelle prime N aperture della pagina (poi caso dubbio). */
  pagamentiCampiPerAperture?: number;
  /** Richiesta Esame: la Marca Operativa cercata è di un'unità contabile diversa da 98 [VERO 28/12 14:54]. */
  unitaNon98?: boolean;
  /**
   * Situazione Candidati PRENOTATI GUIDA: una pagina mai vista [FINTO, come il 30/12 12:47 sul vero: «tabella di
   * Situazione Candidati non trovata»]: un testo sconosciuto e una tabella con colonne diverse, con dati di persone.
   */
  situazionePrenotatiIgnota?: boolean;
  /**
   * Sessioni Approvate GUIDA [FINTO, forma del VERO 30/12]: tre sedute con la tabella dei turni vera
   * («Durata (in min.)»); la 1ª solo con candidati di altre autoscuole, la 2ª con 0 prenotati (sul vero mai vista:
   * tutte avevano 5–14 prenotati), la 3ª con un nostro candidato.
   */
  seduteGuida?: boolean;
  /** Situazione Candidati PRENOTATI: risponde SEMPRE con la frase dei 7 giorni, anche entro i 7 giorni [FINTO]. */
  situazioneRangeSempre?: boolean;
  /** I Miei Pagamenti: dopo la ricerca né tabella né «nessun elemento…», ma una frase mai vista [FINTO]. */
  pagamentiRispostaIgnota?: boolean;
};

export type BotFintoRisposta = { status: number; html: string; location?: string };

const pagina = (title: string, body: string) => `<!doctype html><html lang="it"><head><meta charset="utf-8"><title>${title}</title></head><body>${body}</body></html>`;
const esc = (v: string) => v.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const td = (c: string) => `<td>${c}</td>`;
const tabella = (headers: string[], rows: string[][], attrs = "") =>
  `<table ${attrs}><thead><tr>${headers.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map(td).join("")}</tr>`).join("")}</tbody></table>`;
/** Riga di modulo come sul vero: etichetta in una cella, campo nella cella dopo. */
const riga = (etichetta: string, campo: string) => `<tr><td><span class="label">${etichetta}</span></td><td>${campo}</td></tr>`;
const testo = (name: string, value = "", ro = false) => `<input type="text" name="${name}" value="${esc(value)}"${ro ? " readonly disabled" : ""}>`;
const tendina = (name: string, voci: string[], scelta?: string, extra = "") =>
  `<select name="${name}" ${extra}>${voci.map((v) => `<option${v === scelta ? " selected" : ""}>${esc(v)}</option>`).join("")}</select>`;
const invio = (name: string, value: string) => `<input type="submit" name="${name}" value="${value}">`;
const nessunDato = `<div class="actionMessage">Nessun elemento presente in archivio per il criterio di ricerca selezionato</div>`;

const AREA = "/web/portale-automobilista/homepage-professionista";

/**
 * Copia della pagina vera «non è momentaneamente disponibile» [VERO 25/12 10:57, `/prenotazione`; la stessa
 * il 24/12 alle 22:08 e alle 22:40, vista anche da Tiziano a mano]: titolo, intestazione, testo del Call
 * Center e l'unico link, parola per parola. Nessun menu, nessun campo, nessun bottone.
 */
export const PAGINA_PORTALE_NON_DISPONIBILE = pagina(
  "Titolo pagina - Il portale dell'Automobilista",
  `<header><a href="https://www.mit.gov.it/">Vai a Ministero delle Infrastrutture e dei Trasporti</a></header>
  <main><h1>Il Portale dell'Automobilista non è momentaneamente disponibile</h1>
  <p>Per informazioni sui servizi offerti, contatta il Call Center del Portale dell'Automobilista attivo dal lunedì al venerdì dalle 8.00 alle 20.00 e il sabato dalle 8.00 alle 14.00</p></main>`,
);
const HOME_PUBBLICA = "/web/portale-automobilista/home";

/** Elenco delle app in «Accesso ai servizi» [VERO 24/12 12:02], con gli ingressi che il finto sa aprire. */
const APP_SERVIZI: [string, string][] = [
  ["Invio Permessi UCO", "#"],
  ["Gestione punti patente", "#"],
  ["Pagamento pratiche online PagoPA", "/sistema-pagamenti/"],
  ["Ricevuta sostitutiva", "#"],
  ["Gestione PIN e Utenze", "#"],
  ["Avvisi per Autoscuole e Agenzie", "#"],
  ["Sistema Unico Prenotazione Esame", "/sso-entra-supe"],
  ["Richiesta patenti", "/sso-entra-patenti"],
  ["Rettifica Dati Anagrafici per Rinnovo Patente", "#"],
];

// [VERO 29/12 11:49, ipotesi del giro] «Accesso ai servizi» apre E chiude l'elenco: con l'elenco aperto,
// un altro clic lo richiude (la voce dell'app sparisce). Il bot clicca solo se l'elenco è chiuso.
const COMUNICAZIONE = "/web/portale-automobilista/comunicazione-di-servizio";
const areaRiservata = (conServizi: boolean, supeAssente = false) =>
  pagina(
    "Professionista",
    `<h1>Professionista</h1><p>Benvenuto AUTOSCUOLA FINTA</p>
    <nav><a href="${AREA}">Profilo</a><a href="${conServizi ? AREA : `${AREA}?servizi=1`}">Accesso ai servizi</a>
    ${conServizi ? `<ul id="servizi">${APP_SERVIZI.filter(([t]) => !supeAssente || t !== "Sistema Unico Prenotazione Esame").map(([t, h]) => `<li><a href="${h}">${t}</a></li>`).join("")}</ul>` : ""}
    <a href="#">Modulistica</a><a href="${COMUNICAZIONE}">Comunicazione di servizio</a></nav>
    <aside><h3>Info collegamento</h3><p>Ultimo collegamento: 24/12/2026 18:21</p></aside>`,
  );

// ---------------------------------------------------------------- SUPE
export const SUPE_BOT = {
  menu: "/prenotazione/menu/LoadMenu_execute.action",
  situazione: "/prenotazione/richiestaEmissioneDocumentoAbilitazioneEP/Read_initActionSituazioneCandidati.action",
  situazioneDettaglio: "/prenotazione/richiestaEmissioneDocumentoAbilitazioneEP/ReadSituazioneCandidati_pagingSituazioneCandidati.action",
  situazioneErrore: "/prenotazione/richiestaEmissioneDocumentoAbilitazioneEP/SelectSituazioneCandidati_viewErrorSelectingElement.action",
  approvate: "/prenotazione/disponibilitaSessioneEsameEP/Read_initActionSessioniQuizApprovate.action",
  approvateDettaglio: "/prenotazione/disponibilitaSessioneEsameEP/Read_paging.action",
  prenCandidato: "/prenotazione/prenotazioneCandidatoEP/Read_initAction.action",
  nuovaPrenotazione: "/prenotazione/prenotazioneCandidatoEP/Select_viewNuovaPrenotazione.action",
  dettaglioPrenotazione: "/prenotazione/prenotazioneCandidatoEP/Select_viewDetailElement.action",
  verbaliSvolti: "/prenotazione/sessioneEsameAbilitazioneEP/Read_initActionVerbaliSvoltiConseguimento.action",
  quizInterne: "/prenotazione/disponibilitaSessioneEsameEP/Read_initActionSessioniQuizInterne.action",
  guideOrali: "/prenotazione/disponibilitaSessioneEsameEP/Read_initActionSessioniGuideOrali.action",
};

const supeMenu = () => `<header><a href="${AREA}">Il portale dell'Automobilista</a><a href="${SUPE_BOT.menu}">Home</a><a href="#">Sessioni Guida Scadute</a></header>
<nav>
  <a href="#" class="titolo">Situazione Candidati</a><a href="${SUPE_BOT.situazione}?menu=1">Situazione Candidati</a>
  <a href="#" class="titolo">Pren. Esame da Candidato</a><a href="${SUPE_BOT.prenCandidato}">Pren. Esame da Candidato</a>
  <a href="#" class="titolo">Conseguimento Patente</a>
  <a href="${SUPE_BOT.quizInterne}">Sessioni Quiz Interne</a>
  <a href="${SUPE_BOT.guideOrali}">Sessioni Guide - Orali - Scritti</a>
  <a href="${SUPE_BOT.approvate}">Sessioni Approvate - Cons.</a>
  <a href="/prenotazione/disponibilitaSessioneEsameEP/Read_initActionSpostaDaSessione.action">Sposta Da Sessione - Cons.</a>
  <a href="${SUPE_BOT.verbaliSvolti}">Verbali Svolti - Cons.</a>
  <a href="#" class="titolo">Conseguimento CQC</a><a href="/prenotazione/x/Read_initActionSessioniQuizApprovateCqc.action">Sessioni Approvate - CQC</a>
</nav>`;
const supe = (title: string, body: string) => pagina(title, `${supeMenu()}<h2>${title}</h2>${body}`);

/** Righe aggregate di Situazione Candidati: [tipo esame, abilitazione, candidati]. */
const SITUAZIONE: { esame: "TEORIA" | "GUIDA"; abil: string; candidati: string[][] }[] = [
  { esame: "TEORIA", abil: "B", candidati: [["99XX000002", "ESEMPIO", "BETA", "XMPBTE90A01L219X", "01/12/2026", "01/06/2027", "B", "TEORIA"], ["99XX000003", "ESEMPIO", "GAMMA", "XMPGMM91A01L219X", "02/12/2026", "02/06/2027", "B", "TEORIA"]] },
  { esame: "TEORIA", abil: "AM", candidati: [["99XX000004", "ESEMPIO", "DELTA", "XMPDLT92A01L219X", "03/12/2026", "03/06/2027", "AM", "TEORIA"]] },
  { esame: "GUIDA", abil: "B", candidati: [["99XX000005", "ESEMPIO", "EPSILON", "XMPEPS93A01L219X", "04/11/2026", "04/05/2027", "B", "GUIDA"]] },
];

const SC = "richiestaEmissioneDocumentoAbilitazioneEPView.situazioneCandidatiBean";

function situazione(ctx: BotFintoCtx): BotFintoRisposta {
  const b = ctx.body;
  // [VERO 28/12 11:35] Con PRENOTATI, dopo la prima Ricerca: date della sessione e Tipo Esame QUIZ/GUIDA/ORALE/SCRITTO,
  // niente Stato Richiesta.
  const prenotati = b?.get(`${SC}.indicatoreStatoCandidati`) === "PRENOTATI";
  const altriPrenotati = `
    ${riga("Data Sess. (da)", testo(`${SC}.dataFrom`, b?.get(`${SC}.dataFrom`) ?? ""))}
    ${riga("Data Sess. (a)", testo(`${SC}.dataTo`, b?.get(`${SC}.dataTo`) ?? ""))}
    ${riga("Tipo Esame", tendina(`${SC}.indicatoreTipoProvaEsame`, ["QUIZ", "GUIDA", "ORALE", "SCRITTO"], b?.get(`${SC}.indicatoreTipoProvaEsame`) ?? undefined))}`;
  const filtri = `<table>
    ${riga("Tipo Sessione", tendina("richiestaEmissioneDocumentoAbilitazioneEPView.situazioneCandidatiBean.indicatoreTipoSessione", ["Selezionare", "CONSEGUIMENTO"], b?.get("richiestaEmissioneDocumentoAbilitazioneEPView.situazioneCandidatiBean.indicatoreTipoSessione") ?? undefined))}
    ${riga("Conseguimento Esame", tendina("richiestaEmissioneDocumentoAbilitazioneEPView.situazioneCandidatiBean.indicatoreConseguimentoEsame", ["Selezionare", "PATENTE", "CQC"], b?.get("richiestaEmissioneDocumentoAbilitazioneEPView.situazioneCandidatiBean.indicatoreConseguimentoEsame") ?? undefined))}
    ${riga("Ufficio Prov.", testo("uff", "TO", true))}
    ${riga("Stato Candidati", tendina("richiestaEmissioneDocumentoAbilitazioneEPView.situazioneCandidatiBean.indicatoreStatoCandidati", ["Selezionare", "DA PRENOTARE", "PRENOTATI"], b?.get("richiestaEmissioneDocumentoAbilitazioneEPView.situazioneCandidatiBean.indicatoreStatoCandidati") ?? undefined, `onchange="document.getElementById('altri').style.display=''"`))}
    <tbody id="altri" style="${b ? "" : "display:none"}">${prenotati ? altriPrenotati : `
    ${riga("Stato Richiesta", tendina("richiestaEmissioneDocumentoAbilitazioneEPView.situazioneCandidatiBean.indicatoreStatoRichiesta", ["ATTIVA", "SCADUTA"], b?.get("richiestaEmissioneDocumentoAbilitazioneEPView.situazioneCandidatiBean.indicatoreStatoRichiesta") ?? undefined))}
    ${riga("Tipo Esame", tendina("richiestaEmissioneDocumentoAbilitazioneEPView.situazioneCandidatiBean.indicatoreTipoProvaEsameDaPrenotare", ["TEORIA", "GUIDA"], b?.get("richiestaEmissioneDocumentoAbilitazioneEPView.situazioneCandidatiBean.indicatoreTipoProvaEsameDaPrenotare") ?? undefined))}`}
    </tbody></table>`;
  if (b?.has("action:SelectSituazioneCandidati_viewElementSituazioneCandidati")) {
    const sel = b.get("richiestaEmissioneDocumentoAbilitazioneEPView.situazioneCandidatiBean.selectRowId");
    const tipo = b.get("tipoEsame") ?? "TEORIA";
    const gruppo = SITUAZIONE.filter((g) => g.esame === tipo)[Number(sel)];
    if (ctx.opzioni.dettaglioSituazioneKo || !gruppo) return { status: 200, html: supe("Situazione Candidati", `<p>Selezionare un elemento</p>`) };
    return {
      status: 200,
      html: supe(
        "Situazione Candidati",
        `<form method="post" action="${SUPE_BOT.situazione}"><table>${riga("Ufficio Prov.", testo("u", "TORINO", true))}${riga("Tipo Esame", testo("t", tipo, true))}</table>
        ${tabella(["Marca Operativa", "Cognome", "Nome", "Codice Fiscale", "DataEmissione Statino", "Scadenza", "AbilitazioneRichiesta", "Tipo Esame"], gruppo.candidati)}
        ${invio("action:ReadSituazioneCandidati_searchSituazioneCandidati", "Indietro")}</form>`,
      ),
    };
  }
  let risultati = "";
  if (b?.has("action:ReadSituazioneCandidati_pagingSituazioneCandidati") && ctx.opzioni.messaggioIgnoto)
    risultati = `<div class="errorMessage">Elaborazione interrotta per il candidato ESEMPIO ALFA (XMPLFA90A01L219X): codice anomalia 77</div>`;
  else if (b?.has("action:ReadSituazioneCandidati_pagingSituazioneCandidati") && prenotati) {
    // [VERO 28/12] senza date: testo semplice. [VERO 30/12 14:26 e 15:18] GUIDA −7…+7 a finestre: un gruppo nella
    // finestra futura, «nessun dato» nelle altre; colonne vere «Sel. | Uff. Prov. | Autoscuola | Tipo Esame |
    // Abilitazione Richiesta | Nr. Candidati | Stato Candidati» (le stesse del finto). QUIZ: un gruppo [FINTO].
    const tipoP = b.get(`${SC}.indicatoreTipoProvaEsame`) ?? "";
    // [VERO 30/12 13:46] oltre 7 giorni (da→a più di 6 giorni dopo): stessa frase, testo semplice, niente tabella.
    const giorno = (v: string) => {
      const [g, m, aa] = v.split("/");
      return Date.UTC(Number(aa), Number(m) - 1, Number(g)) / 86_400_000;
    };
    const ampiezza = b.get(`${SC}.dataFrom`) && b.get(`${SC}.dataTo`) ? giorno(b.get(`${SC}.dataTo`)!) - giorno(b.get(`${SC}.dataFrom`)!) : 0;
    if (!b.get(`${SC}.dataFrom`) || !b.get(`${SC}.dataTo`)) risultati = `<p>I campi ''Data Sess. (da)'' e ''Data Sess. (a)'' sono obbligatori</p>`;
    else if (ampiezza > 6 || ctx.opzioni.situazioneRangeSempre) risultati = `<p>I campi ''Data Sess. (da)'' e ''Data Sess. (a)'' sono obbligatori, il range tra loro non può superare 7 giorni.</p>`;
    else if (tipoP === "GUIDA" && ctx.opzioni.situazionePrenotatiIgnota)
      risultati = `<p>Candidati prenotati dall'autoscuola AUTOSCUOLA FINTA nel periodo</p>${tabella(
        ["Marca Operativa", "Cognome", "Nome", "Codice Fiscale", "Data Sess."],
        [["TO1234567", "ESEMPIO", "ALFA", "XMPLFA90A01L219X", "05/01/2027"]],
      )}<p>Un solo elemento trovato.</p>`;
    else if (tipoP === "GUIDA" && giorno(b.get(`${SC}.dataFrom`)!) > Date.now() / 86_400_000)
      risultati = `<form method="post" action="${SUPE_BOT.situazioneDettaglio}"><input type="hidden" name="tipoEsame" value="GUIDA">${tabella(
        ["Sel.", "Uff. Prov.", "Autoscuola", "Tipo Esame", "Abilitazione Richiesta", "Nr. Candidati", "Stato Candidati"],
        [[`<input type="radio" name="${SC}.selectRowId" value="0">`, "TO", "TO0000", "GUIDA", "B", "1", "PRENOTATI"]],
      )}${invio("action:SelectSituazioneCandidati_viewElementSituazioneCandidati", "Dettaglio")}</form>`;
    else if (tipoP !== "QUIZ") risultati = nessunDato;
    else {
      const g = SITUAZIONE[0];
      risultati = `<form method="post" action="${SUPE_BOT.situazioneDettaglio}"><input type="hidden" name="tipoEsame" value="TEORIA">${tabella(
        ["Sel.", "Uff. Prov.", "Autoscuola", "Tipo Esame", "Abilitazione Richiesta", "Nr. Candidati", "Stato Candidati"],
        [[`<input type="radio" name="${SC}.selectRowId" value="0">`, "TO", "TO0000", "QUIZ", g.abil, "1", "PRENOTATI"]],
      )}${invio("action:SelectSituazioneCandidati_viewElementSituazioneCandidati", "Dettaglio")}</form>`;
    }
  } else if (b?.has("action:ReadSituazioneCandidati_pagingSituazioneCandidati")) {
    const tipo = b.get("richiestaEmissioneDocumentoAbilitazioneEPView.situazioneCandidatiBean.indicatoreTipoProvaEsameDaPrenotare") ?? "TEORIA";
    const statoC = b.get("richiestaEmissioneDocumentoAbilitazioneEPView.situazioneCandidatiBean.indicatoreStatoCandidati") ?? "";
    const scadute = b.get("richiestaEmissioneDocumentoAbilitazioneEPView.situazioneCandidatiBean.indicatoreStatoRichiesta") === "SCADUTA";
    // Stato Richiesta SCADUTA: nessun dato [FINTO].
    const gruppi = scadute ? [] : SITUAZIONE.filter((g) => g.esame === tipo);
    risultati = gruppi.length
      ? `<form method="post" action="${SUPE_BOT.situazioneDettaglio}"><input type="hidden" name="tipoEsame" value="${tipo}">
        ${tabella(
          ["Sel.", "Uff. Prov.", "Autoscuola", "Tipo Esame", "Abilitazione Richiesta", "Nr. Candidati", "Stato Candidati"],
          gruppi.map((g, i) => [`<input type="radio" name="richiestaEmissioneDocumentoAbilitazioneEPView.situazioneCandidatiBean.selectRowId" value="${i}">`, "TO", "TO0000", g.esame, g.abil, String(g.candidati.length), statoC || "DA PRENOTARE"]),
        )}${ctx.opzioni.piuPagine ? `<span>Pagina 1 di 3</span><a href="#" onclick="return false">Pagina successiva</a>` : ""}${invio("action:SelectSituazioneCandidati_viewElementSituazioneCandidati", "Dettaglio")}${invio("action:ReadSituazioneCandidati_esportaExcel", "Esporta Excel")}</form>`
      : nessunDato;
  }
  return {
    status: 200,
    html: supe(
      "Situazione Candidati",
      `<form id="RicercaSituazioneCandidati" method="post" action="${SUPE_BOT.situazione}">${filtri}${invio("action:ReadSituazioneCandidati_pagingSituazioneCandidati", "Ricerca")}${invio("action:ReadSituazioneCandidati_clearSearchSituazioneCandidati", "Annulla")}</form>${risultati}`,
    ),
  };
}

const APPROVATE = [["", "", "", "15/01/2027", "08/01/2027", "QUIZ", "M", "TO", "123", "1", "5", "5", "150", "148", "SEDE DI PROVA", "APPROVATA"]];

function approvate(ctx: BotFintoCtx): BotFintoRisposta {
  const b = ctx.body;
  const filtri = `<table>
    ${riga("Tipo Esame", tendina("disponibilitaSessioneEsameEPView.disponibilitaSessioneEsameEPFrom.indicatoreTipoProvaEsame", ["QUIZ", "GUIDA", "ORALE", "SCRITTO"]))}
    ${riga("Data Sess. (da)", testo("disponibilitaSessioneEsameEPView.disponibilitaSessioneEsameEPFrom.dataDisponibiltaEsaminatore"))}
    ${riga("Data Sess. (a)", testo("disponibilitaSessioneEsameEPView.disponibilitaSessioneEsameEPTo.dataDisponibiltaEsaminatore"))}
    ${riga("Fascia Oraria", tendina("fo", ["selezionare", "Mattutina", "Pomeridiana"]))}
    ${riga("Ufficio Prov.", testo("u", "TO", true))}${riga("Località", testo("loc"))}</table>`;
  let risultati = "";
  if (b?.has("action:Read_paging")) {
    const dataDa = b.get("disponibilitaSessioneEsameEPView.disponibilitaSessioneEsameEPFrom.dataDisponibiltaEsaminatore") ?? "";
    const tipoS = b.get("disponibilitaSessioneEsameEPView.disponibilitaSessioneEsameEPFrom.indicatoreTipoProvaEsame");
    const guida = tipoS === "GUIDA" && ctx.opzioni.seduteGuida === true;
    const ok = (tipoS === "QUIZ" || guida) && /^\d\d\/\d\d\/\d{4}$/.test(dataDa);
    // [FINTO] Dal 01/02/2027 la ricerca trova 45 sedute e ne mostra 30 (forma displaytag su più pagine, MAI vista
    // sul vero): serve a provare che il bot non dà per buone le righe della prima pagina.
    const tante = dataDa === "01/02/2027";
    const elenco = guida ? SEDUTE_GUIDA : tante ? Array.from({ length: 30 }, () => APPROVATE[0]) : APPROVATE;
    // [VERO 28/12] sotto la tabella «20 elementi trovati.»
    const conteggio = tante
      ? `<span class="pagebanner">45 elementi trovati, visualizzati da 1 a 30.</span><span class="pagelinks">[Primo/Prec] <strong>1</strong>, <a href="#">2</a> [<a href="#">Succ</a>/<a href="#">Ultimo</a>]</span>`
      : `<span class="pagebanner">${elenco.length === 1 ? "Un solo elemento trovato." : `${elenco.length} elementi trovati.`}</span>`;
    risultati = ok
      ? `<form method="post" action="${SUPE_BOT.approvateDettaglio}">${conteggio}${tabella(
          ["Sel.", "", "", "Data Ses.", "Limite Pren.", "Esame", "F.O", "Ufficio Prov.", "Loc.", "Aula", "Turni", "Esam.", "Cand. Poss.", "Cand. Pren.", "Desc. Località", "Stato"],
          elenco.map((r, i) => [`<input type="radio" name="disponibilitaSessioneEsameEPView.disponibilitaSessioneEsameEPFrom.selectRowIdApprova" value="${i}">`, ...r.slice(1)]),
        )}${invio("action:Select_listCandidati", "Dettaglio")}</form>`
      : `<div class="actionMessage">Non è presente nessun dato in archivio per il criterio di ricerca selezionato</div>`;
  }
  return { status: 200, html: supe("Ricerca Sessioni Approvate - Conseguimento", `<form method="post" action="${SUPE_BOT.approvate}">${filtri}${invio("action:Read_paging", "Ricerca")}${invio("action:Read_clearSearch", "Annulla")}</form>${risultati}`) };
}

const SEDUTE_GUIDA = [
  ["", "", "", "02/01/2027", "27/12/2026", "GUIDA", "M", "TO", "123", "1", "1", "1", "8", "7", "SEDE DI PROVA", "APPROVATA"],
  ["", "", "", "03/01/2027", "28/12/2026", "GUIDA", "M", "TO", "123", "1", "1", "1", "8", "0", "SEDE DI PROVA", "APPROVATA"],
  ["", "", "", "04/01/2027", "29/12/2026", "GUIDA", "P", "TO", "123", "1", "1", "1", "8", "2", "SEDE DI PROVA", "APPROVATA"],
];

const radioCand = (i: number) => `<input type="radio" name="disponibilitaSessioneEsameEPView.prenotazioneCandidatoEP.selectRowId" value="${i}">`;
const INTESTAZIONI_CAND = ["Nr.", "Sel.", "Marca Operativa", "Patente", "Abilitazione", "Autoscuola", "Cognome", "Nome", "Lingua", "Supporto Audio", "Turno", "Esaminatore", "Ente", ""];

function approvateDettaglio(ctx: BotFintoCtx): BotFintoRisposta {
  const sel = ctx.body?.get("disponibilitaSessioneEsameEPView.disponibilitaSessioneEsameEPFrom.selectRowIdApprova");
  if (ctx.opzioni.seduteGuida && sel !== undefined && sel !== null && ["0", "1", "2"].includes(sel)) {
    // Altre autoscuole: Marca Operativa vuota. Turni in una tabella con intestazioni diverse [FINTO].
    const altri = (n: number) => Array.from({ length: n }, (_, i) => [String(i + 1), radioCand(i), "", "", "", "TO9999", "ALTRA", "SCUOLA", "ITALIANO", "NO", "1", "ESAMINATORE UNO", "AUT", ""]);
    const righeCand = sel === "2" ? [["1", radioCand(0), "99XX000001", "", "B", "TO0000", "ESEMPIO", "ALFA", "ITALIANO", "NO", "1", "ESAMINATORE UNO", "AUT", ""], ...altri(1)] : altri(sel === "0" ? 7 : 0);
    const testataG = `<table>${riga("Tipo Esame", testo("a", "GUIDA", true))}${riga("Data Sess.", testo("c", SEDUTE_GUIDA[Number(sel)][3], true))}</table>`;
    return {
      status: 200,
      html: supe(
        "Dettaglio Sessioni Approvate - Conseguimento",
        `<form method="post" action="${SUPE_BOT.approvateDettaglio}">${testataG}${tabella(["Turno", "Esaminatore", "Ufficio Operativo", "Min. Residui", "Durata (in min.)", "Cod. CIA", "Cod. Tipo Seduta", "Categorie Ammesse", "Tipo Ciclomotore"], [["1", "ESAMINATORE UNO", "TO", "15", "60", "", "G", "B", ""]])}${tabella(INTESTAZIONI_CAND, righeCand)}${invio("action:Read_backSearch", "Indietro")}${invio("action:SelectCandidato_viewElementCandidato", "Dettaglio")}</form>`,
      ),
    };
  }
  if (sel !== "0") return { status: 200, html: supe("Errore", "<p>Selezionare un elemento</p>") };
  const testata = `<table>${riga("Tipo Esame", testo("a", "QUIZ", true))}${riga("Ufficio Prov.", testo("b", "TORINO", true))}${riga("Data Sess.", testo("c", "15/01/2027", true))}${riga("Data Limite Pren.", testo("d", "08/01/2027", true))}${riga("Località", testo("e", "SEDE DI PROVA", true))}${riga("Aula", testo("f", "1", true))}${riga("Capienza Aula", testo("h", "30", true))}${riga("Num. Esaminatori", testo("i", "1", true))}${riga("Num. Turni", testo("g", "5", true))}${riga("Tipo Seduta", testo("j", "Q", true))}${riga("Num. Domande", testo("k", "30", true))}${riga("Orario Inizio Primo Turno", testo("l", "08:30", true))}${riga("Giorni limite prenotazione", testo("m", "7", true))}${riga("Indicatore Conto", testo("n", "CONTO STATO", true))}</table>`;
  const turni = tabella(["Turno", "Esaminatore", "Ufficio Operativo", "OrarioInizio Turno", "Minuti turno", "Cod. Tipo Seduta", "Categorie Ammesse", "Desc. Specializzazione", "Num. Domande"], [["1", "ESAMINATORE UNO", "TO", "08:30", "30", "Q", "B", "", "30"], ["2", "ESAMINATORE UNO", "TO", "09:00", "30", "Q", "B", "", "30"]]);
  const cand = tabella(
    ["Nr.", "Sel.", "Marca Operativa", "Patente", "Abilitazione", "Autoscuola", "Cognome", "Nome", "Lingua", "Supporto Audio", "Turno", "Esaminatore", "Ente", ""],
    [
      ["1", `<input type="radio" name="disponibilitaSessioneEsameEPView.prenotazioneCandidatoEP.selectRowId" value="0">`, "99XX000001", "", "B", "TO0000", "ESEMPIO", "ALFA", "ITALIANO", "NO", "1", "ESAMINATORE UNO", "AUT", ""],
      ["2", `<input type="radio" name="disponibilitaSessioneEsameEPView.prenotazioneCandidatoEP.selectRowId" value="1">`, "", "", "", "TO9999", "ALTRA", "SCUOLA", "ITALIANO", "NO", "1", "ESAMINATORE UNO", "AUT", ""],
    ],
  );
  return {
    status: 200,
    html: supe(
      "Dettaglio Sessioni Approvate - Conseguimento",
      `<form method="post" action="${SUPE_BOT.approvateDettaglio}">${testata}${turni}${cand}${invio("action:Read_backSearch", "Indietro")}${invio("action:SelectCandidato_stampaPrenotazioneCandidato", "Stampa")}${invio("action:SelectCandidato_viewStoriaElementCandidato", "Storia")}${invio("action:SelectCandidato_viewElementCandidato", "Dettaglio")}</form>`,
    ),
  };
}

/** Candidati [VERO 24/12, due forme di riga]: A ha già una seduta APPROVATA, B no. Dati inventati. */
const CANDIDATI_FINTI = [
  { chi: "A" as const, marca: "99XX000001", statino: "FR0000001", cognome: "ESEMPIO", nome: "ALFA", nascita: "01/01/1990", patente: "", cf: "XMPLFA90A01L219X" },
  { chi: "B" as const, marca: "99XX000002", statino: "FR0000002", cognome: "ESEMPIO", nome: "BETA", nascita: "01/01/1990", patente: "TO0000002X", cf: "XMPBTE90A01L219X" },
];
const PC = "prenotazioneCandidatoEPView.prenotazioneCandidatoEPFrom.theRichiestaEmissioneDocumentoAbilitazioneEP.";
const CAMPI_PREN_CANDIDATO: [string, string][] = [
  [`${PC}marcaOperativa`, "Marca Operativa"],
  [`${PC}codiceFoglioRosa`, "Codice Statino"],
  [`${PC}descrizioneCognomePersonaFisica`, "Cognome"],
  [`${PC}codicePatente`, "Numero Patente, Patente CQC o CQC"],
  [`${PC}thePersonaFisica.descrizioneCognomePersonaFisica`, "Cognome esteso"],
  [`${PC}thePersonaFisica.descrizioneNomePersonaFisica`, "Nome esteso"],
  [`${PC}thePersonaFisica.dataNascitaPersonaFisica`, "Data di Nascita"],
  [`${PC}thePersonaFisica.codiceFiscalePersonaFisica`, "Codice Fiscale"],
];
function trovaCandidato(b: URLSearchParams) {
  const g = (k: string) => (b.get(PC + k) ?? "").trim().toUpperCase();
  return CANDIDATI_FINTI.find(
    (c) =>
      (g("marcaOperativa") && g("marcaOperativa") === c.marca) ||
      (g("codiceFoglioRosa") && g("codiceFoglioRosa") === c.statino && g("descrizioneCognomePersonaFisica") === c.cognome) ||
      (g("codicePatente") && g("codicePatente") === c.patente) ||
      (g("thePersonaFisica.codiceFiscalePersonaFisica") && g("thePersonaFisica.codiceFiscalePersonaFisica") === c.cf) ||
      (g("thePersonaFisica.descrizioneCognomePersonaFisica") === c.cognome && g("thePersonaFisica.descrizioneNomePersonaFisica") === c.nome && g("thePersonaFisica.dataNascitaPersonaFisica") === c.nascita),
  );
}

const candidatoBloccato = `<table>${riga("Cognome esteso", testo("c1", "ESEMPIO", true))}${riga("Nome esteso", testo("c2", "BETA", true))}${riga("Data di Nascita", testo("c3", "01/01/1990", true))}</table>`;

function prenCandidato(ctx: BotFintoCtx): BotFintoRisposta {
  const f = (n: string, l: string) => riga(l, testo(n));
  const modulo = `<form method="post" action="${SUPE_BOT.prenCandidato}"><table>
    ${CAMPI_PREN_CANDIDATO.map(([n, l]) => f(n, l)).join("")}
    ${f("d1", "Data Sess. (da) (*)")}${f("d2", "Data Sess. (a) (*)")}</table><p>(*)campi non obbligatori</p>
    ${invio("action:Read_paging", "Ricerca candidato")}${invio("action:Read_clearSearch", "Annulla")}</form>`;
  let risultati = "";
  if (ctx.body?.has("action:Read_paging")) {
    const c = trovaCandidato(ctx.body);
    const chi = c?.chi;
    const marca = c?.marca ?? "";
    const dett = `<a href="${SUPE_BOT.dettaglioPrenotazione}?prenotazioneCandidatoEPView.selectRowId=${chi}"> <img alt="Dettaglio Prenotazione" src="dett.gif"> </a>`;
    if (chi === "A")
      risultati = `<p>Un solo elemento trovato</p>${tabella(
        ["Sel.", "", "Marca Operativa", "Cognome", "Nome", "Data di Nascita", "Tipo Esame", "Data Sess.", "F.O", "Località", "Turno", "Aula", "Stato", "Abil. Richiesta"],
        [["", dett, marca, "ESEMPIO", "ALFA", "01/01/1990", "QUIZ", "15/01/2027", "M", "SEDE DI PROVA", "1", "1", "APPROVATA", "B"]],
      )}`;
    else if (chi === "B")
      risultati = `<p>Un solo elemento trovato</p>${tabella(
        ["Sel.", "", "Marca Operativa", "Cognome", "Nome", "Data di Nascita", "Abil. Richiesta", ""],
        [["", `<a href="${SUPE_BOT.nuovaPrenotazione}?prenotazioneCandidatoEPView.prenotazioneCandidatoEPFrom.selectRowId=0" onclick="showLoadingPopWin()"> <img alt="Nuova Prenotazione" src="nuova.gif"> </a>`, marca, "ESEMPIO", "BETA", "01/01/1990", "B", dett]],
      )}`;
    else risultati = nessunDato;
  }
  return { status: 200, html: supe("Ricerca Prenotazione Candidato", `<script>function showLoadingPopWin(){}</script>${modulo}${risultati}`) };
}

function dettaglioPrenotazione(ctx: BotFintoCtx): BotFintoRisposta {
  const chi = ctx.query.get("prenotazioneCandidatoEPView.selectRowId");
  const verbali =
    chi === "A"
      ? tabella(
          ["Marca Operativa", "Ufficio Prov.", "Data Verbale", "Località", "Numero Verbale", "Turno", "Tipo Esame", "Esito Esame", "Desc. Stato Pres.", "Abil. Richiesta", "Stato Verb."],
          [["99XX000001", "TO", "15/01/2027", "SEDE DI PROVA", "77", "1", "QUIZ", "", "PRENOTATO", "B", "APERTO"]],
        )
      : `<p>Non ci sono verbali associati al candidato.</p>`;
  return { status: 200, html: supe("Dettaglio Prenotazione", `${candidatoBloccato}<h3>Verbali Conseguimento</h3>${verbali}<form method="post" action="${SUPE_BOT.prenCandidato}">${invio("action:Read_searchElement", "Indietro")}</form>`) };
}

const SESSIONI = [
  ["20/01/2027", "QUIZ", "M", "TO", "SEDE DI PROVA", "VIA DI PROVA 1", "1", "5", "1", "150", "120", "APERTA"],
  ["22/01/2027", "QUIZ", "P", "TO", "SEDE DI PROVA", "VIA DI PROVA 1", "1", "5", "1", "150", "150", "APERTA"],
];

function nuovaPrenotazione(ctx: BotFintoCtx): BotFintoRisposta {
  const b = ctx.body;
  if (b?.has("action:Create_saveNewElement")) {
    ctx.scritture.push("Create_saveNewElement");
    return { status: 500, html: pagina("Errore", "<p>Il finto non prenota mai</p>") };
  }
  if (b?.has("action:SelectSessione_viewPrenotazioneToInsert")) {
    const i = Number(b.get("prenotazioneCandidatoEPView.selectRowId") ?? "x");
    const s = SESSIONI[i];
    if (!s) return { status: 200, html: supe("Errore", "<p>Selezionare un elemento</p>") };
    const ro = (l: string, v: string) => riga(l, testo(l, v, true));
    return {
      status: 200,
      html: supe(
        "Prenotazione Candidato",
        `<form method="post" action="${SUPE_BOT.nuovaPrenotazione}">${candidatoBloccato}<table>${ro("Codice Statino", "FR0000001")}${ro("Marca Operativa", "99XX000002")}${ro("Ufficio Prov.", "TO")}${ro("Data Sess.", s[0])}${ro("Tipo Esame", s[1])}${ro("F.O", s[2])}${ro("Indirizzo", s[5])}${ro("Num. Turni", s[7])}${ro("Cand. Possibili", s[9])}${ro("Cand. Prenotati", s[10])}${ro("Stato", s[11])}
        ${riga("Lingua", tendina("lingua", ["FRANCESE", "ITALIANO", "TEDESCO"], "ITALIANO"))}${riga("Supporto Audio", tendina("audio", ["NO", "ITALIANO", "IN LINGUA"], "NO"))}${riga("Turno", tendina("turno", ["1 - B", "2 - B", "3 - B"]))}</table>
        ${invio("action:Create_saveNewElement", "Conferma")}${invio("action:Select_viewNuovaPrenotazioneBack", "Indietro")}</form>`,
      ),
    };
  }
  return {
    status: 200,
    html: supe(
      "Nuova Prenotazione",
      `${candidatoBloccato}<form method="post" action="${SUPE_BOT.nuovaPrenotazione}"><h3>Sessioni disponibili Conseguimento Patente</h3>${tabella(
        ["Sel.", "", "Data Sess.", "Tipo Esame", "F.O", "Ufficio Prov.", "Località", "Indirizzo", "Aula", "Num. Turni", "Num. Esaminatori", "Cand. Possibili", "Cand. Prenotati", "Stato"],
        SESSIONI.map((s, i) => [`<input type="radio" name="prenotazioneCandidatoEPView.selectRowId" value="${i}">`, "", ...s]),
      )}${invio("action:SelectSessione_viewPrenotazioneToInsert", "Avanti")}${invio("action:Read_searchElement", "Indietro")}</form>`,
    ),
  };
}

/** Sessioni Quiz Interne / Guide - Orali - Scritti [VERO 24/12: filtri e nomi; sul vero solo «nessun dato»]. */
function sessioniInterne(ctx: BotFintoCtx, guide: boolean): BotFintoRisposta {
  const D = "disponibilitaSessioneEsameEPView.disponibilitaSessioneEsameEPFrom.";
  const filtri = `<table>
    ${guide ? riga("Tipo Esame", tendina(`${D}indicatoreTipoProvaEsame`, ["GUIDA", "ORALE", "SCRITTO"])) : ""}
    ${riga("Stato", tendina(`${D}theStatoDisponibilitaSessioneEsameEP.selectRowId`, ["selezionare", "APERTA", "BLOCCATA", "ANNULLATA"], "APERTA"))}
    ${riga("Data Sess. (da)", testo(`${D}dataDisponibiltaEsaminatore`))}
    ${riga("Data Sess. (a)", testo("disponibilitaSessioneEsameEPView.disponibilitaSessioneEsameEPTo.dataDisponibiltaEsaminatore"))}
    ${riga("Fascia Oraria", tendina(`${D}indicatoreFasciaOrariaEsaminatore`, ["selezionare", "Mattutina", "Pomeridiana"]))}
    ${riga("Ufficio Prov.", testo("u", "TO", true))}${riga("Località", testo("loc"))}</table>`;
  let risultati = "";
  if (ctx.body?.has("action:Read_paging"))
    risultati = ctx.opzioni.righeMaiViste
      ? tabella(["Sel.", "Data Sess.", "Colonna Nuova", "Stato"], [[`<input type="radio" name="s" value="0">`, "20/01/2027", "X", "APERTA"]])
      : `<div class="actionMessage">Non è presente nessun dato in archivio per il criterio di ricerca selezionato</div>`;
  const path = guide ? SUPE_BOT.guideOrali : SUPE_BOT.quizInterne;
  return {
    status: 200,
    html: supe(guide ? "Ricerca Sessioni Guide - Orali - Scritti" : "Ricerca Sessioni Quiz Interne", `<form method="post" action="${path}">${filtri}${invio("action:Read_paging", "Ricerca")}${invio("action:Read_clearSearch", "Annulla")}</form>${risultati}`),
  };
}

function verbaliSvolti(ctx: BotFintoCtx): BotFintoRisposta {
  const b = ctx.body;
  // [VERO 28/12] «Dettaglio» del verbale QUIZ (via di Tiziano): pagina di sola lettura con gli esiti per
  // candidato. Dati inventati e già mascherati (ESEMPIO). Prima della ricerca perché il POST va allo stesso path.
  if (b?.has("action:Select_viewDetailVerbale")) {
    // [VERO 28/12 20:45] Colonne vere del Dettaglio verbale QUIZ (candidati dell'aula). Dati inventati e
    // già mascherati (ESEMPIO / 99XX…). Due righe bastano a provare la lettura della struttura.
    const colonne = [
      "Nr.", "Marca Operativa", "Abilitazione", "Num. Domande", "Codice CIA", "Autoscuola", "Cognome", "Nome",
      "Data di Nascita", "Lingua", "Supporto Audio", "Stato Pres.", "Esito Esame", "Desc. Stato Pres.",
      "Codice Anomalia", "Matricola", "Data inserimento prenotazione", "Ricezione DR", "Diniego Rilascio",
      "Stampa Attestato Guide Certificate", "Esercitazioni Guide Completate",
    ];
    const r1 = ["1", "99XX000001", "B", "40", "CIA000001", "AUTOSCUOLA ESEMPIO", "ESEMPIO", "BETA", "01/01/1990", "ITA", "No", "PRESENTE", "IDONEO", "-", "-", "MTR000001", "20/12/2026", "-", "-", "-", "-"];
    const r2 = ["2", "99XX000002", "B", "40", "CIA000002", "AUTOSCUOLA ESEMPIO", "ESEMPIO", "GAMMA", "02/02/1991", "ITA", "No", "PRESENTE", "NON IDONEO", "-", "-", "MTR000002", "20/12/2026", "-", "-", "-", "-"];
    return {
      status: 200,
      html: supe(
        "Dettaglio Verbale - Conseguimento",
        `<h3>Dati Verbale</h3><table>${riga("Numero Verbale", "101")}${riga("Data", "20/12/2026")}${riga("Tipo Esame", "QUIZ")}</table><h3>Candidati</h3><form method="post" action="${SUPE_BOT.verbaliSvolti}">${tabella(colonne, [r1, r2])}${invio("action:Read_backSearch", "Indietro")}</form>`,
      ),
    };
  }
  const filtri = `<table>${riga("Tipo Esame", tendina("sessioneEsameAbilitazioneEPView.tipo", ["QUIZ", "GUIDA", "ORALE", "SCRITTO"]))}${riga("Data Verbale (da)", testo("sessioneEsameAbilitazioneEPView.da"))}${riga("Data Verbale (a)", testo("sessioneEsameAbilitazioneEPView.a"))}${riga("Fascia Oraria", tendina("fo", ["selezionare", "Mattutina", "Pomeridiana"]))}${riga("Numero Verbale", testo("nv"))}${riga("Ufficio Prov.", testo("u", "TO", true))}</table>`;
  let risultati = "";
  if (b?.has("action:ReadConseguimento_pagingConseguimento")) {
    const tipo = b.get("sessioneEsameAbilitazioneEPView.tipo");
    const rows =
      tipo === "QUIZ"
        ? [
            [`<input type="radio" name="sel" value="0">`, "20/12/2026", "QUIZ", "M", "101", "30", "CHIUSO", "TO", "123", "1", "SEDE DI PROVA", "VIA DI PROVA 1"],
            [`<input type="radio" name="sel" value="1">`, "22/12/2026", "QUIZ", "P", "102", "28", "CHIUSO", "TO", "123", "1", "SEDE DI PROVA", "VIA DI PROVA 1"],
          ]
        : [];
    risultati = rows.length
      ? `<form method="post" action="${SUPE_BOT.verbaliSvolti}">${tabella(["Sel.", "Data Verb.", "Esame", "F.O", "Verb.", "Cand. Pren.", "Stato Verb.", "Uff. Prov.", "Loc.", "Aula", "Desc. Località", "Indirizzo"], rows)}${invio("action:Select_viewDetailVerbale", "Dettaglio")}</form>`
      : nessunDato;
  }
  return { status: 200, html: supe("Ricerca Verbali Svolti - Conseguimento", `<form method="post" action="${SUPE_BOT.verbaliSvolti}">${filtri}${invio("action:ReadConseguimento_pagingConseguimento", "Ricerca")}${invio("action:ReadConseguimento_clearSearchConseguimento", "Annulla")}</form>${risultati}`) };
}

// ---------------------------------------------------------------- Richiesta patenti
export const PATENTI_BOT = {
  menu: "/RichiestaPatenti/menu/LoadMenu_execute.action",
  richiestaEsame: "/RichiestaPatenti/richiestaEsame/Read_initAction.action",
  richiestaEsamePaging: "/RichiestaPatenti/richiestaEsame/Read_paging.action",
  prenotazione: "/RichiestaPatenti/prenotazionePatente/Read_initAction.action",
  prenotazionePaging: "/RichiestaPatenti/prenotazionePatente/Read_paging.action",
  stampa: "/RichiestaPatenti/foglioRosa/Read_initActionStampa.action",
  esercitazioni: "/RichiestaPatenti/richiestaEsame/Read_initEsercitazioniGuida.action",
};

// [VERO 28/12 12:04] Il logo è un link fatto solo di un'immagine (il nome sta nell'alt).
const patentiMenu = () => `<header><a href="${HOME_PUBBLICA}" target="_blank"><img alt="Il portale dell'Automobilista" width="120" height="30"></a><a href="${PATENTI_BOT.menu}">Home</a></header>
<nav>
  <b>Prenotazione</b><a href="/RichiestaPatenti/prenotazionePatente/Insert_initAction.action">Inserimento</a><a href="${PATENTI_BOT.prenotazione}">Gestione</a>
  <b>Richiesta Esame</b><a href="/RichiestaPatenti/richiestaEsame/Insert_initAction.action">Inserimento</a><a href="${PATENTI_BOT.richiestaEsame}">Gestione</a><a href="${PATENTI_BOT.esercitazioni}">Esercitazioni di Guida</a>
  <b>Foglio Rosa</b><a href="${PATENTI_BOT.stampa}?pageStatus=1">Stampa</a><a href="/RichiestaPatenti/foglioRosa/Read_initActionRistampa.action?pageStatus=1&menu=1">Ristampa</a>
</nav>`;
const patenti = (title: string, body: string) => pagina(title, `${patentiMenu()}<h2>${title}</h2>${body}`);

const PRATICHE: Record<string, { stato: string; statino: string; emissione: string; scadenza: string; patente: string; cf: string }> = {
  "99XX000001": { stato: "ATTIVO", statino: "FR0000001", emissione: "10/11/2026", scadenza: "10/11/2027", patente: "TO0000001X", cf: "XMPLFA90A01L219X" },
};

/** Esercitazioni di Guida [VERO 25/12 giro 53: campi, bottoni e «Nessun elemento…»]. */
function esercitazioni(ctx: BotFintoCtx): BotFintoRisposta {
  const modulo = `<form method="post" action="${PATENTI_BOT.esercitazioni}"><table>${riga("Cognome", testo("richiestaPerEsameView.cognome"))}${riga("Marca Operativa", testo("richiestaPerEsameView.richiestaFrom.marcaOperativa"))}${riga("Caratteri speciali", `<input type="checkbox" name="richiestaPerEsameView.tipoAnagraficheSpeciali">`)}</table>
    ${invio("action:SearchEsGuida_pagingEsercitazioniGuida", "Ricerca")}${invio("action:SearchEsGuida_clearEsercitazioniSearch", "Annulla")}</form>`;
  let risultati = "";
  if (ctx.body?.has("action:SearchEsGuida_pagingEsercitazioniGuida"))
    risultati = ctx.opzioni.righeMaiViste ? tabella(["Data Guida", "Istruttore", "Minuti"], [["20/12/2026", "ISTRUTTORE UNO", "60"]]) : nessunDato.replace("selezionata", "selezionato");
  return { status: 200, html: patenti("Ricerca Esercitazioni Guida", `${modulo}${risultati}`) };
}

function richiestaEsame(ctx: BotFintoCtx): BotFintoRisposta {
  const b = ctx.body;
  const modulo = (msg = "") =>
    patenti(
      "Ricerca Richiesta per Esame",
      `${msg}<form method="post" action="${PATENTI_BOT.richiestaEsamePaging}"><table>
      ${riga("Codice Operatore", testo("co", "TO0000", true))}${riga("Marca Operativa/Protocollo Richiesta", testo("richiestaPerEsameView.richiestaFrom.marcaOperativa"))}${riga("Patente", testo("richiestaPerEsameView.richiestaFrom.patente"))}${riga("Codice Fiscale", testo("richiestaPerEsameView.richiestaFrom.theAnagrafica.codiceFiscale"))}${riga("Cognome", testo("cg"))}
      ${riga("Stato Richiesta", tendina("richiestaPerEsameView.richiestaFrom.theTipoStatoRichiesta.codiceStatoRichiesta", ["Selezionare Stato Richiesta", "ANNULLATO AG-AU CON CREDITO", "ANNULLATO UP CON CREDITO", "PAGAMENTO DA RIPETERE", "ATTESA CERTIFICATO MEDICO"]))}
      ${riga("Data Inserimento (da)", testo("d1"))}${riga("Data Inserimento (a)", testo("d2"))}${riga("Estensione Ricerca Unita' Contabile Non 98", `<input type="checkbox" name="richiestaPerEsameView.estensioneUC" value="true">`)}</table>
      ${invio("action:Read_paging", "Ricerca")}${invio("action:Read_pagingRicercaRecuperoCredito", "Ricerca per rec. credito")}${invio("action:Read_clearSearch", "Annulla")}</form>`,
    );
  if (!b?.has("action:Read_paging")) return { status: 200, html: modulo() };
  const marcaCercata = (b.get("richiestaPerEsameView.richiestaFrom.marcaOperativa") ?? "").trim();
  const patente = (b.get("richiestaPerEsameView.richiestaFrom.patente") ?? "").trim();
  const cf = (b.get("richiestaPerEsameView.richiestaFrom.theAnagrafica.codiceFiscale") ?? "").trim();
  const stato = b.get("richiestaPerEsameView.richiestaFrom.theTipoStatoRichiesta.codiceStatoRichiesta") ?? "";
  const marca = marcaCercata || Object.keys(PRATICHE).find((m) => (patente && PRATICHE[m].patente === patente) || (cf && PRATICHE[m].cf === cf)) || "";
  if (!marcaCercata && !patente && !cf)
    return {
      status: 200,
      html: modulo(`<div class="errorMessage">Per l'operazione richiesta è necessario popolare in alternativa o la Marca Operativa, o la Patente, o il CodiceFiscale, o i DatiAnagrafici (Cognome, DataNascita, Luogo di nascita)</div>`),
    };
  // [VERO 28/12 14:54] marca di un'unità contabile diversa da 98 senza la casella di estensione:
  // messaggio del Portale. [FINTO] con la casella spuntata si apre il dettaglio (mai provato sul vero).
  if (marcaCercata && ctx.opzioni.unitaNon98 && !b.has("richiestaPerEsameView.estensioneUC"))
    return { status: 200, html: modulo(`<div class="errorMessage">L'unita' contabile della marca operativa ricercata deve essere 98</div>`) };
  const p = PRATICHE[marca];
  // Stato Richiesta come filtro in più: la pratica finta è ATTIVO, quindi ogni stato cercato non la trova.
  if (!p || (stato && !/^Selezionare/.test(stato))) return { status: 200, html: modulo(nessunDato) };
  const ro = (l: string, v: string) => riga(l, testo(l, v, true));
  return {
    status: 200,
    html: patenti(
      "Dettaglio Richiesta per Esame",
      `<form method="post" action="${PATENTI_BOT.richiestaEsamePaging}">
      <h3>Dati pagamento</h3><table>${ro("Tipologia pagamento", "PAGOPA")}${ro("Estremo pagamento", "EP0000000001")}</table>
      <h3>Dati Marca Operativa</h3><table>${ro("Marca Operativa", marca)}${ro("Stato Richiesta", p.stato)}</table>
      <h3>Dati Richiesta</h3><table>${ro("Uff. Operativo", "TO")}${ro("Codice Operatore", "TO0000")}${ro("Prov./Codice CIA", "TO 000")}${ro("Data Iscrizione", "05/11/2026")}${ro("Marca Operativa Precedente", "")}</table>
      <h3>Dati Anagrafici</h3><table>${ro("Cognome", "ESEMPIO")}${ro("Nome", "ALFA")}${ro("Codice Fiscale", "XMPLFA90A01L219X")}</table>
      <h3>Dati Foglio Rosa/Ricevuta</h3><table>${ro("Codice Statino", p.statino)}${ro("Data Emissione Statino", p.emissione)}${ro("Data Scadenza Statino", p.scadenza)}</table>
      <h3>Durata Esercitazione Guida</h3><table>${riga("Durata (minuti)", tendina("durata", ["Selezionare", "60", "120"], "120", "disabled"))}</table>
      <h3>Abilitazioni</h3>${tabella(["Abilitazione", "Possedute/Richieste", "Da eliminare", "Indicatore Esame Teoria", "Annotazioni", "Data abilitazione"], [["B", "RICHIESTA", "NO", "S", "", ""]])}
      <h3>Foto e Firma</h3><img alt="foto" src="foto.jpg"><img alt="firma" src="firma.jpg">
      <a href="${PATENTI_BOT.richiestaEsamePaging}#abil">DATI ABILITAZIONE</a>
      ${invio("action:Select_viewEditingElement", "Modifica")}${invio("action:ViewFacsimileEmessa_creaAnteprima", "Anteprima Patente")}<input type="button" value="Chiudi"></form>`,
    ),
  };
}

const PRENOTAZIONI_RILASCIATE = [
  ["99XX000011", "RILASCIATA", "EP0000000011", "OPERATORE", "10/12/2026", "ALFA", "ESEMPIO", "", "S", "S", "S"],
  ["99XX000012", "RILASCIATA", "EP0000000012", "OPERATORE", "12/12/2026", "BETA", "ESEMPIO", "", "S", "S", "N"],
];

function prenotazioniPatente(ctx: BotFintoCtx): BotFintoRisposta {
  const b = ctx.body;
  const stato = b?.get("prenotazionePatenteView.prenotazionePatenteFrom.theTipoStatoPrenotazione.selectRowId") ?? "";
  const modulo = `<form method="post" action="${PATENTI_BOT.prenotazionePaging}"><table>
    ${riga("Marca Operativa", testo("prenotazionePatenteView.prenotazionePatenteFrom.marcaOperativa"))}${riga("Cognome", testo("prenotazionePatenteView.cognome"))}${riga("Codice Operatore", testo("co", "TO0000", true))}
    ${riga("Stato Prenotazione", tendina("prenotazionePatenteView.prenotazionePatenteFrom.theTipoStatoPrenotazione.selectRowId", ["Selezionare Stato Pren.", "ANNULLATO AG-AU CON CREDITO", "APPROVATA", "BLOCCATA DA RICHIESTA", "BLOCCATA DA U.P.", "BLOCCATO IRREVERSIBILE", "DA RIPETERE", "DA RIVEDERE", "INSERITA", "RIFIUTATA", "RILASCIATA"], stato || undefined))}
    ${riga("Data Variazione Stato (da)", testo("prenotazionePatenteView.dataDecorrenzaDa", b?.get("prenotazionePatenteView.dataDecorrenzaDa") ?? ""))}${riga("Data Variazione Stato (a)", testo("prenotazionePatenteView.dataDecorrenzaA", b?.get("prenotazionePatenteView.dataDecorrenzaA") ?? ""))}</table>
    ${invio("action:Read_paging", "Ricerca")}${invio("action:Read_pagingRicercaRecuperoCredito", "Ricerca per rec. credito")}${invio("action:Read_clearSearch", "Annulla")}`;
  let risultati = "";
  if (b?.has("action:Read_paging")) {
    risultati =
      stato === "RILASCIATA"
        ? `${tabella(
            ["Sel.", "Marca Operativa", "Stato Prenotazione", "Estremo pagamento", "Operatore", "Data Variazione Stato", "Nome", "Cognome", "Cod.Fiscale", "Pres. An.", "Pres. Foto", "Pres. Firma"],
            PRENOTAZIONI_RILASCIATE.map((r, i) => [`<input type="radio" name="sel" value="${i}">`, ...r]),
          )}${invio("action:Select_newRecuperoCredito", "Nuovo rec. credito")}${invio("action:Select_viewElement", "Visualizza")}${invio("action:Select_creaAnteprima", "Anteprima Patente")}`
        : nessunDato;
  }
  return { status: 200, html: patenti("Ricerca Prenotazione", `${modulo}${risultati}</form>`) };
}

// ---------------------------------------------------------------- Portale dei pagamenti
export const PAGAMENTI_BOT = {
  home: "/sistema-pagamenti/",
  verifica: "/sistema-pagamenti/cassetto/saldoCompleto",
  miei: "/sistema-pagamenti/cassetto/visualizzaRichieste",
  tariffario: "/sistema-pagamenti/tariffario",
  iuv: "/sistema-pagamenti/iuvDisaggregati",
};

const pagamentiMenu = () => `<header><a href="${AREA}">Portale dell'automobilista</a><span>[UTENZA FINTA]</span></header>
<nav>
  <a href="${PAGAMENTI_BOT.home}">Home</a>
  <a href="#" onclick="document.getElementById('m-pag').style.display='block';return false">Pagamenti</a>
  <ul id="m-pag" style="display:none"><li><a href="/sistema-pagamenti/pratica/nuova">Nuovo Pagamento</a></li><li><a href="${PAGAMENTI_BOT.miei}">I Miei Pagamenti</a></li><li><a href="${PAGAMENTI_BOT.iuv}">IUV Disaggregati</a></li></ul>
  <a href="/sistema-pagamenti/consultaBollettini">Bollettini</a>
  <a href="#" onclick="document.getElementById('m-ver').style.display='block';return false">Verifiche</a>
  <ul id="m-ver" style="display:none"><li><a href="${PAGAMENTI_BOT.verifica}">Verifica Pagamenti</a></li><li><a href="/sistema-pagamenti/verificaPratiche">Verifica Corrispondenza Tariffe</a></li></ul>
  <a href="/sistema-pagamenti/rimborsi">Riscatto voucher</a><a href="/sistema-pagamenti/carrello">Carrello</a><a href="${PAGAMENTI_BOT.tariffario}">Tariffario</a>
</nav>`;
const pagamenti = (title: string, body: string) => pagina(title, `${pagamentiMenu()}<h2>${title}</h2>${body}`);

const SALDO: [string, string, number, number][] = [
  ["NAZIONALE", "N001 - Conseguimento patente", 2, 0],
  ["NAZIONALE", "N002 - Duplicato", 0, 1],
];

function verificaPagamenti(ctx: BotFintoCtx): BotFintoRisposta {
  const estremi = (i: number, tipo: "a" | "m") => {
    const n = tipo === "a" ? SALDO[i][2] : SALDO[i][3];
    return Array.from({ length: n }, (_, k) => [`EP${tipo.toUpperCase()}${i}${String(k + 1).padStart(8, "0")}`]);
  };
  const finestre = SALDO.flatMap((_, i) =>
    (["a", "m"] as const).map(
      (t) =>
        `<div class="modal" id="mod-${i}-${t}" role="dialog" style="display:none"><h3>Estremi di Pagamento di Richieste in stato Pagata</h3>${tabella(["Estremi di Pagamento"], estremi(i, t))}<button class="close" aria-label="Chiudi" onclick="this.parentElement.style.display='none'">×</button></div>`,
    ),
  ).join("");
  const num = (i: number, t: "a" | "m", n: number) => (n ? `<a onclick="document.getElementById('mod-${i}-${t}').style.display='block'">${n}</a>` : "0");
  return {
    status: 200,
    html: pagamenti(
      "Verifica Pagamenti Disponibili",
      `<p>Di seguito viene mostrato il numero di richieste del proprio cassetto in stato PAGATA e pronte ad essere abbinate.</p>
      ${tabella(["Ambito", "Tariffa", "Abbinamento Automatico", "Abbinamento Manuale"], SALDO.map((r, i) => [r[0], r[1], num(i, "a", r[2]), num(i, "m", r[3])]))}<p>Pagina 1 di ${ctx.opzioni.piuPagine ? 2 : 1}</p>${ctx.opzioni.piuPagine ? `<button type="button">Pagina successiva</button>` : ""}${finestre}`,
    ),
  };
}

/** Aperture di «I Miei Pagamenti» (senza ricerca) per scenario: lo scenario è un oggetto nuovo a ogni cambio. */
const apertureMiei = new WeakMap<BotFintoOpzioni, number>();

function mieiPagamenti(ctx: BotFintoCtx): BotFintoRisposta {
  const da = ctx.query.get("dataCreazioneRichiestaDa") ?? "";
  const a = ctx.query.get("dataCreazioneRichiestaA") ?? "";
  const cercato = ctx.query.has("avvia");
  let esito = "";
  if (!cercato) apertureMiei.set(ctx.opzioni, (apertureMiei.get(ctx.opzioni) ?? 0) + 1);
  const senzaCampi = ctx.opzioni.pagamentiCampiPerAperture !== undefined && (apertureMiei.get(ctx.opzioni) ?? 0) > ctx.opzioni.pagamentiCampiPerAperture;
  if (cercato) {
    const giorni = da && a ? Math.round((Date.parse(a) - Date.parse(da)) / 86_400_000) + 1 : 0;
    if (ctx.opzioni.pagamentiRispostaIgnota) {
      esito = `<p>La ricerca non ha restituito richieste</p>`;
    } else if (!da || !a || giorni > 7 || giorni < 1) {
      esito = `<div class="swal2-popup"><div class="swal2-icon swal2-icon-error">✕</div><div class="swal2-html-container">Inserire almeno uno tra Id. Richiesta, codice IUV, Id. Carrello ed Estremo Pagamento. In alternativa, inserire un intervallo di tempo di una settimana</div></div>`;
    } else {
      // Una richiesta inventata per ogni giorno della finestra.
      const rows: string[][] = [];
      for (let t = Date.parse(da); t <= Date.parse(a); t += 86_400_000) {
        const d = new Date(t).toISOString().slice(0, 10);
        rows.push([`C${d.replace(/-/g, "")}`, `R${d.replace(/-/g, "")}`, "N001", "NAZIONALE", "NO", "NO", d.endsWith("5") ? "BRUCIATA" : "PAGATA", d.split("-").reverse().join("/"), "§PIU§"]);
      }
      // [FINTO] il «+» apre in pagina il dettaglio della richiesta: com'è sul vero non si è mai visto.
      esito =
        tabella(["Id. Carrello", "Id. Richiesta", "Cod. Tariffa", "Ambito", "Urgente", "Cumulativa", "Stato", "Data Creazione", ""], rows).replace(
          /§PIU§/g,
          `<button type="button" onclick="document.getElementById('dettaglio-richiesta').hidden=false">+</button>`,
        ) +
        `<div id="dettaglio-richiesta" hidden><p>Causale: AUTOSCUOLA FINTA ROSSI</p><p>Importo tariffa: 26,40 €</p><p>Importo bollo: 16,00 €</p><p>Totale: 42,40 €</p></div><p>Pagina 1 di 1</p>`;
    }
  }
  return {
    status: 200,
    html: pagamenti(
      "I miei pagamenti",
      // [VERO 29/12 14:04] dopo «Avvia Ricerca» la pagina dei risultati non ripresenta i campi data.
      `${
        cercato || senzaCampi
          ? ""
          : `<form method="get" action="${PAGAMENTI_BOT.miei}"><input type="hidden" name="avvia" value="1">
      <label for="dcda">Data Creazione Richiesta (Da)</label><input id="dcda" type="date" name="dataCreazioneRichiestaDa" value="${esc(da)}">
      <label for="dca">Data Creazione Richiesta (A)</label><input id="dca" type="date" name="dataCreazioneRichiestaA" value="${esc(a)}">
      <button type="submit">Avvia Ricerca</button></form>`
      }${esito}
      <form method="post" action="/sistema-pagamenti/pagopa/checkout"><button type="submit">Procedi con il pagamento</button></form><button type="button">Elimina voucher</button>`,
    ),
  };
}

// ---------------------------------------------------------------- instradamento
export function botRoute(ctx: BotFintoCtx): BotFintoRisposta | null {
  const { path, method } = ctx;
  // Ogni POST di scrittura arrivato al finto è un errore del bot (la rete dovrebbe bloccarlo prima).
  if (method === "POST" && ctx.body) {
    for (const k of ctx.body.keys()) {
      // [VERO 28/12 10:56] «Visualizza» di Prenotazione → Gestione apre «Dettaglio Prenotazione Patente
      // Duplicato/Riclassificazione» (stesso indirizzo `Read_paging.action`) con «Chiudi», «Genera pdf TT2112»
      // (`Visualizza_stampaDocumentoAgenzia`) e «Anteprima» (`Update_creaAnteprima`). Il bot non ci va mai: resta
      // una trappola (annotata in `scritture`), ma risponde con la pagina vera e non con un errore.
      if (k === "action:Select_viewElement" && path.startsWith("/RichiestaPatenti/prenotazionePatente/")) {
        ctx.scritture.push(k);
        return {
          status: 200,
          html: pagina(
            "Dettaglio Prenotazione Patente",
            `<h2>Dettaglio Prenotazione Patente Duplicato/Riclassificazione</h2><h3>Dati pagamento</h3><h3>Marca Operativa e Stato</h3><h3>Dati Richiesta</h3><h3>Dati Anagrafici</h3><h3>Dati Medici</h3><form method="post" action="Read_paging.action"><input type="submit" name="action:Read_backToSearchPage" value="Chiudi"><input type="submit" name="action:Visualizza_stampaDocumentoAgenzia" value="Genera pdf TT2112"><input type="submit" name="action:Update_creaAnteprima" value="Anteprima"></form>`,
          ),
        };
      }
      if (/^action:(Create_|Update_|Visualizza_stampa|Select_viewEditingElement|ViewFacsimileEmessa_|Select_viewElement$|Select_newRecuperoCredito|Select_creaAnteprima|SelectCandidato_)/.test(k)) {
        ctx.scritture.push(k);
        return { status: 500, html: pagina("Errore", "<p>Il finto non scrive</p>") };
      }
    }
  }
  if (path === "/web/portale-automobilista/accesso-ai-servizi" || path === AREA)
    return { status: 200, html: areaRiservata(path === AREA ? ctx.query.has("servizi") : true, Boolean(ctx.opzioni.supeAssente)) };
  if (path === COMUNICAZIONE)
    return {
      status: 200,
      html: pagina("Comunicazione di servizio", `<h1>Comunicazione di servizio</h1><p>${ctx.opzioni.supeAssente ? "Il servizio di prenotazione esami non è disponibile per manutenzione straordinaria fino al 2 gennaio." : "Nessuna comunicazione."}</p>`),
    };
  if (path === "/sistema-pagamenti/" || path === "/sistema-pagamenti") return { status: 200, html: pagamenti("Portale Pagamenti", "<p>Tariffe Veloci</p>") };
  if (path === PAGAMENTI_BOT.verifica) return verificaPagamenti(ctx);
  if (path === PAGAMENTI_BOT.miei) return mieiPagamenti(ctx);
  // [VERO 24/12] Colonne e paginazione vere (sul vero 0 elementi, «Pagina0 di 0»); una riga inventata [FINTO].
  if (path === PAGAMENTI_BOT.iuv)
    return {
      status: 200,
      html: pagamenti(
        "IUV Disaggregati",
        `<p>Attraverso questa pagina è possibile visualizzare gli IUV disaggregati ancora disponibili</p>${tabella(["Codice Iuv", "Tipo di Incasso", "Importo", "Data Pagamento"], [["000000000000000001", "N001", "16,00", "20/12/2026"]])}<button>Inizio</button><button>Pagina precedente</button><span>Pagina 1 di 1</span><button>Pagina successiva</button><button>Fine</button>`,
      ),
    };
  // [VERO 24/12] «Lista delle tariffe» chiede un CAPTCHA (l'immagine si genera con un POST, che la guardia blocca).
  if (path === PAGAMENTI_BOT.tariffario)
    return {
      status: 200,
      html: pagamenti(
        "Lista delle tariffe",
        `<p>Verifica il captcha per poter visualizzare la lista delle tariffe</p><img id="captcha-img" src="/pagamenti/noauth/captcha/image" alt="captcha"><input name="captcha" type="text"><button type="button">Verifica</button>`,
      ),
    };
  if (path.startsWith("/sistema-pagamenti/")) {
    if (method === "POST") ctx.scritture.push(path);
    return { status: 200, html: pagamenti("Pagina", "<p>Pagina non usata dal bot</p>") };
  }
  if (!ctx.pinOk) return null;
  // [VERO 25/12 10:57] Con SUPE chiusa l'ingresso porta a `/prenotazione` (senza nient'altro), con la pagina di servizio.
  if (ctx.opzioni.supeChiusa && (path === "/prenotazione" || path.startsWith("/prenotazione/")))
    return path === "/prenotazione" ? { status: 200, html: PAGINA_PORTALE_NON_DISPONIBILE } : { status: 302, html: "", location: "/prenotazione" };
  if (path === SUPE_BOT.menu) return { status: 200, html: supe("Sistema Unico Prenotazione Esame", "<p>Menu</p>") };
  if (path === SUPE_BOT.situazione || path === SUPE_BOT.situazioneDettaglio) {
    const r = situazione(ctx);
    // Come sul vero: il Dettaglio senza riga (o col guasto) finisce su …viewErrorSelectingElement… .
    if (path === SUPE_BOT.situazioneDettaglio && /Selezionare un elemento/.test(r.html)) return { status: 302, html: "", location: SUPE_BOT.situazioneErrore };
    return r;
  }
  if (path === SUPE_BOT.situazioneErrore) return situazione({ ...ctx, body: null });
  if (path === SUPE_BOT.approvate) return approvate(ctx);
  if (path === SUPE_BOT.approvateDettaglio) return approvateDettaglio(ctx);
  if (path === SUPE_BOT.prenCandidato) return prenCandidato(ctx);
  if (path === SUPE_BOT.dettaglioPrenotazione) return dettaglioPrenotazione(ctx);
  if (path === SUPE_BOT.nuovaPrenotazione) return nuovaPrenotazione(ctx);
  if (path === SUPE_BOT.verbaliSvolti) return verbaliSvolti(ctx);
  if (path === SUPE_BOT.quizInterne) return sessioniInterne(ctx, false);
  if (path === SUPE_BOT.guideOrali) return sessioniInterne(ctx, true);
  if (path === PATENTI_BOT.esercitazioni) return esercitazioni(ctx);
  if (path === PATENTI_BOT.menu) return { status: 200, html: patenti("Richiesta patenti", "<p>Menu</p>") };
  if (path === PATENTI_BOT.richiestaEsame || path === PATENTI_BOT.richiestaEsamePaging) return richiestaEsame(ctx);
  if (path === PATENTI_BOT.prenotazione || path === PATENTI_BOT.prenotazionePaging) return prenotazioniPatente(ctx);
  if (path === PATENTI_BOT.stampa || path.startsWith("/RichiestaPatenti/foglioRosa/")) {
    // Sul vero «Stampa» senza pratica scelta ha chiuso la sessione (24/12 18:21).
    ctx.scritture.push(path);
    ctx.chiudiSessione();
    return { status: 200, html: pagina("Il Portale dell'Automobilista", "<h1>Home</h1>") };
  }
  return null;
}
