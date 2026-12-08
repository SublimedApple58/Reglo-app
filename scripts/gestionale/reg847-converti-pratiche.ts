/**
 * REG-847 — conversione delle pratiche (`AutoscuolaCase`) di UNA autoscuola,
 * da fare quando le si accende il modulo «Gestionale» (REG-961).
 *
 * A modulo spento la pratica resta com'era (righe «iscritto» scollegate dal
 * percorso): questa conversione le collega ai percorsi, porta gli stati a quelli
 * nuovi e crea la pratica ai percorsi che non l'hanno. Rieseguibile.
 *
 * Uso (prova a secco, niente scritto):
 *   DOTENV_CONFIG_PATH=.env.dev NODE_OPTIONS=--require=dotenv/config \
 *     npx tsx scripts/gestionale/reg847-converti-pratiche.ts --company <companyId>
 * Per scrivere davvero aggiungi `--apply`. Rifiuta se il modulo e' spento.
 */
import { PrismaClient } from "@prisma/client";

import { convertCompanyCases } from "../../lib/autoscuole/case-conversion";

const prisma = new PrismaClient();
const flag = (name: string) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : undefined;
};

class DryRun extends Error {}

async function main() {
  const companyId = flag("--company");
  const apply = process.argv.includes("--apply");
  if (!companyId) throw new Error("Manca --company <companyId>.");

  const service = await prisma.companyService.findFirst({
    where: { companyId, serviceKey: "AUTOSCUOLE" },
    select: { limits: true, company: { select: { name: true } } },
  });
  if (!service) throw new Error("Autoscuola non trovata.");
  const limits = (service.limits ?? {}) as Record<string, unknown>;
  if (limits.gestionaleEnabled !== true) {
    throw new Error(`Modulo «Gestionale» spento per ${service.company.name}: niente da fare.`);
  }

  let result: Awaited<ReturnType<typeof convertCompanyCases>> | null = null;
  try {
    await prisma.$transaction(async (tx) => {
      result = await convertCompanyCases(tx, companyId);
      if (!apply) throw new DryRun();
    });
  } catch (error) {
    if (!(error instanceof DryRun)) throw error;
  }
  console.log(
    `${service.company.name}: ${apply ? "SCRITTO" : "prova a secco (niente scritto)"}`,
    result,
  );
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
