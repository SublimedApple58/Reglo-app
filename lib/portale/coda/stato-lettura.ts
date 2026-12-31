/**
 * REG-882 piano 021 — lo STATO dell'ultima lettura di una pagina del gestionale (Sedute d'esame, Candidati,
 * Pagamenti), in una riga calma sotto il titolo. File puro: riceve le ultime operazioni della coda per i tipi
 * della pagina e la data della lettura salvata più recente. Orari sull'ora di Roma. Mai dettagli tecnici.
 */
import { famigliaDi } from "@/lib/portale/coda/famiglie";
import { FASCE, romaOra } from "@/lib/portale/coda/pianificatore";

export type OpStato = {
  stato: string;
  tentativi: number;
  ultimoEsito: string | null;
  ultimaFamiglia: string | null;
  ultimoTentativoAt: Date | string | null;
  prossimoTentativo: Date | string | null;
  updatedAt: Date | string;
};

export type StatoLettura = {
  /** `letta` · `in-corso` · `non-riuscita` · `credenziali` (serve il titolare) · `mai`. */
  tipo: "letta" | "in-corso" | "non-riuscita" | "credenziali" | "mai";
  testo: string;
  /** Quando sono stati letti i dati che si vedono («oggi alle 9:18»), se ci sono. */
  letti?: string | null;
};

const ATTIVE = ["in-coda", "in-corso", "da-verificare"];
const WD = ["domenica", "lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato"];
const MO = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];

const d = (x: Date | string) => (x instanceof Date ? x : new Date(x));

/** «9:12» a Roma. */
export function orario(x: Date | string): string {
  const m = romaOra(d(x)).minuto;
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
}

/** «oggi alle 9:12», «ieri alle 9:12», «lunedì 28 dicembre alle 9:12» (Roma). */
export function quando(x: Date | string, ora: Date): string {
  const g = romaOra(d(x)).giorno;
  const oggi = romaOra(ora).giorno;
  const ieri = romaOra(new Date(ora.getTime() - 86_400_000)).giorno;
  if (g === oggi) return `oggi alle ${orario(x)}`;
  if (g === ieri) return `ieri alle ${orario(x)}`;
  const [y, m, dd] = g.split("-").map(Number);
  const w = new Date(Date.UTC(y, m - 1, dd)).getUTCDay();
  return `${WD[w]} ${dd} ${MO[m - 1]} alle ${orario(x)}`;
}

/** Il prossimo giro programmato (fasce del pianificatore): «alle 14:00» oppure «domani alle 9:00». */
export function prossimoGiro(ora: Date): string {
  const { minuto } = romaOra(ora);
  const f = FASCE.find((x) => x.daMinuto > minuto);
  const hh = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
  return f ? `alle ${hh(f.daMinuto)}` : `domani alle ${hh(FASCE[0].daMinuto)}`;
}

/**
 * @param participio «Lette» (sedute) o «Letti» (candidati, pagamenti).
 * @param giroAcceso il giro programmato è acceso (allora si dice quando passa).
 */
export function statoLettura(o: { ops: OpStato[]; lettoAt: Date | string | null; ora: Date; participio: string; giroAcceso: boolean; mai?: string }): StatoLettura {
  const s = statoSenzaData(o);
  return { ...s, letti: o.lettoAt ? quando(o.lettoAt, o.ora) : null };
}

function statoSenzaData(o: { ops: OpStato[]; lettoAt: Date | string | null; ora: Date; participio: string; giroAcceso: boolean; mai?: string }): StatoLettura {
  const ops = [...o.ops].sort((a, b) => d(b.updatedAt).getTime() - d(a.updatedAt).getTime());
  const attiva = ops.find((x) => ATTIVE.includes(x.stato));
  if (attiva) {
    const f = attiva.ultimaFamiglia ?? (attiva.ultimoEsito ? famigliaDi(attiva.ultimoEsito) : null);
    if (attiva.tentativi > 0 && (f === "A" || f === "B") && attiva.ultimoTentativoAt) {
      const perche = f === "B" ? "il Portale ha fermato le richieste per un po'" : "il Portale non rispondeva";
      const poi = attiva.prossimoTentativo && d(attiva.prossimoTentativo).getTime() > o.ora.getTime() ? `Riproviamo noi alle ${orario(attiva.prossimoTentativo)}.` : "Riproviamo noi tra poco.";
      return { tipo: "non-riuscita", testo: `L'ultima lettura, ${quando(attiva.ultimoTentativoAt, o.ora)}, non è riuscita: ${perche}. ${poi}` };
    }
    return { tipo: "in-corso", testo: "Lettura in corso: i dati arrivano qui da soli." };
  }
  const ultima = ops[0];
  if (ultima && (ultima.stato === "da-sistemare" || (ultima.ultimaFamiglia ?? famigliaDi(ultima.ultimoEsito)) === "C") && ultima.stato !== "fatta") {
    return { tipo: "credenziali", testo: "Il Portale non accetta le credenziali salvate: controllale in Impostazioni › Portale." };
  }
  const lettaDopo = ultima && o.lettoAt ? d(o.lettoAt).getTime() >= d(ultima.updatedAt).getTime() - 60_000 : false;
  if (ultima && ultima.stato !== "fatta" && !lettaDopo) {
    const quandoKo = ultima.ultimoTentativoAt ?? ultima.updatedAt;
    const poi = o.giroAcceso ? "Riproviamo noi al prossimo giro." : "Puoi riprovare con «Aggiorna dal Portale».";
    return { tipo: "non-riuscita", testo: `L'ultima lettura, ${quando(quandoKo, o.ora)}, non è riuscita. ${poi}` };
  }
  // `mai`: il testo della pagina che non ha ancora letture (Pagamenti: «Non ancora letti dal Portale», piano 024)
  if (!o.lettoAt) return { tipo: "mai", testo: o.mai ?? "Ancora nessuna lettura dal Portale." };
  const giro = o.giroAcceso ? ` · il prossimo giro ${prossimoGiro(o.ora)}` : "";
  return { tipo: "letta", testo: `${o.participio} dal Portale ${quando(o.lettoAt, o.ora)}${giro}` };
}

/** Il giro programmato è acceso anche per il web (stessa variabile del worker). */
export const giroAccesoDaEnv = () => process.env.PORTALE_GIRO_LETTURE === "on";
