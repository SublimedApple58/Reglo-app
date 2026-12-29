/* eslint-disable @typescript-eslint/no-require-imports */
/**
 * REG-882 worker fase 4 — dati di PROVA per «Aggiorna dal Portale» col worker
 * locale e il Portale FINTO. Solo DB dev, solo «Fascicolo Prova».
 *   seed:    consenso + credenziali INVENTATE (utente e password finti, PIN del finto)
 *   cleanup: toglie credenziali, sessione del worker e consensi di Fascicolo Prova
 *            (prima del seed ne aveva 0: si torna a 0)
 *
 * DOTENV_CONFIG_PATH=.env.dev NODE_OPTIONS=--require=dotenv/config npx ts-node --transpile-only \
 *   --compiler-options '{"module":"commonjs","moduleResolution":"node","esModuleInterop":true}' scripts/gestionale/reg882-worker-prova.ts seed|cleanup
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

const COMPANY = "9807cf8a-9c80-431a-89e6-b2ad9746d905"; // Fascicolo Prova (dev)

async function main() {
  if (!(process.env.DATABASE_URL ?? "").includes("ep-royal-dew-a2n9xoz9")) throw new Error("Non è il DB dev: fermo.");
  const { prisma } = require(nodePath.join(REPO_ROOT, "db/prisma"));
  const cmd = process.argv[2];
  try {
    if (cmd === "seed") {
      const owner = await prisma.user.findUnique({ where: { email: "titolare.fascicolo@reglo.test" }, select: { id: true } });
      if (!owner) throw new Error("Titolare di Fascicolo Prova non trovato.");
      const { acceptPortaleConsent } = require(nodePath.join(REPO_ROOT, "lib/portale/consent"));
      const { PORTALE_CONSENT_VERSION } = require(nodePath.join(REPO_ROOT, "lib/portale/consent-text"));
      const { savePortaleCredential } = require(nodePath.join(REPO_ROOT, "lib/portale/credentials"));
      await acceptPortaleConsent({ companyId: COMPANY, userId: owner.id, textVersion: PORTALE_CONSENT_VERSION });
      await savePortaleCredential({ companyId: COMPANY, userId: owner.id, username: "UTENTEFINTO", password: "finta-prova", pin: "000000" });
      console.log("consenso e credenziali finte salvati su Fascicolo Prova");
    } else if (cmd === "cleanup") {
      const a = await prisma.portaleCredential.deleteMany({ where: { companyId: COMPANY } });
      const b = await prisma.portaleSessionState.deleteMany({ where: { companyId: COMPANY } });
      const c = await prisma.portaleConsent.deleteMany({ where: { companyId: COMPANY } });
      console.log(`tolti: credenziali ${a.count}, sessioni ${b.count}, consensi ${c.count}`);
    } else {
      throw new Error("Uso: seed | cleanup");
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
