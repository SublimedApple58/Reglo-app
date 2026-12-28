/**
 * REG-882 — regole fisse del BOT del Portale (piano 015, fase 1): tasti e link mai cliccati,
 * invii ammessi, finestre di 7 giorni di I miei pagamenti.
 */
import { riscontroBot } from "@/lib/portale/bot/messaggi";
import { dataIso, finestreDiSetteGiorni, invioAmmesso, INVII_DEL_BOT, linkVietato, paginaPortaleNonDisponibile, tastoVietato } from "@/lib/portale/bot/regole";

describe("tasti vietati", () => {
  it.each([
    "Conferma",
    "Stampa",
    "Ristampa",
    "Stampa Candidati Autoscuola",
    "Modifica",
    "Anteprima Patente",
    "Nuovo rec. credito",
    "Visualizza",
    "Esporta Excel",
    "Procedi con il pagamento",
    "Crea avviso di pagamento",
    "Aggiungi Pratica al Carrello",
    "Conferma Carrello",
    "Elimina voucher",
    "Storia",
    "Annulla",
    "Logout",
  ])("«%s» non si preme mai", (t) => expect(tastoVietato(t)).toBe(true));

  it.each([
    "Ricerca",
    "Ricerca candidato",
    "Avvia Ricerca",
    "Dettaglio",
    "Avanti",
    "Nuova Prenotazione",
    "Dettaglio Prenotazione",
    "Accesso ai servizi",
    "Sistema Unico Prenotazione Esame",
    "Richiesta patenti",
    "Pagamento pratiche online PagoPA",
    "Verifica Pagamenti",
    "I Miei Pagamenti",
    "Verifiche",
    "Pagamenti",
    "Gestione",
    "Situazione Candidati",
    "Verbali Svolti - Cons.",
  ])("«%s» si può premere", (t) => expect(tastoVietato(t)).toBe(false));
});

describe("link vietati", () => {
  it("Stampa e Ristampa del Foglio Rosa, logout, inserimenti, pagamenti", () => {
    for (const h of [
      "/RichiestaPatenti/foglioRosa/Read_initActionStampa.action?pageStatus=1",
      "/RichiestaPatenti/foglioRosa/Read_initActionRistampa.action?pageStatus=1&menu=1",
      "/c/portal/logout",
      "/RichiestaPatenti/richiestaEsame/Insert_initAction.action",
      "/sistema-pagamenti/pagamentoContoTerzi",
      "/sistema-pagamenti/pratica/nuova",
      "/sistema-pagamenti/carrello",
      "javascript:submitForm()",
    ])
      expect(linkVietato(h)).toBe(true);
  });
  it("le pagine di lettura passano", () => {
    for (const h of [
      "/prenotazione/prenotazioneCandidatoEP/Select_viewNuovaPrenotazione.action?x=0",
      "/prenotazione/prenotazioneCandidatoEP/Select_viewDetailElement.action",
      "/RichiestaPatenti/richiestaEsame/Read_initAction.action",
      "/sistema-pagamenti/",
      "/sistema-pagamenti/cassetto/saldoCompleto",
      "/sistema-pagamenti/cassetto/visualizzaRichieste",
      "/web/portale-automobilista/homepage-professionista",
    ])
      expect(linkVietato(h)).toBe(false);
  });
});

describe("invii del bot", () => {
  it("solo quelli dell'elenco, mai Conferma o Visualizza", () => {
    // [VERO 28/12] Tasti del dettaglio dietro «Visualizza»: anche questi vietati.
    expect(tastoVietato("Genera pdf TT2112")).toBe(true);
    expect(tastoVietato("Anteprima")).toBe(true);
    for (const n of Object.values(INVII_DEL_BOT)) expect(invioAmmesso(n)).toBe(true);
    for (const n of ["action:Create_saveNewElement", "action:Select_viewElement", "action:Select_viewEditingElement", "action:SelectCandidato_viewElementCandidato", "action:Select_newRecuperoCredito", "action:Visualizza_stampaDocumentoAgenzia", "action:Update_creaAnteprima"])
      expect(invioAmmesso(n)).toBe(false);
  });
});

describe("finestre di 7 giorni (I miei pagamenti)", () => {
  it("al massimo 7 giorni compresi gli estremi, dalla più recente, senza buchi", () => {
    const a = new Date("2026-12-24T10:00:00Z");
    const da = new Date("2026-12-04T10:00:00Z");
    const f = finestreDiSetteGiorni(da, a).map((x) => [dataIso(x.da), dataIso(x.a)]);
    expect(f).toEqual([
      ["2026-12-18", "2026-12-24"],
      ["2026-12-11", "2026-12-17"],
      ["2026-12-04", "2026-12-10"],
    ]);
  });
  it("intervallo corto: una finestra sola", () => {
    const f = finestreDiSetteGiorni(new Date("2026-12-22T10:00:00Z"), new Date("2026-12-24T10:00:00Z"));
    expect(f.map((x) => [dataIso(x.da), dataIso(x.a)])).toEqual([["2026-12-22", "2026-12-24"]]);
  });
});

describe("Portale non disponibile (Tiziano, 25/12)", () => {
  const VERA =
    "Il Portale dell'Automobilista non è momentaneamente disponibile\n\nPer informazioni sui servizi offerti, contatta il Call Center del Portale dell'Automobilista attivo dal lunedì al venerdì dalle 8.00 alle 20.00 e il sabato dalle 8.00 alle 14.00";
  it("si riconosce dal testo della pagina vera", () => {
    expect(paginaPortaleNonDisponibile({ percorso: "/prenotazione", testo: VERA, conMenu: false })).toBe(true);
    expect(paginaPortaleNonDisponibile({ percorso: "/RichiestaPatenti/index.jsp", testo: VERA, conMenu: false })).toBe(true);
  });
  it("oppure da `/prenotazione` senza menu col rimando al Call Center", () => {
    expect(paginaPortaleNonDisponibile({ percorso: "/prenotazione", testo: "Servizio momentaneamente non disponibile. Call Center 8-20", conMenu: false })).toBe(true);
    expect(paginaPortaleNonDisponibile({ percorso: "/prenotazione/menu/LoadMenu_execute.action", testo: "Situazione Candidati", conMenu: true })).toBe(false);
    expect(paginaPortaleNonDisponibile({ percorso: "/prenotazione", testo: "Situazione Candidati", conMenu: true })).toBe(false);
  });
  it("riscontro all'utente: non dipende da Reglo, si riprova da soli, orari del Call Center", () => {
    const r = riscontroBot("portale-non-disponibile");
    expect(r.testo).toContain("Il Portale dell'Automobilista al momento non è disponibile. Non dipende da Reglo: riproveremo in automatico.");
    expect(r.testo).toContain("dal lunedì al venerdì 8–20, il sabato 8–14");
    expect(r).toMatchObject({ riprovaDaSolo: true, daGuardare: false });
    expect(riscontroBot("login").riprovaDaSolo).toBe(false);
  });
});
