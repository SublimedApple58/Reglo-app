/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
/**
 * REG-882 — percorso FISSO di lettura sul Portale (approvato da Hiro il 23/12;
 * passi e paletti in `lib/portale/reading/percorso.ts`). Sostituisce il W0.
 *
 * - Solo di giorno (8-20 ora di Roma) sul Portale vero; un login, 90 s,
 *   nessun retry, stop al primo errore o alla prima pagina inattesa.
 * - PIN letto dal Portachiavi (servizio `reglo-portale-pin-reg882`) solo al
 *   momento del form PIN, mai salvato né stampato.
 * - Fuori escono solo la struttura mascherata (`struttura.json`) e il
 *   riepilogo di numeri (`esito.json`) nella cartella --out (temporanea).
 * - `--origin http://127.0.0.1:<porta>`: prova contro il Portale finto
 *   (`scripts/gestionale/portale-finto.ts`), credenziali finte, niente DB.
 *
 *   DOTENV_CONFIG_PATH=.env.dev NODE_OPTIONS=--require=dotenv/config npx ts-node --transpile-only \
 *     --compiler-options '{"module":"commonjs","moduleResolution":"node","target":"ES2021","esModuleInterop":true}' \
 *     scripts/gestionale/reg882-portale-percorso.ts --out <cartella temporanea> [--origin http://127.0.0.1:3883]
 */
export {};
const NodeModule = require("module");
const nodePath = require("path");
const fs = require("fs");
const os = require("os");
const { execFileSync } = require("child_process");
const REPO_ROOT = nodePath.join(__dirname, "..", "..");
const originalResolve = NodeModule._resolveFilename;
NodeModule._resolveFilename = function (request: string, ...rest: unknown[]) {
  if (request === "server-only") return originalResolve.call(this, "path", ...rest);
  const target = request.startsWith("@/") ? nodePath.join(REPO_ROOT, request.slice(2)) : request;
  return originalResolve.call(this, target, ...rest);
};
require("dotenv").config({ path: nodePath.join(REPO_ROOT, ".env.local"), override: false });

const COMPANY = "d1c62f9b-7120-4dc9-b599-852261194653"; // Reglo srl (dev)
const PROFILE_DIR = nodePath.join(os.homedir(), ".reglo-portale", "profilo-reg882");
const KEYCHAIN_SERVICE = "reglo-portale-pin-reg882";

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

function daytimeInRome(d = new Date()) {
  const h = Number(new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", hour: "2-digit", hourCycle: "h23" }).format(d));
  return h >= 8 && h < 20;
}

async function main() {
  const args = process.argv.slice(2);
  const arg = (k: string) => {
    const i = args.indexOf(k);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const outDir = arg("--out");
  if (!outDir) throw new Error("Serve --out <cartella temporanea>");
  const origin = arg("--origin");
  const finto = Boolean(origin);
  if (finto && !/^http:\/\/127\.0\.0\.1:\d+$/.test(origin!)) throw new Error("--origin vale solo per il Portale finto su 127.0.0.1");
  if (!finto && !daytimeInRome()) throw new Error("Fuori orario: il login al Portale si fa solo fra le 8 e le 20 (ora di Roma).");
  fs.mkdirSync(outDir, { recursive: true });

  const { runPercorsoLettura } = require("../../lib/portale/reading/percorso");
  const fintoDeps = {
    getStatus: async () => ({ configured: true, consent: { textVersion: "finto", acceptedAt: new Date().toISOString(), acceptedByName: null }, lastCheckOk: null }),
    loadSecret: async () => ({ username: "reglo-finto", password: "reglo-finto" }),
    recordCheck: async () => undefined,
  };
  const prisma = finto ? null : require("../../db/prisma").prisma;
  try {
    const r = await runPercorsoLettura({
      companyId: COMPANY,
      origin,
      deps: finto ? fintoDeps : undefined,
      pinProvider: finto ? () => "000000" : pinFromKeychain,
      profileDir: finto ? undefined : PROFILE_DIR,
      authWaitMs: finto ? 5_000 : undefined,
      log: (l: string) => console.log(l),
    });
    fs.writeFileSync(nodePath.join(outDir, "struttura.json"), JSON.stringify(r.structure, null, 2));
    const esito = {
      outcome: r.outcome,
      stop: r.stop,
      accesso: r.run.outcome,
      steps: r.steps,
      summary: r.summary,
      allowed: r.run.allowedPosts,
      blocked: [...new Set(r.run.blockedRequests)],
    };
    fs.writeFileSync(nodePath.join(outDir, "esito.json"), JSON.stringify(esito, null, 2));
    console.log(JSON.stringify(esito, null, 2));
  } finally {
    await prisma?.$disconnect();
  }
}
main().catch((e: any) => {
  console.error(e instanceof Error ? e.message.split("\n")[0] : e);
  process.exit(1);
});
