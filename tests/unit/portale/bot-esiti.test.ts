/**
 * REG-882 — catalogo unico degli esiti del bot (piano 016, fase 2).
 */
import { campiChiavePratica } from "@/lib/portale/bot/flussi/pratica";
import { campiChiaveCandidato } from "@/lib/portale/bot/flussi/supe";
import { daAgente, ESITI, esitoDelLogin, esitoDelMessaggio, type CodiceEsito } from "@/lib/portale/bot/esiti";
import { riscontroBot } from "@/lib/portale/bot/messaggi";
import { mascheraMaiuscole } from "@/lib/portale/reading/percorso";

describe("catalogo degli esiti", () => {
  const codici = Object.keys(ESITI) as CodiceEsito[];
  it("ogni esito ha un riscontro per l'utente senza dettagli tecnici", () => {
    for (const c of codici) {
      const r = riscontroBot(c);
      expect(r.titolo.length).toBeGreaterThan(3);
      expect(r.testo).not.toMatch(/action:|\.action|java|LDAP|403|viewError/i);
    }
  });
  it("all'agente vanno solo l'ignoto, il CAPTCHA, il login senza motivo noto e le app che rimandano alla home [VERO 28/12]", () => {
    expect(codici.filter(daAgente).sort()).toEqual(["app-non-disponibili", "captcha", "escalation", "login", "servizio-assente"]);
  });
  it("gli esiti del Portale si riprovano da soli, quelli delle credenziali no", () => {
    for (const c of ["portale-non-disponibile", "sistema", "dettaglio-non-aperto", "app-scaduta"] as const) expect(riscontroBot(c).riprovaDaSolo).toBe(true);
    for (const c of ["credenziali", "utenza-bloccata", "password-scaduta", "pin-errato", "pin-bloccato", "pin-mancante"] as const) {
      expect(ESITI[c].azione).toBe("stop-credenziali");
      expect(riscontroBot(c).riprovaDaSolo).toBe(false);
    }
  });
});

describe("esiti del login e del PIN", () => {
  it.each([
    ["portal-system-error", "Il Portale dell'Automobilista non è momentaneamente disponibile", "portale-non-disponibile"],
    ["portal-system-error", "Errore di sistema del Portale (eccezione del servizio di autenticazione)", "sistema"],
    ["firewall-blocked", null, "blocco"],
    ["credentials-rejected", null, "credenziali"],
    ["account-locked", null, "utenza-bloccata"],
    ["password-expired", null, "password-scaduta"],
    ["pin-rejected", null, "pin-errato"],
    ["pin-locked", null, "pin-bloccato"],
    ["pin-unavailable", null, "pin-mancante"],
    ["pin-timeout", null, "sistema"],
    ["unknown", null, "login"],
    ["timeout", null, "login"],
  ] as const)("%s → %s", (outcome, msg, atteso) => expect(esitoDelLogin(outcome, msg)).toBe(atteso));
});

describe("messaggi noti del Portale", () => {
  it.each([
    ["Per l'operazione richiesta è necessario popolare in alternativa o la Marca Operativa, o la Patente, o il CodiceFiscale", "criteri-insufficienti"],
    ["L'unita' contabile della marca operativa ricercata deve essere 98", "unita-contabile-non-98"],
    ["Inserire almeno uno tra Id. Richiesta, codice IUV, Id. Carrello ed Estremo Pagamento. In alternativa, inserire un intervallo di tempo di una settimana", "finestra-troppo-lunga"],
    ["Il Portale dell'Automobilista non è momentaneamente disponibile", "portale-non-disponibile"],
    ["Verifica il captcha per poter visualizzare la lista", "captcha"],
  ] as const)("«%s» → %s", (t, atteso) => expect(esitoDelMessaggio(t)).toBe(atteso));
  it("un messaggio mai visto non ha esito: diventa escalation", () => expect(esitoDelMessaggio("Codice anomalia 77")).toBeNull());
});

describe("maschera dei nomi in maiuscolo (escalation)", () => {
  it("copre i nomi, lascia stati e tipi del Portale", () => {
    expect(mascheraMaiuscole("Candidato ROSSI MARIO in stato DA PRENOTARE, esame GUIDA, PATENTE B")).toBe("Candidato [NOME] [NOME] in stato DA PRENOTARE, esame GUIDA, PATENTE B");
    expect(mascheraMaiuscole("Stato APPROVATA, PAGATA o BRUCIATA")).toBe("Stato APPROVATA, PAGATA o BRUCIATA");
  });
});

describe("chiavi di ricerca controllate prima dell'invio (fase 3)", () => {
  it("Pren. Esame da Candidato", () => {
    expect(campiChiaveCandidato({ codiceStatino: "FR1", cognome: "X" })).toEqual([["Codice Statino", "FR1"], ["Cognome", "X"]]);
    expect(campiChiaveCandidato({ codiceStatino: "FR1", cognome: " " })).toBeNull();
    expect(campiChiaveCandidato({ codiceFiscale: "abc" })).toEqual([["Codice Fiscale", "ABC"]]);
    expect(campiChiaveCandidato({ cognome: "X", nome: "Y", dataNascita: "1990-01-01" })).toBeNull();
  });
  it("Richiesta Esame → Gestione: serve Marca Operativa, Patente o Codice Fiscale", () => {
    expect(campiChiavePratica({ marcaOperativa: "M" })).toEqual([["Marca Operativa/Protocollo Richiesta", "M"]]);
    expect(campiChiavePratica({ patente: "P" })).toEqual([["Patente", "P"]]);
    expect(campiChiavePratica({ marcaOperativa: "" })).toBeNull();
    expect(campiChiavePratica({})).toBeNull();
  });
});
