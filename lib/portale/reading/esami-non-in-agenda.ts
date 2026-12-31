/**
 * REG-882 piano 023, fase 3 — «Esame del Portale non in agenda» (foglio «N in sospeso» dell'agenda).
 *
 * Dalle letture `iscritti-sedute` (i NOSTRI candidati di ogni seduta approvata, per Marca Operativa) alle sedute
 * in cui almeno un nostro allievo è prenotato sul Portale ma non ha un esame dello stesso tipo in agenda quel
 * giorno. L'abbinamento passa SOLO dalla Marca Operativa della pratica: niente nomi né altri dati di persone.
 * Reglo non crea niente da solo: il foglio propone «Mettilo in agenda».
 *
 * File PURO, niente DB e niente import di valori del bot: si prova con gli unitari.
 */
import type { IscrittiSeduta } from "@/lib/portale/bot/flussi/supe";

export type LetturaIscritti = { valore: unknown; lettoAt: Date | string };

export type EsamePortaleNonInAgenda = {
  /** Chiave stabile della seduta (giorno, tipo, ufficio, località, fascia). */
  id: string;
  kind: "driving" | "theory";
  /** Giorno della seduta, `aaaa-mm-gg`. */
  date: string;
  /** Dove, come lo scrive il Portale ma leggibile («Motorizzazione Di Torino»). */
  where: string | null;
  /** I nostri allievi prenotati in quella seduta che non hanno l'esame in agenda, nell'ordine del Portale. */
  studentIds: string[];
};

/** «MOTORIZZAZIONE DI TORINO» → «Motorizzazione di Torino» (articoli e preposizioni minuscoli, tranne in testa). */
const title = (s: string) =>
  s
    .toLowerCase()
    .replace(/(^|[\s'-])\S/g, (c) => c.toUpperCase())
    .replace(/(?!^)\b(Di|Del|Della|Dei|Da|E|In|Al|Alla|Sul|Sulla)\b/g, (w) => w.toLowerCase());

/** «gg/mm/aaaa» → «aaaa-mm-gg»; altro = null. */
const dataIso = (s: string | undefined | null): string | null => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec((s ?? "").trim());
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
};

/** Stesso criterio delle sedute (`rigaDaSedutaApprovata`): GUIDA → guida, QUIZ/teoria → teoria. */
export const kindDellEsame = (esame: string): "driving" | "theory" | null => {
  const e = esame.toLowerCase();
  return /guid|pratic/.test(e) ? "driving" : /quiz|teori|scritt|oral/.test(e) ? "theory" : null;
};

const norm = (m: string) => m.replace(/\s+/g, "").toUpperCase();

export function esamiNonInAgenda(o: {
  letture: LetturaIscritti[];
  /** Pratiche dell'autoscuola con Marca Operativa (una per allievo: la più recente vince). */
  pratiche: { studentId: string; marcaOperativa: string | null }[];
  /** Esami in agenda non annullati: allievo, tipo e giorno (`aaaa-mm-gg`, ora di Roma). */
  esamiInAgenda: { studentId: string; kind: "driving" | "theory"; day: string }[];
  /** Oggi, `aaaa-mm-gg` (Roma): le sedute passate non si propongono. */
  oggi: string;
}): EsamePortaleNonInAgenda[] {
  const perMarca = new Map<string, string>();
  for (const p of o.pratiche) if (p.marcaOperativa?.trim() && !perMarca.has(norm(p.marcaOperativa))) perMarca.set(norm(p.marcaOperativa), p.studentId);
  const inAgenda = new Set(o.esamiInAgenda.map((e) => `${e.studentId}|${e.kind}|${e.day}`));

  // la stessa seduta letta più volte tiene la lettura più recente
  const ordinate = [...o.letture].sort((a, b) => new Date(b.lettoAt).getTime() - new Date(a.lettoAt).getTime());
  const viste = new Map<string, EsamePortaleNonInAgenda>();
  for (const l of ordinate) {
    const sedute = (l.valore as { sedute?: unknown } | null)?.sedute;
    if (!Array.isArray(sedute)) continue;
    for (const s of sedute as IscrittiSeduta[]) {
      if (!s || typeof s !== "object" || !Array.isArray(s.nostri)) continue;
      const date = dataIso(s.data);
      const kind = kindDellEsame(s.esame ?? "");
      if (!date || !kind || date < o.oggi) continue;
      const id = [date, kind, s.ufficio, s.localita, s.fascia].map((x) => (x ?? "").trim()).join("|");
      if (viste.has(id)) continue;
      const studentIds: string[] = [];
      for (const c of s.nostri) {
        const st = c?.marcaOperativa ? perMarca.get(norm(c.marcaOperativa)) : undefined;
        if (st && !studentIds.includes(st) && !inAgenda.has(`${st}|${kind}|${date}`)) studentIds.push(st);
      }
      const where = (s.descrizioneLocalita ?? "").trim();
      viste.set(id, { id, kind, date, where: where ? title(where) : null, studentIds });
    }
  }
  return [...viste.values()].filter((x) => x.studentIds.length > 0).sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}
