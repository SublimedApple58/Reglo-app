/**
 * REG-882 I1 — come si mostra un invio al Portale nel fascicolo. File puro.
 *
 * Stati del registro (`PortaleSubmission.status`): `pending` (in corso),
 * `sent` (ricevuta), `rejected` (il Portale ha detto no), `unknown` (dopo
 * «Conferma» nessuna risposta: da verificare, mai rimandato da solo),
 * `stopped` (accesso fermo: password, PIN, utenza, o valori diversi a schermo),
 * `void` (verificato: non era arrivato, la pratica torna pronta).
 */
import { PORTALE_AUTH_FAILURE_LABEL } from "@/lib/portale/login-outcome";
import { ministryStatusLabel, italianDate, type PortalePreview, type PortalePreviewKind } from "@/lib/portale/preview";

export type SubmissionStatus = "pending" | "sent" | "rejected" | "unknown" | "stopped" | "void";
export type SubmissionStepKey = "access" | "compiled" | "check" | "confirm";
export const SUBMISSION_STEPS: { key: SubmissionStepKey; label: string }[] = [
  { key: "access", label: "Accesso al Portale" },
  { key: "compiled", label: "Richiesta compilata" },
  { key: "check", label: "Controllo dei valori sul Portale" },
  { key: "confirm", label: "Conferma e ricevuta" },
];

export type SubmissionRow = {
  id: string;
  kind: string;
  status: string;
  steps: unknown;
  startedAt: Date;
  finishedAt: Date | null;
  marcaOperativa: string | null;
  protocollo: string | null;
  portaleStatus: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  confirmedByName: string | null;
};

export type PortaleSubmissionView = {
  id: string;
  status: SubmissionStatus;
  steps: { key: SubmissionStepKey; label: string; at: string | null }[];
  startedAt: string;
  finishedAt: string | null;
  marcaOperativa: string | null;
  protocollo: string | null;
  portaleStatusLabel: string | null;
  confirmedByName: string | null;
  /** Testo del Portale, così com'è (rifiuto). */
  portaleText: string | null;
  /** La nostra frase: cosa significa, cosa fare. */
  meaning: string | null;
  todo: string | null;
  /** Campo da correggere, preso dall'anteprima (rifiuto). */
  field: { key: string; label: string; value: string | null; note: string; fix?: string } | null;
};

/** Ore e minuti come a Roma. */
export function romeTime(d: Date) {
  return new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
}
export function romeDate(d: Date) {
  return new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", day: "2-digit", month: "2-digit", year: "numeric" }).format(d);
}

function stepsOf(raw: unknown) {
  const done = new Map<string, string>();
  if (Array.isArray(raw)) for (const s of raw) if (s && typeof s === "object" && "key" in s && "at" in s) done.set(String(s.key), String(s.at));
  return SUBMISSION_STEPS.map((s) => {
    const at = done.get(s.key);
    return { ...s, at: at ? romeTime(new Date(at)) : null };
  });
}

/** Rifiuti noti → frase nostra + campo dell'anteprima. Il resto: frase generica. */
const REJECTIONS: { re: RegExp; field: string; meaning: string; note: (first: string) => string }[] = [
  {
    re: /certificat\w* medic/i,
    field: "medicalProtocol",
    meaning: "Il protocollo del certificato medico non risulta sul Portale per questo codice fiscale.",
    note: (n) => `Chiedi a ${n} il protocollo esatto o aggiornalo nel fascicolo.`,
  },
  {
    re: /codice fiscale/i,
    field: "taxCode",
    meaning: "Il Portale non riconosce il codice fiscale dell'allievo.",
    note: () => "Controlla il codice fiscale nel fascicolo.",
  },
  {
    re: /residenz|comune|indirizzo/i,
    field: "residenceMunicipality",
    meaning: "Il Portale non accetta la residenza come l'abbiamo scritta.",
    note: () => "Controlla comune e indirizzo nel fascicolo.",
  },
];

const STOP_TODO: Record<string, { meaning: string; todo: string }> = {
  "credentials-rejected": { meaning: "Il Portale ha rifiutato utente o password.", todo: "Controlla le credenziali dal Portale, poi salvale di nuovo nelle impostazioni. Gli invii ripartono da lì." },
  "account-locked": { meaning: "Il Portale dice che l'utenza è bloccata.", todo: "Sbloccala dal Portale o con l'assistenza, poi salva di nuovo le credenziali nelle impostazioni." },
  "password-expired": { meaning: "La password del Portale è scaduta.", todo: "Cambiala dal Portale, poi salvala di nuovo nelle impostazioni. Gli invii ripartono da lì." },
  "login-timeout": { meaning: "Il Portale non ha risposto all'accesso.", todo: "Controlla dal Portale che l'utenza entri, poi riprova dalle impostazioni." },
  "pin-rejected": { meaning: "Il Portale ha rifiutato il PIN.", todo: "Controlla il PIN dal Portale, poi salvalo di nuovo nelle impostazioni. Gli invii ripartono da lì." },
  "pin-locked": { meaning: "Il PIN è bloccato sul Portale.", todo: "Chiedi un nuovo PIN dal Portale, poi salvalo nelle impostazioni." },
  "pin-timeout": { meaning: "Il Portale non ha risposto al PIN.", todo: "Controlla dal Portale che il PIN funzioni, poi riprova dalle impostazioni." },
  "firewall-blocked": { meaning: "Il Portale ha chiuso l'accesso per qualche ora.", todo: "Riproviamo più tardi: nessun tentativo prima." },
  mismatch: { meaning: "Il Portale mostrava un valore diverso da quello della pratica: non abbiamo confermato.", todo: "Controlla la pratica e riprova." },
};

export function submissionView(row: SubmissionRow, preview: Pick<PortalePreview, "groups"> | null, studentFirstName: string | null): PortaleSubmissionView {
  const status = (["pending", "sent", "rejected", "unknown", "stopped", "void"].includes(row.status) ? row.status : "stopped") as SubmissionStatus;
  let meaning: string | null = null;
  let todo: string | null = null;
  let field: PortaleSubmissionView["field"] = null;
  if (status === "rejected") {
    const text = row.errorMessage ?? "";
    const known = REJECTIONS.find((r) => r.re.test(text));
    meaning = known?.meaning ?? "Il Portale ha rifiutato un dato della richiesta.";
    const f = known ? preview?.groups.flatMap((g) => g.fields).find((x) => x.key === known.field) : null;
    if (known && f) {
      const name = studentFirstName ? studentFirstName.charAt(0).toUpperCase() + studentFirstName.slice(1).toLowerCase() : "all'allievo";
      field = { key: f.key, label: f.label, value: f.value, note: known.note(name), fix: f.fix };
    }
  } else if (status === "stopped") {
    const t = STOP_TODO[row.errorCode ?? ""] ?? {
      meaning: row.errorCode && row.errorCode in PORTALE_AUTH_FAILURE_LABEL ? PORTALE_AUTH_FAILURE_LABEL[row.errorCode as keyof typeof PORTALE_AUTH_FAILURE_LABEL] : "L'accesso al Portale si è fermato.",
      todo: "Controlla il collegamento nelle impostazioni.",
    };
    meaning = t.meaning;
    todo = t.todo;
  }
  return {
    id: row.id,
    status,
    steps: stepsOf(row.steps),
    startedAt: row.startedAt.toISOString(),
    finishedAt: row.finishedAt?.toISOString() ?? null,
    marcaOperativa: row.marcaOperativa,
    protocollo: row.protocollo,
    portaleStatusLabel: ministryStatusLabel(row.portaleStatus),
    confirmedByName: row.confirmedByName,
    portaleText: status === "rejected" ? row.errorMessage : null,
    meaning,
    todo,
    field,
  };
}

/** Riga del fascicolo dopo l'invio: «Inviata il 22/12 · marca 26TOA00001 · Attiva». */
export function sentLabel(v: Pick<PortaleSubmissionView, "finishedAt" | "startedAt" | "marcaOperativa" | "portaleStatusLabel">) {
  const d = italianDate(v.finishedAt ?? v.startedAt)?.slice(0, 5);
  return [`Inviata il ${d}`, v.marcaOperativa ? `marca ${v.marcaOperativa}` : null, v.portaleStatusLabel].filter(Boolean).join(" · ");
}

/** Costo e cosa succede, accanto al bottone. Importi dal Portale da confermare in W1 (🟡). */
export function sendLine(kind: PortalePreviewKind, paymentMode: string | null): { lead: string; rest: string } {
  if (kind === "exam_request") {
    return paymentMode === "pagopa"
      ? { lead: "Parte ora", rest: " e usa il pagamento pagoPA già fatto." }
      : { lead: "Parte ora e scala € 26,20", rest: " dal credito dell'autoscuola sul Portale." };
  }
  if (kind === "driving_lessons") return { lead: "Parte ora", rest: " e registra le guide sul Portale." };
  return { lead: "Parte ora", rest: " e prenota il posto sul Portale." };
}

