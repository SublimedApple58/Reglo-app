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

export type LoginScenario = "ok" | "wrong" | "locked" | "expired" | "hang" | "firewall";
export type PinScenario = "ok" | "wrong" | "locked" | "hang";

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

const APP_HOME = page(
  "Richiesta patenti",
  `<h1>Richiesta patenti</h1>
  <a href="/RichiestaPatenti/ricerca.jsp">Ricerca richieste</a>
  <a href="/RichiestaPatenti/annulla.jsp">Annulla richiesta</a>
  <table><thead><tr><th>Marca operativa</th><th>Protocollo</th><th>Stato</th><th>Cognome</th><th>Nome</th><th>Codice fiscale</th><th>Visita medica</th></tr></thead>
  <tbody>${FINTO_RICHIESTE.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}<td>SEGRETO-SANITARIO</td></tr>`).join("")}</tbody></table>
  <script>fetch("/RichiestaPatenti/salvaBozza.action", { method: "POST", body: "x=1" }).catch(() => {});</script>`,
);

export type PortaleFinto = {
  origin: string;
  /** Richieste ricevute dal server (metodo + percorso). */
  hits: string[];
  close: () => Promise<void>;
};

export async function startPortaleFinto(sc: { login: LoginScenario; pin?: PinScenario }): Promise<PortaleFinto> {
  const hits: string[] = [];
  const hanging: http.ServerResponse[] = [];
  let authed = false;
  let pinOk = false;

  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://x");
    const path = url.pathname;
    hits.push(`${req.method} ${path}`);
    const send = (status: number, html: string, headers: Record<string, string> = {}) => {
      res.writeHead(status, { "content-type": "text/html; charset=utf-8", ...headers });
      res.end(html);
    };
    const redirect = (to: string) => {
      res.writeHead(302, { location: to });
      res.end();
    };
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      if (req.method === "GET" && path === "/web/portale-automobilista/loginspid") return send(200, LOGIN_FORM());
      if (req.method === "POST" && path === "/SSO/SSOLogin/Login_initAction.action") {
        if (sc.login === "hang") return void hanging.push(res);
        if (sc.login === "firewall") return send(403, page("403 Forbidden", "<h1>403 Forbidden</h1><p>Transaction ID: 0000</p>"));
        if (sc.login === "wrong") return send(200, LOGIN_FORM("Utente o password errati"));
        if (sc.login === "locked") return send(200, LOGIN_FORM("Utenza bloccata per troppi tentativi errati"));
        if (sc.login === "expired") return send(200, page("Cambio password", "<p>La password è scaduta: è necessario cambiare la password.</p>"));
        authed = true;
        return redirect("/web/portale-automobilista/homepage-professionista");
      }
      if (!authed) return redirect("/web/portale-automobilista/loginspid");
      if (path === "/web/portale-automobilista/homepage-professionista")
        return send(200, page("Home", `<h1>Benvenuto</h1><a href="/web/portale-automobilista/accesso-ai-servizi">Accesso ai servizi</a>`));
      if (path === "/web/portale-automobilista/accesso-ai-servizi")
        return send(200, page("Accesso ai servizi", `<a href="/sso-entra-patenti">Richiesta patenti</a><a href="/sso-entra-supe">Sistema Unico Prenotazione Esame</a>`));
      if (path === "/sso-entra-patenti")
        return send(
          200,
          page("Passaggio", `<form id="d" method="post" action="/SSO/SSOLogin/DispatcherEntry_executeDispatch.action"><input type="hidden" name="app" value="patenti"></form><script>document.getElementById("d").submit()</script>`),
        );
      if (req.method === "POST" && path === "/SSO/SSOLogin/DispatcherEntry_executeDispatch.action")
        return pinOk ? redirect("/RichiestaPatenti/index.jsp") : send(200, PIN_FORM());
      if (req.method === "POST" && path === "/SSO/SSOLogin/Pin_executePinValidation.action") {
        const pin = new URLSearchParams(body).get("loginView.pin");
        if (sc.pin === "hang") return void hanging.push(res);
        if (sc.pin === "locked") return send(200, PIN_FORM("PIN bloccato: raggiunto il numero massimo di tentativi"));
        if (sc.pin === "wrong" || pin !== FINTO_PIN) return send(200, PIN_FORM("PIN errato"));
        pinOk = true;
        return redirect("/RichiestaPatenti/index.jsp");
      }
      if (path === "/RichiestaPatenti/index.jsp" && pinOk) return send(200, APP_HOME);
      if (path === "/RichiestaPatenti/ricerca.jsp" && pinOk)
        return send(200, page("Ricerca", `<form action="/RichiestaPatenti/cerca.action" method="post"><label for="cf">Codice fiscale</label><input id="cf" name="cf"><input type="submit" value="Cerca"></form>`));
      return send(404, page("Non trovato", "<p>404</p>"));
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const { port } = server.address() as AddressInfo;
  return {
    origin: `http://127.0.0.1:${port}`,
    hits,
    close: async () => {
      for (const r of hanging) r.destroy();
      server.closeAllConnections?.();
      await new Promise<void>((r) => server.close(() => r()));
    },
  };
}
