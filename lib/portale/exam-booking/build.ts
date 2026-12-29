/**
 * Prenotazione dell'esame sul Portale (REG-882, piano 014). File puro.
 *
 * Senza foglio rosa la prova da prenotare è la teoria; col foglio rosa (che si
 * ha dopo la teoria superata) è la guida. La prenotazione degli esami di
 * patente non ha un servizio nei WSDL Richiesta Patenti: si fa dal form web del
 * Portale dopo il PIN, scegliendo sede e seduta tra quelle libere. Campi ed
 * etichette sono quindi ipotesi (🟡) da tarare in W0 sulle pagine vere.
 *
 * Requisiti controllati:
 * - teoria: richiesta d'esame inviata e attiva (pagata);
 * - guida: foglio rosa valido, le 6 guide obbligatorie fatte, e non prima di un
 *   mese dal rilascio del foglio rosa (art. 122 CdS).
 */
import { REQUIRED_LESSONS, type LessonKind } from "@/lib/portale/driving-lessons/build";
import {
  field,
  issuesOf,
  italianDate,
  ministryStatusLabel,
  sendReason,
  up,
  type PortalePreview,
  type PreviewField,
  type PreviewGroup,
  type PreviewPortale,
} from "@/lib/portale/preview";

export type ExamBookingInput = {
  today: string; // YYYY-MM-DD
  caseId: string;
  category: string | null;
  student: { firstName: string | null; lastName: string | null; taxCode: string | null };
  marcaOperativa: string | null;
  ministryStatus: string | null;
  pinkSheet: { statino: string | null; issuedAt: string | null; expiresAt: string | null } | null;
  theoryExamAt: string | null; // ISO
  drivingExamAt: string | null; // ISO
  lessonsDone: Record<LessonKind, number>;
  /** Uffici letti dal Portale (sedi possibili), se ci sono. */
  offices: string[];
  portale: PreviewPortale;
};

/** Stati della richiesta con cui la teoria si prenota (🟡: «PAGATA_NON_PRENOTABILE» dice il contrario). */
const BOOKABLE = new Set(["ATTIVO"]);

const addMonth = (ymd: string) => {
  const [y, m, d] = ymd.split("-").map(Number);
  const next = new Date(Date.UTC(y, m, d)); // mese +1 (m è già 1-based)
  return next.toISOString().slice(0, 10);
};
const at = (iso: string) => `${italianDate(iso)} alle ${iso.slice(11, 16)}`;

export function buildExamBooking(input: ExamBookingInput): PortalePreview {
  const category = (input.category ?? "").trim().toUpperCase();
  const pink = input.pinkSheet?.issuedAt ? input.pinkSheet : null;
  const driving = Boolean(pink);
  const s = input.student;

  const exam: PreviewGroup = {
    key: "exam",
    title: "Esame",
    fields: [
      { key: "examKind", label: "Prova", value: driving ? "Guida" : "Teoria", state: "ok" },
      { key: "category", label: "Patente", value: category || null, state: category ? "ok" : "missing" },
      {
        key: "place",
        label: "Sede d'esame",
        value: input.offices.length === 1 ? input.offices[0] : "Da scegliere",
        state: input.offices.length === 1 ? "ok" : "warning",
        note: input.offices.length === 1 ? undefined : "Si sceglie sul Portale tra le sedi dell'ufficio.",
      },
      {
        key: "session",
        label: "Seduta",
        value: "Da scegliere",
        state: "warning",
        note: "Si sceglie sul Portale tra le sedute libere.",
      },
    ],
  };

  const statusLabel = ministryStatusLabel(input.ministryStatus);
  const practiceFields: PreviewField[] = [
    {
      ...field("marcaOperativa", "Marca operativa", input.marcaOperativa, { owner: "office" }),
      ...(input.marcaOperativa ? {} : { note: "Arriva con la richiesta d'esame." }),
    },
    input.ministryStatus && !BOOKABLE.has(input.ministryStatus.toUpperCase())
      ? {
          key: "ministryStatus",
          label: "Stato della richiesta",
          value: statusLabel ?? input.ministryStatus,
          state: "invalid" as const,
          note: "Si prenota solo con la richiesta attiva.",
          owner: "office" as const,
        }
      : {
          key: "ministryStatus",
          label: "Stato della richiesta",
          value: statusLabel ?? "Da leggere",
          state: statusLabel ? ("ok" as const) : ("warning" as const),
          note: statusLabel ? undefined : "Si legge dal Portale col PIN.",
        },
  ];
  if (driving) {
    const expired = Boolean(pink?.expiresAt && pink.expiresAt < input.today);
    practiceFields.push(
      field("statino", "Foglio rosa", pink?.statino ? `Statino ${pink.statino}` : null, { owner: "office" }),
      expired
        ? {
            key: "pinkExpires",
            label: "Scadenza del foglio rosa",
            value: italianDate(pink?.expiresAt),
            state: "invalid",
            note: "Il foglio rosa è scaduto.",
            owner: "office",
          }
        : field("pinkExpires", "Scadenza del foglio rosa", italianDate(pink?.expiresAt), { owner: "office" }),
    );
  }
  const practice: PreviewGroup = { key: "practice", title: "Pratica", fields: practiceFields };

  const applicant: PreviewGroup = {
    key: "applicant",
    title: "Allievo",
    fields: [
      field("lastName", "Cognome", up(s.lastName), { fix: "personal", owner: "student" }),
      field("firstName", "Nome", up(s.firstName), { fix: "personal", owner: "student" }),
      field("taxCode", "Codice fiscale", up(s.taxCode), { fix: "personal", owner: "student" }),
    ],
  };

  const groups = [exam, practice, applicant];

  // Requisiti della guida: non vanno sul Portale, servono a noi.
  const requiredTotal = Object.values(REQUIRED_LESSONS).reduce((a, b) => a + b, 0);
  const doneTotal = (Object.keys(REQUIRED_LESSONS) as LessonKind[]).reduce(
    (a, k) => a + Math.min(input.lessonsDone[k] ?? 0, REQUIRED_LESSONS[k]),
    0,
  );
  const from = pink?.issuedAt ? addMonth(pink.issuedAt) : null;
  if (driving) {
    groups.push({
      key: "checks",
      title: "Controlli di Reglo",
      note: "Non vanno sul Portale: servono per poter prenotare.",
      fields: [
        doneTotal >= requiredTotal
          ? { key: "lessons", label: "Guide obbligatorie", value: `${doneTotal} su ${requiredTotal}`, state: "ok" }
          : {
              key: "lessons",
              label: "Guide obbligatorie",
              value: `${doneTotal} su ${requiredTotal}`,
              state: "invalid",
              note: "Servono tutte prima dell'esame di guida.",
              owner: "office",
            },
        from && from > input.today
          ? { key: "from", label: "Prenotabile per sedute dal", value: italianDate(from), state: "warning" }
          : { key: "from", label: "Prenotabile per sedute dal", value: "Da subito", state: "ok" },
      ],
    });
  }

  const missingText: Record<string, string> = {
    marcaOperativa: "Prima serve la richiesta d'esame inviata",
    statino: "Manca il foglio rosa",
    pinkExpires: "Manca la scadenza del foglio rosa",
    lastName: "Manca il cognome",
    firstName: "Manca il nome",
    taxCode: "Manca il codice fiscale",
    category: "Manca la patente richiesta",
  };
  const notBlocking = new Set(["place", "session", "from"]);
  const issues = issuesOf(groups, (f) => !notBlocking.has(f.key), missingText).filter(
    (i) => i.key !== "place" && i.key !== "session",
  );
  if (from && from > input.today) {
    const i = issues.findIndex((x) => x.key === "from");
    if (i >= 0) issues[i] = { ...issues[i], text: `Prenotabile per sedute dal ${italianDate(from)}` };
  }
  const li = issues.findIndex((x) => x.key === "lessons");
  if (li >= 0) {
    const left = requiredTotal - doneTotal;
    issues[li] = { ...issues[li], text: left === 1 ? "Manca 1 guida obbligatoria" : `Mancano ${left} guide obbligatorie` };
  }

  const counted = groups.filter((g) => g.key !== "checks").flatMap((g) => g.fields.filter((f) => f.key !== "session" && f.key !== "place"));
  const filled = counted.filter((f) => f.state === "ok" || f.state === "warning").length;
  const ready = !issues.some((i) => i.blocking);
  const bookedAt = driving ? input.drivingExamAt : input.theoryExamAt;
  const sent = bookedAt && bookedAt.slice(0, 10) >= input.today ? { label: `Prenotato · ${at(bookedAt)}` } : null;
  const what = driving ? "guida" : "teoria";

  return {
    kind: "exam_booking",
    caseId: input.caseId,
    category,
    cardTitle: `Esame di ${what} · Patente ${category || "—"}`,
    title: `Prenotazione dell'esame di ${what}`,
    subtitle: `Patente ${category || "—"}${driving && pink?.statino ? ` · foglio rosa ${pink.statino}` : ""}`,
    icon: "/images/3d/cartellina.png",
    service: driving ? "prenotazioneEsameGuida" : "prenotazioneEsameTeoria",
    groups,
    issues: input.marcaOperativa || driving ? issues : [],
    filled,
    total: counted.length,
    ready,
    sent,
    waiting: input.marcaOperativa || driving ? undefined : "Si prenota dopo la richiesta d'esame",
    send: {
      enabled: false,
      reason: !input.marcaOperativa
        ? "Si attiva quando la richiesta d'esame è sul Portale."
        : sendReason({
            sent: Boolean(sent),
            sentText: "Esame già prenotato.",
            portale: input.portale,
            ready,
            incompleteText: driving ? "Si attiva quando l'allievo ha i requisiti." : "Si attiva quando la richiesta è attiva.",
          }),
    },
  };
}
