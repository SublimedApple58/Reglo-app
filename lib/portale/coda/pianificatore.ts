/**
 * REG-882 piano 020 fase 3 — il GIRO PROGRAMMATO delle letture dentro il worker. Per ogni autoscuola attiva
 * (credenziali, consenso, modulo Gestionale) mette in coda le letture di sfondo due volte al giorno, dentro
 * l'orario della coda (09:00–19:30, ora di Roma). Non apre browser: accoda e basta, il ritmo lo tiene
 * l'esecutore (~1 minuto fra due letture, clic distanziati).
 *
 * - Mattino (dalle 09:00): sedute GUIDA e QUIZ dei prossimi 7 giorni, situazione DA PRENOTARE e PRENOTATI
 *   (GUIDA e QUIZ, prossimi 7 giorni), verbali GUIDA e QUIZ degli ultimi 7, pagamenti degli ultimi 7.
 * - Pomeriggio (dalle 14:00): solo ciò che cambia in giornata (sedute e DA PRENOTARE).
 *
 * Le date stanno nei parametri, quindi la chiave di una lettura cambia ogni giorno: la stessa lettura non si
 * chiede due volte nella stessa fascia (anche dopo un riavvio, `giaChiesta` guarda il registro), e due
 * letture uguali in coda si fondono come sempre. Interruttore: `PORTALE_GIRO_LETTURE=on` (spento di default).
 *
 * Piano 022 fase 2 — PRATICHE VICINE: una volta al giorno (dalle 09:00, a ogni passaggio si completa ciò che
 * manca) la lettura `pratica` delle pratiche aperte con Marca Operativa e un esame o la scadenza del foglio rosa
 * entro 14 giorni, la più vicina per prima; al massimo 10 automatiche al giorno per autoscuola (contano quelle
 * già accodate oggi dal giro; le richieste del titolare sono urgenti e restano fuori dal tetto). Una pratica già
 * letta oggi, anche a richiesta, non si rilegge.
 */
import { chiaveOperazione } from "@/lib/portale/coda/chiave";

export type VocePiano = { tipo: string; parametri: Record<string, unknown> };
export type Fascia = { nome: "mattino" | "pomeriggio"; daMinuto: number };

export const FASCE: Fascia[] = [
  { nome: "mattino", daMinuto: 9 * 60 },
  { nome: "pomeriggio", daMinuto: 14 * 60 },
];
/** Fine dell'orario della coda (19:30): dopo, nessuna lettura nuova. */
export const FINE_ORARIO_MIN = 19 * 60 + 30;

const romaFmt = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** Giorno (aaaa-mm-gg) e minuto del giorno a Roma. */
export function romaOra(d: Date): { giorno: string; minuto: number } {
  const p = Object.fromEntries(romaFmt.formatToParts(d).map((x) => [x.type, x.value]));
  return { giorno: `${p.year}-${p.month}-${p.day}`, minuto: Number(p.hour) * 60 + Number(p.minute) };
}

/** aaaa-mm-gg spostato di `n` giorni (calendario, senza fusi). */
export function piuGiorni(giorno: string, n: number): string {
  const [y, m, d] = giorno.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}

/** La fascia in corso a Roma, con i minuti passati dal suo inizio; null fuori orario o prima delle 09:00. */
export function fasciaCorrente(d: Date): { fascia: Fascia; minutiDallInizio: number; giorno: string } | null {
  const { giorno, minuto } = romaOra(d);
  if (minuto >= FINE_ORARIO_MIN) return null;
  const f = [...FASCE].reverse().find((x) => minuto >= x.daMinuto);
  return f ? { fascia: f, minutiDallInizio: minuto - f.daMinuto, giorno } : null;
}

/** Le letture di una fascia per il giorno `giorno` (aaaa-mm-gg, Roma). Mai dati di persone nei parametri. */
export function lettureDellaFascia(fascia: Fascia["nome"], giorno: string): VocePiano[] {
  const avanti = { da: giorno, a: piuGiorni(giorno, 7) };
  const indietro = { da: piuGiorni(giorno, -7), a: giorno };
  const sempre: VocePiano[] = [
    { tipo: "sedute", parametri: { tipoEsame: "GUIDA", ...avanti } },
    { tipo: "sedute", parametri: { tipoEsame: "QUIZ", ...avanti } },
    { tipo: "situazione-candidati", parametri: { statoCandidati: "DA PRENOTARE" } },
  ];
  if (fascia === "pomeriggio") return sempre;
  return [
    ...sempre,
    { tipo: "situazione-candidati", parametri: { statoCandidati: "PRENOTATI", tipoEsame: "GUIDA", ...avanti } },
    { tipo: "situazione-candidati", parametri: { statoCandidati: "PRENOTATI", tipoEsame: "QUIZ", ...avanti } },
    // Piano 023: i nostri iscritti delle sedute (Dettaglio di al massimo 4 sedute con prenotati, 2 ricerche l'una).
    { tipo: "iscritti-sedute", parametri: { tipoEsame: "GUIDA", ...avanti } },
    { tipo: "iscritti-sedute", parametri: { tipoEsame: "QUIZ", ...avanti } },
    { tipo: "verbali", parametri: { tipoEsame: "GUIDA", ...indietro } },
    { tipo: "verbali", parametri: { tipoEsame: "QUIZ", ...indietro } },
    { tipo: "pagamenti", parametri: indietro },
  ];
}

/** Tetto delle letture `pratica` automatiche al giorno per autoscuola, e la finestra in giorni (piano 022). */
export const PRATICHE_MAX_GIORNO = 10;
export const PRATICHE_GIORNI = 14;

/** La finestra delle pratiche vicine: da mezzanotte di `giorno` alla fine del 14° giorno dopo (UTC, come il DB). */
export function finestraPratiche(giorno: string): { da: Date; a: Date } {
  return { da: new Date(`${giorno}T00:00:00Z`), a: new Date(`${piuGiorni(giorno, PRATICHE_GIORNI + 1)}T00:00:00Z`) };
}

export type PraticaCandidata = {
  id: string;
  marcaOperativa: string | null;
  theoryExamAt: Date | null;
  drivingExamAt: Date | null;
  pinkSheetExpiresAt: Date | null;
};

/** Le pratiche da leggere: con Marca Operativa e una data nella finestra, la più vicina per prima. */
export function scegliPratiche(righe: PraticaCandidata[], f: { da: Date; a: Date }): string[] {
  const dentro = (x: Date | null) => (x && x >= f.da && x < f.a ? x.getTime() : null);
  return righe
    .filter((r) => Boolean(r.marcaOperativa?.trim()))
    .map((r) => ({ id: r.id, t: Math.min(...[r.theoryExamAt, r.drivingExamAt, r.pinkSheetExpiresAt].map(dentro).filter((x): x is number => x !== null)) }))
    .filter((r) => Number.isFinite(r.t))
    .sort((a, b) => a.t - b.t || a.id.localeCompare(b.id))
    .map((r) => r.id);
}

export type DipendenzePianificatore = {
  /** Autoscuole con credenziali, consenso attivo e modulo Gestionale acceso. */
  autoscuole: () => Promise<string[]>;
  accoda: (companyId: string, v: VocePiano) => Promise<{ fusa: boolean }>;
  /** Esiste già un'operazione con questa chiave creata da `dopo` in poi (qualsiasi stato)? */
  giaChiesta: (companyId: string, chiave: string, dopo: Date) => Promise<boolean>;
  /** Piano 022: gli id delle pratiche vicine (già scelte e in ordine, `scegliPratiche`). Senza, niente pratiche. */
  praticheVicine?: (companyId: string, giorno: string) => Promise<string[]>;
  /** Piano 022: quante letture `pratica` NON urgenti ha creato il giro da `dopo` in poi. */
  praticheAutomatiche?: (companyId: string, dopo: Date) => Promise<number>;
  ora?: () => Date;
  log?: (l: string) => void;
};

export function createPianificatore(d: DipendenzePianificatore) {
  const ora = d.ora ?? (() => new Date());
  const log = d.log ?? (() => undefined);
  return {
    /** Un passaggio: accoda ciò che manca della fascia in corso. Fuori orario non fa niente. */
    async passa(): Promise<{ fascia: string | null; accodate: number; gia: number; pratiche: number }> {
      const t = ora();
      const c = fasciaCorrente(t);
      if (!c) return { fascia: null, accodate: 0, gia: 0, pratiche: 0 };
      // Inizio della giornata della coda (09:00 di oggi a Roma): il tetto e «già letta oggi» contano da qui.
      const inizioGiorno = new Date(t.getTime() - (romaOra(t).minuto - FASCE[0].daMinuto + 1) * 60_000);
      let pratiche = 0;
      const inizio = new Date(t.getTime() - (c.minutiDallInizio + 1) * 60_000);
      const voci = lettureDellaFascia(c.fascia.nome, c.giorno);
      let accodate = 0;
      let gia = 0;
      for (const companyId of await d.autoscuole()) {
        let qui = 0;
        for (const v of voci) {
          const chiave = chiaveOperazione({ natura: "lettura", tipo: v.tipo, parametri: v.parametri });
          if (await d.giaChiesta(companyId, chiave, inizio)) {
            gia++;
            continue;
          }
          const r = await d.accoda(companyId, v);
          if (r.fusa) gia++;
          else {
            accodate++;
            qui++;
          }
        }
        if (qui) log(`giro delle letture (${c.fascia.nome}): ${qui} in coda per ${companyId.slice(0, 8)}`);
        if (d.praticheVicine && d.praticheAutomatiche) {
          let posto = PRATICHE_MAX_GIORNO - (await d.praticheAutomatiche(companyId, inizioGiorno));
          let nuove = 0;
          for (const caseId of posto > 0 ? await d.praticheVicine(companyId, c.giorno) : []) {
            if (posto <= 0) break;
            const v: VocePiano = { tipo: "pratica", parametri: { caseId } };
            if (await d.giaChiesta(companyId, chiaveOperazione({ natura: "lettura", tipo: v.tipo, parametri: v.parametri }), inizioGiorno)) continue;
            const r = await d.accoda(companyId, v);
            if (r.fusa) continue;
            posto--;
            nuove++;
          }
          pratiche += nuove;
          // Solo il numero: mai id o dati delle pratiche nel log.
          if (nuove) log(`giro delle pratiche: ${nuove} in coda per ${companyId.slice(0, 8)}`);
        }
      }
      return { fascia: c.fascia.nome, accodate, gia, pratiche };
    },
  };
}

/** Il passaggio del pianificatore ogni `ogniMs` (il primo subito). Un errore si scrive nel log e basta. */
export function avviaPianificatore(p: ReturnType<typeof createPianificatore>, ogniMs: number, log: (l: string) => void = () => undefined) {
  let corrente: Promise<unknown> = Promise.resolve();
  let fermo = false;
  const tick = () => {
    if (fermo) return;
    corrente = p.passa().catch((e) => log(`giro delle letture non riuscito: ${e instanceof Error ? e.message : String(e)}`));
  };
  const timer = setInterval(tick, ogniMs);
  timer.unref?.();
  tick();
  return {
    async ferma() {
      fermo = true;
      clearInterval(timer);
      await corrente;
    },
  };
}

type PrismaLike = {
  portaleCredential: { findMany(a: unknown): Promise<unknown[]> };
  portaleOperazione: { findFirst(a: unknown): Promise<unknown>; count?(a: unknown): Promise<number> };
  autoscuolaCase?: { findMany(a: unknown): Promise<unknown[]> };
};

/**
 * Le dipendenze sul DB per il worker. Autoscuole: credenziali salvate + consenso attivo alla versione del testo
 * di oggi + modulo Gestionale acceso. `isGestionaleEnabled`/`normalizeCompanyServices` arrivano da fuori
 * (lib/services non si importa dal bundle del worker senza il DB).
 */
export function prismaPianificatore(
  prisma: PrismaLike,
  o: { versioneConsenso: string; gestionaleAcceso: (services: unknown) => boolean },
): Pick<DipendenzePianificatore, "autoscuole" | "giaChiesta" | "praticheVicine" | "praticheAutomatiche"> {
  return {
    async praticheVicine(companyId, giorno) {
      const f = finestraPratiche(giorno);
      const nella = { gte: f.da, lt: f.a };
      const righe = (await prisma.autoscuolaCase!.findMany({
        where: { companyId, status: { not: "closed" }, marcaOperativa: { not: null }, OR: [{ theoryExamAt: nella }, { drivingExamAt: nella }, { pinkSheetExpiresAt: nella }] },
        select: { id: true, marcaOperativa: true, theoryExamAt: true, drivingExamAt: true, pinkSheetExpiresAt: true },
        take: 500,
      })) as PraticaCandidata[];
      return scegliPratiche(righe, f);
    },
    async praticheAutomatiche(companyId, dopo) {
      return prisma.portaleOperazione.count!({ where: { companyId, natura: "lettura", tipo: "pratica", urgente: false, createdAt: { gte: dopo } } });
    },
    async autoscuole() {
      const righe = (await prisma.portaleCredential.findMany({
        where: { company: { portaleConsents: { some: { revokedAt: null, textVersion: o.versioneConsenso } } } },
        select: { companyId: true, company: { select: { services: true } } },
      })) as { companyId: string; company: { services: unknown } }[];
      return righe.filter((r) => o.gestionaleAcceso(r.company.services)).map((r) => r.companyId);
    },
    async giaChiesta(companyId, chiave, dopo) {
      return Boolean(await prisma.portaleOperazione.findFirst({ where: { companyId, chiave, createdAt: { gte: dopo } }, select: { id: true } }));
    },
  };
}
