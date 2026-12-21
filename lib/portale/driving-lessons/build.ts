/**
 * Esercitazioni di guida da registrare sul Portale (REG-882, piano 014). File
 * puro: dalle guide fatte in Reglo dopo il foglio rosa ai campi del servizio
 * `inserimentoEsercitazioniGuida` (WSDL `DatiEsercitazioniGuidaInserimentoType`):
 * marca operativa della pratica + fino a 12 esercitazioni, ognuna con tipo,
 * ora progressiva (1–4), codici dell'autoscuola, targa (≤ 8), data, ora di
 * inizio (HH:MM), durata (30/60/90/120), nome e cognome dell'istruttore.
 *
 * Guide obbligatorie per la B: 4 ore su strade extraurbane, 1 in autostrada,
 * 1 di notte. Il tipo A/B/C del WSDL non è documentato (🟡): nella vista si
 * mostrano le parole, la lettera si fissa in W0 sul form vero.
 * Le etichette sono quelle del WSDL (🟡), da tarare in W0.
 */
import {
  field,
  issuesOf,
  italianDate,
  officeField,
  operatorField,
  sendReason,
  type PortalePreview,
  type PreviewCodes,
  type PreviewField,
  type PreviewGroup,
  type PreviewPortale,
} from "@/lib/portale/preview";

export type LessonKind = "extraurbano" | "autostrada" | "notturna";

/** Ore obbligatorie per tipo (patente B). */
export const REQUIRED_LESSONS: Record<LessonKind, number> = { extraurbano: 4, autostrada: 1, notturna: 1 };
export const LESSON_LABEL: Record<LessonKind, string> = {
  extraurbano: "Extraurbana",
  autostrada: "Autostrada",
  notturna: "Notturna",
};
const LESSON_MISSING: Record<LessonKind, (n: number) => string> = {
  extraurbano: (n) => (n === 1 ? "Da fare: 1 guida extraurbana" : `Da fare: ${n} guide extraurbane`),
  autostrada: () => "Da fare: la guida in autostrada",
  notturna: () => "Da fare: la guida notturna",
};
const DURATIONS = [30, 60, 90, 120];

export type DoneLesson = {
  id: string;
  kind: LessonKind;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:MM
  minutes: number;
  plate: string | null;
  instructor: { name: string; firstName: string | null; lastName: string | null } | null;
};

export type DrivingLessonsInput = {
  today: string;
  caseId: string;
  category: string | null;
  marcaOperativa: string | null;
  pinkSheet: { issuedAt: string | null; expiresAt: string | null } | null;
  /** Guide fatte dopo il foglio rosa, in ordine di data. */
  lessons: DoneLesson[];
  codes: PreviewCodes;
  portale: PreviewPortale;
};

/** Si mostra solo per la B: le ore obbligatorie sono quelle. */
export const lessonsApply = (category: string | null) => (category ?? "").trim().toUpperCase() === "B";

export function buildDrivingLessons(input: DrivingLessonsInput): PortalePreview {
  const { codes: c } = input;
  const category = (input.category ?? "").trim().toUpperCase();
  const hasPink = Boolean(input.pinkSheet?.issuedAt);

  const practice: PreviewGroup = {
    key: "practice",
    title: "Pratica",
    fields: [
      {
        ...field("marcaOperativa", "Marca operativa", input.marcaOperativa, { owner: "office" }),
        ...(input.marcaOperativa ? {} : { note: "Arriva con la richiesta d'esame." }),
      },
      officeField(c, "Ufficio dell'autoscuola"),
      operatorField(c, "Codice dell'autoscuola"),
    ],
  };

  // Le prime ore di ogni tipo, fino al numero richiesto: quelle si registrano.
  const used: Record<LessonKind, number> = { extraurbano: 0, autostrada: 0, notturna: 0 };
  const groups: PreviewGroup[] = [practice];
  for (const l of input.lessons) {
    if (used[l.kind] >= REQUIRED_LESSONS[l.kind]) continue;
    used[l.kind] += 1;
    const hour = used[l.kind];
    const instr = l.instructor;
    const fields: PreviewField[] = [
      { key: `${l.id}:date`, label: "Data", value: italianDate(l.date), state: "ok" },
      { key: `${l.id}:start`, label: "Ora di inizio", value: l.startTime, state: "ok" },
      DURATIONS.includes(l.minutes)
        ? { key: `${l.id}:minutes`, label: "Durata", value: `${l.minutes} minuti`, state: "ok" }
        : {
            key: `${l.id}:minutes`,
            label: "Durata",
            value: `${l.minutes} minuti`,
            state: "invalid",
            note: "Il Portale accetta 30, 60, 90 o 120 minuti.",
            owner: "office",
          },
      field(`${l.id}:plate`, "Targa", l.plate ? l.plate.replace(/\s+/g, "").toUpperCase() : null, {
        max: 8,
        fix: "vehicles",
        owner: "owner",
      }),
      field(`${l.id}:firstName`, "Nome dell'istruttore", instr?.firstName ?? null, { max: 35, fix: "instructors", owner: "owner" }),
      field(`${l.id}:lastName`, "Cognome dell'istruttore", instr?.lastName ?? null, { max: 35, fix: "instructors", owner: "owner" }),
    ];
    groups.push({
      key: `lesson:${l.id}`,
      title: REQUIRED_LESSONS[l.kind] > 1 ? `${LESSON_LABEL[l.kind]} · ${hour}ª ora` : LESSON_LABEL[l.kind],
      note: instr ? `Con ${instr.name}` : undefined,
      fields,
    });
  }

  // Testi corti per le righe: chi va sistemato, non quale guida.
  const missingText: Record<string, string> = {
    marcaOperativa: "Prima serve la richiesta d'esame inviata",
    officeCode: "Manca l'ufficio dell'autoscuola",
    operatorCode: "Manca il codice dell'autoscuola",
  };
  for (const g of groups.slice(1)) {
    for (const f of g.fields) {
      if (f.key.endsWith(":plate")) missingText[f.key] = "Manca la targa del veicolo";
      if (f.key.endsWith(":firstName") || f.key.endsWith(":lastName"))
        missingText[f.key] = `Mancano nome e cognome di ${g.note?.replace(/^Con /, "") ?? "un istruttore"}`;
    }
  }
  // Una riga sola per targa e per istruttore, anche se tocca più guide.
  const issues = issuesOf(groups, () => true, missingText).filter(
    (i, idx, all) => all.findIndex((x) => x.text === i.text) === idx,
  );
  for (const k of Object.keys(REQUIRED_LESSONS) as LessonKind[]) {
    const left = REQUIRED_LESSONS[k] - used[k];
    if (left > 0) issues.push({ key: `todo:${k}`, text: LESSON_MISSING[k](left), owner: "office", blocking: false });
  }

  const lessonFields = groups.slice(1).flatMap((g) => g.fields);
  const counted = [...practice.fields, ...lessonFields];
  const filled = counted.filter((f) => f.state === "ok" || f.state === "warning").length;
  const done = Object.values(used).reduce((a, b) => a + b, 0);
  const required = Object.values(REQUIRED_LESSONS).reduce((a, b) => a + b, 0);
  const ready = hasPink && done > 0 && !issues.some((i) => i.blocking);

  return {
    kind: "driving_lessons",
    caseId: input.caseId,
    category,
    cardTitle: `Esercitazioni di guida · ${done} su ${required}`,
    title: "Esercitazioni di guida",
    subtitle: `Patente ${category || "—"} · ${done} guide obbligatorie su ${required}`,
    icon: "/images/3d/chiave-3d.png",
    service: "inserimentoEsercitazioniGuida",
    groups,
    issues: hasPink ? issues : [],
    filled,
    total: counted.length,
    ready,
    sent: null,
    waiting: hasPink ? undefined : "Si registrano dopo il foglio rosa",
    send: {
      enabled: false,
      reason: !hasPink
        ? "Si attiva col foglio rosa."
        : done === 0
          ? "Si attiva alla prima guida obbligatoria fatta."
          : sendReason({ sent: false, portale: input.portale, ready, incompleteText: "Si attiva quando i dati delle guide sono completi." }),
    },
  };
}
