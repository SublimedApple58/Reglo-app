/**
 * REG-882 piano 018 fase 6 — una lista di LETTURE sul Portale vero, una dopo l'altra, con la stessa
 * `eseguiLista` provata sul finto (`lib/portale/coda/lista.ts`): un'escalation salta la lettura, un 403,
 * una sessione persa o un errore di accesso fermano tutto. Le esegue il worker acceso (`vero-locale.cjs`):
 * questo script mette in coda e guarda gli stati sul DB dev, non apre nessun browser.
 *
 *   DOTENV_CONFIG_PATH=.env.dev NODE_OPTIONS=--conditions=react-server npx tsx -r dotenv/config \
 *     scripts/gestionale/reg882-lista.ts '<json: [{"tipo":…,"parametri":{…}}, …]>'
 *
 * Esce con 0 a fine lista, con 3 se la lista si è fermata. Spegnere il worker e rimettere il blocco
 * `niente-login` spetta a chi lo lancia (sempre, anche a fine lista).
 */
import { execFileSync } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";

import { PrismaClient } from "@prisma/client";

import { createEsecutore } from "@/lib/portale/coda/esecutore";
import { eseguiLista, type VoceLista } from "@/lib/portale/coda/lista";
import { prismaCodaRepo } from "@/lib/portale/coda/repo";

const prisma = new PrismaClient();
const PILOTA = "d1c62f9b"; // prefisso dell'autoscuola pilota sul DB dev (unica con credenziali vere)
const ora = () => new Date().toLocaleTimeString("it-IT", { timeZone: "Europe/Rome", hour12: false });
const sh = (cmd: string, args: string[]) => {
  try {
    return execFileSync(cmd, args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  } catch {
    return "";
  }
};

async function controlli(): Promise<string | null> {
  if (!sh("pgrep", ["-f", "node.*vero-locale.cjs"]).trim()) return "worker spento";
  const liberiMb = Number(sh("df", ["-m", "/System/Volumes/Data"]).trim().split("\n").pop()?.split(/\s+/)[3] ?? "0");
  if (liberiMb < 1536) return `disco sotto 1,5 GB (${liberiMb} MB)`;
  const batt = Number(/(\d+)%/.exec(sh("pmset", ["-g", "batt"]))?.[1] ?? "100");
  if (batt < 15) return `batteria ${batt}%`;
  return null;
}

async function main() {
  if (!(process.env.DATABASE_URL ?? "").includes("ep-royal-dew-a2n9xoz9")) throw new Error("Non è il DB dev: fermo.");
  const voci = JSON.parse(process.argv[2] ?? "[]") as VoceLista[];
  if (!voci.length) throw new Error("lista vuota");
  const cred = await prisma.portaleCredential.findMany({ select: { companyId: true } });
  const companyId = cred.find((c) => c.companyId.startsWith(PILOTA))?.companyId;
  if (!companyId) throw new Error("Autoscuola pilota senza credenziali.");
  const repo = prismaCodaRepo(prisma as never);
  // Le righe del log del worker scritte da quando parte la lista (per `saltaSeNelLog`).
  // Il log del worker di oggi (`REG882_LOG`, es. coda-vero-3112.log); senza, quello del 30/12.
  const fileLog = process.env.REG882_LOG ?? path.join(os.homedir(), ".reglo-portale", "coda-vero-3012.log");
  const inizio = fs.existsSync(fileLog) ? fs.statSync(fileLog).size : 0;
  const righeDelLog = async () => {
    if (!fs.existsSync(fileLog)) return [];
    const buf = fs.readFileSync(fileLog);
    return buf.subarray(inizio).toString("utf8").split("\n");
  };
  const esecutore = createEsecutore({
    repo,
    esegui: async () => {
      throw new Error("questo script mette solo in coda");
    },
  } as never);
  const r = await eseguiLista(voci, {
    accoda: async (v) => (await esecutore.accoda({ companyId, natura: "lettura", tipo: v.tipo, parametri: v.parametri })).op,
    leggi: (id) => repo.trova(id),
    attendi: () => new Promise((ok) => setTimeout(ok, 10_000)),
    controlli,
    righeDelLog,
    // Tempo massimo di un tentativo del worker vero (`PORTALE_CODA_TENTATIVO_MIN`, 25) + 5 minuti, a passi di 10 s.
    // [VERO 31/12 14:34] con 15 minuti fissi la lista ha spento il worker durante il secondo «Dettaglio» degli
    // iscritti (login + 60 s fra le ricerche = ~16 minuti per due sedute).
    maxAttese: ((Number(process.env.PORTALE_CODA_TENTATIVO_MIN) || 25) + 5) * 6,
    log: (l) => console.log(`${ora()} ${l}`),
  });
  for (const x of r.risultati) console.log(`${ora()} riepilogo: ${x.tipo} ${x.opId?.slice(-8) ?? "-"} ${x.esito} (${x.perche})`);
  if (r.fermata) process.exitCode = 3;
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
