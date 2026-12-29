/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
/**
 * REG-882 — primo accesso col meccanismo a SESSIONE PERSISTENTE (Tiziano, 23/12).
 * UN login (sola lettura, nessun PIN, nessun POST di ricerca), poi ogni
 * `--ogni-min` minuti (predefinito 10) UNA GET leggera sulla pagina «Accesso
 * ai servizi», SENZA login, finché la sessione scade, il controllo si blocca
 * o arrivano le 20:00 di Roma. Annota quanto dura. Nessun retry.
 *
 * - Stato della sessione: `localProfileStore(~/.reglo-portale/sessioni)` (file 600, fuori dal repo).
 * - Fuori esce solo il diario (`--out`): orari e stati, nessun dato letto.
 * - `--origin http://127.0.0.1:<porta>` = Portale finto (credenziali finte, niente DB, `--ogni-ms` per provarlo).
 *
 *   DOTENV_CONFIG_PATH=.env.dev NODE_OPTIONS=--require=dotenv/config npx ts-node --transpile-only \
 *     --compiler-options '{"module":"commonjs","moduleResolution":"node","target":"ES2021","esModuleInterop":true}' \
 *     scripts/gestionale/reg882-portale-sessione.ts --out <file diario> [--origin … --ogni-ms 2000]
 */
export {};
const NodeModule = require("module");
const nodePath = require("path");
const fs = require("fs");
const os = require("os");
const REPO_ROOT = nodePath.join(__dirname, "..", "..");
const originalResolve = NodeModule._resolveFilename;
NodeModule._resolveFilename = function (request: string, ...rest: unknown[]) {
  if (request === "server-only") return originalResolve.call(this, "path", ...rest);
  const target = request.startsWith("@/") ? nodePath.join(REPO_ROOT, request.slice(2)) : request;
  return originalResolve.call(this, target, ...rest);
};
require("dotenv").config({ path: nodePath.join(REPO_ROOT, ".env.local"), override: false });

const COMPANY = "d1c62f9b-7120-4dc9-b599-852261194653"; // Reglo srl (dev), utenza dell'autoscuola pilota
const STORE_DIR = nodePath.join(os.homedir(), ".reglo-portale", "sessioni");

const romeHour = (d = new Date()) => Number(new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", hour: "2-digit", hourCycle: "h23" }).format(d));
const romeTime = (d = new Date()) => new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(d);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const args = process.argv.slice(2);
  const arg = (k: string) => {
    const i = args.indexOf(k);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const out = arg("--out");
  if (!out) throw new Error("Serve --out <file diario>");
  const origin = arg("--origin");
  const finto = Boolean(origin);
  if (finto && !/^http:\/\/127\.0\.0\.1:\d+$/.test(origin!)) throw new Error("--origin vale solo per il Portale finto su 127.0.0.1");
  const everyMs = finto && arg("--ogni-ms") ? Number(arg("--ogni-ms")) : Number(arg("--ogni-min") ?? 10) * 60_000;
  const maxChecks = finto ? Number(arg("--max") ?? 20) : Infinity;
  if (!finto && (romeHour() < 8 || romeHour() >= 20)) throw new Error("Fuori orario: il login al Portale si fa solo fra le 8 e le 20 (ora di Roma).");

  const diary: string[] = [];
  const note = (l: string) => {
    const line = `${romeTime()} ${l}`;
    diary.push(line);
    console.log(line);
    fs.writeFileSync(out, diary.join("\n") + "\n");
  };

  const { PortaleSession, localProfileStore, memoryStore } = require("../../lib/portale/session");
  const fintoDeps = {
    getStatus: async () => ({ configured: true, consent: { textVersion: "finto", acceptedAt: new Date().toISOString(), acceptedByName: null }, lastCheckOk: null }),
    loadSecret: async () => ({ username: "reglo-finto", password: "reglo-finto" }),
    recordCheck: async () => undefined,
  };
  const prisma = finto ? null : require("../../db/prisma").prisma;
  const session = new PortaleSession({
    companyId: COMPANY,
    origin,
    deps: finto ? fintoDeps : undefined,
    store: finto ? memoryStore() : localProfileStore(STORE_DIR),
    screenshots: false,
    authWaitMs: finto ? 5_000 : undefined,
    log: (l: string) => note(`  · ${l}`),
  });
  try {
    // UN login: l'operazione non fa niente oltre a restare sulla pagina d'arrivo.
    const first = await session.run("accesso", async () => undefined);
    note(`accesso: ${first.ok ? "ok" : "FERMO"} · login ${first.login}${first.loginOutcome ? ` (${first.loginOutcome})` : ""}${first.error ? ` · ${first.error}` : ""}`);
    if (!first.ok) return;
    const t0 = Date.now();
    for (let i = 1; i <= maxChecks; i++) {
      const wait = everyMs;
      if (!finto) {
        const until20 = new Date();
        // Fermo alle 20:00 di Roma: se il prossimo controllo cadrebbe dopo, ci si ferma ora.
        if (romeHour(new Date(Date.now() + wait)) >= 20 || romeHour(new Date(Date.now() + wait)) < 8) {
          note(`fine: arrivano le 20:00, sessione ancora viva dopo ${Math.round((Date.now() - t0) / 60_000)} min (${until20.toISOString().slice(11, 16)}Z)`);
          return;
        }
      }
      await sleep(wait);
      const p = await session.probe();
      const mins = Math.round((Date.now() - t0) / 60_000);
      note(`controllo ${i}: ${p.state}${p.status ? ` (${p.status})` : ""} · ${mins} min dal login${p.message ? ` · ${p.message}` : ""}`);
      if (p.state !== "viva") {
        note(`fine: sessione ${p.state} fra ${Math.round((Date.now() - t0 - wait) / 60_000)} e ${mins} min dal login`);
        return;
      }
    }
  } finally {
    await session.close();
    await prisma?.$disconnect();
  }
}
main().catch((e: any) => {
  console.error(e instanceof Error ? e.message.split("\n")[0] : e);
  process.exit(1);
});
