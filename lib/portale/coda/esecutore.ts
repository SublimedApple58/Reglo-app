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
 *    corso, se l'ultima è partita da meno di `ritmoMs` (~1 min, decisione di Tiziano 30/12) o se l'account è fermo per
 *    credenziali da sistemare;
 * 4. l'esito decide: fatta, riprogrammata con le attese a scalare, ferma, da sistemare.
 *
 * Letture (fase 2) e SCRITTURE (fase 3). Regole delle scritture (piano 018 §3), sempre:
 * - una scrittura non si rifà MAI senza una verifica: ogni tentativo dopo il primo comincia con una
 *   lettura di verifica sul Portale («è già arrivata?»); se la verifica non riesce, niente invio;
 * - esito incerto dopo «Conferma» (o un errore qualsiasi a invio forse partito) → `da-verificare`: da lì
 *   il tentativo dopo è una verifica, mai un invio, finché la verifica non dice «non fatta»;
 * - prima di inviare si ricontrolla che i dati in Reglo siano ancora quelli confermati (`dataHash`);
 *   se sono cambiati ci si ferma e si richiede la conferma;
 * - mai due scritture della stessa pratica (autoscuola + tipo + allievo) in volo;
 * - scrittura incerta non chiarita da un giorno (Tiziano #8, per TUTTE le scritture): resta sospesa (le
 *   verifiche continuano, solo in orario) e si avvisa il titolare; superata la sua scadenza si chiude
 *   «scaduta» con avviso (esito `scaduta-forse-arrivata`: va controllata a mano);
 * - ogni tentativo ha un tempo massimo (`durataMaxMs`): oltre, una lettura è un guasto (`sistema`, con la
 *   sua attesa), un invio è incerto (`da-verificare`), una verifica è non riuscita.
 * L'interruttore generale è la fase 4.
 */
import type { CodiceEsito } from "@/lib/portale/bot/esiti";
import { chiaveOperazione } from "@/lib/portale/coda/chiave";
import { descriviErrore } from "@/lib/portale/coda/db-riprova";
import { ATTESA_MAX_MINUTI, AVVISO, comportamento, INTERRUTTORE, dentroOrario, entroOrario, eUrgente, MARGINE, prossimoTentativo, type StatoFinale } from "@/lib/portale/coda/famiglie";
import {
  CHIUSO,
  PAUSA_MAX_MS,
  RIAPERTURA_OGNI_MS,
  durataPausa,
  valutaFinestra,
  type EventoTentativo,
  type InterruttoreStore,
  type StatoInterruttore,
} from "@/lib/portale/coda/interruttore";
import { ChiaveOccupata, type CodaRepo, type Operazione, type PrendibileDa, type StatoOperazione } from "@/lib/portale/coda/repo";

/** Esito di un tentativo: il codice viene dal catalogo `bot/esiti.ts`. */
export type EsitoTentativo = { ok: true; valore: unknown } | { ok: false; codice: CodiceEsito | string; errore: string };

export type MotivoAvviso =
  | "da-sistemare"
  | "tetto"
  | "scaduta"
  | "troppo-a-lungo"
  /** Il Portale ha rifiutato la scrittura (EP…): il dato va corretto. */
  | "da-correggere"
  /** I dati in Reglo sono cambiati dopo la conferma: serve una conferma nuova prima di inviare. */
  | "dati-cambiati"
  /** Scrittura dall'esito incerto non chiarita da un giorno: resta sospesa (Tiziano #8). */
  | "sospesa"
  /** Scrittura forse arrivata che la verifica non sa chiarire (errore nostro o sconosciuto): va guardata a mano. */
  | "verifica-a-mano";

/** Esito di un INVIO (scrittura). */
export type EsitoInvio =
  | { esito: "inviata"; valore: unknown }
  /** Il Portale l'ha rifiutata con un messaggio (EP…): non si riprova, il dato va corretto. */
  | { esito: "rifiutata"; errore: string }
  /** «Conferma» premuta e nessuna risposta chiara: forse è arrivata. Mai un rinvio. */
  | { esito: "incerta"; errore: string }
  /** Fermi PRIMA di «Conferma» (login, PIN, app, pagina): sicuramente non partita. Codice del catalogo. */
  | { esito: "non-partita"; codice: CodiceEsito | string; errore: string };

/** Esito di una VERIFICA (lettura «è arrivata?»). */
export type EsitoVerifica =
  | { esito: "fatta"; valore: unknown }
  | { esito: "non-fatta" }
  /** La verifica stessa non è riuscita: codice del catalogo. Si riprova la VERIFICA, mai l'invio. */
  | { esito: "non-verificabile"; codice: CodiceEsito | string; errore: string };

/** Chi esegue davvero le scritture (worker: sessione del Portale; prove: finte). */
export type Scrittore = {
  /** Impronta dei dati della scrittura com'è OGGI in Reglo; `null` = la pratica non c'è più. */
  hashAttuale: (op: Operazione) => Promise<string | null>;
  invia: (op: Operazione, o: { riprendi: boolean }) => Promise<EsitoInvio>;
  verifica: (op: Operazione, o: { riprendi: boolean }) => Promise<EsitoVerifica>;
};

/** Scrittura incerta non chiarita da un giorno (piano 018 §3, Tiziano #8): sospesa + avviso. Misurato dal primo tentativo. */
export const SOSPESA_DOPO_MS = 24 * 60 * 60_000;
/** Tempo massimo di un tentativo (predefinito): oltre, il tentativo si considera bloccato. */
export const DURATA_MAX_TENTATIVO_MS = 10 * 60_000;

/** Il tentativo non è finito entro il tempo massimo. */
class TentativoBloccato extends Error {
  constructor(ms: number) {
    super(`tentativo bloccato oltre ${Math.round(ms / 60_000)} min`);
  }
}

/**
 * Corsa contro il tempo massimo. Il lavoro sotto non si può interrompere da qui: resta nella coda della
 * sessione (un'operazione alla volta) e finisce coi timeout del browser; la coda intanto ha già deciso.
 */
function entro<T>(p: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const scade = new Promise<never>((_, rej) => {
    timer = setTimeout(() => rej(new TentativoBloccato(ms)), ms);
    timer.unref?.();
  });
  return Promise.race([p, scade]).finally(() => clearTimeout(timer));
}

export type EsecutoreOpzioni = {
  repo: CodaRepo;
  /**
   * Esegue UN tentativo. `riprendi` = la coda ha deciso un nuovo tentativo dopo la sua attesa (o dopo
   * le credenziali risalvate): la sessione, se ferma, si riprende senza chiudere il browser.
   */
  esegui: (op: Operazione, o: { riprendi: boolean }) => Promise<EsitoTentativo>;
  /** Scritture: senza, `accoda` le rifiuta. */
  scrittore?: Scrittore;
  /** Quando il titolare ha salvato l'ultima volta le credenziali (sblocca un account fermo per famiglia C). */
  credenzialiAggiornateAt: (companyId: string) => Promise<Date | null>;
  /** Avviso al titolare: SOLO nel Gestionale (piano 018 §6.5). La campanella arriva con la fase 5. */
  avvisa?: (op: Operazione, motivo: MotivoAvviso) => Promise<void> | void;
  /** Operazione finita bene: a chi l'ha chiesta il risultato (fase 5). */
  onFatta?: (op: Operazione, valore: unknown) => Promise<void> | void;
  /** Distanza minima fra due tentativi della stessa autoscuola (predefinita 5 min, regola del Portale vero). */
  ritmoMs?: number;
  /** Tempo massimo di un tentativo (predefinito 10 min). */
  durataMaxMs?: number;
  /** Interruttore generale (fase 4): senza, nessuna pausa globale. */
  interruttore?: InterruttoreStore;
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
  /** Invio collegato (le scritture nascono da un `PortaleSubmission`). */
  submissionId?: string | null;
  urgente?: boolean;
  scadenza?: Date | null;
};

/** Una scrittura della stessa pratica, con altri dati, è già in volo. */
export class ScritturaInVolo extends Error {
  constructor(readonly opId: string) {
    super("Per questa pratica c'è già un invio in corso o da verificare.");
  }
}

export type RiepilogoGiro = { fuoriOrario: boolean; interruttore?: StatoInterruttore["stato"]; provate: { id: string; companyId: string; esito: string; stato: StatoOperazione }[]; avvisi: number };

const STATO_DI: Record<StatoFinale, StatoOperazione> = { fatta: "fatta", "da-sistemare": "da-sistemare", "da-correggere": "da-correggere", ferma: "ferma" };

const breve = (id: string) => id.slice(-8);

export function createEsecutore(o: EsecutoreOpzioni) {
  const { repo } = o;
  const now = o.now ?? (() => new Date());
  const rnd = o.rnd ?? Math.random;
  // Pausa fra due letture della stessa autoscuola: ~1 minuto (Tiziano, 30/12). La protezione contro il 403 sono
  // i clic distanziati dentro ogni lettura (`ritmoUmano`, 2–6 s), non i minuti fra una lettura e l'altra.
  const ritmoMs = o.ritmoMs ?? 60_000;
  const durataMaxMs = o.durataMaxMs ?? DURATA_MAX_TENTATIVO_MS;
  const log = o.log ?? (() => undefined);
  /** Tentativi chiusi negli ultimi 15 min (in memoria: dopo un riavvio la finestra riparte vuota). */
  let eventi: EventoTentativo[] = [];
  /** Ultima prova leggera per autoscuola: conta per i 5 min come un tentativo. */
  const ultimaProva = new Map<string, number>();
  const ultimoAccesso = async (companyId: string) => Math.max((await repo.ultimoTentativoAzienda(companyId))?.getTime() ?? 0, ultimaProva.get(companyId) ?? 0) || null;
  const registra = (e: EventoTentativo) => {
    const da = e.at.getTime() - INTERRUTTORE.finestraMs;
    eventi = [...eventi.filter((x) => x.at.getTime() >= da), e];
  };
  const avvisa = async (op: Operazione, motivo: MotivoAvviso) => {
    if (op.avvisatoAt) return;
    await repo.aggiorna(op.id, { avvisatoAt: now() }, now());
    log(`avviso al titolare (${motivo}) per ${breve(op.id)}`);
    await o.avvisa?.(op, motivo);
  };

  /**
   * Mette in coda. Due operazioni uguali (stessa chiave) si fondono: si ridà quella che c'è; se la nuova è
   * urgente, diventa urgente anche quella. Scrittura: servono allievo e `dataHash`, e una scrittura della
   * stessa pratica con ALTRI dati già in volo blocca la nuova (`ScritturaInVolo`).
   */
  async function accoda(r: RichiestaOperazione): Promise<{ op: Operazione; fusa: boolean }> {
    if (r.natura === "scrittura") {
      if (!o.scrittore) throw new Error("Scritture in coda: nessuno scrittore collegato.");
      if (!r.studentId || !r.dataHash) throw new Error("Scrittura in coda: servono allievo e dataHash.");
    }
    const chiave = chiaveOperazione({ natura: r.natura, tipo: r.tipo, parametri: r.parametri ?? null, studentId: r.studentId, dataHash: r.dataHash });
    const esistente = await repo.attivaConChiave(r.companyId, chiave);
    if (esistente) return { op: await segnaSeUrgente(esistente, r.urgente), fusa: true };
    if (r.natura === "scrittura") {
      const inVolo = await repo.scrittureAttive(r.companyId, r.tipo, r.studentId!);
      if (inVolo.length) throw new ScritturaInVolo(inVolo[0].id);
    }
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
          submissionId: r.submissionId ?? null,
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
   * All'avvio del worker, le operazioni rimaste «in corso» da un processo interrotto:
   * - letture → di nuovo in coda (rifarle non cambia niente sul Portale), senza contare il tentativo;
   * - scritture → `da-verificare`: l'invio può essere partito, il prossimo tentativo è una verifica.
   */
  async function recuperaInterrotte(): Promise<number> {
    const rimaste = await repo.conStato("in-corso");
    for (const op of rimaste) {
      if (op.natura === "lettura") await repo.aggiorna(op.id, { stato: "in-coda", prossimoTentativo: null, tentativi: Math.max(0, op.tentativi - 1) }, now());
      else await repo.aggiorna(op.id, { stato: "da-verificare", prossimoTentativo: null, ultimoEsito: "interrotta" }, now());
    }
    if (rimaste.length) log(`riprese ${rimaste.length} operazioni interrotte`);
    return rimaste.length;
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
      // Scrittura incerta: l'avviso è uno solo, «sospesa» quando non si è chiarita da un giorno.
      if (op.stato === "da-verificare") {
        if (op.primoTentativoAt && t.getTime() - op.primoTentativoAt.getTime() >= SOSPESA_DOPO_MS) {
          await avvisa(op, "sospesa");
          n++;
        }
        continue;
      }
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
      esito = await entro(o.esegui(op, { riprendi }), durataMaxMs);
    } catch (e) {
      // Bloccato oltre il tempo massimo: guasto, con la sua attesa. Ogni altra eccezione: escalation (D).
      esito =
        e instanceof TentativoBloccato
          ? { ok: false, codice: "sistema", errore: e.message }
          : { ok: false, codice: "escalation", errore: descriviErrore(e) };
      if (!esito.ok) log(`tentativo ${breve(op.id)} finito con un'eccezione: ${esito.errore}`);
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

  /** Prossima verifica di una scrittura incerta: la scala, poi ogni ~60 min (nessun tetto: non la si perde mai). */
  const prossimaVerifica = (t: Date, tentativi: number) =>
    prossimoTentativo(t, tentativi, rnd()) ?? dentroOrario(new Date(t.getTime() + ATTESA_MAX_MINUTI * (1 + (rnd() * 2 - 1) * MARGINE) * 60_000));

  /** Esito «non partita» o verifica non riuscita PRIMA di qualunque invio: come una lettura (famiglie). */
  async function fallitaPrimaDellInvio(op: Operazione, codice: string, t: Date) {
    const c = comportamento(codice);
    const base = { ultimoEsito: codice, ultimaFamiglia: c.famiglia };
    if (c.riprogramma) {
      const quando = prossimoTentativo(t, op.tentativi, rnd());
      if (!quando) {
        const ferma = await repo.aggiorna(op.id, { ...base, stato: "ferma", prossimoTentativo: null }, t);
        await avvisa(ferma, "tetto");
        return { esito: codice, stato: ferma.stato };
      }
      if (op.scadenza && quando >= op.scadenza) {
        const scaduta = await repo.aggiorna(op.id, { ...base, stato: "scaduta", prossimoTentativo: null }, t);
        await avvisa(scaduta, "scaduta");
        return { esito: codice, stato: scaduta.stato };
      }
      await repo.aggiorna(op.id, { ...base, stato: "in-coda", prossimoTentativo: quando }, t);
      if (c.fermaAccount) await repo.spostaAzienda(op.companyId, quando, op.id, t);
      log(`scrittura ${breve(op.id)} riprogrammata (${codice}) alle ${quando.toISOString()}`);
      return { esito: codice, stato: "in-coda" as const };
    }
    const stato = STATO_DI[c.statoFinale ?? "ferma"];
    const finita = await repo.aggiorna(op.id, { ...base, stato, prossimoTentativo: null }, t);
    if (stato === "da-sistemare") await avvisa(finita, "da-sistemare");
    log(`scrittura ${breve(op.id)} ${stato} (${codice})`);
    return { esito: codice, stato: finita.stato };
  }

  /**
   * UN tentativo di una scrittura già presa (`in-corso`). `daStato` = lo stato da cui è stata presa.
   * Ordine fisso: (1) verifica, se c'è già stato un tentativo; (2) controllo dei dati; (3) UN invio.
   */
  async function tentativoScrittura(op: Operazione, daStato: PrendibileDa, giaTentata: boolean, riprendi: boolean) {
    const s = o.scrittore!;
    const incerta = daStato === "da-verificare";

    // (1) Mai un nuovo invio senza una verifica.
    if (incerta || giaTentata) {
      let v: EsitoVerifica;
      try {
        v = await entro(s.verifica(op, { riprendi }), durataMaxMs);
      } catch (e) {
        // Verifica bloccata: non riuscita per un guasto (si riprova la verifica). Altro: escalation.
        v =
          e instanceof TentativoBloccato
            ? { esito: "non-verificabile", codice: "sistema", errore: e.message }
            : { esito: "non-verificabile", codice: "escalation", errore: e instanceof Error ? e.message.split("\n")[0].slice(0, 300) : "errore" };
      }
      const t = now();
      if (v.esito === "fatta") {
        const fatta = await repo.aggiorna(op.id, { stato: "fatta", ultimoEsito: "verificata", ultimaFamiglia: null, prossimoTentativo: null }, t);
        log(`scrittura ${breve(op.id)} trovata sul Portale: fatta, nessun invio`);
        await o.onFatta?.(fatta, v.valore);
        return { esito: "verificata", stato: fatta.stato };
      }
      if (v.esito === "non-verificabile") {
        if (!incerta) return fallitaPrimaDellInvio(op, String(v.codice), t); // mai partita: come prima
        const c = comportamento(v.codice);
        const base = { ultimoEsito: String(v.codice), ultimaFamiglia: c.famiglia };
        if (c.riprogramma) {
          // Si riprova la VERIFICA, mai l'invio.
          const quando = prossimaVerifica(t, op.tentativi);
          const resta = await repo.aggiorna(op.id, { ...base, stato: "da-verificare", prossimoTentativo: quando }, t);
          if (c.fermaAccount) await repo.spostaAzienda(op.companyId, quando, op.id, t);
          log(`verifica di ${breve(op.id)} non riuscita (${v.codice}): si riprova la verifica alle ${quando.toISOString()}`);
          return { esito: String(v.codice), stato: resta.stato };
        }
        if (c.famiglia === "C") {
          // Credenziali da sistemare: dopo il nuovo salvataggio torna in coda e il primo passo è di nuovo la verifica.
          const ferma = await repo.aggiorna(op.id, { ...base, stato: "da-sistemare", prossimoTentativo: null }, t);
          await avvisa(ferma, "da-sistemare");
          return { esito: String(v.codice), stato: ferma.stato };
        }
        // Verifica che il bot non sa fare (D): la scrittura forse è arrivata; la guarda una persona.
        const ferma = await repo.aggiorna(op.id, { ...base, stato: "ferma", prossimoTentativo: null }, t);
        await avvisa(ferma, "verifica-a-mano");
        log(`verifica di ${breve(op.id)} da fare a mano (${v.codice})`);
        return { esito: String(v.codice), stato: ferma.stato };
      }
      log(`verifica di ${breve(op.id)}: non arrivata, si può inviare (una volta)`);
    }

    // (2) I dati in Reglo sono ancora quelli confermati?
    const h = await s.hashAttuale(op);
    if (h !== op.dataHash) {
      const t = now();
      const ferma = await repo.aggiorna(op.id, { stato: "ferma", ultimoEsito: h === null ? "dati-assenti" : "dati-cambiati", ultimaFamiglia: null, prossimoTentativo: null }, t);
      await avvisa(ferma, "dati-cambiati");
      log(`scrittura ${breve(op.id)} ferma: dati cambiati dopo la conferma`);
      return { esito: ferma.ultimoEsito!, stato: ferma.stato };
    }

    // (3) UN invio.
    let r: EsitoInvio;
    try {
      r = await entro(s.invia(op, { riprendi }), durataMaxMs);
    } catch (e) {
      // Bloccato o eccezione: non si sa se «Conferma» è partita. Incerta, mai un rinvio.
      // Non si sa se «Conferma» è partita: incerta, mai un rinvio.
      r = { esito: "incerta", errore: e instanceof Error ? e.message.split("\n")[0].slice(0, 300) : "errore" };
    }
    const t = now();
    if (r.esito === "inviata") {
      const fatta = await repo.aggiorna(op.id, { stato: "fatta", ultimoEsito: "inviata", ultimaFamiglia: null, prossimoTentativo: null }, t);
      log(`scrittura ${breve(op.id)} inviata al tentativo ${op.tentativi}`);
      await o.onFatta?.(fatta, r.valore);
      return { esito: "inviata", stato: fatta.stato };
    }
    if (r.esito === "rifiutata") {
      const dc = await repo.aggiorna(op.id, { stato: "da-correggere", ultimoEsito: "rifiutata", ultimaFamiglia: "D", prossimoTentativo: null }, t);
      await avvisa(dc, "da-correggere");
      log(`scrittura ${breve(op.id)} rifiutata dal Portale: da correggere`);
      return { esito: "rifiutata", stato: dc.stato };
    }
    if (r.esito === "incerta") {
      const quando = prossimaVerifica(t, op.tentativi);
      const dv = await repo.aggiorna(op.id, { stato: "da-verificare", ultimoEsito: "incerta", ultimaFamiglia: null, prossimoTentativo: quando }, t);
      log(`scrittura ${breve(op.id)} dall'esito incerto: verifica alle ${quando.toISOString()}, nessun rinvio`);
      return { esito: "incerta", stato: dv.stato };
    }
    return fallitaPrimaDellInvio(op, String(r.codice), t);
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

    // Interruttore generale: in pausa nessun tentativo per nessuno (scritture e verifiche comprese).
    const sw = o.interruttore ? await statoInterruttore(t) : null;
    if (sw && sw.stato === "pausa") return { fuoriOrario: false, interruttore: "pausa", provate: [], avvisi };

    const pronte = (await repo.pronte(t, 500)).sort(
      (a, b) =>
        Number(eUrgente(b, t)) - Number(eUrgente(a, t)) ||
        (a.prossimoTentativo?.getTime() ?? 0) - (b.prossimoTentativo?.getTime() ?? 0) ||
        a.createdAt.getTime() - b.createdAt.getTime(),
    );
    const perAzienda = new Map<string, Operazione[]>();
    for (const op of pronte) perAzienda.set(op.companyId, [...(perAzienda.get(op.companyId) ?? []), op]);
    // In riapertura lavorano solo le autoscuole già riaperte; ogni 2 min se ne aggiunge una (urgenti prima).
    if (sw && sw.stato === "riapertura") {
      const r = await riapriAPocoAPoco(sw, perAzienda, t);
      for (const c of [...perAzienda.keys()]) if (!r.has(c)) perAzienda.delete(c);
    }

    const provate: RiepilogoGiro["provate"] = [];
    // Autoscuole diverse in parallelo (sessioni e browser separati); dentro un'autoscuola UNA sola.
    await Promise.all(
      [...perAzienda.entries()].map(async ([companyId, ops]) => {
        if (await repo.inCorso(companyId)) return;
        if ((await fermoPerCredenziali(companyId)).fermo) return;
        const ultimo = await ultimoAccesso(companyId);
        if (ultimo && t.getTime() - ultimo < ritmoMs) return;
        for (const op of ops) {
          // Superata la scadenza si chiude «scaduta» con avviso (Tiziano #8), anche una scrittura da verificare:
          // per quella l'esito dice che forse è arrivata e va controllata a mano.
          if (op.scadenza && op.scadenza <= t) {
            const scaduta = await repo.aggiorna(op.id, { stato: "scaduta", prossimoTentativo: null, ...(op.stato === "da-verificare" ? { ultimoEsito: "scaduta-forse-arrivata" } : {}) }, t);
            log(`scaduta ${breve(op.id)} prima di partire`);
            await avvisa(scaduta, "scaduta");
            continue;
          }
          // Senza scrittore collegato (worker con le sole letture) le scritture restano dove sono, intatte.
          if (op.natura === "scrittura" && !o.scrittore) continue;
          const daStato = op.stato as PrendibileDa;
          const presa = await repo.prendi(op.id, t, daStato);
          if (!presa) continue;
          // Si riprende la sessione solo su un tentativo deciso dalla coda: dopo un'attesa a scalare
          // (tentativi > 1) o dopo le credenziali risalvate (l'ultimo esito era di famiglia C).
          const riprendi = presa.tentativi > 1 || presa.ultimaFamiglia === "C";
          // `primoTentativoAt` di PRIMA della presa: c'è già stato un tentativo (anche se la scala è ripartita).
          const r =
            presa.natura === "scrittura"
              ? await tentativoScrittura(presa, daStato, op.primoTentativoAt !== null, riprendi || daStato === "da-verificare")
              : await tentativo(presa, riprendi);
          provate.push({ id: op.id, companyId, ...r });
          registra({ companyId, at: now(), famiglia: (await repo.trova(op.id))?.ultimaFamiglia ?? null });
          return; // una sola per autoscuola per giro
        }
      }),
    );
    if (o.interruttore && provate.length) await valutaInterruttore(now());
    return { fuoriOrario: false, interruttore: sw?.stato, provate, avvisi };
  }

  // ——— Interruttore generale (piano 018 §4) ———

  async function scrivi(s: StatoInterruttore, cosa: string) {
    const ok = await o.interruttore!.scrivi(s);
    log(ok ? `interruttore: ${cosa}` : `interruttore: ${cosa} non scritto, cambiato nel frattempo (es. a mano): vale quello`);
    return ok;
  }

  /**
   * Stato all'inizio del giro. Fine di una pausa automatica: UN controllo leggero («Accesso ai servizi»)
   * su UNA autoscuola a turno fra le colpite. Bene → riapertura (quella è la prima riaperta); guasto o
   * blocco (A/B) → pausa doppia; un problema del solo account (C/D) non dice niente del Portale: al giro
   * dopo si prova l'autoscuola successiva. Una pausa a mano non finisce da sola.
   */
  async function statoInterruttore(t: Date): Promise<StatoInterruttore> {
    const s = await o.interruttore!.leggi();
    if (s.stato !== "pausa" || s.manuale || (s.finoA && t < s.finoA)) return s;
    if (!s.colpite.length) {
      await scrivi({ ...CHIUSO, pauseDiFila: s.pauseDiFila, ultimaRiapertura: t, versione: s.versione }, "fine pausa, nessuna autoscuola da provare: riaperto");
      return o.interruttore!.leggi();
    }
    const companyId = s.colpite[s.turno % s.colpite.length];
    const ultimo = await ultimoAccesso(companyId);
    if (ultimo && t.getTime() - ultimo < ritmoMs) return s; // anche la prova rispetta la pausa fra le letture
    ultimaProva.set(companyId, t.getTime());
    const prova = { id: `prova-${companyId}`, companyId, natura: "lettura", tipo: "servizi", parametri: null, tentativi: 2 } as unknown as Operazione;
    let esito: EsitoTentativo;
    try {
      esito = await entro(o.esegui(prova, { riprendi: true }), durataMaxMs);
    } catch (e) {
      esito = { ok: false, codice: e instanceof TentativoBloccato ? "sistema" : "escalation", errore: "prova" };
    }
    const codice = esito.ok ? null : esito.codice;
    const fam = codice ? comportamento(codice).famiglia : null;
    const dopo = now();
    registra({ companyId, at: dopo, famiglia: fam });
    if (fam === "A" || fam === "B") {
      const n = s.pauseDiFila + 1;
      const finoA = new Date(dopo.getTime() + durataPausa(n));
      const ok = await scrivi({ ...s, finoA, pauseDiFila: n, turno: s.turno + 1, motivo: "il Portale non risponde ancora" }, `prova su ${companyId.slice(0, 8)} non riuscita: pausa fino a ${finoA.toISOString()}`);
      if (ok) for (const c of s.colpite) await repo.spostaAzienda(c, finoA, "", dopo);
      return { ...s, stato: "pausa" };
    }
    if (fam) {
      await scrivi({ ...s, turno: s.turno + 1 }, `prova su ${companyId.slice(0, 8)} non conclusiva (${codice}): al giro dopo un'altra autoscuola`);
      return { ...s, stato: "pausa" };
    }
    await scrivi({ ...s, stato: "riapertura", finoA: null, riaperte: [companyId], ultimaRiapertura: dopo, turno: s.turno + 1 }, `prova su ${companyId.slice(0, 8)} riuscita: riapertura graduale`);
    return o.interruttore!.leggi();
  }

  /** Autoscuole ammesse in riapertura: le riaperte, più una nuova ogni 2 min (urgenti prima). Nessuna in attesa → chiuso. */
  async function riapriAPocoAPoco(s: StatoInterruttore, perAzienda: Map<string, Operazione[]>, t: Date): Promise<Set<string>> {
    const ammesse = new Set(s.riaperte);
    const inAttesa = [...perAzienda.entries()]
      .filter(([c]) => !ammesse.has(c))
      .sort(([, a], [, b]) => Number(b.some((x) => eUrgente(x, t))) - Number(a.some((x) => eUrgente(x, t))));
    if (!inAttesa.length) {
      await scrivi({ ...CHIUSO, pauseDiFila: s.pauseDiFila, ultimaRiapertura: t, versione: s.versione }, "riapertura finita: si lavora per tutti");
      return ammesse;
    }
    if (!s.ultimaRiapertura || t.getTime() - s.ultimaRiapertura.getTime() >= RIAPERTURA_OGNI_MS) {
      const c = inAttesa[0][0];
      ammesse.add(c);
      await scrivi({ ...s, riaperte: [...ammesse], ultimaRiapertura: t }, `riaperta ${c.slice(0, 8)} (${ammesse.size} in tutto)`);
    }
    return ammesse;
  }

  /** Dopo il giro: se tutte le autoscuole attive (≥ 2) hanno fallito per guasto o blocco → pausa per tutti. */
  async function valutaInterruttore(t: Date) {
    const v = valutaFinestra(eventi, t);
    if (!v.scatta) return;
    const s = await o.interruttore!.leggi();
    if (s.stato === "pausa") return;
    // Ricaduta entro un'ora dall'ultima riapertura: la pausa raddoppia (fino a 60 min).
    const ricaduta = s.ultimaRiapertura && t.getTime() - s.ultimaRiapertura.getTime() < PAUSA_MAX_MS;
    const n = ricaduta ? s.pauseDiFila + 1 : 1;
    const finoA = new Date(t.getTime() + durataPausa(n));
    const ok = await scrivi(
      { ...s, stato: "pausa", manuale: false, finoA, daQuando: t, motivo: "il Portale non risponde per nessuna autoscuola", colpite: v.attive, riaperte: [], pauseDiFila: n, aggiornatoDa: null },
      `PAUSA per tutti fino a ${finoA.toISOString()} (${v.attive.length} autoscuole, pausa n. ${n})`,
    );
    if (!ok) return;
    eventi = [];
    // Il «riproviamo alle» si sposta alla fine della pausa.
    for (const c of v.attive) await repo.spostaAzienda(c, finoA, "", t);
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
    corrente = e.giro().catch((err) => log(`giro della coda non riuscito: ${descriviErrore(err)}`));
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
