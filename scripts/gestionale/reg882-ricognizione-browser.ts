/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
/**
 * REG-882 — BROWSER UNICO della ricognizione (piano 015, fase 0; Tiziano, 24/12).
 *
 * Un solo browser e una sola sessione per tutta la ricognizione, invece di un browser nuovo a ogni giro:
 * - contesto PERSISTENTE di Playwright. Sul Portale VERO il profilo sta in ~/.reglo-portale/
 *   profilo-ricognizione (700) e NON si cancella alla chiusura: la sessione (cookie + indirizzo dei
 *   servizi in ~/.reglo-portale/sessione-ricognizione.json, 600) sopravvive a riavvii e ricariche del
 *   codice, così si riapre e si è già dentro (Tiziano, 28/12). Sul finto profilo temporaneo usa-e-getta;
 * - cookie e sessione riusati; ogni giro riprende dalla scheda e dalla pagina dove si era fermato
 *   il giro prima (niente home, niente HOME se la pagina è già del Portale);
 * - login SOLO se la sessione è davvero scaduta: se in un giro il Portale riporta al login, UN login
 *   nello stesso giro e i passi ripartono dall'area riservata (Tiziano, 24/12). Mai un secondo login:
 *   se fallisce, o la sessione risulta scaduta di nuovo, stop;
 * - NIENTE ping per tenere viva la sessione;
 * - ritmo (piano 015): un giro alla volta, almeno 5 minuti tra la fine di un giro e l'inizio del
 *   successivo, a qualsiasi ora (fascia oraria tolta da Tiziano, 24/12 21:05). A un 403/429 la sessione si ferma e non accetta altri giri.
 *
 * Avvio (resta acceso, in ascolto solo su 127.0.0.1):
 *   DOTENV_CONFIG_PATH=.env.dev NODE_OPTIONS=--require=dotenv/config npx ts-node --transpile-only \
 *     --compiler-options '{"module":"commonjs","moduleResolution":"node","target":"ES2021","esModuleInterop":true}' \
 *     scripts/gestionale/reg882-ricognizione-browser.ts
 * Porta e token stanno in ~/.reglo-portale/ricognizione-browser.json (600). Un giro:
 *   curl -s -H "authorization: Bearer $TOKEN" -d '{"dir":"/tmp/…","clic":"A>B>C"}' http://127.0.0.1:$PORTA/giro
 * Fine lavoro: curl -s -X POST -H "authorization: Bearer $TOKEN" http://127.0.0.1:$PORTA/chiudi
 */
export {};
const NodeModule = require("module");
const nodePath = require("path");
const os = require("os");
const fs = require("fs");
const http = require("http");
const crypto = require("crypto");
const { execFileSync } = require("child_process");
const REPO_ROOT = nodePath.join(__dirname, "..", "..");
const originalResolve = NodeModule._resolveFilename;
NodeModule._resolveFilename = function (request: string, ...rest: unknown[]) {
  if (request === "server-only") return originalResolve.call(this, "path", ...rest);
  const target = request.startsWith("@/") ? nodePath.join(REPO_ROOT, request.slice(2)) : request;
  return originalResolve.call(this, target, ...rest);
};
require("dotenv").config({ path: nodePath.join(REPO_ROOT, ".env.local"), override: false });

const COMPANY = "d1c62f9b-7120-4dc9-b599-852261194653";
const KEYCHAIN_SERVICE = "reglo-portale-pin-reg882";
// Nome dell'autoscuola da coprire ovunque (una riga per variante), mai in file o nel log (Tiziano, 24/12).
const KEYCHAIN_NOMI = "reglo-portale-nomi-reg882";
const CONTROL_FILE = nodePath.join(os.homedir(), ".reglo-portale", "ricognizione-browser.json");
const MIN_GAP_MS = 5 * 60_000;

function pinFromKeychain(): string | null {
  try {
    const v = execFileSync("security", ["find-generic-password", "-s", KEYCHAIN_SERVICE, "-w"], { stdio: ["ignore", "pipe", "ignore"] })
      .toString()
      .trim();
    return v || null;
  } catch {
    return null;
  }
}

function nomiDaMascherare(): string[] {
  let v = process.env.PORTALE_NOMI_MASCHERA ?? "";
  if (!v) {
    try {
      v = execFileSync("security", ["find-generic-password", "-s", KEYCHAIN_NOMI, "-w"], { stdio: ["ignore", "pipe", "ignore"] }).toString();
    } catch {
      v = "";
    }
  }
  return v.split(/[\n|]/).map((x) => x.trim()).filter((x) => x.length >= 3);
}

// Fine dei giri: le 20, tranne la sera del 24/12/2026 (fino alle 21, ordine di Tiziano delle 20:02). Dal 25 torna 20.

async function main() {
  const args = process.argv.slice(2);
  const oi = args.indexOf("--origin");
  const origin = oi >= 0 ? args[oi + 1] : undefined;
  // Interruttore headless/headful (Tiziano, 28/12): default headless; headful solo col flag --headful
  // (o PORTALE_HEADFUL=1). Lo legge openPortaleBrowser in reader.ts.
  if (args.includes("--headful")) process.env.PORTALE_HEADFUL = "1";
  const finto = Boolean(origin);
  if (finto && !/^http:\/\/127\.0\.0\.1:\d+$/.test(origin!)) throw new Error("--origin vale solo per il Portale finto su 127.0.0.1");
  if (fs.existsSync(CONTROL_FILE)) throw new Error(`C'è già un browser della ricognizione (${CONTROL_FILE}): mai due insieme.`);

  const { PortaleSession, memoryStore, fileStore } = require("../../lib/portale/session");
  // Il codice dei giri si ricarica a ogni giro: una correzione allo strumento non chiede di riavviare
  // il browser (e quindi un login in più). La sessione e il browser restano quelli.
  const percorsoPath = require.resolve("../../lib/portale/reading/percorso");
  const loadPercorso = () => {
    delete require.cache[percorsoPath];
    return require("../../lib/portale/reading/percorso").runPercorsoSuSessione;
  };
  const prisma = finto ? null : require("../../db/prisma").prisma;
  const nomi = nomiDaMascherare();
  if (!finto && !nomi.length) throw new Error(`Manca il nome dell'autoscuola da coprire (Portachiavi «${KEYCHAIN_NOMI}» o PORTALE_NOMI_MASCHERA): non si parte.`);

  // (A) Sessione salvata (Tiziano 28/12): sul Portale vero il profilo del browser è PERSISTENTE e fuori dal
  // repo (~/.reglo-portale/profilo-ricognizione, 700), così cookie e sessione sopravvivono a riavvii del
  // browser e ricariche del codice: si riapre e si è già dentro. Lo store su file tiene solo l'indirizzo dei
  // servizi e gli istanti (600). Sul finto: profilo usa-e-getta e store in memoria, nessuna traccia.
  const PROFILO_VERO = nodePath.join(os.homedir(), ".reglo-portale", "profilo-ricognizione");
  const SESSIONE_VERO = nodePath.join(os.homedir(), ".reglo-portale", "sessione-ricognizione.json");
  const profileDir = finto ? fs.mkdtempSync(nodePath.join(os.tmpdir(), "reglo-ricognizione-")) : PROFILO_VERO;
  fs.mkdirSync(profileDir, { recursive: true });
  fs.chmodSync(profileDir, 0o700);
  const session = new PortaleSession({
    companyId: COMPANY,
    origin,
    profileDir,
    store: finto ? memoryStore() : fileStore(SESSIONE_VERO),
    screenshots: false,
    pinProvider: finto ? () => "000000" : pinFromKeychain,
    maxPinSubmits: 1,
    // Login solo se la sessione è davvero scaduta (lo dice il Portale), mai «perché è passato tempo».
    staleAfterMs: Number.POSITIVE_INFINITY,
    log: (l: string) => console.log(`  · ${l}`),
  });

  // Valori del «candidato A» tra un giro e l'altro: solo in memoria, persi alla chiusura.
  const memo = new Map<string, string>();
  let busy = false;
  let lastEnd = 0;
  let closing = false;
  const cleanup = async () => {
    if (closing) return;
    closing = true;
    await session.close().catch(() => null);
    // Sul vero il profilo NON si cancella: la sessione deve sopravvivere alla chiusura del browser (A).
    if (finto) fs.rmSync(profileDir, { recursive: true, force: true });
    fs.rmSync(CONTROL_FILE, { force: true });
    await prisma?.$disconnect().catch(() => null);
    console.log(finto ? "browser chiuso, profilo temporaneo cancellato" : "browser chiuso; profilo e sessione salvati (si riapre già dentro)");
  };
  const token = crypto.randomBytes(24).toString("hex");

  const server = http.createServer(async (req: any, res: any) => {
    const send = (code: number, body: unknown) => {
      res.writeHead(code, { "content-type": "application/json" });
      res.end(JSON.stringify(body, null, 2));
    };
    if (req.headers.authorization !== `Bearer ${token}`) return send(401, { errore: "token" });
    if (req.method === "POST" && req.url === "/chiudi") {
      send(200, { ok: true });
      await cleanup();
      server.close();
      process.exit(0);
    }
    // «/bot» (piano 017, fase 3, via del 28/12): un flusso del BOT vero sulla stessa sessione, con lo
    // stesso ritmo dei giri. Fuori escono solo numeri, stati e la forma dei valori (cifre → 9), mai i valori.
    if (req.method === "POST" && req.url === "/bot") {
      let raw = "";
      for await (const c of req) raw += c;
      let flusso = "";
      try {
        flusso = String(JSON.parse(raw).flusso ?? "");
      } catch {
        return send(400, { errore: "JSON" });
      }
      if (!["servizi", "pratica", "verbali", "verbali-dettaglio"].includes(flusso))
        return send(400, { errore: "flusso: servizi | pratica | verbali | verbali-dettaglio" });
      if (busy) return send(409, { errore: "c'è già un giro in corso" });
      if (session.stopped) return send(423, { errore: `sessione ferma: ${session.stopped}` });
      const wait = lastEnd + MIN_GAP_MS - Date.now();
      if (!finto && wait > 0) return send(429, { errore: `ritmo: prossimo giro tra ${Math.ceil(wait / 60_000)} min` });
      busy = true;
      try {
        // Il codice del bot si ricarica a ogni giro (come quello dei giri): una correzione non chiede un
        // nuovo browser, cioè un login in più (28/12, dopo la correzione del logo).
        const cartellaBot = nodePath.join(REPO_ROOT, "lib", "portale", "bot") + nodePath.sep;
        for (const k of Object.keys(require.cache)) if (k.startsWith(cartellaBot)) delete require.cache[k];
        const { eseguiFlussoBot } = require("../../lib/portale/bot/esegui");
        const { leggiServizi } = require("../../lib/portale/bot/flussi/servizi");
        const { cercaPrenotazioniPatente, cercaPratica } = require("../../lib/portale/bot/flussi/pratica");
        const { verbaliSvolti, verbaliDettaglio } = require("../../lib/portale/bot/flussi/verbali");
        const forma = (x: unknown) => (x == null || x === "" ? null : String(x).replace(/[A-Za-zÀ-ú]/g, "x").replace(/\d/g, "9"));
        const corpo =
          flusso === "servizi"
            ? async (ctx: any) => {
                const m = await leggiServizi(ctx);
                return { app: m.app.length, nomiApp: m.app, mancanti: m.mancanti, ultimoCollegamento: forma(m.ultimoCollegamento) };
              }
            : flusso === "verbali"
            ? async (ctx: any) => {
                // Verbali Svolti - Cons., QUIZ negli ultimi 7 giorni (solo ricerca, sola lettura).
                const oggiV = new Date();
                const daV = new Date(oggiV.getTime() - 7 * 86_400_000);
                const v = await verbaliSvolti(ctx, { tipoEsame: "QUIZ", da: daV, a: oggiV });
                return { verbaliQuiz7gg: v.length, statiVisti: [...new Set(v.map((x: any) => x.stato))], esami: [...new Set(v.map((x: any) => x.esame))] };
              }
            : flusso === "verbali-dettaglio"
            ? async (ctx: any) => {
                // Verbali Svolti QUIZ 7 gg → «Dettaglio» del primo verbale (sola lettura). Fuori solo la FORMA.
                const oggiD = new Date();
                const daD = new Date(oggiD.getTime() - 7 * 86_400_000);
                const d = await verbaliDettaglio(ctx, { tipoEsame: "QUIZ", da: daD, a: oggiD });
                return { aperto: d.aperto, verbaliTrovati: d.verbaliTrovati, tabelle: d.tabelle, messaggi: d.messaggi };
              }
            : async (ctx: any) => {
                const oggi = new Date();
                const da = new Date(oggi.getTime() - 30 * 86_400_000);
                const pren = await cercaPrenotazioniPatente(ctx, { stato: "RILASCIATA", da, a: oggi });
                const out: any = { prenotazioniRilasciate30gg: pren.length, statiVisti: [...new Set(pren.map((p: any) => p.stato))] };
                const conMarca = pren.filter((p: any) => p.marcaOperativa);
                if (!conMarca.length) return out;
                // 28/12 15:15: sempre la PRIMA marca dell'elenco (non più a caso), così il giro dopo rifà la stessa.
                const scelta = conMarca[0];
                out.marcaScelta = `1/${conMarca.length}`;
                const r = await cercaPratica(ctx, { marcaOperativa: scelta.marcaOperativa });
                out.ricerca = r.esito;
                if (r.esito === "dettaglio") {
                  const pr = r.pratica;
                  out.pratica = {
                    marcaCoincide: pr.marcaOperativa === scelta.marcaOperativa,
                    statoRichiesta: pr.statoRichiesta,
                    tipologiaPagamento: pr.tipologiaPagamento,
                    estremoPagamento: forma(pr.estremoPagamento),
                    foglioRosa: { codice: forma(pr.foglioRosa.codice), emissione: forma(pr.foglioRosa.emissione), scadenza: forma(pr.foglioRosa.scadenza) },
                    durataEsercitazioni: pr.durataEsercitazioni,
                    datiRichiesta: Object.fromEntries(Object.entries(pr.datiRichiesta).map(([k, v]) => [k, forma(v)])),
                    abilitazioni: { righe: pr.abilitazioni.length, colonne: pr.abilitazioni[0] ? Object.keys(pr.abilitazioni[0]) : [] },
                  };
                } else if (r.esito === "elenco") out.righeElenco = r.righe.length;
                return out;
              };
        const lines: string[] = [];
        const e = await eseguiFlussoBot(session, flusso, corpo, {
          nomiDaMascherare: nomi,
          log: (l: string) => {
            lines.push(l);
            console.log(`  bot ${l}`);
          },
        });
        send(200, {
          ok: e.ok,
          valore: e.ok ? e.valore : null,
          tipo: e.ok ? null : e.tipo,
          azione: e.ok ? null : e.azione,
          errore: e.ok ? null : e.errore,
          escalation: e.ok || !e.escalation ? null : { motivo: e.escalation.motivo, percorso: e.escalation.percorso },
          login: e.login,
          passi: e.passi,
          avvisi: e.avvisi,
          postPassati: e.postPassati,
          bloccate: e.bloccate,
          sessioneFerma: session.stopped,
        });
      } catch (err: any) {
        send(500, { errore: err instanceof Error ? err.message.split("\n")[0] : String(err) });
      } finally {
        busy = false;
        lastEnd = Date.now();
      }
      return;
    }
    if (req.method !== "POST" || req.url !== "/giro") return send(404, { errore: "solo /giro, /bot e /chiudi" });
    let raw = "";
    for await (const c of req) raw += c;
    let body: { dir?: string; clic?: string };
    try {
      body = JSON.parse(raw);
    } catch {
      return send(400, { errore: "JSON" });
    }
    if (!body.dir || typeof body.clic !== "string") return send(400, { errore: "servono dir e clic" });
    if (busy) return send(409, { errore: "c'è già un giro in corso" });
    if (session.stopped) return send(423, { errore: `sessione ferma: ${session.stopped}` });
    // Nessuna fascia oraria: tolta da Tiziano il 24/12 alle 21:05 («si prova a qualsiasi ora»).
    const wait = lastEnd + MIN_GAP_MS - Date.now();
    if (!finto && wait > 0) return send(429, { errore: `ritmo: prossimo giro tra ${Math.ceil(wait / 60_000)} min` });
    busy = true;
    const lines: string[] = [];
    try {
      const clic = body.clic.split(">").map((x) => x.trim()).filter(Boolean);
      const runPercorsoSuSessione = loadPercorso();
      const giro = () => runPercorsoSuSessione(session, {
        only: "ricognizione",
        noLogin: false,
        ricognizioneDir: body.dir,
        memo,
        nomiDaMascherare: nomi,
        errorCaptureDir: body.dir,
        clic,
        log: (l: string) => {
          lines.push(l);
          console.log(`  ${l}`);
        },
      });
      let r = await giro();
      // Sessione scaduta vista in questo giro (Tiziano, 24/12): UN login nello stesso giro, poi i passi
      // ripartono dall'area riservata. Una volta sola: se il login fallisce o la sessione risulta di
      // nuovo scaduta, stop (la sessione si ferma da sola; niente raffiche di login, `minLoginGapMs`).
      if (r.stop && /sessione scaduta/i.test(r.stop) && !session.stopped) {
        lines.push("sessione scaduta: UN login nello stesso giro");
        console.log("  sessione scaduta: UN login nello stesso giro");
        await session.forget();
        r = await giro();
        if (r.stop && /sessione scaduta/i.test(r.stop)) lines.push("scaduta di nuovo dopo il login: stop, nessun altro login");
      }
      send(200, {
        esito: r.outcome,
        login: r.login,
        stop: r.stop,
        passi: lines,
        blocco: r.blocco,
        postPassati: r.run.allowedPosts,
        bloccate: r.run.blockedRequests,
        sessioneFerma: session.stopped,
      });
    } catch (e: any) {
      send(500, { errore: e instanceof Error ? e.message.split("\n")[0] : String(e) });
    } finally {
      busy = false;
      lastEnd = Date.now();
    }
  });

  server.listen(0, "127.0.0.1", () => {
    const porta = server.address().port;
    fs.mkdirSync(nodePath.dirname(CONTROL_FILE), { recursive: true, mode: 0o700 });
    fs.writeFileSync(CONTROL_FILE, JSON.stringify({ porta, token, pid: process.pid }), { mode: 0o600 });
    console.log(`browser della ricognizione pronto su 127.0.0.1:${porta} (token in ${CONTROL_FILE}); profilo ${finto ? "temporaneo" : "persistente (sessione salvata)"}; nomi da coprire: ${nomi.length} (solo in memoria)`);
  });
  for (const sig of ["SIGINT", "SIGTERM"]) {
    process.on(sig, async () => {
      await cleanup();
      process.exit(0);
    });
  }
}
main().catch((e: any) => {
  console.error(e instanceof Error ? e.message.split("\n")[0] : e);
  process.exit(1);
});
