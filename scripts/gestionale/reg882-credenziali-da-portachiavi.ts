/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
/**
 * REG-882: rimette nel DB dev le credenziali del Portale prendendole dal
 * Portachiavi di macOS, con lo stesso salvataggio della pagina Impostazioni ›
 * Portale (`savePortaleCredential`, cifrate con PORTALE_CREDENTIALS_KEY).
 *
 * - Utente: servizio `reglo-portale-utente-reg882`, password:
 *   `reglo-portale-password-reg882` (account `portale`).
 * - Il PIN NON va nel DB: resta solo nel Portachiavi (`reglo-portale-pin-reg882`).
 * - Autoscuola: quella dell'account `tiziano.difelice@reglo.it` che ha già una
 *   riga PortaleCredential; se non è una sola, serve `--company <id>`.
 * - `--se-serve`: scrive solo se la riga manca o non si decifra con la chiave
 *   di oggi (uso da `reg882-dev.sh`). Senza: scrive sempre.
 * - Solo DB dev. Utente e password non si stampano mai.
 */
export {};
const NodeModule = require("module");
const nodePath = require("path");
const { execFileSync } = require("child_process");
const REPO_ROOT = nodePath.join(__dirname, "..", "..");
const originalResolve = NodeModule._resolveFilename;
NodeModule._resolveFilename = function (request: string, ...rest: unknown[]) {
  if (request === "server-only") return originalResolve.call(this, "path", ...rest);
  const target = request.startsWith("@/") ? nodePath.join(REPO_ROOT, request.slice(2)) : request;
  return originalResolve.call(this, target, ...rest);
};
require("dotenv").config({ path: nodePath.join(REPO_ROOT, ".env.local"), override: false });

const DEV_HOST = "ep-royal-dew-a2n9xoz9";
const ACCOUNT_EMAIL = "tiziano.difelice@reglo.it";
const SERV_UTENTE = "reglo-portale-utente-reg882";
const SERV_PASSWORD = "reglo-portale-password-reg882";

function portachiavi(servizio: string): string {
  try {
    return execFileSync("security", ["find-generic-password", "-s", servizio, "-a", "portale", "-w"], {
      stdio: ["ignore", "pipe", "ignore"],
    })
      .toString()
      .replace(/\n$/, "");
  } catch {
    throw new Error(`Voce assente nel Portachiavi: ${servizio}.`);
  }
}

async function main() {
  const seServe = process.argv.includes("--se-serve");
  const i = process.argv.indexOf("--company");
  const companyArg = i > 0 ? process.argv[i + 1] : undefined;
  if (!(process.env.DATABASE_URL ?? "").includes(DEV_HOST)) throw new Error("Non è il DB dev: fermo.");
  const { prisma } = require("../../db/prisma");
  const cred = require("../../lib/portale/credentials");
  try {
    const user = await prisma.user.findUnique({ where: { email: ACCOUNT_EMAIL }, select: { id: true } });
    if (!user) throw new Error("Account dev assente.");
    const membri = await prisma.companyMember.findMany({ where: { userId: user.id }, select: { companyId: true } });
    const sue = membri.map((m: any) => m.companyId as string);
    let companyId = companyArg;
    if (companyId && !sue.includes(companyId)) throw new Error("L'account non è in quell'autoscuola.");
    if (!companyId) {
      const conRiga = await prisma.portaleCredential.findMany({ where: { companyId: { in: sue } }, select: { companyId: true } });
      if (conRiga.length !== 1) throw new Error("Autoscuola non univoca: passa --company <id>.");
      companyId = conRiga[0].companyId as string;
    }

    if (seServe) {
      try {
        const s = await cred.loadPortaleSecretForReader(companyId);
        if (s) {
          console.log("Credenziali del Portale nel DB dev: leggibili, niente da fare.");
          return;
        }
      } catch {
        // riga cifrata con un'altra chiave: si riscrive
      }
    }

    const username = portachiavi(SERV_UTENTE);
    const password = portachiavi(SERV_PASSWORD);
    if (!username || !password) throw new Error("Utente o password vuoti nel Portachiavi.");
    // pin "" = nessun PIN nel DB (resta solo nel Portachiavi).
    await cred.savePortaleCredential({ companyId, userId: user.id, username, password, pin: "" });
    const verifica = await cred.loadPortaleSecretForReader(companyId);
    const ok = verifica && verifica.username === username && verifica.password === password && verifica.pin === null;
    if (!ok) throw new Error("Salvate ma la rilettura non coincide.");
    console.log("Credenziali del Portale salvate nel DB dev (cifrate) e rilette: coincidono. PIN non nel DB.");
  } finally {
    await prisma.$disconnect();
  }
}
main().catch((e) => {
  console.error(e instanceof Error ? e.message.split("\n")[0] : "Errore.");
  process.exit(1);
});
