/**
 * REG-882 piano 018 fase 5 — dati di PROVA per le catture della coda del Portale, SOLO sul DB dev e solo
 * sull'autoscuola di prova «Fascicolo Prova» (allievi inventati). Nessun worker li prende (la coda sul
 * dev è spenta). Ogni riga creata finisce nel registro `~/.reglo-portale/coda-dati.json`; `pulisci`
 * cancella esattamente quelle e niente altro.
 *
 *   DOTENV_CONFIG_PATH=.env.dev npx tsx -r dotenv/config scripts/gestionale/reg882-coda-dati.ts semina
 *   … variante pausa | sistemare | normale
 *   … pulisci
 *
 * La credenziale del Portale creata qui è finta (utente «UTENTE.PROVA», cifrato illeggibile): serve solo a
 * far vedere la scheda Portale «collegata». Il token del backoffice va in un file 600 fuori dalla repo.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { PrismaClient } from "@prisma/client";

import { generateBackofficeToken, hashBackofficeToken } from "@/lib/backoffice/admin-credentials";
import { chiaveOperazione } from "@/lib/portale/coda/chiave";
import { PORTALE_CONSENT_VERSION } from "@/lib/portale/consent-text";

const prisma = new PrismaClient();
const COMPANY = "9807cf8a-9c80-431a-89e6-b2ad9746d905"; // Fascicolo Prova (dev)
const NADIA = "f3ef6316-24a9-46f1-8386-4db1c27d7a3b";
const LUCA = "69eafdef-68d6-493f-8230-532cd7ad127a";
const DIR = path.join(os.homedir(), ".reglo-portale");
const REG = path.join(DIR, "coda-dati.json");
const TOKEN = "/tmp/hiro-anteprime/coda-portale/.bo-token";
const MIN = 60_000;

type Registro = { creati: Record<string, string[]>; aggiornati?: string[] };
const leggi = (): Registro => (fs.existsSync(REG) ? JSON.parse(fs.readFileSync(REG, "utf8")) : { creati: {} });
const salva = (r: Registro) => {
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(REG, JSON.stringify(r, null, 2));
};

async function semina() {
  if (process.env.APP_ENV === "production") throw new Error("solo dev");
  if (fs.existsSync(REG)) throw new Error("Registro già presente: prima `pulisci`.");
  const company = await prisma.company.findUnique({ where: { id: COMPANY }, select: { name: true } });
  if (company?.name !== "Fascicolo Prova") throw new Error("Non è «Fascicolo Prova»: fermo.");
  const reg: Registro = { creati: {} };
  const add = (t: string, id: string) => ((reg.creati[t] ??= []).push(id), salva(reg));

  const owner = await prisma.user.findFirst({ where: { email: "titolare.fascicolo@reglo.test" }, select: { id: true } });
  if (!owner) throw new Error("titolare di prova assente");
  const now = Date.now();

  if (!(await prisma.portaleCredential.findUnique({ where: { companyId: COMPANY } }))) {
    const c = await prisma.portaleCredential.create({
      data: { companyId: COMPANY, username: "UTENTE.PROVA", secretCiphertext: crypto.randomBytes(24).toString("base64"), secretIv: crypto.randomBytes(12).toString("base64"), secretTag: crypto.randomBytes(16).toString("base64"), hasPin: true, lastCheckAt: new Date(now - 40 * MIN), lastCheckOk: true },
    });
    add("portaleCredential", c.id);
  }
  if (!(await prisma.portaleConsent.findFirst({ where: { companyId: COMPANY, revokedAt: null, textVersion: PORTALE_CONSENT_VERSION } }))) {
    const c = await prisma.portaleConsent.create({ data: { companyId: COMPANY, userId: owner.id, textVersion: PORTALE_CONSENT_VERSION } });
    add("portaleConsent", c.id);
  }

  const caso = await prisma.autoscuolaCase.findFirst({ where: { companyId: COMPANY, studentId: NADIA }, select: { id: true } });
  const sub = await prisma.portaleSubmission.create({
    data: { companyId: COMPANY, studentId: NADIA, caseId: caso?.id ?? null, kind: "exam_request", mode: "finto", status: "pending", dataHash: "prova-coda", confirmedById: owner.id, steps: [], startedAt: new Date(now - 50 * MIN) },
  });
  add("portaleSubmission", sub.id);

  const op = async (o: { natura: "lettura" | "scrittura"; tipo: string; stato: string; studentId?: string; submissionId?: string; parametri?: Record<string, unknown>; tentativi: number; prossimo?: number; famiglia?: string | null; creata: number }) => {
    const r = await prisma.portaleOperazione.create({
      data: {
        companyId: COMPANY,
        natura: o.natura,
        tipo: o.tipo,
        stato: o.stato,
        chiave: chiaveOperazione({ natura: o.natura, tipo: o.tipo, parametri: o.parametri ?? null, studentId: o.studentId, dataHash: o.natura === "scrittura" ? `prova-${o.tipo}` : null }),
        parametri: (o.parametri ?? undefined) as never,
        dataHash: o.natura === "scrittura" ? `prova-${o.tipo}` : null,
        studentId: o.studentId ?? null,
        submissionId: o.submissionId ?? null,
        requestedById: owner.id,
        tentativi: o.tentativi,
        prossimoTentativo: o.prossimo ? new Date(now + o.prossimo) : null,
        primoTentativoAt: o.tentativi ? new Date(now - o.creata + MIN) : null,
        ultimoTentativoAt: o.tentativi ? new Date(now - 5 * MIN) : null,
        ultimoEsito: o.famiglia ? "portale-non-disponibile" : null,
        ultimaFamiglia: o.famiglia ?? null,
        createdAt: new Date(now - o.creata),
      },
    });
    add("portaleOperazione", r.id);
    return r;
  };
  await op({ natura: "scrittura", tipo: "exam_request", stato: "in-coda", studentId: NADIA, submissionId: sub.id, tentativi: 2, prossimo: 25 * MIN, famiglia: "A", creata: 50 * MIN });
  await op({ natura: "lettura", tipo: "sedute", stato: "in-coda", parametri: { tipoEsame: "GUIDA" }, tentativi: 1, prossimo: 10 * MIN, famiglia: "A", creata: 20 * MIN });
  await op({ natura: "scrittura", tipo: "driving_lessons", stato: "da-verificare", studentId: LUCA, tentativi: 1, prossimo: 30 * MIN, creata: 3 * 60 * MIN });
  await op({ natura: "lettura", tipo: "situazione-candidati", stato: "in-corso", tentativi: 1, creata: 2 * MIN });

  const n1 = await prisma.autoscuolaNotification.create({
    data: { companyId: COMPANY, kind: "portale_operazione", studentId: LUCA, studentName: "Luca", meta: { motivo: "troppo-a-lungo", testo: "Il Portale dell'Automobilista non risponde da tempo: guide obbligatorie di Luca, ancora in attesa. Se è urgente, puoi farla dal Portale o chiamare il Call Center (lun–ven 8–20, sab 8–14).", href: `?tab=students&student=${LUCA}` }, createdAt: new Date(now - 12 * MIN) },
  });
  add("autoscuolaNotification", n1.id);
  const n2 = await prisma.autoscuolaNotification.create({
    data: { companyId: COMPANY, kind: "portale_fatta", studentId: null, studentName: null, meta: { testo: "Fatto sul Portale alle 9:42: sedute d'esame.", href: "?tab=settings&pane=portale" }, createdAt: new Date(now - 48 * MIN), readAt: new Date(now - 30 * MIN) },
  });
  add("autoscuolaNotification", n2.id);

  // Accesso temporaneo al backoffice per le catture (dev): persona di prova + sessione di 3 ore.
  const admin = await prisma.backofficeAdmin.create({ data: { email: "catture.coda@reglo.test", name: "Catture coda" } });
  add("backofficeAdmin", admin.id);
  const token = generateBackofficeToken();
  await prisma.backofficeSession.create({ data: { adminId: admin.id, tokenHash: hashBackofficeToken(token), expiresAt: new Date(now + 3 * 60 * MIN) } });
  fs.mkdirSync(path.dirname(TOKEN), { recursive: true });
  fs.writeFileSync(TOKEN, token, { mode: 0o600 });
  console.log("semina fatta:", Object.fromEntries(Object.entries(reg.creati).map(([k, v]) => [k, v.length])));
}

/** Varianti per le catture: pausa generale, credenziali da sistemare, normale. */
async function variante(v: string) {
  const reg = leggi();
  const ops = reg.creati.portaleOperazione ?? [];
  if (!ops.length) throw new Error("prima `semina`");
  const sedute = ops[1];
  if (v === "pausa") {
    const gia = await prisma.portaleInterruttore.findUnique({ where: { id: "portale" } });
    if (gia && !reg.creati.portaleInterruttore?.length) throw new Error("interruttore già usato da altri sul dev: non lo tocco");
    const data = { stato: "pausa", manuale: false, finoA: new Date(Date.now() + 15 * MIN), daQuando: new Date(), motivo: "tutte le 2 autoscuole attive in errore del Portale", colpite: [COMPANY, "00000000-0000-0000-0000-000000000000"], riaperte: [], pauseDiFila: 1 };
    await prisma.portaleInterruttore.upsert({ where: { id: "portale" }, create: { id: "portale", ...data }, update: data });
    if (!reg.creati.portaleInterruttore?.length) {
      reg.creati.portaleInterruttore = ["portale"];
      salva(reg);
    }
  } else if (v === "sistemare") {
    await prisma.portaleOperazione.update({ where: { id: sedute }, data: { stato: "da-sistemare", ultimaFamiglia: "C", ultimoEsito: "credenziali", prossimoTentativo: null } });
  } else {
    await prisma.portaleOperazione.update({ where: { id: sedute }, data: { stato: "in-coda", ultimaFamiglia: "A", ultimoEsito: "portale-non-disponibile", prossimoTentativo: new Date(Date.now() + 10 * MIN) } });
    if (reg.creati.portaleInterruttore?.length) await prisma.portaleInterruttore.deleteMany({ where: { id: "portale" } });
    delete reg.creati.portaleInterruttore;
    salva(reg);
  }
  console.log("variante", v);
}

async function pulisci() {
  const reg = leggi();
  const c = reg.creati;
  const del = async (n: string, f: () => Promise<{ count: number }>) => console.log(n, (await f()).count);
  if (c.backofficeAdmin?.length) {
    await del("backofficeSession", () => prisma.backofficeSession.deleteMany({ where: { adminId: { in: c.backofficeAdmin } } }));
    await del("backofficeAdmin", () => prisma.backofficeAdmin.deleteMany({ where: { id: { in: c.backofficeAdmin } } }));
  }
  if (c.autoscuolaNotification?.length) await del("autoscuolaNotification", () => prisma.autoscuolaNotification.deleteMany({ where: { id: { in: c.autoscuolaNotification }, companyId: COMPANY } }));
  if (c.portaleOperazione?.length) await del("portaleOperazione", () => prisma.portaleOperazione.deleteMany({ where: { id: { in: c.portaleOperazione }, companyId: COMPANY } }));
  if (c.portaleSubmission?.length) await del("portaleSubmission", () => prisma.portaleSubmission.deleteMany({ where: { id: { in: c.portaleSubmission }, companyId: COMPANY } }));
  if (c.portaleConsent?.length) await del("portaleConsent", () => prisma.portaleConsent.deleteMany({ where: { id: { in: c.portaleConsent }, companyId: COMPANY } }));
  if (c.portaleCredential?.length) await del("portaleCredential", () => prisma.portaleCredential.deleteMany({ where: { id: { in: c.portaleCredential }, companyId: COMPANY } }));
  if (c.portaleInterruttore?.length) await del("portaleInterruttore", () => prisma.portaleInterruttore.deleteMany({ where: { id: "portale" } }));
  fs.rmSync(REG, { force: true });
  fs.rmSync(TOKEN, { force: true });
  console.log("pulito");
}

const [cmd, arg] = process.argv.slice(2);
(cmd === "semina" ? semina() : cmd === "variante" ? variante(arg ?? "normale") : cmd === "pulisci" ? pulisci() : Promise.reject(new Error("semina | variante <pausa|sistemare|normale> | pulisci")))
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
