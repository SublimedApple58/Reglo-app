/**
 * REG-882 piano 018 fase 6 — mette in coda LETTURE sul Portale vero per l'autoscuola pilota (DB dev),
 * con la stessa `accoda` che usa Reglo. Le esegue il worker (`scripts/portale-worker/vero-locale.ts`)
 * ai suoi giri: questo script non apre nessun browser. Solo letture: le scritture non passano di qui.
 *
 *   DOTENV_CONFIG_PATH=.env.dev NODE_OPTIONS=--conditions=react-server npx tsx -r dotenv/config scripts/gestionale/reg882-coda-accoda.ts <tipo> [json parametri]
 *   … stato        (le operazioni della coda, senza dati di persone)
 */
import { PrismaClient } from "@prisma/client";

import { createEsecutore } from "@/lib/portale/coda/esecutore";
import { tipiLettura } from "@/lib/portale/coda/letture";
import { prismaCodaRepo } from "@/lib/portale/coda/repo";

const prisma = new PrismaClient();
const PILOTA = "d1c62f9b"; // prefisso dell'autoscuola pilota sul DB dev (unica con credenziali vere)

async function main() {
  if (!(process.env.DATABASE_URL ?? "").includes("ep-royal-dew-a2n9xoz9")) throw new Error("Non è il DB dev: fermo.");
  const cred = await prisma.portaleCredential.findMany({ select: { companyId: true } });
  const companyId = cred.find((c) => c.companyId.startsWith(PILOTA))?.companyId;
  if (!companyId) throw new Error("Autoscuola pilota senza credenziali.");
  const [tipo, json] = process.argv.slice(2);
  if (tipo === "stato") {
    const ops = await prisma.portaleOperazione.findMany({ where: { companyId }, orderBy: { createdAt: "asc" } });
    for (const o of ops) {
      const r = o as unknown as Record<string, unknown>;
      const ora = (k: string) => (r[k] instanceof Date ? (r[k] as Date).toISOString().slice(11, 16) : "-");
      console.log(o.id.slice(-8), o.tipo, o.stato, "tentativi", r.tentativi, "esito", r.ultimoCodice ?? r.ultimoEsito ?? r.esito ?? "-", "prossimo", ora("prossimoTentativo"));
    }
    return;
  }
  if (!tipo || !tipiLettura().includes(tipo)) throw new Error(`tipo: ${tipiLettura().join(" | ")} | stato`);
  const esecutore = createEsecutore({
    repo: prismaCodaRepo(prisma as never),
    esegui: async () => {
      throw new Error("questo script mette solo in coda");
    },
  } as never);
  const { op, fusa } = await esecutore.accoda({ companyId, natura: "lettura", tipo, parametri: json ? JSON.parse(json) : null });
  console.log(fusa ? "già in coda:" : "in coda:", op.id.slice(-8), op.tipo, op.stato);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
