/* eslint-disable @typescript-eslint/no-require-imports */
/**
 * REG-882: salva su DEV la lettura del Portale fatta nei giri di esplorazione
 * del 21/12 (nessun accesso al Portale qui). Solo dati letti davvero:
 * uffici della provincia di Torino e avvisi della Motorizzazione (nessuno);
 * avvisi di C.P.A. e U.S.T.I.F. non letti = null. Pratiche ed esami chiedono il PIN.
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

const DEV_HOST = "ep-royal-dew-a2n9xoz9";
const COMPANY = "d1c62f9b-7120-4dc9-b599-852261194653"; // Reglo srl (dev)
const UMC_READ_AT = "2026-12-21T18:46:22.979Z"; // giro 4: /gmsag/avvisiaa «Non ci sono avvisi.»

async function main() {
  if (!(process.env.DATABASE_URL ?? "").includes(DEV_HOST)) throw new Error("Non è il DB dev: fermo.");
  const { prisma } = require("../../db/prisma");
  const { officeDisplayName } = require("../../lib/portale/snapshot");
  try {
    const snapshot = {
      version: 1,
      province: "Torino",
      pinRequired: true,
      sections: [],
      offices: [
        { portaleId: "109", name: officeDisplayName("UFF. MOT. CIV. DI TORINO"), notices: { count: 0, titles: [], readAt: UMC_READ_AT } },
        { portaleId: "110", name: officeDisplayName("C.P.A. DI TORINO"), notices: null },
        { portaleId: "111", name: officeDisplayName("U.S.T.I.F. DI TORINO"), notices: null },
      ],
    };
    const r = await prisma.portaleCredential.updateMany({
      where: { companyId: COMPANY },
      data: { snapshot, snapshotAt: new Date(UMC_READ_AT) },
    });
    console.log("Lettura salvata:", r.count);
  } finally {
    await prisma.$disconnect();
  }
}
main().catch((e) => {
  console.error(e instanceof Error ? e.message.split("\n")[0] : e);
  process.exit(1);
});
