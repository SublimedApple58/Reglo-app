/**
 * REG-868 — «Da fare oggi» della segreteria (anteprime REG-844, w04–w05).
 * File puro: dalle viste dei fascicoli degli allievi in corso tira fuori tre
 * gruppi.
 *
 * - `ready`: fascicoli completi che aspettano solo il via (REG-866);
 * - `toReview`: allievi con qualcosa che la segreteria deve confermare;
 * - `expiring`: certificato medico, foglio rosa e documenti scaduti o vicini
 *   alla scadenza;
 * - `sentBack`: voci rimandate all'allievo («Chiedi di rifare») che aspettano
 *   lui. Non sono cose da fare per la segreteria, quindi non entrano nel
 *   numero accanto a «Da fare oggi»: stanno in una sezione a parte, per non
 *   confonderle né con ciò che manca né con ciò che è da confermare.
 *
 * «Pronte per la Motorizzazione» non è qui: arriva con REG-916. I solleciti
 * («sollecito mandato ieri») nemmeno: sono un altro task (F1.14).
 */
import { romeDay } from "@/lib/autoscuole/student-checks/app-dossier";

import { dayLabel, type StaffFascicolo } from "./staff-view";

/** Documenti e certificato: si mostrano da 30 giorni prima. */
export const TODO_EXPIRY_DAYS = 30;
/** Il foglio rosa da 60: per fissare un esame serve più margine. */
export const TODO_PINK_SHEET_DAYS = 60;
/** Una scadenza passata da più di così non è più «oggi»: è un dato vecchio. */
export const TODO_EXPIRED_KEEP_DAYS = 60;

/** `firstName` e `lastName` servono all'avatar e all'ordine dei nomi scelto dall'autoscuola. */
export type TodoPerson = {
  studentId: string;
  name: string;
  firstName: string;
  lastName: string;
  /** La fase di adesso: chi ne ha già una la tiene quando gli si dà il via (REG-965). */
  phase?: string | null;
  /** REG-981: il via dato dalla scheda a fascicolo incompleto, cosa manca (per il dialog). */
  goNote?: string | null;
};

export type FascicoloTodo = {
  /** Il numero accanto a «Da fare oggi». */
  count: number;
  ready: TodoPerson[];
  /** Aspettano il via ma il fascicolo non è completo: il via resta spento (REG-965). */
  notReady: Array<TodoPerson & { what: string }>;
  toReview: Array<TodoPerson & { reason: string }>;
  /** `date` (`YYYY-MM-DD`) serve alla campanella: la riga dice «quando», la notifica il giorno. */
  expiring: Array<TodoPerson & { what: string; when: string; strong: boolean; date: string }>;
  /**
   * Rimandate all'allievo: `what` = cosa e perché, `since` = «Oggi», «Ieri», «Da 3 giorni».
   * `canRevoke` (REG-981): ha il via, la segreteria glielo può togliere.
   */
  sentBack: Array<TodoPerson & { what: string; since: string; canRevoke: boolean }>;
  /**
   * REG-882 piano 023, fase 4: allievi con «Esame da prenotare» (il Portale dice prenotabile, l'agenda non ha l'esame).
   * Lo aggiunge la GET `fascicolo-todo`; non entra in `count` (la campanella resta quella dei fascicoli).
   */
  esamiDaPrenotare?: string[];
};

export type FascicoloTodoStudent = {
  view: StaffFascicolo;
  firstName: string;
  lastName: string;
  /** `YYYY-MM-DD` */
  pinkSheetExpiresAt: string | null;
  medicalExpiresAt: string | null;
  /** Documenti dell'allievo, dal più recente. */
  documents: Array<{ kind: string; documentType: string | null; expiresAt: string | null }>;
};

const DOCUMENT_NAMES: Record<string, { label: string; feminine: boolean }> = {
  identity_card: { label: "Carta d'identità", feminine: true },
  paper_identity_card: { label: "Carta d'identità", feminine: true },
  passport: { label: "Passaporto", feminine: false },
  driving_license: { label: "Patente", feminine: true },
};

const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/** «Scaduta», «Oggi», «Tra 9 giorni», «20 gennaio»: in nero ciò che stringe. */
export function expiryLabel(date: string, today: string, feminine: boolean): { when: string; strong: boolean } {
  const days = daysBetween(today, date);
  if (days < 0) return { when: feminine ? "Scaduta" : "Scaduto", strong: true };
  if (days === 0) return { when: "Oggi", strong: true };
  if (days === 1) return { when: "Domani", strong: true };
  if (days <= 14) return { when: `Tra ${days} giorni`, strong: true };
  // Vicina ma a cavallo d'anno («20 gennaio»): l'anno non serve, si capisce.
  return { when: dayLabel(date, days < 300 ? date : today), strong: false };
}

const MISSING_NAMES: Record<string, string> = {
  personal_data: "dati anagrafici",
  tax_code: "codice fiscale",
  identity_document: "documento d'identità",
  residence: "residenza",
  photo_signature: "foto e firma",
  medical_certificate: "certificato medico",
  contract: "contratto e privacy",
  guardian: "firma del genitore",
};

/** «Mancano: documento d'identità, certificato medico» — perché il via è ancora spento. */
function missingLine(view: StaffFascicolo): string {
  const names = view.missing.map((key) => MISSING_NAMES[key]).filter(Boolean);
  if (!names.length) return "Una voce rimandata all'allievo";
  return `${names.length === 1 ? "Manca" : "Mancano"}: ${names.join(", ")}`;
}

export function buildFascicoloTodo(students: FascicoloTodoStudent[], now: Date = new Date()): FascicoloTodo {
  const today = romeDay(now);
  const ready: FascicoloTodo["ready"] = [];
  const notReady: FascicoloTodo["notReady"] = [];
  const toReview: FascicoloTodo["toReview"] = [];
  const expiring: FascicoloTodo["expiring"] = [];
  const waiting: Array<FascicoloTodo["sentBack"][number] & { day: string }> = [];

  const inWindow = (date: string | null, window: number): date is string => {
    if (!date) return false;
    const days = daysBetween(today, date);
    return days <= window && days >= -TODO_EXPIRED_KEEP_DAYS;
  };

  for (const student of students) {
    // Piano 012 (Tiziano, 26/12/2026): un già iscritto «non disturbarli» senza
    // attivazione né richieste non sta nei «Da fare», scadenze comprese.
    if (student.view.scope === "off") continue;
    const person: TodoPerson = {
      studentId: student.view.studentId,
      name: student.view.studentName,
      firstName: student.firstName,
      lastName: student.lastName,
      phase: student.view.studentPhase,
    };
    for (const redo of student.view.sentBack) {
      const days = daysBetween(redo.requestedDay, today);
      waiting.push({
        ...person,
        what: redo.message,
        since: days <= 0 ? "Oggi" : days === 1 ? "Ieri" : `Da ${days} giorni`,
        canRevoke: student.view.canRevoke,
        day: redo.requestedDay,
      });
    }
    if (student.view.reviewSummary) toReview.push({ ...person, reason: student.view.reviewSummary });
    else if (student.view.lead.kind === "go" && student.view.lead.complete) ready.push(person);
    else if (student.view.lead.kind === "go") notReady.push({ ...person, what: missingLine(student.view) });

    const add = (what: string, date: string, feminine: boolean) =>
      expiring.push({ ...person, what, date, ...expiryLabel(date, today, feminine) });

    // Il certificato serve per presentare la domanda: con il foglio rosa già
    // segnato la sua scadenza non è più una cosa da fare.
    if (!student.pinkSheetExpiresAt && inWindow(student.medicalExpiresAt, TODO_EXPIRY_DAYS)) {
      add("Certificato medico", student.medicalExpiresAt, false);
    }
    if (inWindow(student.pinkSheetExpiresAt, TODO_PINK_SHEET_DAYS)) add("Foglio rosa", student.pinkSheetExpiresAt, false);

    const seen = new Set<string>();
    for (const doc of student.documents) {
      if (seen.has(doc.kind)) continue;
      seen.add(doc.kind);
      if (!inWindow(doc.expiresAt, TODO_EXPIRY_DAYS)) continue;
      const name =
        doc.kind === "residence_permit"
          ? { label: "Permesso di soggiorno", feminine: false }
          : (DOCUMENT_NAMES[doc.documentType ?? ""] ?? { label: "Documento d'identità", feminine: false });
      add(name.label, doc.expiresAt, name.feminine);
    }
  }

  const byName = (a: TodoPerson, b: TodoPerson) => a.name.localeCompare(b.name, "it");
  expiring.sort((a, b) => a.date.localeCompare(b.date) || byName(a, b));
  ready.sort(byName);
  notReady.sort(byName);
  toReview.sort(byName);
  const sentBack = waiting.sort((a, b) => a.day.localeCompare(b.day) || byName(a, b)).map(({ day: _day, ...item }) => item);
  return { count: ready.length + toReview.length + expiring.length, ready, notReady, toReview, expiring, sentBack };
}
