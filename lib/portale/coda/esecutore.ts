/**
 * REG-882 — ESECUTORE della coda delle operazioni sul Portale (piano 018, fase 2).
 *
 * Decide QUANDO si prova un'operazione e cosa fare del suo esito; il «come» resta a
 * `PortaleSession.run()` (una operazione alla volta, sessione riusata, nessun retry dentro un tentativo).
 *
 * Un giro (`giro()`), chiamato dal worker a intervalli:
 * 1. avvisi al titolare «bloccata troppo a lungo» (una volta per operazione);
 * 2. fuori dall'orario del Portale (09:00–19:30, Roma) niente tentativi, letture di sfondo comprese;
 * 3. per ogni autoscuola al massimo UNA operazione pronta, le urgenti prima; niente se ne ha già una in
 *    corso, se l'ultima è partita da meno di `ritmoMs` (5 min sul vero) o se l'account è fermo per
 *    credenziali da sistemare;
 * 4. l'esito decide: fatta, riprogrammata con le attese a scalare, ferma, da sistemare.
 *
 * Fase 2: solo LETTURE. Le scritture (verifica prima di ogni nuovo tentativo, `unknown` → lettura di
 * verifica, mai doppioni) arrivano con la fase 3: fino ad allora `accoda` le rifiuta.
 * L'interruttore generale è la fase 4.
 */
import type { CodiceEsito } from "@/lib/portale/bot/esiti";
import { chiaveOperazione } from "@/lib/portale/coda/chiave";
import { AVVISO, comportamento, entroOrario, eUrgente, prossimoTentativo, type StatoFinale } from "@/lib/portale/coda/famiglie";
import { ChiaveOccupata, type CodaRepo, type Operazione, type StatoOperazione } from "@/lib/portale/coda/repo";

/** Esito di un tentativo: il codice viene dal catalogo `bot/esiti.ts`. */
export type EsitoTentativo = { ok: true; valore: unknown } | { ok: false; codice: CodiceEsito | string; errore: string };

export type MotivoAvviso = "da-sistemare" | "tetto" | "scaduta" | "troppo-a-lungo";

export type EsecutoreOpzioni = {
  repo: CodaRepo;
  /**
   * Esegue UN tentativo. `riprendi` = la coda ha deciso un nuovo tentativo dopo la sua attesa (o dopo
   * le credenziali risalvate): la sessione, se ferma, si riprende senza chiudere il browser.
   */
  esegui: (op: Operazione, o: { riprendi: boolean }) => Promise<EsitoTentativo>;
  /** Quando il titolare ha salvato l'ultima volta le credenziali (sblocca un account fermo per famiglia C). */
  credenzialiAggiornateAt: (companyId: string) => Promise<Date | null>;
  /** Avviso al titolare: SOLO nel Gestionale (piano 018 §6.5). La campanella arriva con la fase 5. */
  avvisa?: (op: Operazione, motivo: MotivoAvviso) => Promise<void> | void;
  /** Operazione finita bene: a chi l'ha chiesta il risultato (fase 5). */
  onFatta?: (op: Operazione, valore: unknown) => Promise<void> | void;
  /** Distanza minima fra due tentativi della stessa autoscuola (predefinita 5 min, regola del Portale vero). */
  ritmoMs?: number;
  now?: () => Date;
  /** [0,1): margine ±20% delle attese. */
  rnd?: () => number;
  log?: (l: string) => void;
};

export type RichiestaOperazione = {
  companyId: string;
  natura: "lettura" | "scrittura";
  tipo: string;
  parametri?: Record<string, unknown> | null;
  studentId?: string | null;
  dataHash?: string | null;
  requestedById?: string | null;
  urgente?: boolean;
  scadenza?: Date | null;
};

export type RiepilogoGiro = { fuoriOrario: boolean; provate: { id: string; companyId: string; esito: string; stato: StatoOperazione }[]; avvisi: number };

const STATO_DI: Record<StatoFinale, StatoOperazione> = { fatta: "fatta", "da-sistemare": "da-sistemare", "da-correggere": "da-correggere", ferma: "ferma" };

const breve = (id: string) => id.slice(-8);

export function createEsecutore(o: EsecutoreOpzioni) {
  const { repo } = o;
  const now = o.now ?? (() => new Date());
  const rnd = o.rnd ?? Math.random;
  const ritmoMs = o.ritmoMs ?? 5 * 60_000;
  const log = o.log ?? (() => undefined);
  const avvisa = async (op: Operazione, motivo: MotivoAvviso) => {
    if (op.avvisatoAt) return;
    await repo.aggiorna(op.id, { avvisatoAt: now() }, now());
    log(`avviso al titolare (${motivo}) per ${breve(op.id)}`);
    await o.avvisa?.(op, motivo);
  };

  /**
   * Mette in coda. Due letture uguali si fondono (si ridà quella che c'è; se la nuova è urgente, diventa
   * urgente anche quella). Le scritture arrivano con la fase 3.
   */
  async function accoda(r: RichiestaOperazione): Promise<{ op: Operazione; fusa: boolean }> {
    if (r.natura === "scrittura") throw new Error("Scritture in coda: non ancora (piano 018, fase 3).");
    const chiave = chiaveOperazione({ natura: r.natura, tipo: r.tipo, parametri: r.parametri ?? null, studentId: r.studentId, dataHash: r.dataHash });
    const esistente = await repo.attivaConChiave(r.companyId, chiave);
    if (esistente) return { op: await segnaSeUrgente(esistente, r.urgente), fusa: true };
    try {
      const op = await repo.inserisci(
        {
          companyId: r.companyId,
          natura: r.natura,
          tipo: r.tipo,
          chiave,
          parametri: r.parametri ?? null,
          studentId: r.studentId ?? null,
          dataHash: r.dataHash ?? null,
          requestedById: r.requestedById ?? null,
          urgente: r.urgente ?? false,
          scadenza: r.scadenza ?? null,
        },
        now(),
      );
      log(`in coda ${breve(op.id)} ${op.natura}/${op.tipo}`);
      return { op, fusa: false };
    } catch (e) {
      // Corsa con un'altra richiesta uguale: vince quella già scritta.
      if (!(e instanceof ChiaveOccupata)) throw e;
      const gia = await repo.attivaConChiave(r.companyId, chiave);
      if (!gia) throw e;
      return { op: await segnaSeUrgente(gia, r.urgente), fusa: true };
    }
  }

  async function segnaSeUrgente(op: Operazione, urgente?: boolean) {
    if (!urgente || op.urgente) return op;
    return repo.aggiorna(op.id, { urgente: true }, now());
  }

  /** Il titolare la segna urgente (§6.4): in cima alla coda; il ritmo e le attese restano. */
  async function segnaUrgente(id: string) {
    const op = await repo.trova(id);
    if (!op) return null;
    return segnaSeUrgente(op, true);
  }

  /**
   * Annulla un'operazione che non è ancora partita. Chi può (titolare: tutte; istruttore: le sue) lo
   * decide chi chiama, con i ruoli (fase 5). Una in corso non si interrompe a metà.
   */
  async function annulla(id: string): Promise<boolean> {
    const op = await repo.trova(id);
    if (!op || op.stato !== "in-coda") return false;
    await repo.aggiorna(op.id, { stato: "annullata" }, now());
    log(`annullata ${breve(op.id)}`);
    return true;
  }

  /**
   * All'avvio del worker: le letture rimaste «in corso» da un processo interrotto tornano in coda
   * (rifare una lettura non cambia niente sul Portale). Non contano come un tentativo in più.
   */
  async function recuperaInterrotte(): Promise<number> {
    const rimaste = await repo.conStato("in-corso");
    let n = 0;
    for (const op of rimaste) {
      if (op.natura !== "lettura") continue; // scritture: fase 3 (verifica, mai rinvio)
      await repo.aggiorna(op.id, { stato: "in-coda", prossimoTentativo: null, tentativi: Math.max(0, op.tentativi - 1) }, now());
      n++;
    }
    if (n) log(`riprese ${n} letture interrotte`);
    return n;
  }

  /**
   * Account fermo per famiglia C (credenziali, PIN, utenza): resta fermo finché il titolare non
   * risalva le credenziali; poi le operazioni «da sistemare» tornano in coda da sole.
   * Torna `true` se l'account è ancora fermo.
   */
  async function fermoPerCredenziali(companyId: string): Promise<{ fermo: boolean; ripreso: boolean }> {
    const daSistemare = await repo.conStato("da-sistemare", companyId);
    if (!daSistemare.length) return { fermo: false, ripreso: false };
    const salvate = await o.credenzialiAggiornateAt(companyId);
    const ultimoStop = Math.max(...daSistemare.map((x) => (x.ultimoTentativoAt ?? x.updatedAt).getTime()));
    if (!salvate || salvate.getTime() <= ultimoStop) return { fermo: true, ripreso: false };
    for (const op of daSistemare) {
      try {
        // Credenziali nuove: la scala delle attese riparte da capo.
        await repo.aggiorna(op.id, { stato: "in-coda", prossimoTentativo: null, tentativi: 0, avvisatoAt: null }, now());
      } catch (e) {
        if (!(e instanceof ChiaveOccupata)) throw e;
        // Nel frattempo è arrivata la stessa lettura: vale quella.
        await repo.aggiorna(op.id, { stato: "annullata" }, now());
      }
    }
    log(`credenziali risalvate per ${companyId.slice(0, 8)}: ${daSistemare.length} operazioni di nuovo in coda`);
    return { fermo: false, ripreso: true };
  }

  async function avvisiTroppoALungo(t: Date): Promise<number> {
    let n = 0;
    for (const op of await repo.attiveNonAvvisate()) {
      const ferma = t.getTime() - op.createdAt.getTime();
      if (ferma >= (eUrgente(op, t) ? AVVISO.urgenteMs : AVVISO.normaleMs)) {
        await avvisa(op, "troppo-a-lungo");
        n++;
      }
    }
    return n;
  }

  /** Un tentativo su un'operazione già presa (`in-corso`). */
  async function tentativo(op: Operazione, riprendi: boolean) {
    let esito: EsitoTentativo;
    try {
      esito = await o.esegui(op, { riprendi });
    } catch (e) {
      // Nel dubbio non si riprova: un'eccezione è un'escalation (famiglia D).
      esito = { ok: false, codice: "escalation", errore: e instanceof Error ? e.message.split("\n")[0].slice(0, 300) : "errore" };
    }
    const t = now();
    if (esito.ok) {
      const fatta = await repo.aggiorna(op.id, { stato: "fatta", ultimoEsito: "ok", ultimaFamiglia: null, prossimoTentativo: null }, t);
      log(`fatta ${breve(op.id)} al tentativo ${op.tentativi}`);
      await o.onFatta?.(fatta, esito.valore);
      return { esito: "ok", stato: fatta.stato };
    }
    const c = comportamento(esito.codice);
    const base = { ultimoEsito: String(esito.codice), ultimaFamiglia: c.famiglia };
    if (c.riprogramma) {
      const quando = prossimoTentativo(t, op.tentativi, rnd());
      if (!quando) {
        const ferma = await repo.aggiorna(op.id, { ...base, stato: "ferma", prossimoTentativo: null }, t);
        log(`ferma ${breve(op.id)}: tetto di ${op.tentativi} tentativi (${esito.codice})`);
        await avvisa(ferma, "tetto");
        return { esito: String(esito.codice), stato: ferma.stato };
      }
      if (op.scadenza && quando >= op.scadenza) {
        const scaduta = await repo.aggiorna(op.id, { ...base, stato: "scaduta", prossimoTentativo: null }, t);
        log(`scaduta ${breve(op.id)}: il prossimo tentativo cadrebbe oltre la scadenza`);
        await avvisa(scaduta, "scaduta");
        return { esito: String(esito.codice), stato: scaduta.stato };
      }
      await repo.aggiorna(op.id, { ...base, stato: "in-coda", prossimoTentativo: quando }, t);
      // 403 su questo account: si ferma tutta la sua coda fino allo stesso istante (famiglia B).
      if (c.fermaAccount) {
        const n = await repo.spostaAzienda(op.companyId, quando, op.id, t);
        if (n) log(`account ${op.companyId.slice(0, 8)} fermo fino a ${quando.toISOString()}: ${n} operazioni spostate`);
      }
      log(`riprogrammata ${breve(op.id)} (${esito.codice}, famiglia ${c.famiglia}) alle ${quando.toISOString()}`);
      return { esito: String(esito.codice), stato: "in-coda" as const };
    }
    const stato = STATO_DI[c.statoFinale ?? "ferma"];
    const finita = await repo.aggiorna(op.id, { ...base, stato, prossimoTentativo: null }, t);
    log(`${stato} ${breve(op.id)} (${esito.codice}, famiglia ${c.famiglia})`);
    if (c.avvisoTitolare === "subito" || (c.avvisoTitolare === "se-dato" && stato === "da-correggere")) await avvisa(finita, stato === "da-sistemare" ? "da-sistemare" : "troppo-a-lungo");
    return { esito: String(esito.codice), stato: finita.stato };
  }

  let inGiro: Promise<RiepilogoGiro> | null = null;

  /** Un giro della coda. Due giri non si sovrappongono mai (il secondo aspetta il primo e ne ridà l'esito). */
  function giro(): Promise<RiepilogoGiro> {
    inGiro ??= (async () => {
      try {
        return await unGiro();
      } finally {
        inGiro = null;
      }
    })();
    return inGiro;
  }

  async function unGiro(): Promise<RiepilogoGiro> {
    const t = now();
    const avvisi = await avvisiTroppoALungo(t);
    if (!entroOrario(t)) return { fuoriOrario: true, provate: [], avvisi };

    // Gli account fermi per credenziali che il titolare ha nel frattempo risalvato tornano in coda.
    const viste = new Set<string>();
    for (const op of await repo.conStato("da-sistemare")) {
      if (viste.has(op.companyId)) continue;
      viste.add(op.companyId);
      await fermoPerCredenziali(op.companyId);
    }

    const pronte = (await repo.pronte(t, 500)).sort(
      (a, b) =>
        Number(eUrgente(b, t)) - Number(eUrgente(a, t)) ||
        (a.prossimoTentativo?.getTime() ?? 0) - (b.prossimoTentativo?.getTime() ?? 0) ||
        a.createdAt.getTime() - b.createdAt.getTime(),
    );
    const perAzienda = new Map<string, Operazione[]>();
    for (const op of pronte) perAzienda.set(op.companyId, [...(perAzienda.get(op.companyId) ?? []), op]);

    const provate: RiepilogoGiro["provate"] = [];
    // Autoscuole diverse in parallelo (sessioni e browser separati); dentro un'autoscuola UNA sola.
    await Promise.all(
      [...perAzienda.entries()].map(async ([companyId, ops]) => {
        if (await repo.inCorso(companyId)) return;
        if ((await fermoPerCredenziali(companyId)).fermo) return;
        const ultimo = await repo.ultimoTentativoAzienda(companyId);
        if (ultimo && t.getTime() - ultimo.getTime() < ritmoMs) return;
        for (const op of ops) {
          if (op.scadenza && op.scadenza <= t) {
            const scaduta = await repo.aggiorna(op.id, { stato: "scaduta", prossimoTentativo: null }, t);
            log(`scaduta ${breve(op.id)} prima di partire`);
            await avvisa(scaduta, "scaduta");
            continue;
          }
          const presa = await repo.prendi(op.id, t);
          if (!presa) continue;
          // Si riprende la sessione solo su un tentativo deciso dalla coda: dopo un'attesa a scalare
          // (tentativi > 1) o dopo le credenziali risalvate (l'ultimo esito era di famiglia C).
          const r = await tentativo(presa, presa.tentativi > 1 || presa.ultimaFamiglia === "C");
          provate.push({ id: op.id, companyId, ...r });
          return; // una sola per autoscuola per giro
        }
      }),
    );
    return { fuoriOrario: false, provate, avvisi };
  }

  return { accoda, giro, annulla, segnaUrgente, recuperaInterrotte };
}

export type Esecutore = ReturnType<typeof createEsecutore>;

/**
 * Il giro a intervalli, per il worker. `ferma()` non interrompe un tentativo a metà: aspetta che finisca.
 */
export function avviaGiri(e: Esecutore, ogniMs: number, log: (l: string) => void = () => undefined) {
  let corrente: Promise<unknown> = Promise.resolve();
  let fermo = false;
  const tick = () => {
    if (fermo) return;
    corrente = e.giro().catch((err) => log(`giro della coda non riuscito: ${err instanceof Error ? err.message.split("\n")[0].slice(0, 200) : "errore"}`));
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
