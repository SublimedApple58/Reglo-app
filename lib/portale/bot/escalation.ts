/**
 * REG-882 — escalation del bot all'agente supervisore (piano 016, fase 2; decisione 9 del piano 015).
 *
 * Il bot non improvvisa: quando trova una pagina, un messaggio o una tabella che non conosce, si ferma e
 * prepara un'escalation esplicita con il contesto e la cattura MASCHERATA. Non riprova e non prova strade
 * diverse: decide l'agente (fase 4 del piano 015). Niente valori in chiaro: struttura e testi passano da
 * `maskPersonalText` e dai nomi da coprire; la schermata è presa con la pagina coperta.
 */
import type { Page } from "@playwright/test";

import { catturaMascherata, mascheraMaiuscole, mascheraTesto, testoPaginaMascherato, type StrutturaMascherata } from "@/lib/portale/reading/percorso";

import type { CodiceEsito } from "./esiti";

export type BotEscalation = {
  /** Perché si chiede all'agente (codice del catalogo: `escalation`, `captcha`, `login`). */
  esito: CodiceEsito;
  flusso: string;
  /** Il passo del flusso e il motivo, già mascherati. */
  motivo: string;
  /** Percorso della pagina (senza query: i parametri possono portare dati). */
  percorso: string | null;
  titolo: string | null;
  struttura: StrutturaMascherata | null;
  /** Schermata della pagina coperta, in memoria (base64). Null se la maschera non bastava o mancava la pagina. */
  catturaPng: string | null;
  motivoSenzaCattura: string | null;
  /** Testo della pagina, mascherato (`testoPaginaMascherato`): si salva su file a ogni escalation (Hiro 30/12). */
  testo: string | null;
  /** Ultimi passi del flusso (già mascherati), per capire come ci si è arrivati. */
  passi: string[];
  quando: string;
};

export async function preparaEscalation(p: {
  page: Page | null;
  esito: CodiceEsito;
  flusso: string;
  motivo: string;
  passi: string[];
  nomiDaMascherare?: string[];
  now?: () => Date;
}): Promise<BotEscalation> {
  const quando = (p.now?.() ?? new Date()).toISOString();
  // Motivo, passi e titolo possono riportare un messaggio del Portale: anche le parole in maiuscolo fuori dal vocabolario noto.
  const m = (t: string) => mascheraMaiuscole(mascheraTesto(t, p.nomiDaMascherare ?? []));
  const base = { esito: p.esito, flusso: p.flusso, motivo: m(p.motivo), passi: p.passi.slice(-20).map(m), quando };
  if (!p.page || p.page.isClosed()) return { ...base, percorso: null, titolo: null, struttura: null, catturaPng: null, motivoSenzaCattura: "nessuna pagina aperta", testo: null };
  let percorso: string | null = null;
  try {
    percorso = new URL(p.page.url()).pathname;
  } catch {
    percorso = null;
  }
  const titolo = await p.page.title().then(m).catch(() => null);
  // Il testo PRIMA della cattura: la cattura copre la pagina e poi la rimette com'era.
  const testo = await testoPaginaMascherato(p.page, p.nomiDaMascherare ?? []).catch(() => null);
  const c = await catturaMascherata(p.page, p.nomiDaMascherare ?? []).catch(() => ({ struttura: null, png: null, motivoSenzaPng: "cattura non riuscita" }));
  const struttura = c.struttura ? { ...c.struttura, messaggi: c.struttura.messaggi.map(mascheraMaiuscole) } : null;
  return { ...base, percorso, titolo, struttura, catturaPng: c.png ? c.png.toString("base64") : null, motivoSenzaCattura: c.motivoSenzaPng, testo };
}
