import fs from "node:fs";
import path from "node:path";

/**
 * La guardia di REG-1005.
 *
 * Fino a dicembre 2026 «esame» voleva dire una cosa sola: l'esame di guida.
 * Con l'esame di teoria (`type = "esame_teoria"`) ogni `"esame"` letterale
 * diventa una domanda: vale per entrambi gli esami o solo per la guida?
 * Sbagliare costa caro (un allievo patentato dopo il quiz, un esame di teoria
 * «da pagare» o scambiabile come una guida).
 *
 * Da qui la regola: i letterali si scrivono solo in `lib/autoscuole/exam-kind.ts`.
 * Quelli rimasti sono **contati per file**: ognuno è stato guardato e vale
 * davvero «solo esame di guida» (o è un valore di un altro dominio, es. i KPI).
 * Se ne aggiungi uno, il test fallisce: usa `isAnyExam` / `isDrivingExam` /
 * `ANY_EXAM_TYPES` / `DRIVING_EXAM_TYPE`. Se ne togli uno, abbassa il numero qui.
 */

const ROOT = path.resolve(__dirname, "../../..");
const SORGENTI = ["lib", "app", "components", "hooks", "atoms", "types"];
const MODULO = "lib/autoscuole/exam-kind.ts";

/** File → letterali ammessi. Motivo per gruppo, sopra ogni blocco. */
const AMMESSI: Record<string, number> = {
  // Solo esame di guida: Road Exam, esaminatori, PATENTATO, precedenza,
  // «pronto per l'esame», slot dell'esame di guida.
  "lib/actions/autoscuole.actions.ts": 2,
  "lib/autoscuole/exam-priority.ts": 1,
  "lib/autoscuole/road/service.ts": 4,
  // Job Trigger (promemoria e nudge): si toccano solo col deploy dei job,
  // con l'ok di Tiziano (vedi plans/agenda/003-reg-1005-esame-teoria-pratica.md).
  "lib/autoscuole/communications.ts": 1,
  "lib/autoscuole/exam-ready-nudge.ts": 1,
  "lib/actions/autoscuola-communications.actions.ts": 2,
  // Testi e helper già legati alla sola guida o ai suoi tipi.
  "lib/autoscuole/exam-print.ts": 1,
  "lib/autoscuole/operational-cancellation.ts": 1,
  "lib/autoscuole/weekly-lessons.ts": 1,
  // Chiavi dei KPI del backoffice (dominio a sé, non il tipo d'appuntamento).
  "lib/backoffice/kpi-math.ts": 2,
  // Interfaccia web (agenda, scheda allievo, consorzio, demo).
  "components/agenda-v3/AgendaV3Page.tsx": 7,
  "components/agenda-v3/DetailPanel.tsx": 1,
  "components/agenda-v3/Grid.tsx": 2,
  "components/agenda-v3/MovePanel.tsx": 3,
  "components/agenda-v3/NewPanel.tsx": 4,
  "components/agenda-v3/model.ts": 2,
  "components/agenda-v3/toolbar.tsx": 1,
  "components/pages/Autoscuole/AgendaExamPrint.tsx": 2,
  "components/pages/Autoscuole/AutoscuoleAgendaPage.tsx": 4,
  "components/pages/Autoscuole/AutoscuoleCommunicationsPage.tsx": 3,
  "components/pages/Autoscuole/AutoscuoleStudentsPage.tsx": 2,
  "components/pages/Autoscuole/EditAppointmentDialog.tsx": 2,
  "components/pages/Autoscuole/locked/AffiliateAgendaPage.tsx": 1,
  "components/pages/Autoscuole/locked/LockedPlusTip.tsx": 1,
  "components/pages/Autoscuole/locked/LockedSection.tsx": 1,
  "components/pages/Autoscuole/locked/demo-agenda.ts": 1,
  "components/pages/Backoffice/kpi/KpiCharts.tsx": 1,
  "components/pages/Consorzio/ConsorzioBillingPage.tsx": 1,
  "components/pages/Consorzio/ConsorzioStudentDrawer.tsx": 1,
  "components/pages/Consorzio/PricingApplyDialog.tsx": 1,
  "components/pages/QuizStats/QuizStudentStatsPage.tsx": 1,
  "components/students-v2/dialog/StudentDialog.tsx": 3,
  // REG-882 piano 023: il tipo di pannello «esame» di «Nuovo esame» (guida o teoria si sceglie dentro, in
  // «Che esame») e la chiave `esame` della vista del Portale; non sono tipi d'appuntamento.
  "components/students-v2/StudentsV2Page.tsx": 1,
  "lib/portale/vista-allievo.ts": 1,
  // REG-1012: testo «1 esame» del dialogo che elimina un istruttore.
  "lib/autoscuole/instructor-removal-impact.ts": 1,
};

const elenca = (dir: string): string[] => {
  const base = path.join(ROOT, dir);
  if (!fs.existsSync(base)) return [];
  const out: string[] = [];
  for (const entry of fs.readdirSync(base, { withFileTypes: true })) {
    const rel = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...elenca(rel));
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(rel);
  }
  return out;
};

const conta = (rel: string) =>
  (fs.readFileSync(path.join(ROOT, rel), "utf8").match(/(["'`])esame\1/g) ?? []).length;

describe("REG-1005: ogni \"esame\" letterale è classificato", () => {
  const trovati = new Map<string, number>();
  for (const rel of SORGENTI.flatMap(elenca)) {
    if (rel === MODULO) continue;
    const n = conta(rel);
    if (n) trovati.set(rel, n);
  }

  it("nessun file supera i letterali ammessi", () => {
    const fuori = [...trovati]
      .filter(([rel, n]) => n > (AMMESSI[rel] ?? 0))
      .map(([rel, n]) => `${rel}: ${n} (ammessi ${AMMESSI[rel] ?? 0})`);
    expect(fuori).toEqual([]);
  });

  it("l'elenco degli ammessi non resta più largo del codice", () => {
    const larghi = Object.entries(AMMESSI)
      .filter(([rel, n]) => (trovati.get(rel) ?? 0) < n)
      .map(([rel, n]) => `${rel}: ammessi ${n}, trovati ${trovati.get(rel) ?? 0}`);
    expect(larghi).toEqual([]);
  });
});
