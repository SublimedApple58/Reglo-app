/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
/**
 * REG-882: accende il modulo Gestionale su un'autoscuola SOLO sul DB dev,
 * con gli stessi passi di `updateCompanyService` del backoffice (limits +
 * gestionaleSince + conversione pratiche in una transazione, poi cache).
 * Si rifiuta se DATABASE_URL non è il DB dev.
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

async function main() {
  const companyId = process.argv[2];
  if (!companyId) throw new Error("Serve il companyId.");
  if (!(process.env.DATABASE_URL ?? "").includes(DEV_HOST)) throw new Error("Non è il DB dev: fermo.");
  const { prisma } = require("../../db/prisma");
  const { applyGestionaleSwitchOn, withGestionaleSince } = require("../../lib/autoscuole/gestionale-switch-on");
  const { invalidateAutoscuoleCache, AUTOSCUOLE_CACHE_SEGMENTS } = require("../../lib/autoscuole/cache");
  try {
    const out = await prisma.$transaction(
      async (tx: any) => {
        const existing = await tx.companyService.findFirst({ where: { companyId, serviceKey: "AUTOSCUOLE" } });
        if (!existing) throw new Error("Servizio AUTOSCUOLE assente.");
        const previous = (existing.limits ?? {}) as Record<string, unknown>;
        const limits = withGestionaleSince(previous, { ...previous, gestionaleEnabled: true }, true);
        await tx.companyService.update({ where: { id: existing.id }, data: { limits } });
        return applyGestionaleSwitchOn(tx, companyId);
      },
      { timeout: 60_000, maxWait: 10_000 },
    );
    await invalidateAutoscuoleCache({ companyId, segments: [AUTOSCUOLE_CACHE_SEGMENTS.SETTINGS] });
    console.log("Gestionale acceso.", JSON.stringify(out));
  } finally {
    await prisma.$disconnect();
  }
}
main().catch((e) => {
  console.error(e instanceof Error ? e.message.split("\n")[0] : e);
  process.exit(1);
});
