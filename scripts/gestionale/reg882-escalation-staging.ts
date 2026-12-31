/**
 * REG-882 piano 020 fase 6 — dati di PROVA per le catture del riquadro «Da guardare» del backoffice, SOLO sul
 * DB staging e solo sull'autoscuola «Reglo E2E». Due escalation inventate (testo già nella forma mascherata,
 * nessun dato vero) e un accesso temporaneo al backoffice (persona di prova + sessione di 2 ore, token in un
 * file 600 fuori dalla repo). Registro `~/.reglo-portale/escalation-staging.json`; `pulisci` cancella
 * esattamente quelle righe e niente altro.
 *
 *   DOTENV_CONFIG_PATH=.env.staging npx tsx -r dotenv/config scripts/gestionale/reg882-escalation-staging.ts semina|pulisci
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { PrismaClient } from "@prisma/client";

import { generateBackofficeToken, hashBackofficeToken } from "@/lib/backoffice/admin-credentials";

const prisma = new PrismaClient();
const STAGING = "ep-rapid-firefly-asyv2n5f";
const COMPANY = "2a8fb04d-aeab-4c5c-98b4-5d831eba9c56"; // Reglo E2E (staging)
const REG = path.join(os.homedir(), ".reglo-portale", "escalation-staging.json");
const TOKEN = "/tmp/hiro-anteprime/reg882/.bo-token";
const MIN = 60_000;

async function semina() {
  if (!(process.env.DATABASE_URL ?? "").includes(STAGING)) throw new Error("Non è il DB staging: fermo.");
  if (fs.existsSync(REG)) throw new Error("Registro già presente: prima `pulisci`.");
  const c = await prisma.company.findUnique({ where: { id: COMPANY }, select: { name: true } });
  if (c?.name !== "Reglo E2E") throw new Error("Non è «Reglo E2E»: fermo.");
  const now = Date.now();
  const e1 = await prisma.portaleEscalation.create({
    data: {
      companyId: COMPANY,
      tipo: "pagamenti",
      esito: "escalation",
      flusso: "pagamenti",
      motivo: "1 ricerca 1: né la tabella dei pagamenti né una risposta «nessun risultato» nota",
      percorso: "/pagopa/mieiPagamenti.action",
      titolo: "I miei pagamenti",
      testo: "I miei pagamenti\nBenvenuto [NOME]\nData creazione (da) [DATA]   Data creazione (a) [DATA]\nRicerca",
      passi: ["1 pagamenti: «I miei pagamenti» → /pagopa/mieiPagamenti.action", "1 pagamenti: finestra 1 di 1, ricerca", "1 pagamenti: nessuna tabella, nessuna frase nota"],
      createdAt: new Date(now - 18 * MIN),
    },
  });
  const e2 = await prisma.portaleEscalation.create({
    data: {
      companyId: COMPANY,
      tipo: "candidato-gruppo",
      esito: "escalation",
      flusso: "candidato",
      motivo: "4 esercitazioni: Esercitazioni di Guida: risultati con colonne mai ricognite (Cognome, Data Guida, Esito)",
      percorso: "/RichiestaPatenti/esercitazioniGuida/Read_initAction.action",
      titolo: "Esercitazioni di Guida",
      testo: "Esercitazioni di Guida\nCognome [NOME]   Marca Operativa [CODICE]\nRicerca\nCognome | Data Guida | Esito\nxxxxxx | 99/99/9999 | xxxxxxxx",
      passi: ["2: nostro candidato trovato nel gruppo 1 (3 nel gruppo)", "2: prenotazione stato APPROVATA", "4 esercitazioni: «Esercitazioni di Guida»", "4 ricerca: «Ricerca»"],
      createdAt: new Date(now - 6 * MIN),
    },
  });
  const admin = await prisma.backofficeAdmin.create({ data: { email: "catture.escalation@reglo.test", name: "Catture escalation" } });
  const token = generateBackofficeToken();
  await prisma.backofficeSession.create({ data: { adminId: admin.id, tokenHash: hashBackofficeToken(token), expiresAt: new Date(now + 120 * MIN) } });
  fs.mkdirSync(path.dirname(REG), { recursive: true });
  fs.writeFileSync(REG, JSON.stringify({ escalation: [e1.id, e2.id], admin: admin.id }, null, 2));
  fs.mkdirSync(path.dirname(TOKEN), { recursive: true });
  fs.writeFileSync(TOKEN, token, { mode: 0o600 });
  console.log("semina fatta: 2 escalation, 1 accesso temporaneo");
}

async function pulisci() {
  if (!(process.env.DATABASE_URL ?? "").includes(STAGING)) throw new Error("Non è il DB staging: fermo.");
  if (!fs.existsSync(REG)) return console.log("niente da pulire");
  const r = JSON.parse(fs.readFileSync(REG, "utf8")) as { escalation: string[]; admin: string };
  console.log("escalation", (await prisma.portaleEscalation.deleteMany({ where: { id: { in: r.escalation }, companyId: COMPANY } })).count);
  console.log("sessioni", (await prisma.backofficeSession.deleteMany({ where: { adminId: r.admin } })).count);
  console.log("admin", (await prisma.backofficeAdmin.deleteMany({ where: { id: r.admin } })).count);
  fs.rmSync(REG, { force: true });
  fs.rmSync(TOKEN, { force: true });
}

const cmd = process.argv[2];
(cmd === "semina" ? semina() : cmd === "pulisci" ? pulisci() : Promise.reject(new Error("semina | pulisci")))
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
