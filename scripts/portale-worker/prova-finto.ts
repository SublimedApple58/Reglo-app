/* eslint-disable @typescript-eslint/no-require-imports */
/**
 * REG-882 — prova LOCALE dello script d'avvio del worker (fase 3), SOLO contro
 * il Portale FINTO: niente Internet, niente DB, niente Docker.
 *
 * 1. Accende il Portale finto in questo processo.
 * 2. Fa una lettura con `startPortaleWorkerFromEnv` (la stessa funzione dello
 *    script d'avvio) e stato/PIN finti: UN login, sessione cifrata su file.
 * 3. Lancia il PACCHETTO vero (`node dist/portale-worker/avvio.cjs`) con le
 *    stesse variabili che avrebbe nel contenitore, sulla stessa cartella e la
 *    stessa chiave: /salute, token, controllo nell'app e lavoro «controllo»
 *    senza login nuovi (Chromium vero, sessione riaperta dal file cifrato),
 *    poi SIGTERM → uscita pulita.
 * 4. Variabili sbagliate → il pacchetto non parte (codice 1).
 *
 *   pnpm worker:portale:build && npx ts-node --transpile-only \
 *     --compiler-options '{"module":"commonjs","moduleResolution":"node","target":"ES2021","esModuleInterop":true}' \
 *     scripts/portale-worker/prova-finto.ts
 */
export {};
const NodeModule = require("module");
const nodePath = require("path");
const fs = require("fs");
const os = require("os");
const crypto = require("crypto");
const { spawn } = require("child_process");
const REPO_ROOT = nodePath.join(__dirname, "..", "..");
const originalResolve = NodeModule._resolveFilename;
NodeModule._resolveFilename = function (request: string, ...rest: unknown[]) {
  if (request === "server-only") return originalResolve.call(this, "path", ...rest);
  const target = request.startsWith("@/") ? nodePath.join(REPO_ROOT, request.slice(2)) : request;
  return originalResolve.call(this, target, ...rest);
};

const { startPortaleFinto, FINTO_PIN } = require(nodePath.join(REPO_ROOT, "tests/helpers/portale/portale-finto"));
const { startPortaleWorkerFromEnv } = require(nodePath.join(REPO_ROOT, "lib/portale/worker/main"));

const BUNDLE = nodePath.join(REPO_ROOT, "dist/portale-worker/avvio.cjs");
const COMPANY = "prova-finto-c1";
const TOKEN = crypto.randomBytes(32).toString("hex");

let failures = 0;
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? "OK  " : "NO  "} ${what}`);
  if (!cond) failures++;
};

type Child = { proc: import("child_process").ChildProcess; out: string[]; exited: Promise<number | null> };
function launch(env: Record<string, string>): Child {
  const proc = spawn(process.execPath, ["--enable-source-maps", BUNDLE], {
    cwd: REPO_ROOT,
    // Ambiente pulito: niente chiavi del Mac, solo quello che avrebbe il contenitore.
    env: { PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? "", ...env },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const out: string[] = [];
  proc.stdout!.on("data", (d: Buffer) => out.push(d.toString()));
  proc.stderr!.on("data", (d: Buffer) => out.push(d.toString()));
  const exited = new Promise<number | null>((r) => proc.on("exit", (code: number | null) => r(code)));
  return { proc, out, exited };
}

async function waitFor(fn: () => Promise<boolean>, ms: number) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await fn().catch(() => false)) return true;
    await new Promise((r) => setTimeout(r, 200));
  }
  return false;
}

async function main() {
  if (!fs.existsSync(BUNDLE)) throw new Error("Manca il pacchetto: prima `pnpm worker:portale:build`.");
  const dir = fs.mkdtempSync(nodePath.join(os.tmpdir(), "reglo-worker-prova-"));
  const sessionDir = nodePath.join(dir, "sessioni");
  const finto = await startPortaleFinto({ login: "ok", pin: "ok", supe: "patenti-menu" });
  const baseEnv = {
    PORTALE_WORKER_TOKEN: TOKEN,
    PORTALE_SESSION_KEY: crypto.randomBytes(32).toString("base64"),
    PORTALE_SESSION_STORE: "file",
    PORTALE_SESSION_DIR: sessionDir,
    PORTALE_ORIGIN: finto.origin,
  };
  try {
    // --- 2. Lettura con la funzione d'avvio e stato/PIN finti.
    const deps = {
      getStatus: async () => ({ configured: true, consent: { textVersion: "t", acceptedAt: "", acceptedByName: null }, lastCheckOk: true }),
      loadSecret: async () => ({ username: "UTENTE", password: "segreta", pin: FINTO_PIN }),
      recordCheck: async () => undefined,
    };
    const w = await startPortaleWorkerFromEnv({ ...baseEnv, PORT: "0", HOST: "127.0.0.1" }, { deps, pause: async () => undefined, log: () => undefined });
    const base = `http://127.0.0.1:${w.port}`;
    const auth = { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" };
    const post = await fetch(`${base}/lavori`, { method: "POST", headers: auth, body: JSON.stringify({ companyId: COMPANY, tipo: "lettura" }) });
    const { id } = (await post.json()) as { id: string };
    let job: Record<string, unknown> = {};
    await waitFor(async () => {
      job = (await (await fetch(`${base}/lavori/${id}`, { headers: auth })).json()) as Record<string, unknown>;
      return Boolean(job.finito);
    }, 90_000);
    ok(job.stato === "fatto" && (job.esito as { login?: string })?.login === "fatto", `lettura con la funzione d'avvio: ${job.stato}, login ${(job.esito as { login?: string })?.login}`);
    await w.close();
    ok(fs.existsSync(nodePath.join(sessionDir, `${COMPANY}.sessione`)), "sessione cifrata salvata su file");
    const loginsBefore = finto.logins();

    // --- 3. Il pacchetto vero, lanciato con Node.
    const port = String(20_000 + Math.floor(Math.random() * 20_000));
    const c = launch({
      ...baseEnv,
      PORT: port,
      HOST: "127.0.0.1",
      // Chiave delle credenziali e DB servono per partire, ma nessuna richiesta qui li usa.
      PORTALE_CREDENTIALS_KEY: crypto.randomBytes(32).toString("base64"),
      DATABASE_URL: "postgresql://nessuno:nessuno@127.0.0.1:1/nessuno",
    });
    const wb = `http://127.0.0.1:${port}`;
    const up = await waitFor(async () => (await fetch(`${wb}/salute`)).ok, 20_000);
    ok(up, "pacchetto avviato con node, /salute 200");
    ok((await fetch(`${wb}/stato`)).status === 401, "senza token: 401");
    const probe = (await (await fetch(`${wb}/salute/portale`, { method: "POST", headers: auth, body: JSON.stringify({ companyId: COMPANY }) })).json()) as Record<string, unknown>;
    ok(probe.stato === "viva" && probe.app === "entrata", `controllo nell'app dal pacchetto (sessione riaperta dal file cifrato): ${probe.stato}/${probe.app}`);
    const pc = await fetch(`${wb}/lavori`, { method: "POST", headers: auth, body: JSON.stringify({ companyId: COMPANY, tipo: "controllo" }) });
    const cid = ((await pc.json()) as { id: string }).id;
    let cj: Record<string, unknown> = {};
    await waitFor(async () => {
      cj = (await (await fetch(`${wb}/lavori/${cid}`, { headers: auth })).json()) as Record<string, unknown>;
      return Boolean(cj.finito);
    }, 60_000);
    ok(cj.stato === "fatto", `lavoro «controllo» dal pacchetto: ${cj.stato}`);
    const stato = (await (await fetch(`${wb}/stato`, { headers: auth })).json()) as { sessioni: { contatori: { logins: number } }[] };
    ok(stato.sessioni.length === 1 && stato.sessioni[0].contatori.logins === 0, "/stato: una sessione, nessun login nel pacchetto");
    ok(finto.logins() === loginsBefore, `login sul finto: ${finto.logins()} in tutto (nessuno nuovo dopo il riavvio)`);
    c.proc.kill("SIGTERM");
    const code = await Promise.race([c.exited, new Promise((r) => setTimeout(() => r("timeout"), 20_000))]);
    ok(code === 0, `SIGTERM: uscita pulita (codice ${code})`);
    const log = c.out.join("");
    ok(/chiuso/.test(log), "log di chiusura presente");
    for (const v of [FINTO_PIN, "segreta", TOKEN, baseEnv.PORTALE_SESSION_KEY]) ok(!log.includes(v), "nel log niente PIN, password, token o chiave");

    // --- 4. Variabili sbagliate: il pacchetto non parte.
    // Ogni caso ha tutto giusto tranne una cosa, e deve fermarsi proprio su quella.
    const credKey = crypto.randomBytes(32).toString("base64");
    const good = { ...baseEnv, PORTALE_CREDENTIALS_KEY: credKey };
    const bad: [string, Record<string, string>, RegExp][] = [
      ["senza token", { ...good, PORTALE_WORKER_TOKEN: "" }, /PORTALE_WORKER_TOKEN/],
      ["token corto", { ...good, PORTALE_WORKER_TOKEN: "corto" }, /PORTALE_WORKER_TOKEN/],
      ["senza chiave di sessione", { ...good, PORTALE_SESSION_KEY: "" }, /PORTALE_SESSION_KEY/],
      ["chiave di sessione = chiave delle credenziali", { ...good, PORTALE_SESSION_KEY: credKey }, /PORTALE_SESSION_KEY/],
      ["store sconosciuto", { ...good, PORTALE_SESSION_STORE: "memoria" }, /PORTALE_SESSION_STORE/],
      ["store file senza cartella", { ...good, PORTALE_SESSION_DIR: "" }, /PORTALE_SESSION_DIR/],
      ["origine non loopback", { ...good, PORTALE_ORIGIN: "https://www.ilportaledellautomobilista.it" }, /PORTALE_ORIGIN/],
      ["senza chiave delle credenziali", { ...good, PORTALE_CREDENTIALS_KEY: "" }, /PORTALE_CREDENTIALS_KEY/],
    ];
    for (const [what, env, reason] of bad) {
      const b = launch({ ...env, PORT: "0", DATABASE_URL: "postgresql://x@127.0.0.1:1/x" });
      const code = await Promise.race([b.exited, new Promise((r) => setTimeout(() => r("timeout"), 20_000))]);
      if (code === "timeout") b.proc.kill("SIGKILL");
      const last = b.out.join("").trim().split("\n").pop() ?? "";
      ok(code === 1 && reason.test(last), `${what}: non parte (codice ${code}) — ${last}`);
    }
    const posts = finto.hits.filter((h: string) => h.startsWith("POST ")).sort();
    console.log(`     POST ricevuti dal finto: ${[...new Set(posts)].join(", ")}`);
  } finally {
    await finto.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log(failures ? `\n${failures} controlli NON passati` : "\nTutti i controlli passati (solo Portale finto).");
  process.exit(failures ? 1 : 0);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
