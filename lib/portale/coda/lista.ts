/**
 * REG-882 piano 018 fase 6 — una LISTA di letture sul Portale vero, una dopo l'altra, nella stessa sessione
 * (Hiro 30/12): un'escalation su UNA lettura non ferma più tutta la lista, si passa alla lettura dopo.
 * Si ferma tutto solo per un 403, una sessione persa o un errore di accesso; per sicurezza anche per il
 * Portale giù (regola della notte del 30/12: niente tentativi a raffica) e per ogni stato inatteso.
 *
 * La lista mette in coda una lettura alla volta e guarda lo stato dell'operazione nel registro (non il log):
 * la esegue il worker ai suoi giri. Funzioni pure + un esecutore con dipendenze passate da fuori, così la
 * stessa logica gira sul DB dev (`scripts/gestionale/reg882-lista.ts`) e sul Portale finto nelle prove.
 */
import type { Operazione } from "@/lib/portale/coda/repo";

export type Decisione =
  | { cosa: "attendi" }
  | { cosa: "avanti"; esito: "fatta" | "saltata"; perche: string }
  | { cosa: "ferma-tutto"; perche: string };

/**
 * Esiti di famiglia D che fermano lo stesso tutta la lista: sono errori di ACCESSO (login dal motivo
 * sconosciuto, captcha), non della singola lettura.
 */
const D_CHE_FERMANO = new Set(["login", "captcha"]);

/** Cosa fa la lista dopo aver guardato l'operazione della lettura in corso. */
export function decisioneDopo(op: Pick<Operazione, "stato" | "ultimoEsito" | "ultimaFamiglia" | "tentativi">): Decisione {
  const esito = op.ultimoEsito ?? "-";
  switch (op.stato) {
    case "fatta":
      return { cosa: "avanti", esito: "fatta", perche: "fatta" };
    case "in-corso":
      return { cosa: "attendi" };
    case "in-coda":
      // Mai provata: si aspetta il giro. Già provata e rimessa in coda (A o B): niente secondo tentativo.
      if (!op.tentativi) return { cosa: "attendi" };
      return { cosa: "ferma-tutto", perche: `riprogrammata dopo «${esito}» (famiglia ${op.ultimaFamiglia ?? "?"}): niente nuovi tentativi` };
    case "ferma":
      if (op.ultimaFamiglia === "D" && !D_CHE_FERMANO.has(esito)) return { cosa: "avanti", esito: "saltata", perche: `ferma «${esito}» (famiglia D): si passa alla lettura dopo` };
      return { cosa: "ferma-tutto", perche: `ferma «${esito}» (famiglia ${op.ultimaFamiglia ?? "?"})` };
    case "da-sistemare":
      return { cosa: "ferma-tutto", perche: `accesso da sistemare («${esito}»)` };
    default:
      return { cosa: "ferma-tutto", perche: `stato inatteso «${op.stato}» («${esito}»)` };
  }
}

export type VoceLista = {
  tipo: string;
  parametri: Record<string, unknown>;
  /** La voce non parte se una lettura prima ha già scritto nel log una riga così (es. «nostro candidato trovato»). */
  saltaSeNelLog?: string;
};

export type RisultatoVoce = { tipo: string; opId: string | null; esito: "fatta" | "saltata" | "ferma-tutto" | "non-partita" | "non-serve"; perche: string };

export type DipendenzeLista = {
  accoda: (v: VoceLista) => Promise<{ id: string }>;
  leggi: (id: string) => Promise<Pick<Operazione, "stato" | "ultimoEsito" | "ultimaFamiglia" | "tentativi"> | null>;
  /** Aspetta prima di rileggere (sul vero: qualche secondo; nelle prove: fa girare la coda). */
  attendi: () => Promise<void>;
  /** Le righe di log scritte dalle letture di questa lista (per `saltaSeNelLog`). */
  righeDelLog?: () => Promise<string[]>;
  /** Controlli di sicurezza fra un'attesa e l'altra (worker vivo, disco, batteria): un testo = ferma tutto. */
  controlli?: () => Promise<string | null>;
  /** Quante attese al massimo per una lettura (sul vero 90 × 10 s = 15 min) prima di fermare tutto. */
  maxAttese: number;
  log?: (l: string) => void;
};

/** Esegue la lista; si ferma alla prima decisione «ferma-tutto». Le voci dopo uno stop sono «non-partita». */
export async function eseguiLista(voci: VoceLista[], d: DipendenzeLista): Promise<{ fermata: string | null; risultati: RisultatoVoce[] }> {
  const log = d.log ?? (() => undefined);
  const risultati: RisultatoVoce[] = [];
  let fermata: string | null = null;
  for (const v of voci) {
    if (fermata) {
      risultati.push({ tipo: v.tipo, opId: null, esito: "non-partita", perche: "lista fermata prima" });
      continue;
    }
    if (v.saltaSeNelLog && d.righeDelLog) {
      const re = new RegExp(v.saltaSeNelLog, "i");
      if ((await d.righeDelLog()).some((l) => re.test(l))) {
        risultati.push({ tipo: v.tipo, opId: null, esito: "non-serve", perche: `già nel log: ${v.saltaSeNelLog}` });
        log(`non serve: ${v.tipo} (${v.saltaSeNelLog} già nel log)`);
        continue;
      }
    }
    const { id } = await d.accoda(v);
    log(`in coda: ${v.tipo} ${id.slice(-8)}`);
    let decisione: Decisione = { cosa: "attendi" };
    for (let i = 0; i < d.maxAttese && decisione.cosa === "attendi"; i++) {
      const problema = await d.controlli?.();
      if (problema) {
        decisione = { cosa: "ferma-tutto", perche: problema };
        break;
      }
      await d.attendi();
      const op = await d.leggi(id);
      decisione = op ? decisioneDopo(op) : { cosa: "ferma-tutto", perche: "operazione sparita dal registro" };
    }
    if (decisione.cosa === "attendi") decisione = { cosa: "ferma-tutto", perche: "nessun esito nel tempo massimo" };
    if (decisione.cosa === "ferma-tutto") {
      fermata = `${v.tipo}: ${decisione.perche}`;
      risultati.push({ tipo: v.tipo, opId: id, esito: "ferma-tutto", perche: decisione.perche });
      log(`STOP DELLA LISTA: ${fermata}`);
    } else {
      risultati.push({ tipo: v.tipo, opId: id, esito: decisione.esito, perche: decisione.perche });
      log(`${decisione.esito === "fatta" ? "fatta" : "SALTATA"}: ${v.tipo} ${id.slice(-8)} (${decisione.perche})`);
    }
  }
  if (!fermata) log("FINE LISTA");
  return { fermata, risultati };
}
