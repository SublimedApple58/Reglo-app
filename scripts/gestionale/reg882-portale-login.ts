/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
/**
 * REG-882 (piano gestionale 011, fase b): lettore del Portale dell'Automobilista
 * in SOLA LETTURA, da riga di comando, solo in locale.
 *
 *   --dry-run (predefinito): apre la pagina di login e controlla il form. Non
 *     legge le credenziali e non invia niente.
 *   --login: UN solo tentativo con le credenziali salvate (cifrate nel DB) per
 *     l'autoscuola, poi recordPortaleCheck. Se l'ultimo accesso è fallito non parte.
 *
 * DOTENV_CONFIG_PATH=.env.dev NODE_OPTIONS=--require=dotenv/config \
 *   npx ts-node --transpile-only --compiler-options '{"module":"commonjs","moduleResolution":"node","target":"ES2021","esModuleInterop":true,"jsx":"react-jsx"}' \
 *   scripts/gestionale/reg882-portale-login.ts [--login] [--company <id>]
 *
 * La chiave PORTALE_CREDENTIALS_KEY sta in .env.local: lo script la carica da lì
 * (se manca, `scripts/gestionale/reg882-dev.sh` la ripesca dal Portachiavi).
 */
export {};

const NodeModule = require("module");
const nodePath = require("path");
const REPO_ROOT = nodePath.join(__dirname, "..", "..");
const originalResolve = NodeModule._resolveFilename;
NodeModule._resolveFilename = function (request: string, ...rest: unknown[]) {
  if (request === "server-only") return originalResolve.call(this, "path", ...rest);
  const target = request.startsWith("@/") ? nodePath.join(REPO_ROOT, request.slice(2)) : request;
  return originalResolve.call(this, target, ...rest);
};

require("dotenv").config({ path: nodePath.join(REPO_ROOT, ".env.local"), override: false });

// Demo 24/12: «Reglo srl» su dev (Tiziano entra con questa).
const DEFAULT_COMPANY_DEV = "d1c62f9b-7120-4dc9-b599-852261194653";

async function main() {
  const args = process.argv.slice(2);
  const mode = args.includes("--login") ? "login" : "dry-run";
  const i = args.indexOf("--company");
  const companyId = i >= 0 ? args[i + 1] : DEFAULT_COMPANY_DEV;

  const { runPortaleReader } = require("../../lib/portale/reader");
  const { prisma } = require("../../db/prisma");
  try {
    const res = await runPortaleReader({ companyId, mode });
    // Il risultato non contiene mai password né PIN.
    console.log(JSON.stringify(res, null, 2));
    process.exitCode = res.ok ? 0 : 1;
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message.split("\n")[0] : "Errore");
  process.exit(1);
});
