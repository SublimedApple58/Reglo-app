/**
 * REG-882 — sedute d'esame FINTE per lo sviluppo (mai in staging/prod):
 * righe costruite sulle 19 colonne vere della tabella SUPE e lette dallo
 * stesso parser delle letture vere. Date dal primo lunedì del mese dopo `today`.
 */
import { parseExamSessions, type ExamSessionRow } from "./parse";

const HEADERS = ["Sel.", "", "", "Data Ses.", "Limite Pren.", "Esame", "F.O", "Ufficio Prov.", "Loc.", "Aula", "Turni", "Turno perAssenti", "Esam.", "Cand. Poss.", "Cand. Pren.", "Cand. Poss. Aut.", "Cand. Pren. Aut.", "Desc. Località", "Stato"];

// [giorni dal primo lunedì del mese dopo, esame, località, aula, turni, posti, presi, posti aut., presi aut., descrizione]
const PIANO: [number, string, string, string, number, number, number, number, number, string][] = [
  [1, "GUIDA", "100", "1", 2, 16, 12, 4, 4, "TORINO NORD"],
  [3, "GUIDA", "100", "2", 2, 16, 9, 4, 1, "TORINO NORD"],
  [4, "QUIZ", "200", "3", 1, 30, 22, 6, 4, "TORINO CENTRO"],
  [7, "GUIDA", "310", "1", 1, 8, 5, 2, 0, "CHIERI"],
  [8, "GUIDA", "100", "1", 2, 16, 7, 4, 1, "TORINO NORD"],
  [8, "GUIDA", "120", "2", 1, 8, 3, 3, 0, "TORINO SUD"],
  [8, "QUIZ", "200", "3", 1, 30, 18, 6, 3, "TORINO CENTRO"],
  [10, "GUIDA", "100", "2", 2, 16, 16, 4, 4, "TORINO NORD"],
  [11, "GUIDA", "410", "1", 1, 8, 2, 2, 0, "PINEROLO"],
  [14, "GUIDA", "100", "1", 2, 16, 4, 4, 0, "TORINO NORD"],
  [15, "QUIZ", "200", "3", 1, 30, 11, 6, 2, "TORINO CENTRO"],
  [17, "GUIDA", "120", "2", 2, 16, 6, 4, 1, "TORINO SUD"],
  [18, "GUIDA", "310", "1", 1, 8, 8, 2, 2, "CHIERI"],
  [22, "GUIDA", "100", "1", 2, 16, 2, 4, 0, "TORINO NORD"],
  [24, "QUIZ", "200", "3", 1, 30, 5, 6, 0, "TORINO CENTRO"],
  [29, "GUIDA", "100", "2", 2, 16, 8, 4, 2, "TORINO NORD"],
  [31, "QUIZ", "200", "3", 1, 30, 14, 6, 3, "TORINO CENTRO"],
];

const it = (d: Date) => `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${d.getUTCFullYear()}`;

export function seduteFinte(today: Date): ExamSessionRow[] {
  const base = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 1));
  base.setUTCDate(base.getUTCDate() + ((8 - base.getUTCDay()) % 7)); // primo lunedì del mese dopo (giorno 0)
  const rows = PIANO.map(([g, esame, loc, aula, turni, cp, cpr, ca, capr, desc]) => {
    const d = new Date(base);
    d.setUTCDate(d.getUTCDate() + g);
    const dl = new Date(d);
    dl.setUTCDate(dl.getUTCDate() - 7);
    return ["", "", "XY", it(d), it(dl), esame, "N", "TO", loc, aula, String(turni), "", "1", String(cp), String(cpr), String(ca), String(capr), desc, "APERTA"];
  });
  return parseExamSessions({ headers: HEADERS, rows });
}
