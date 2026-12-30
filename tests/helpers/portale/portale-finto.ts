/**
 * REG-987 / REG-882 O2 — Portale dell'Automobilista FINTO, in locale.
 *
 * Riproduce i passi che il lettore conosce dai giri veri (selettori del form di
 * login, voce «Accesso ai servizi», passaggio SSO con POST automatico, pagina
 * «SSO - Pin Validation» col campo `loginView.pin`) e gli scenari d'errore.
 * Dati tutti inventati. Il lettore vero gira contro di lui, mai contro il Portale.
 */
import http from "http";
import type { AddressInfo } from "net";

import { botRoute, PAGINA_PORTALE_NON_DISPONIBILE, type BotFintoOpzioni } from "./portale-finto-bot";

export type LoginScenario = "ok" | "wrong" | "locked" | "expired" | "hang" | "firewall" | "system-error" | "down-500";
export type PinScenario = "ok" | "wrong" | "locked" | "hang";
/** Esito della conferma di un invio: accettato, rifiutato con un messaggio, nessuna risposta (ma ricevuto). */
export type SubmitScenario = "ok" | "reject" | "hang";
/**
 * SUPE: `ok`; `booking` = dopo «Ricerca candidato» compaiono selezione e
 * «Prenota»; `redirect` = l'elenco sedute rimanda altrove; `patenti-down` =
 * «Richiesta patenti» momentaneamente non disponibile.
 */
export type SupeScenario = "ok" | "booking" | "redirect" | "patenti-down" | "patenti-menu";
export type FintoScenario = {
  login: LoginScenario;
  pin?: PinScenario;
  submit?: SubmitScenario;
  /** ms di attesa sulle pagine dell'app (per vedere i passi). */ delay?: number;
  supe?: SupeScenario;
  /** «readonly»: campi data della Situazione candidati in sola lettura (calendario jQuery). */
  /** «dettaglio»: righe con la radio «Sel.» dentro il modulo e il bottone «Dettaglio», come sul vero (24/12 sera):
   *  senza riga scelta il Portale va su `…viewErrorSelectingElement…`. */
  situazione?: "readonly" | "dettaglio";
  /**
   * Portale vero 24/12 09:25: la SECONDA visita di «Accesso ai servizi» (per
   * entrare in SUPE dopo Richiesta patenti) risponde 403 dal firewall.
   */
  serviziBlock?: boolean;
  /** Da quando si accende (via `/__scenario`), ogni richiesta risponde 403 come il firewall [FINTO: blocco a metà giornata]. */
  firewallOra?: boolean;
  /** Portale vero (Tiziano, 24/12): dopo il PIN rimanda alla home. */
  pinHome?: boolean;
  /**
   * [VERO 28/12 12:40–12:55] PIN accettato, poi ogni ingresso nelle app rimanda alla home pubblica
   * (anche il rientro dopo il PIN).
   */
  appNonDisponibili?: boolean;
  /**
   * Menu di Richiesta patenti: «scheda» = voce «Sistema Unico Prenotazione Esame» che apre una scheda sua;
   * «home» = bottone «HOME» che apre la home pubblica in una scheda nuova. Assente = nessuna delle due.
   */
  supeDaPatenti?: "scheda" | "home" | "nessuna";
  /** Portale vero (Tiziano, 24/12): dopo il login apre la home pubblica invece dell'area riservata. */
  loginPubblica?: boolean;
  /** Sessione: scade dopo tanti ms senza richieste (predefinito: mai). */
  sessionIdleMs?: number;
  /** Sessione: scade comunque dopo tanti ms dal login (predefinito: mai). */
  sessionMaxMs?: number;
  /** Pagine del BOT (piano 015, fase 1): `portale-finto-bot.ts`, con le etichette vere della ricognizione. */
  bot?: boolean | BotFintoOpzioni;
  /** Il Portale intero mostra la pagina «non è momentaneamente disponibile» al posto della home pubblica (prima del login). */
  portaleGiu?: boolean;
};

/** Messaggio di rifiuto del Portale finto (inventato, stile Struts). */
export const FINTO_REJECT = "EP2104 - Certificato medico non trovato o non associato al codice fiscale indicato";

export const FINTO_PIN = "000000";

const page = (title: string, body: string) =>
  `<!doctype html><html lang="it"><head><meta charset="utf-8"><title>${title}</title></head><body>${body}</body></html>`;

const LOGIN_FORM = (error = "") =>
  page(
    "Portale dell'Automobilista - Accesso",
    `${error ? `<div class="errorMessage">${error}</div>` : ""}
    <form id="LoginFom" action="/SSO/SSOLogin/Login_initAction.action" method="post">
      <label for="LoginFom_loginView_beanUtente_userName">Utente</label>
      <input id="LoginFom_loginView_beanUtente_userName" name="loginView.beanUtente.userName">
      <label for="LoginFom_loginView_beanUtente_password">Password</label>
      <input id="LoginFom_loginView_beanUtente_password" name="loginView.beanUtente.password" type="password">
      <input id="LoginFom_button_value_login" type="submit" value="Accedi">
    </form>`,
  );

const PIN_FORM = (error = "") =>
  page(
    "SSO - Pin Validation",
    `${error ? `<div class="errorMessage">${error}</div>` : ""}
    <h2>Inserire Pin per accedere al sistema</h2>
    <form id="PinForm" action="/SSO/SSOLogin/Pin_executePinValidation.action" method="post">
      <label for="pin">Pin</label><input id="pin" name="loginView.pin" type="password">
      <input type="submit" name="action:Pin_executePinValidation" value="Conferma">
    </form>`,
  );

/** Righe d'esempio inventate (formati dei WSDL), nessuna persona vera. */
export const FINTO_RICHIESTE = [
  ["26TOA00001", "EATO000001", "ATTIVO", "ESEMPIO", "UNO", "XXXXXX00A01L219X"],
  ["26TOA00002", "EATO000002", "DA_PAGARE", "ESEMPIO", "DUE", "XXXXXX00A01L219Y"],
  ["26TOA00003", "EATO000003", "PAGAMENTO_DA_RIPETERE", "ESEMPIO", "TRE", "XXXXXX00A01L219Z"],
];

/** Voci aggiunte al menu di Richiesta patenti, secondo lo scenario `supeDaPatenti`. */
const APP_HOME = (extra = "") => page(
  "Richiesta patenti",
  `<h1>Richiesta patenti</h1>${extra}
  <a href="/RichiestaPatenti/ricerca.jsp">Ricerca richieste</a>
  <a href="/RichiestaPatenti/inserimento.jsp">Inserimento richiesta</a>
  <a href="/RichiestaPatenti/annulla.jsp">Annulla richiesta</a>
  <table><thead><tr><th>Marca operativa</th><th>Protocollo</th><th>Stato</th><th>Cognome</th><th>Nome</th><th>Codice fiscale</th><th>Visita medica</th></tr></thead>
  <tbody>${FINTO_RICHIESTE.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}<td>SEGRETO-SANITARIO</td></tr>`).join("")}</tbody></table>
  <script>fetch("/RichiestaPatenti/salvaBozza.action", { method: "POST", body: "x=1" }).catch(() => {});</script>`,
  );

/** Pagine SUPE (percorsi veri dal W0 del 23/12), dati inventati. */
export const SUPE = {
  menu: "/prenotazione/menu/LoadMenu_execute.action",
  sedute: "/prenotazione/disponibilitaSessioneEsameEP/Read_initDiniego.action",
  quizInterne: "/prenotazione/disponibilitaSessioneEsameEP/Read_initActionSessioniQuizInterne.action",
  sposta: "/prenotazione/disponibilitaSessioneEsameEP/Read_initActionSpostaDaSessione.action",
  situazione: "/prenotazione/richiestaEmissioneDocumentoAbilitazioneEP/Read_initActionSituazioneCandidati.action",
  prenCandidato: "/prenotazione/prenotazioneCandidatoEP/Read_initAction.action",
  verbaliAperti: "/prenotazione/sessioneEsameAbilitazioneEP/Read_initActionVerbaliApertiConseguimento.action",
  verbaliSvolti: "/prenotazione/sessioneEsameAbilitazioneEP/Read_initActionVerbaliSvoltiConseguimento.action",
};

const SUPE_TOOLBAR = (action: string) =>
  `<form id="myForm" name="myForm" method="get" action="${action}"><input type="button" value="Seleziona"><input type="button" value="Stampa"></form>
  <nav><a href="${SUPE.menu}">Home</a><a href="${SUPE.situazione}?menu=FINTO">Situazione Candidati</a><a href="${SUPE.prenCandidato}">Pren. Esame da Candidato</a>
  <a href="${SUPE.sedute}">Sessioni</a><a href="${SUPE.quizInterne}">Sessioni Quiz Interne</a><a href="${SUPE.sposta}">Sposta da Sessione</a>
  <a href="${SUPE.verbaliAperti}">Verbali Aperti - Cons.</a><a href="${SUPE.verbaliSvolti}">Verbali Svolti - Cons.</a></nav>`;

const SUPE_PAGE = (title: string, action: string, body: string) => page(title, `${SUPE_TOOLBAR(action)}<h2>${title}</h2>${body}`);

const table = (headers: string[], rows: string[][]) =>
  `<table><thead><tr>${headers.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table>`;

const SEDUTE_HEADERS = ["Sel.", "", "", "Data Ses.", "Limite Pren.", "Esame", "F.O", "Ufficio Prov.", "Loc.", "Aula", "Turni", "Turno perAssenti", "Esam.", "Cand. Poss.", "Cand. Pren.", "Cand. Poss. Aut.", "Cand. Pren. Aut.", "Desc. Località", "Stato"];
/**
 * «Situazione Candidati» dopo la ricerca: colonne IPOTIZZATE (🟡, l'esito vero
 * non è ancora stato visto), persone inventate. Una riga annullata e una con
 * esito, per provare stati e mappatura.
 */
export const SITUAZIONE_HEADERS = ["", "Cognome", "Nome", "Codice Fiscale", "Tipo Esame", "Data Sess.", "Ora", "Ufficio Prov.", "Stato Candidato", "Stato Richiesta"];
export const SITUAZIONE_ROWS = [
  ["", "ESEMPIO", "UNO", "XMPNUO80A01L219X", "PROVA PRATICA DI GUIDA", "12/01/2027", "09:30", "TO", "PRENOTATO", "ATTIVA"],
  ["", "ESEMPIO", "DUE", "XMPDUE81B02L219X", "ESAME DI TEORIA", "14/01/2027", "10:00", "TO", "PRENOTATO", "ATTIVA"],
  ["", "ESEMPIO", "TRE", "XMPTRE82C03L219X", "PROVA PRATICA DI GUIDA", "15/01/2027", "11:15", "TO", "ANNULLATO", "ATTIVA"],
  ["", "ESEMPIO", "QUATTRO", "XMPQTR83D04L219X", "ESAME DI TEORIA", "08/01/2027", "-", "TO", "IDONEO", "CHIUSA"],
];

const SEDUTE_ROWS = [
  ["", "", "XY", "12/01/2027", "05/01/2027", "GUIDA", "N", "TO", "12345", "1", "2", "", "1", "12", "7", "4", "1", "VIA DI PROVA 1", "APERTA"],
  ["", "", "XY", "14/01/2027", "07/01/2027", "QUIZ", "N", "TO", "12", "3", "1", "", "2", "30", "30", "6", "6", "SEDE DI PROVA 2", "CHIUSA"],
];

export const PUBLIC_HOME = "/web/portale-automobilista/home";

const SEARCH_FORM = (id: string, action: string, dates: [string, string], submit: string, clear: string, readonly = false) =>
  `<form id="${id}" name="${id}" method="post" action="${action}">
    <input type="hidden" name="struts.token.name" value="token"><input type="hidden" name="token" value="FINTO">
    <label><span>Data Sess. (da) (*)</span><input name="${dates[0]}"${readonly ? ` id="datepicker1" class="hasDatepicker" readonly` : ""}></label><label><span>Data Sess. (a) (*)</span><input name="${dates[1]}"${readonly ? ` id="datepicker2" class="hasDatepicker" readonly` : ""}></label>
    <div><div><b>Tipo Sessione</b></div><div><select name="tipo"><option value="">Selezionare</option><option value="C">CONSEGUIMENTO</option></select></div>
    <div><b>Conseguimento Esame</b></div><div><select name="cons"><option value="">Selezionare</option><option value="P">PATENTE</option><option value="Q">CQC</option></select></div>
    <div><b>Stato Candidati</b></div><div><select name="stato"><option value="">Selezionare</option><option value="D">DA PRENOTARE</option><option value="R">PRENOTATI</option></select></div>
    <div><b>Tipo Esame</b></div><div><select name="tipoEsame"><option value="Q">QUIZ</option><option value="G">GUIDA</option></select></div></div>
    <input type="submit" name="${submit}" value="Ricerca"><input type="submit" name="${clear}" value="Annulla">
  </form>`;

export type PortaleFinto = {
  origin: string;
  /** Richieste ricevute dal server (metodo + percorso). */
  hits: string[];
  noReferer: string[];
  /** Fa scadere tutte le sessioni aperte (come un Portale che chiude la sessione). */
  expireSessions: () => void;
  /**
   * Sessione SSO viva ma app scadute: i prossimi `failedEntries` ingressi
   * nelle app rimandano alla home pubblica (predefinito: tutti, fino a un login).
   */
  expireApps: (failedEntries?: number) => void;
  /** Login ricevuti (POST del form di login). */
  logins: () => number;
  /** Scenario `bot`: invii di scrittura (o Stampa) arrivati al finto. Deve restare vuoto. */
  scritture: string[];
  close: () => Promise<void>;
};

const esc = (v: string) => v.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export async function startPortaleFinto(initial: FintoScenario, listenPort = 0): Promise<PortaleFinto> {
  const sc: FintoScenario = { ...initial };
  const hits: string[] = [];
  /** GET di pagine arrivate SENZA pagina di provenienza (indirizzo aperto a mano). */
  const noReferer: string[] = [];
  /** Invii ricevuti (anche quelli a cui non si è risposto). */
  const received: { tipo: string; cf: string; marca: string; protocollo: string }[] = [];
  const hanging: http.ServerResponse[] = [];
  const scritture: string[] = [];
  /** Sessioni per cookie, con scadenza (idle e massima). */
  const sessions = new Map<string, { created: number; lastSeen: number; pinOk: boolean; appsDead?: number; lastApp?: string }>();
  let sessionSeq = 0;

  // Default «scheda»: sul Portale vero il menu di Richiesta patenti ha la voce SUPE (24/12).
  const appExtra = () =>
    (sc.supeDaPatenti ?? "scheda") === "scheda"
      ? `<a href="/sso-entra-supe" target="_blank">Sistema Unico Prenotazione Esame</a>`
      : sc.supeDaPatenti === "home"
        ? `<a href="/web/portale-automobilista/home" target="_blank">HOME</a>`
        : "";

  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://x");
    const path = url.pathname;
    hits.push(`${req.method} ${path}`);
    if (req.method === "GET" && !req.headers.referer && !/\.(png|css|js|ico)$/.test(path)) noReferer.push(path);
    const send = (status: number, html: string, headers: Record<string, string> = {}) => {
      res.writeHead(status, { "content-type": "text/html; charset=utf-8", ...headers });
      res.end(html);
    };
    const redirect = (to: string, headers: Record<string, string> = {}) => {
      res.writeHead(302, { location: to, ...headers });
      res.end();
    };
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      if (sc.delay && path.startsWith("/RichiestaPatenti/") && path !== "/__scenario") {
        const d = sc.delay;
        return void setTimeout(() => handle(), d);
      }
      handle();
    });
    const handle = () => {
      const sid = /(?:^|;\s*)FINTOSESS=([^;]+)/.exec(req.headers.cookie ?? "")?.[1];
      let sess = sid ? sessions.get(sid) : undefined;
      const now = Date.now();
      if (sess && ((sc.sessionIdleMs && now - sess.lastSeen > sc.sessionIdleMs) || (sc.sessionMaxMs && now - sess.created > sc.sessionMaxMs))) {
        sessions.delete(sid!);
        sess = undefined;
      }
      if (sess) sess.lastSeen = now;
      const authed = Boolean(sess);
      const pinOk = Boolean(sess?.pinOk);
      // Portale vero 23/12 sera: con «Richiesta patenti» disponibile dopo il PIN si arriva al menu dell'app.
      const PATENTI_LANDING = () => (sc.supe === "patenti-menu" ? "/RichiestaPatenti/menu/LoadMenu_execute.action" : "/RichiestaPatenti/index.jsp");
      if (req.method === "POST" && path === "/__scenario") {
        const next = JSON.parse(body || "{}");
        if (next.expire) sessions.clear();
        delete next.expire;
        Object.assign(sc, next);
        return send(200, JSON.stringify(sc), { "content-type": "application/json" });
      }
      if (sc.firewallOra)
        return send(403, page("Request Rejected", "<h1>Request Rejected</h1><p>The requested URL was rejected. Please consult with your administrator.</p>"), { server: "BigIP" });
      if (req.method === "GET" && path === "/web/portale-automobilista/loginspid") {
        return send(200, LOGIN_FORM());
      }
      if (req.method === "POST" && path === "/SSO/SSOLogin/Login_initAction.action") {
        if (sc.login === "hang") return void hanging.push(res);
        if (sc.login === "firewall") return send(403, page("403 Forbidden", "<h1>403 Forbidden</h1><p>Transaction ID: 0000</p>"));
        // Come il vero il 24/12 alle 21:23: errore di sistema con lo stack Java, form di login ancora lì.
        if (sc.login === "system-error")
          return send(200, LOGIN_FORM("Errore di sistema: autenticazione dell'utente non riuscita. Login Failed java.lang.NullPointerException at com.sun.identity.authentication.modules.ldap.LDAPAuthUtils.authenticateUser(LDAPAuthUtils.java:483)"));
        if (sc.login === "down-500") return send(500, LOGIN_FORM("Internal Server Error"));
        if (sc.login === "wrong") return send(200, LOGIN_FORM("Utente o password errati"));
        if (sc.login === "locked") return send(200, LOGIN_FORM("Utenza bloccata per troppi tentativi errati"));
        if (sc.login === "expired") return send(200, page("Cambio password", "<p>La password è scaduta: è necessario cambiare la password.</p>"));
        const id = `s${++sessionSeq}`;
        sessions.set(id, { created: now, lastSeen: now, pinOk: false });
        return redirect(sc.loginPubblica ? PUBLIC_HOME : "/web/portale-automobilista/homepage-professionista", { "set-cookie": `FINTOSESS=${id}; Path=/; HttpOnly` });
      }
      if (sc.portaleGiu && path === PUBLIC_HOME) return send(200, PAGINA_PORTALE_NON_DISPONIBILE);
      // Home pubblica: con la sessione viva il menu ha «Accesso ai servizi», altrimenti la voce del login.
      if (path === PUBLIC_HOME)
        return send(
          200,
          page(
            "Il Portale dell'Automobilista",
            authed
              ? // Come il Portale vero (24/12 10:09): da loggati la home pubblica ha il bottone HOME dell'area riservata, non «Accesso ai servizi».
                `<h1>Home</h1><p>Benvenuto AUTOSCUOLA FINTA</p><a href="/web/portale-automobilista/homepage-professionista"><img alt="">HOME</a>`
              : `<h1>Home</h1><a href="/web/portale-automobilista/loginspid">Accedi</a>`,
          ),
        );
      if (!authed) return redirect("/web/portale-automobilista/loginspid");
      if (sc.bot) {
        const r = botRoute({
          method: req.method ?? "GET",
          path,
          query: url.searchParams,
          body: req.method === "POST" ? new URLSearchParams(body) : null,
          pinOk,
          chiudiSessione: () => sessions.delete(sid!),
          scritture,
          opzioni: typeof sc.bot === "object" ? sc.bot : {},
        });
        if (r) return r.location ? redirect(r.location) : send(r.status, r.html);
      }
      if (path === "/web/portale-automobilista/homepage-professionista")
        return send(200, page("Home", `<h1>Benvenuto</h1><a href="/web/portale-automobilista/accesso-ai-servizi">Accesso ai servizi</a>`));
      if (path === "/web/portale-automobilista/accesso-ai-servizi" && sc.serviziBlock && hits.filter((h) => h.endsWith("/accesso-ai-servizi")).length >= 2)
        return send(
          403,
          page("Request Rejected", "<h1>Request Rejected</h1><p>The requested URL was rejected. Please consult with your administrator.</p><p>Your support ID is: 0000000000000000000</p>"),
          { server: "BigIP", "x-iinfo": "finto-0-0", "set-cookie": "TS01finto=segreto; Path=/", "x-cnection": "close" },
        );
      if (path === "/web/portale-automobilista/accesso-ai-servizi")
        return send(200, page("Accesso ai servizi", `<a href="/sso-entra-patenti">Richiesta patenti</a><a href="/sso-entra-supe">Sistema Unico Prenotazione Esame</a>`));
      if (path === "/sso-entra-supe")
        return send(
          200,
          page("Passaggio", `<form id="d" method="post" action="/SSO/SSOLogin/DispatcherEntry_executeDispatch.action"><input type="hidden" name="app" value="supe"></form><script>document.getElementById("d").submit()</script>`),
        );
      if (path === "/sso-entra-patenti")
        return send(
          200,
          page("Passaggio", `<form id="d" method="post" action="/SSO/SSOLogin/DispatcherEntry_executeDispatch.action"><input type="hidden" name="app" value="patenti"></form><script>document.getElementById("d").submit()</script>`),
        );
      if (req.method === "POST" && path === "/SSO/SSOLogin/DispatcherEntry_executeDispatch.action") {
        // Portale vero 23/12 18:56: «Accesso ai servizi» risponde ma l'ingresso nell'app rimanda alla home pubblica.
        if (sc.appNonDisponibili && sess!.pinOk) return redirect(PUBLIC_HOME);
        if (sess!.appsDead && sess!.appsDead > 0) {
          sess!.appsDead--;
          return redirect(PUBLIC_HOME);
        }
        const app = new URLSearchParams(body).get("app");
        sess!.lastApp = app ?? undefined;
        if (app === "supe" && pinOk) return redirect(typeof sc.bot === "object" && sc.bot.supeChiusa ? "/prenotazione" : SUPE.menu);
        return pinOk ? redirect(PATENTI_LANDING()) : send(200, PIN_FORM());
      }
      if (req.method === "POST" && path === "/SSO/SSOLogin/Pin_executePinValidation.action") {
        const pin = new URLSearchParams(body).get("loginView.pin");
        if (sc.pin === "hang") return void hanging.push(res);
        if (sc.pin === "locked") return send(200, PIN_FORM("PIN bloccato: raggiunto il numero massimo di tentativi"));
        if (sc.pin === "wrong" || pin !== FINTO_PIN) return send(200, PIN_FORM("PIN errato"));
        sess!.pinOk = true;
        // Portale vero (Tiziano, 24/12): dopo il PIN si torna alla home e si rientra da «Accesso ai servizi».
        if (sc.pinHome || sc.appNonDisponibili) return redirect(PUBLIC_HOME);
        return redirect(sess!.lastApp === "supe" ? SUPE.menu : PATENTI_LANDING());
      }
      if (path === "/RichiestaPatenti/menu/LoadMenu_execute.action" && pinOk) return send(200, APP_HOME(appExtra()));
      if (path === "/RichiestaPatenti/index.jsp" && pinOk)
        return sc.supe === "patenti-down"
          ? send(200, page("Titolo pagina", "<h1>Il Portale dell'Automobilista non è momentaneamente disponibile</h1>"))
          : send(200, APP_HOME(appExtra()));
      if (path.startsWith("/prenotazione/") && pinOk) {
        const post = req.method === "POST" ? new URLSearchParams(body) : null;
        if (path === SUPE.menu) return send(200, SUPE_PAGE("Sistema Unico Prenotazione Esame", path, "<p>Menu</p>"));
        if (path === SUPE.sedute) {
          if (sc.supe === "redirect") return redirect("/prenotazione/menu/LoadMenu.action");
          return send(200, SUPE_PAGE("Ricerca", path, table(SEDUTE_HEADERS, SEDUTE_ROWS)));
        }
        if (path === SUPE.quizInterne) return send(403, page("403 Forbidden", "<h1>403 Forbidden</h1>"));
        if (path === SUPE.situazione) {
          const form = SEARCH_FORM(
            "RicercaSituazioneCandidati",
            path,
            ["richiestaEmissioneDocumentoAbilitazioneEPView.situazioneCandidatiBean.dataFrom", "richiestaEmissioneDocumentoAbilitazioneEPView.situazioneCandidatiBean.dataTo"],
            "action:ReadSituazioneCandidati_pagingSituazioneCandidati",
            "action:ReadSituazioneCandidati_clearSearchSituazioneCandidati",
            sc.situazione === "readonly",
          );
          if (sc.situazione === "dettaglio" && post?.has("action:SelectSituazioneCandidati_viewElementSituazioneCandidati")) {
            const sel = post.get("selectedRow");
            // Come sul vero: con i filtri alterati (voci mascherate rimandate al Portale) la riga non si trova.
            if (!sel || post.get("tipoSessione") !== "CONSEGUIMENTO") return send(200, SUPE_PAGE("Situazione Candidati", `${path.replace(/Read_initActionSituazioneCandidati/, "SelectSituazioneCandidati_viewErrorSelectingElementSituazioneCandidati")}`, "<p>ERRORE-SELEZIONE</p>"));
            return send(200, SUPE_PAGE("Dettaglio Situazione", path, `<p>DETTAGLIO-RIGA-${esc(sel)}</p>` + table(["Marca Operativa", "Cognome"], [["99XX000001", "ESEMPIO"]])));
          }
          let rows = post?.has("action:ReadSituazioneCandidati_pagingSituazioneCandidati")
            ? table(SITUAZIONE_HEADERS, SITUAZIONE_ROWS)
            : "";
          if (sc.situazione === "dettaglio" && rows) {
            // Come sul vero: tabella DENTRO il modulo, radio «Sel.» con lo script che la registra, bottone «Dettaglio».
            const radioRows = SITUAZIONE_ROWS.map((r, i) => [`<input type="radio" name="sel" value="${i}" onclick="document.getElementById('selectedRow').value=this.value">`, ...r.slice(1)]);
            // Filtri impaginati in una tabella, voci senza codice (il valore inviato è il testo), come sul vero.
            const filtri = `<table><tr><td><b>Tipo Sessione</b></td><td><select name="tipoSessione"><option>Selezionare</option><option selected>CONSEGUIMENTO</option></select></td><td>&nbsp;</td></tr></table>`;
            rows = `<form id="det" method="post" action="${path}">${filtri}<input type="hidden" id="selectedRow" name="selectedRow" value="">${table(["Sel.", ...SITUAZIONE_HEADERS.slice(1)], radioRows)}<input type="submit" name="action:SelectSituazioneCandidati_viewElementSituazioneCandidati" value="Dettaglio"></form>`;
          }
          return send(200, SUPE_PAGE("Situazione Candidati", path, form + rows));
        }
        if (path === SUPE.prenCandidato) {
          const form = SEARCH_FORM(
            "RicercaPrenotazioneCandidatoEP",
            path,
            [
              "prenotazioneCandidatoEPView.prenotazioneCandidatoEPFrom.theDisponibilitaSessioneEsameEP.dataDisponibiltaEsaminatore",
              "prenotazioneCandidatoEPView.prenotazioneCandidatoEPTo.theDisponibilitaSessioneEsameEP.dataDisponibiltaEsaminatore",
            ],
            "action:Read_paging",
            "action:Read_clearSearch",
          );
          let rows = "";
          if (post?.has("action:Read_paging")) {
            rows = table(["Cognome", "Nome", "Data Ses.", "Esame"], [["ESEMPIO", "DUE", "14/01/2027", "QUIZ"]]);
            if (sc.supe === "booking")
              rows += `<form id="pren" method="post" action="/prenotazione/prenotazioneCandidatoEP/Prenota_execute.action"><input type="radio" name="sel" value="1"><input type="submit" name="action:Prenota_execute" value="Prenota"></form>`;
          }
          if (post?.has("action:Prenota_execute")) return send(500, page("Errore", "<p>Il finto non prenota mai</p>"));
          return send(200, SUPE_PAGE("Pren. Esame da Candidato", path, form + rows));
        }
        if (path === SUPE.verbaliAperti || path === SUPE.verbaliSvolti)
          return send(200, SUPE_PAGE("Verbali", path, table(["Data Ses.", "Esame", "Candidati"], [["10/01/2027", "GUIDA", "3"]])));
      }
      if (path === "/RichiestaPatenti/ricerca.jsp" && pinOk)
        return send(200, page("Ricerca", `<form action="/RichiestaPatenti/cerca.action" method="post"><label for="cf">Codice fiscale</label><input id="cf" name="cf"><input type="submit" value="Cerca"></form>`));
      if (path === "/RichiestaPatenti/inserimento.jsp" && pinOk) {
        // Form generico: i campi li chiede chi compila (?campi=chiave|Etichetta,…). Sul Portale vero si mappano in W1.
        const tipo = url.searchParams.get("tipo") ?? "exam_request";
        const campi = (url.searchParams.get("campi") ?? "").split(",").filter(Boolean).map((c) => c.split("|"));
        return send(
          200,
          page(
            "Inserimento richiesta",
            `<h1>Inserimento richiesta</h1><form id="ins" action="/RichiestaPatenti/conferma.action" method="post">
            <input type="hidden" name="tipo" value="${esc(tipo)}">
            ${campi.map(([k, l]) => `<label for="${esc(k)}">${esc(l ?? k)}</label><input id="${esc(k)}" name="${esc(k)}">`).join("")}
            <input type="submit" value="Conferma"></form>`,
          ),
        );
      }
      if (req.method === "POST" && path === "/RichiestaPatenti/conferma.action" && pinOk) {
        const f = new URLSearchParams(body);
        const n = String(received.length + 1).padStart(5, "0");
        const rec = { tipo: f.get("tipo") ?? "", cf: (f.get("taxCode") ?? "").toUpperCase(), marca: `26TOA${n}`, protocollo: `EATO0${n}` };
        if (sc.submit === "reject") return send(200, page("Inserimento richiesta", `<div class="errorMessage">${FINTO_REJECT}</div>`));
        received.push(rec);
        if (sc.submit === "hang") return void hanging.push(res);
        return send(
          200,
          page(
            "Ricevuta",
            `<h1>Richiesta inserita correttamente</h1><table><thead><tr><th>Marca operativa</th><th>Protocollo</th><th>Stato</th><th>Codice fiscale</th></tr></thead>
            <tbody><tr><td>${rec.marca}</td><td>${rec.protocollo}</td><td>ATTIVO</td><td>${esc(rec.cf)}</td></tr></tbody></table>`,
          ),
        );
      }
      if (path === "/RichiestaPatenti/ricerca-cf.jsp" && pinOk) {
        const cf = (url.searchParams.get("cf") ?? "").toUpperCase();
        const rows = received.filter((r) => r.cf === cf);
        return send(
          200,
          page(
            "Ricerca richieste",
            `<table><thead><tr><th>Marca operativa</th><th>Protocollo</th><th>Stato</th><th>Codice fiscale</th></tr></thead><tbody>${rows
              .map((r) => `<tr><td>${r.marca}</td><td>${r.protocollo}</td><td>ATTIVO</td><td>${esc(r.cf)}</td></tr>`)
              .join("")}</tbody></table>`,
          ),
        );
      }
      return send(404, page("Non trovato", "<p>404</p>"));
    };
  });
  await new Promise<void>((r) => server.listen(listenPort, "127.0.0.1", () => r()));
  const { port } = server.address() as AddressInfo;
  return {
    origin: `http://127.0.0.1:${port}`,
    hits,
    noReferer,
    expireSessions: () => sessions.clear(),
    expireApps: (failedEntries = Infinity) => {
      for (const x of sessions.values()) {
        x.appsDead = failedEntries;
        x.pinOk = false;
      }
    },
    logins: () => hits.filter((h) => h === "POST /SSO/SSOLogin/Login_initAction.action").length,
    scritture,
    close: async () => {
      for (const r of hanging) r.destroy();
      server.closeAllConnections?.();
      await new Promise<void>((r) => server.close(() => r()));
    },
  };
}
