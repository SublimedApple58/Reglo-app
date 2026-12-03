/**
 * REG-830 — testi dell'avviso «un collega ha modificato una tua guida».
 * Puro: lo usano la push (`lesson-sheet-save.ts`) e i test. L'elenco notifiche
 * dell'app ricostruisce gli stessi testi dai dati (`fields`, `presence`).
 */
import { formatDateShort, formatTimeShort } from "@/lib/autoscuole/exam-notifications";

export const LESSON_EDITED_KIND = "lesson_edited_by_colleague";

/** Risposta del salvataggio quando serve la conferma «non l'hai fatta tu». */
export const OTHER_INSTRUCTOR_CONFIRM_CODE = "OTHER_INSTRUCTOR_CONFIRM";

/** `road` (REG-832): le segnalazioni Road della guida, modificate a guida finita. */
export const LESSON_EDIT_FIELDS = ["presence", "payment", "evaluation", "notes", "types", "road"] as const;
export type LessonEditField = (typeof LESSON_EDIT_FIELDS)[number];

const FIELD_WORD: Record<LessonEditField, string> = {
  presence: "presenza",
  payment: "pagamento",
  evaluation: "pagellino",
  notes: "nota",
  types: "tipo di guida",
  road: "segnalazioni",
};

/** «presenza», «presenza e pagamento», «presenza, pagamento e nota». */
const joinWords = (words: string[]) =>
  words.length <= 1
    ? words[0] ?? ""
    : `${words.slice(0, -1).join(", ")} e ${words[words.length - 1]}`;

const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;

export function lessonEditedText(input: {
  actorName: string;
  studentName: string;
  startsAt: Date;
  fields: LessonEditField[];
  presence: "checked_in" | "no_show" | null;
}): { title: string; body: string } {
  const when = `${formatDateShort(input.startsAt)}, ${formatTimeShort(input.startsAt)}`;
  const title = `Guida di ${input.studentName} modificata`;
  // In ordine fisso, così il testo non dipende da come arriva la richiesta.
  const fields = LESSON_EDIT_FIELDS.filter((f) => input.fields.includes(f));
  if (fields.length === 1) {
    const only = fields[0];
    if (only === "presence" && input.presence) {
      const word = input.presence === "no_show" ? "assente" : "presente";
      return { title, body: `${input.actorName} ha segnato ${firstName(input.studentName)} ${word} alla guida di ${when}.` };
    }
    if (only === "evaluation") {
      return { title, body: `${input.actorName} ha compilato il pagellino della guida di ${when}.` };
    }
    if (only === "road") {
      return { title, body: `${input.actorName} ha modificato le segnalazioni della guida di ${when}.` };
    }
  }
  const what = joinWords(fields.map((f) => FIELD_WORD[f]));
  return { title, body: `${input.actorName} ha cambiato ${what} della guida di ${when}.` };
}
