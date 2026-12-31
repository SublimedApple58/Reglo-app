/**
 * REG-882 piano 021 — letture INVENTATE per provare e catturare le pagine «Sedute d'esame», «Candidati» e
 * «Pagamenti» del gestionale. Solo DB dev («Fascicolo Prova») o staging («Autoscuola Reglo»), mai prod.
 * Nessun dato vero: uffici, numeri e codici sono finti. `ko` aggiunge una lettura dei pagamenti in coda dopo
 * un tentativo non riuscito (nessun worker la prende: dev e staging non ne hanno). Registro in
 * `~/.reglo-portale/letture-prova.json`; `pulisci` cancella esattamente quelle righe.
 *
 *   DOTENV_CONFIG_PATH=.env.dev|.env.staging npx tsx -r dotenv/config scripts/gestionale/reg882-letture-prova.ts semina|ko|pulisci
 *
 * Piano 023: `pratica prenotato|da-prenotare` (solo dev) aggiunge una lettura `pratica` INVENTATA sulla pratica
 * di Giulia Ferri (allieva di prova di «Fascicolo Prova»): prenotazione dell'esame e guide sul Portale. La pratica
 * non si tocca. Finisce nello stesso registro e `pulisci` la toglie. Fase 4: `pratica da-prenotare Davide Gallo` fa lo
 * stesso sulla pratica di un altro allievo di prova di «Fascicolo Prova».
 *
 * Piano 023 fase 3: `iscritti` (solo dev) aggiunge una lettura `iscritti-sedute` INVENTATA: una seduta di guida fra
 * 14 giorni con Giulia Ferri, Davide Gallo e Sara Bianchi prenotati (per Marca Operativa). Davide e Sara non hanno
 * una Marca: lo script ne scrive una FINTA sulla loro pratica e la registra; `pulisci` rimette il valore di prima.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const url = process.env.DATABASE_URL ?? "";
const AMBIENTI = [
  { host: "ep-rapid-firefly-asyv2n5f", company: "655e408a-72f4-4595-839b-9b92b1170d9e", nome: "Autoscuola Reglo" }, // staging
  { host: "", company: "9807cf8a-9c80-431a-89e6-b2ad9746d905", nome: "Fascicolo Prova" }, // dev
];
const REG = path.join(os.homedir(), ".reglo-portale", "letture-prova.json");
const MIN = 60_000;
const DAY = 86_400_000;

async function ambiente() {
  if (process.env.APP_ENV === "production" || /prod/i.test(process.env.DOTENV_CONFIG_PATH ?? "")) throw new Error("mai prod");
  const a = url.includes(AMBIENTI[0].host) ? AMBIENTI[0] : process.env.DOTENV_CONFIG_PATH === ".env.dev" ? AMBIENTI[1] : null;
  if (!a) throw new Error("ambiente non riconosciuto: fermo");
  const c = await prisma.company.findUnique({ where: { id: a.company }, select: { name: true } });
  if (c?.name !== a.nome) throw new Error(`Non è «${a.nome}»: fermo.`);
  return a;
}

const g2 = (t: number) => {
  const d = new Date(t);
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
};

async function semina() {
  const a = await ambiente();
  if (fs.existsSync(REG)) throw new Error("Registro già presente: prima `pulisci`.");
  const now = Date.now();
  const oggi = new Date(new Date().setHours(0, 0, 0, 0)).getTime();
  const lettoAt = (h: number, m: number) => new Date(oggi + h * 3_600_000 + m * MIN);
  const seduta = (giorni: number, esame: string, poss: number, pren: number, aula: string, i: number) => ({
    indice: i, data: g2(oggi + giorni * DAY), limitePrenotazione: g2(oggi + (giorni - 4) * DAY), esame, fascia: i % 2 ? "P" : "M", ufficio: "TO",
    localita: "TO01", aula, turni: "2", esaminatori: "2", candidatiPossibili: String(poss), candidatiPrenotati: String(pren), descrizioneLocalita: "MOTORIZZAZIONE DI TORINO", stato: "APPROVATA",
  });
  const sedute = [seduta(5, "GUIDA", 12, 7, "", 0), seduta(8, "GUIDA", 12, 9, "", 1), seduta(8, "QUIZ", 20, 18, "2", 2), seduta(12, "QUIZ", 20, 20, "2", 3), seduta(14, "GUIDA", 12, 8, "", 4), seduta(19, "QUIZ", 20, 18, "1", 5), seduta(26, "GUIDA", 12, 6, "", 6)];
  const gr = (indice: number, tipoEsame: string, abilitazione: string, candidati: number, finestra?: string) => ({ indice, ufficio: "UMC di Torino", tipoEsame, abilitazione, candidati, stato: "DA PRENOTARE", finestra });
  const fin = `${g2(oggi)}–${g2(oggi + 7 * DAY)}`;
  const ric = (id: number, giorni: number, stato: string, x: Record<string, string> = {}) => ({ idCarrello: String(1188410 - giorni * 300 - (id % 3)), idRichiesta: String(30418877 - giorni * 13000 - id), codiceTariffa: "N067", ambito: "NAZIONALE", urgente: "NO", cumulativa: "NO", stato, dataCreazione: g2(oggi - giorni * DAY), ...x });
  const pagamenti = [ric(0, 0, "PAGATA"), ric(6, 0, "PAGATA", { codiceTariffa: "N019", urgente: "SI" }), ric(12, 0, "BRUCIATA"), ric(17, 0, "BRUCIATA", { codiceTariffa: "N019" }), ric(1, 2, "PAGATA"), ric(5, 2, "PAGATA"), ric(13, 2, "BRUCIATA"), ric(16, 2, "BRUCIATA"), ric(20, 2, "BRUCIATA", { codiceTariffa: "N004" }), ric(2, 3, "PAGATA", { codiceTariffa: "N004", cumulativa: "SI" }), ...Array.from({ length: 13 }, (_, k) => ric(30 + k, 3 + (k % 4), "BRUCIATA"))];
  const righe = [
    { tipo: "sedute", chiave: "prova-021:sedute:GUIDA", parametri: { tipoEsame: "GUIDA" }, valore: sedute.filter((s) => s.esame === "GUIDA"), lettoAt: lettoAt(9, 12) },
    { tipo: "sedute", chiave: "prova-021:sedute:QUIZ", parametri: { tipoEsame: "QUIZ" }, valore: sedute.filter((s) => s.esame === "QUIZ"), lettoAt: lettoAt(9, 11) },
    { tipo: "situazione-candidati", chiave: "prova-021:situazione:DA", parametri: { statoCandidati: "DA PRENOTARE" }, valore: [gr(0, "TEORIA", "B", 9), gr(1, "TEORIA", "A2", 2), gr(2, "TEORIA", "AM", 1), gr(3, "GUIDA", "B", 6), gr(4, "GUIDA", "A", 1)], lettoAt: lettoAt(9, 14) },
    { tipo: "situazione-candidati", chiave: "prova-021:situazione:PG", parametri: { statoCandidati: "PRENOTATI", tipoEsame: "GUIDA" }, valore: [gr(0, "GUIDA", "B", 4, fin)], lettoAt: lettoAt(9, 15) },
    { tipo: "situazione-candidati", chiave: "prova-021:situazione:PQ", parametri: { statoCandidati: "PRENOTATI", tipoEsame: "QUIZ" }, valore: [gr(0, "QUIZ", "B", 3, fin)], lettoAt: lettoAt(9, 16) },
    { tipo: "pagamenti", chiave: "prova-021:pagamenti", parametri: {}, valore: { richieste: pagamenti, finestre: 1, pagineNonLette: 0 }, lettoAt: lettoAt(9, 18) },
  ];
  const reg: { letture: string[]; operazioni: string[] } = { letture: [], operazioni: [] };
  for (const r of righe) {
    const x = await prisma.portaleLettura.create({ data: { companyId: a.company, ...r } });
    reg.letture.push(x.id);
  }
  // Le operazioni «fatte» delle letture, come le scrive la coda (per lo stato «Letti dal Portale…»).
  for (const r of righe) {
    const o = await prisma.portaleOperazione.create({ data: { companyId: a.company, natura: "lettura", tipo: r.tipo, chiave: `${r.chiave}:op`, parametri: r.parametri, stato: "fatta", tentativi: 1, ultimoEsito: null, primoTentativoAt: r.lettoAt, ultimoTentativoAt: r.lettoAt, createdAt: new Date(r.lettoAt.getTime() - MIN), updatedAt: r.lettoAt } });
    reg.operazioni.push(o.id);
  }
  fs.mkdirSync(path.dirname(REG), { recursive: true });
  fs.writeFileSync(REG, JSON.stringify(reg, null, 2));
  console.log(`semina fatta su ${a.nome}: ${reg.letture.length} letture, ${reg.operazioni.length} operazioni (now ${new Date(now).toISOString().slice(11, 16)})`);
}

async function ko() {
  const a = await ambiente();
  const reg = JSON.parse(fs.readFileSync(REG, "utf8")) as { letture: string[]; operazioni: string[] };
  const now = Date.now();
  const o = await prisma.portaleOperazione.create({ data: { companyId: a.company, natura: "lettura", tipo: "pagamenti", chiave: "prova-021:pagamenti:ko", parametri: {}, stato: "in-coda", tentativi: 1, ultimoEsito: "portale-non-disponibile", ultimaFamiglia: "A", primoTentativoAt: new Date(now - 7 * MIN), ultimoTentativoAt: new Date(now - 7 * MIN), prossimoTentativo: new Date(now + 20 * MIN) } });
  reg.operazioni.push(o.id);
  fs.writeFileSync(REG, JSON.stringify(reg, null, 2));
  console.log("ko: lettura dei pagamenti in coda dopo un tentativo non riuscito");
}

async function pulisci() {
  const a = await ambiente();
  if (!fs.existsSync(REG)) return console.log("niente da pulire");
  const r = JSON.parse(fs.readFileSync(REG, "utf8")) as { letture: string[]; operazioni: string[]; marche?: { caseId: string; prima: string | null }[] };
  for (const m of r.marche ?? []) await prisma.autoscuolaCase.updateMany({ where: { id: m.caseId, companyId: a.company }, data: { marcaOperativa: m.prima } });
  if (r.marche?.length) console.log("marche rimesse", r.marche.length);
  console.log("letture", (await prisma.portaleLettura.deleteMany({ where: { id: { in: r.letture }, companyId: a.company } })).count);
  console.log("operazioni", (await prisma.portaleOperazione.deleteMany({ where: { id: { in: r.operazioni }, companyId: a.company } })).count);
  fs.rmSync(REG, { force: true });
}

const ALLIEVA_DEV = "a2f76521-3b77-48dd-b174-1aa3341a5d97";
async function pratica(variante: string, chi?: string[]) {
  const a = await ambiente();
  if (a.nome !== "Fascicolo Prova") throw new Error("solo dev");
  if (variante !== "prenotato" && variante !== "da-prenotare") throw new Error("prenotato | da-prenotare");
  // fase 4: un altro allievo di prova per nome (`pratica da-prenotare Davide Gallo`)
  const altro = chi?.length === 2 ? await prisma.user.findFirst({ where: { firstName: chi[0], lastName: chi[1], companyMembers: { some: { companyId: a.company } } }, select: { id: true } }) : null;
  if (chi?.length === 2 && !altro) throw new Error("allievo di prova non trovato");
  const c = await prisma.autoscuolaCase.findFirst({ where: { companyId: a.company, studentId: altro?.id ?? ALLIEVA_DEV }, orderBy: { createdAt: "desc" }, select: { id: true } });
  if (!c) throw new Error("pratica non trovata");
  const reg = fs.existsSync(REG) ? (JSON.parse(fs.readFileSync(REG, "utf8")) as { letture: string[]; operazioni: string[] }) : { letture: [], operazioni: [] };
  const lettoAt = new Date(Date.now() - 20 * MIN);
  const valore = {
    trovata: true,
    statoRichiesta: "ATTIVO",
    foglioRosa: { codice: null, emissione: null, scadenza: null },
    prenotazione: variante === "prenotato" ? { stato: "APPROVATA", prenotabile: false } : { stato: null, prenotabile: true },
    esercitazioni: variante === "prenotato" ? 6 : 4,
  };
  const x = await prisma.portaleLettura.create({ data: { companyId: a.company, tipo: "pratica", chiave: `prova-023:pratica:${variante}:${c.id.slice(0, 8)}`, parametri: { caseId: c.id }, valore, lettoAt } });
  reg.letture.push(x.id);
  fs.mkdirSync(path.dirname(REG), { recursive: true });
  fs.writeFileSync(REG, JSON.stringify(reg, null, 2));
  console.log(`pratica ${variante}: una lettura inventata`);
}

async function iscritti() {
  const a = await ambiente();
  if (a.nome !== "Fascicolo Prova") throw new Error("solo dev");
  const reg = fs.existsSync(REG) ? (JSON.parse(fs.readFileSync(REG, "utf8")) as { letture: string[]; operazioni: string[]; marche?: { caseId: string; prima: string | null }[] }) : { letture: [], operazioni: [] };
  reg.marche ??= [];
  const nomi = [["Giulia", "Ferri"], ["Davide", "Gallo"], ["Sara", "Bianchi"]];
  const marche: string[] = [];
  for (const [i, [firstName, lastName]] of nomi.entries()) {
    const u = await prisma.user.findFirst({ where: { firstName, lastName, companyMembers: { some: { companyId: a.company } } }, select: { id: true } });
    if (!u) throw new Error(`allievo di prova ${i + 1} non trovato`);
    const c = await prisma.autoscuolaCase.findFirst({ where: { companyId: a.company, studentId: u.id }, orderBy: { createdAt: "desc" }, select: { id: true, marcaOperativa: true } });
    if (!c) throw new Error(`pratica di prova ${i + 1} non trovata`);
    if (c.marcaOperativa) marche.push(c.marcaOperativa);
    else {
      const finta = `99PR${String(900001 + i)}`;
      await prisma.autoscuolaCase.update({ where: { id: c.id }, data: { marcaOperativa: finta } });
      reg.marche.push({ caseId: c.id, prima: null });
      marche.push(finta);
    }
  }
  const oggi = new Date(new Date().setHours(0, 0, 0, 0)).getTime();
  const valore = {
    sedute: [{ data: g2(oggi + 14 * DAY), limitePrenotazione: g2(oggi + 10 * DAY), esame: "GUIDA", fascia: "M", ufficio: "TO", localita: "TO01", descrizioneLocalita: "MOTORIZZAZIONE DI TORINO", nostri: marche.map((m, i) => ({ marcaOperativa: m, turno: String(1 + (i % 2)) })) }],
    aperte: 1,
    fuori: 0,
  };
  const x = await prisma.portaleLettura.create({ data: { companyId: a.company, tipo: "iscritti-sedute", chiave: "prova-023:iscritti:GUIDA", parametri: { tipoEsame: "GUIDA" }, valore, lettoAt: new Date(Date.now() - 30 * MIN) } });
  reg.letture.push(x.id);
  fs.mkdirSync(path.dirname(REG), { recursive: true });
  fs.writeFileSync(REG, JSON.stringify(reg, null, 2));
  console.log(`iscritti: una seduta inventata con ${marche.length} allievi, ${reg.marche.length} marche finte scritte`);
}

const cmd = process.argv[2];
(cmd === "iscritti" ? iscritti() : cmd === "pratica" ? pratica(process.argv[3] ?? "", process.argv.slice(4)) : cmd === "semina" ? semina() : cmd === "ko" ? ko() : cmd === "pulisci" ? pulisci() : Promise.reject(new Error("semina | ko | pulisci")))
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
