"use client";

/**
 * Allievi v2 — la scheda allievo a pagina intera (piano plans/ui/003-allievi-v2.md,
 * fase 4). Fonte di verità: l'anteprima approvata
 * /tmp/hiro-anteprime/web-v2/allievi/fase2/a3-piatta.png, Panoramica a tessere
 * piatte come la pagina Account di Airbnb, card d'identità come il profilo.
 *
 * Fluidità: la card d'identità si disegna subito dalla riga della lista; il
 * profilo (una GET, prefetchata al passaggio sulla riga) riempie le tessere in
 * dissolvenza senza spostare niente. Ogni tessera apre il suo foglio nel
 * pannello unico del kit (cambia solo il contenuto, mai il pannello).
 *
 * Fase 5: Guide, Fascicolo e Quiz sono tab della scheda (`&pane=lessons|fascicolo|quiz`,
 * con `replaceState`: niente giro al server). Una tab visitata resta montata e
 * nascosta, quindi tornarci è istantaneo; i loro dati partono all'apertura della
 * scheda, in parallelo. «Avvia un nuovo percorso» apre ancora il dialogo di oggi (fase 6).
 */

import { LineIcon } from "@/components/ui/line-icon";
import * as React from "react";
import { usePathname, useRouter } from "next/navigation";

import { Back, PickList } from "@/components/agenda-v3/panel-kit";
import { Btn, Check, Choice, Face, FieldInput, Row, Rows, SidePanel, Switch, TextLink, styles as kit, IcoChev } from "@/components/agenda-v3/kit";
import {
  prefetchWhatsAppWelcomeContext,
  useWelcomeSettingsHref,
  useWhatsAppWelcomeContext,
} from "@/components/pages/Autoscuole/StudentWhatsAppButton";
import { DatePickerInput } from "@/components/ui/date-picker";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { SkBar, SkCircle } from "@/components/ui/skeleton-v2";
import { invalidateUserPhoto, useUserPhotoUrl } from "@/components/ui/user-photo";
import {
  adjustAutoscuolaStudentLessonCredits,
  assignStudentToInstructor,
  setExamPriorityOverride,
  setManualPaymentStatus,
  setStudentDefaultLocation,
  setStudentExamReady,
  toggleStudentBookingBlock,
  toggleWeeklyBookingLimitExempt,
  updateStudentGroupLessonOptIn,
  updateStudentLicensePath,
  updateStudentPhase,
  updateStudentPhone,
} from "@/lib/actions/autoscuole.actions";
import { grantQuizSeat } from "@/lib/actions/autoscuole-settings.actions";
import { getNewLicensePathPreview, startNewLicensePath, type NewLicensePathPreviewDto } from "@/lib/actions/autoscuole-license-paths.actions";
import { setStudentLocations } from "@/lib/actions/autoscuole-student-locations.actions";
import { blockUntilDateToInstant, blockUntilInstantToDateLabel } from "@/lib/autoscuole/booking-block";
import { formatCredits } from "@/lib/autoscuole/lesson-credit-unit";
import { LICENSE_CATEGORIES, TRANSMISSIONS, licenseCategoryShort, type LicenseCategory, type Transmission } from "@/lib/autoscuole/license";
import { closedPathsNewestFirst, isQualification, openPath, pathLabel } from "@/lib/autoscuole/license-paths";
import { formatStudentName, type StudentNameOrder } from "@/lib/autoscuole/student-name-order";
import { parseHoursInput } from "@/lib/autoscuole/weekly-limit";
import { buildWhatsAppLink, licenseCategoryWithArticle, renderWelcomeMessage } from "@/lib/autoscuole/whatsapp-welcome";
import { cn } from "@/lib/utils";

import type { TodoPerson } from "@/lib/autoscuole/fascicolo/todo";
import type { Student, StudentsBoot } from "./model";
import { FascicoloTab, loadFascicolo } from "./ProfileFascicolo";
import { GuidesTab, type Lesson } from "./ProfileGuides";
import { QuizTab, loadQuiz } from "./ProfileQuiz";
import { useStudentRoad } from "@/components/pages/Autoscuole/road/StudentRoad";
import { patchProfile, useStudentProfile } from "./profile-cache";
import {
  PHASE_LABEL,
  bookingsLine,
  contactsLine,
  creditsLine,
  dayMonthLong,
  documentsLine,
  hasCredits,
  hoursFigure,
  isManual,
  ledgerRows,
  licenseLine,
  payModeOf,
  placesLine,
  timeOf,
  unpaidCard,
  unpaidLessons,
  weekdayLong,
  type Phase,
  type Register,
  type StudentProfile as Profile,
} from "./profile-model";
import { patchBoot } from "./students-cache";
import p from "./profile.module.css";
import s from "./students.module.css";

/* ── icone (dall'anteprima: tessere tratto 1,5 a 32, fatti 1,6 a 22) ───── */

/*
 * Tessere: icone 3D del set del mobile (piano ui/006, un concetto = una
 * icona su web e app): `ripasso`, `calendario`, `biglietto`, `telefono`,
 * `cartellino`. «Luoghi» tiene lo spillo rosso della web app: nel set del
 * mobile lo spillo è un glifo piatto. PNG trasparenti a misura fissa.
 */
export const TILE_3D = {
  percorso: "/images/v2/3d/ripasso@2x.png",
  prenotazioni: "/images/v2/3d/calendario@2x.png",
  crediti: "/images/v2/3d/biglietto@2x.png",
  luoghi: "/images/nav/road-3d.png",
  contatti: "/images/v2/3d/telefono@2x.png",
  documenti: "/images/v2/3d/cartellino@2x.png",
} as const;
/** Dalla lista, prima di aprire una scheda: le icone sono già in cache al primo disegno. */
export function warmTileIcons() {
  if (typeof window === "undefined") return;
  for (const src of Object.values(TILE_3D)) {
    const img = new Image();
    img.decoding = "async";
    img.src = src;
  }
}
export const TileIcon = ({ src }: { src: string }) => (
  // eslint-disable-next-line @next/next/no-img-element
  <img className={p.tileIc} src={src} alt="" width={56} height={56} decoding="async" draggable={false} />
);
export const FactIcon = ({ children }: { children: React.ReactNode }) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#222" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {children}
  </svg>
);
export const I = {
  chart: <path d="M4 19V5M4 19h16M8 15l4-4 3 3 5-6" />,
  calendar: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </>
  ),
  coin: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v10M9 9.5c0-1.4 1.3-2 3-2s3 .7 3 2-1.3 1.8-3 2.3-3 1-3 2.3 1.3 2 3 2 3-.6 3-2" />
    </>
  ),
  pin: (
    <>
      <path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z" />
      <circle cx="12" cy="10" r="2.5" />
    </>
  ),
  phone: (
    <>
      <rect x="6" y="2" width="12" height="20" rx="3" />
      <path d="M11 18h2" />
    </>
  ),
  doc: (
    <>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5" />
    </>
  ),
  mail: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="m3 7 9 6 9-6" />
    </>
  ),
  call: <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" />,
};

export const IcoBack = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="m15 18-6-6 6-6" />
  </svg>
);
const IcoTick = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#222" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="m5 12 5 5 9-10" />
  </svg>
);
const IcoMinus = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
    <path d="M5 12h14" />
  </svg>
);
const IcoPlus = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
    <path d="M12 5v14M5 12h14" />
  </svg>
);

/* ── costanti ───────────────────────────────────────────────────────────── */

/** Le patenti nell'ordine in cui si pensano (moto, auto, camion, bus, qualifiche). */
export const CATEGORY_ORDER: LicenseCategory[] = ["AM", "A1", "A2", "A", "B1", "B", "BE", "C1", "C1E", "C", "CE", "D1", "D1E", "D", "DE", "CQC", "CQCP", "ADR", "AMQ"].filter(
  (c): c is LicenseCategory => (LICENSE_CATEGORIES as readonly string[]).includes(c),
);

const PHASE_SUB: Record<Phase, string> = {
  AWAITING: "Iscritto, non ha ancora i quiz",
  TEORIA: "Studia per l'esame di teoria",
  PRATICA: "Ha il foglio rosa, fa le guide",
  PATENTATO: "Percorso completato",
};

const DAYS: Array<[string, string]> = [
  ["1", "Lunedì"],
  ["2", "Martedì"],
  ["3", "Mercoledì"],
  ["4", "Giovedì"],
  ["5", "Venerdì"],
  ["6", "Sabato"],
  ["0", "Domenica"],
];
const hm = (m: number) => (m % 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}` : `${m / 60}`);

const toYmd = (iso: string | null | undefined) => {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

type Sheet =
  | "percorso"
  | "patente"
  | "fase"
  | "prenotazioni"
  | "blocco"
  | "istruttore"
  | "crediti"
  | "luoghi"
  | "contatti"
  | "telefono"
  | "documenti"
  | "whatsapp"
  | "nuovo"
  | "nuovoPatente";

type Tab = "panoramica" | "guide" | "fascicolo" | "quiz";
const PANE_OF: Record<Exclude<Tab, "panoramica">, string> = { guide: "lessons", fascicolo: "fascicolo", quiz: "quiz" };
const tabFromPane = (pane: string | null): Tab =>
  pane === "lessons" || pane === "notes" || pane === "road" ? "guide" : pane === "fascicolo" ? "fascicolo" : pane === "quiz" ? "quiz" : "panoramica";

const PARENT: Partial<Record<Sheet, Sheet>> = {
  patente: "percorso",
  fase: "percorso",
  blocco: "prenotazioni",
  istruttore: "prenotazioni",
  telefono: "contatti",
  nuovo: "percorso",
  nuovoPatente: "nuovo",
};
/** Nel nuovo percorso, le patenti che si prendono dopo (anteprima s-percorso); le altre in una vista a parte. */
const NEXT_COMMON = ["AM", "A1", "A2", "A", "BE", "C"];

const UPCOMING_KIND: Record<NewLicensePathPreviewDto["upcoming"][number]["kind"], string> = {
  single: "Guida",
  group: "Guida di gruppo",
  group_moto: "Guida di gruppo moto",
  exam: "Esame",
};
/** «Lun 7 dic · 18:00», nell'ora italiana. */
const whenShort = (iso: string) => {
  const d = new Date(iso);
  const day = d.toLocaleDateString("it-IT", { weekday: "short", day: "numeric", month: "short", timeZone: "Europe/Rome" }).replace(/\./g, "");
  const time = d.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Rome" });
  return `${day.charAt(0).toUpperCase()}${day.slice(1)} · ${time}`;
};

/* ── la scheda ──────────────────────────────────────────────────────────── */

export function StudentProfile({
  studentId,
  companyId,
  boot,
  order,
  gestionale,
  canWrite,
  onBack,
  onChanged,
  onGiveGo,
  onBlockApp,
}: {
  studentId: string;
  companyId: string | null;
  boot: StudentsBoot | null;
  order: StudentNameOrder;
  gestionale: boolean;
  /** Titolare e segreteria: messaggio di benvenuto WhatsApp. */
  canWrite: boolean;
  onBack: () => void;
  /** Dopo un salvataggio che cambia la lista (fase, patente, blocco…). */
  onChanged: () => void;
  /** Fascicolo: «Dai il via» e «Blocca l'app» con i dialoghi della lista. */
  onGiveGo: (person: TodoPerson) => void;
  onBlockApp: (student: { studentId: string; firstName: string }) => void;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const toast = useFeedbackToast();
  const { profile, failed, reload } = useStudentProfile(studentId);
  const row: Student | null = React.useMemo(() => boot?.students.find((x) => x.id === studentId) ?? null, [boot?.students, studentId]);
  const reg: Register | null = profile?.register ?? null;
  const mode = payModeOf(boot);
  const manual = isManual(mode);
  const unit = mode?.unit ?? "lessons";
  const settings = boot?.settings ?? null;

  const person = reg?.student ?? row;
  const name = person ? formatStudentName(person, order) || "Senza nome" : "";
  const firstName = person?.firstName?.trim() || "l'allievo";
  const phase: Phase = reg?.studentPhase ?? row?.studentPhase ?? "PRATICA";
  const license = { licenseCategory: reg?.licenseCategory ?? row?.licenseCategory ?? null, transmission: reg?.transmission ?? row?.transmission ?? null };
  const summary = reg?.summary ?? row?.summary ?? null;
  const blocked = reg ? Boolean(reg.bookingBlocked) : Boolean(row?.bookingBlocked);
  const blockReason = reg ? reg.bookingBlockReason ?? null : row?.bookingBlockReason ?? null;
  const blockUntil = reg ? reg.bookingBlockUntil ?? null : row?.bookingBlockUntil ?? null;
  const examReady = reg ? Boolean(reg.examReady) : Boolean(row?.examReady);
  const photoCached = useUserPhotoUrl(studentId);
  const [photo, setPhoto] = React.useState<string | null>(null);
  const photoUrl = photo ?? profile?.media?.photoUrl ?? photoCached ?? null;

  const instructors = React.useMemo(() => boot?.instructors ?? [], [boot?.instructors]);
  const autonomous = React.useMemo(() => instructors.filter((i) => i.autonomousMode), [instructors]);
  const assignedId = row?.assignedInstructorId ?? null;
  const assignedName = assignedId ? instructors.find((i) => i.id === assignedId)?.name ?? null : null;
  const unpaid = React.useMemo(() => (reg ? unpaidLessons(reg, manual) : []), [reg, manual]);

  /* ── modifiche locali dopo un salvataggio (la risposta è già arrivata) ── */
  const patchReg = React.useCallback(
    (fn: (r: Register) => Register) => patchProfile(studentId, (pr) => ({ ...pr, register: fn(pr.register) })),
    [studentId],
  );
  const patchRow = React.useCallback(
    (patch: Partial<Student>) => {
      if (companyId) patchBoot(companyId, (b) => ({ ...b, students: b.students.map((x) => (x.id === studentId ? { ...x, ...patch } : x)) }));
    },
    [companyId, studentId],
  );
  const failMsg = (r: { success: boolean; message?: string }) => {
    if (r.success) return false;
    toast.error({ description: r.message ?? "Non è andata. Riprova." });
    return true;
  };

  /* ── pannello ──────────────────────────────────────────────────────────── */
  const [sheet, setSheet] = React.useState<Sheet | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  // bozze: ripartono da capo a ogni apertura del loro foglio
  const [dLicense, setDLicense] = React.useState<{ c: string; t: string }>({ c: "B", t: "manual" });
  const [dPhase, setDPhase] = React.useState<{ phase: Phase; exam: string }>({ phase: "PRATICA", exam: "" });
  const [dBlock, setDBlock] = React.useState<{ mode: "indefinite" | "date"; until: string }>({ mode: "indefinite", until: "" });
  const [dCredits, setDCredits] = React.useState<{ dir: "grant" | "revoke"; n: number; hours: string }>({ dir: "grant", n: 1, hours: "" });
  const [dPhone, setDPhone] = React.useState("");
  // «Nuovo percorso» (oggi `StartNewLicensePathDialog`, REG-458/835): esito di quello in corso, patente nuova, da dove riparte
  const [dNew, setDNew] = React.useState<{ outcome: "obtained" | "abandoned" | null; number: string; c: string; t: string; phase: "PRATICA" | "TEORIA" }>({
    outcome: null,
    number: "",
    c: "B",
    t: "manual",
    phase: "PRATICA",
  });
  // cosa si azzera e quali guide restano: si legge quando si apre il Percorso, così al foglio c'è già
  const [newPreview, setNewPreview] = React.useState<NewLicensePathPreviewDto | null>(null);
  const previewAsked = React.useRef(false);

  const open = React.useCallback(
    (next: Sheet) => {
      if (next === "patente") setDLicense({ c: license.licenseCategory ?? "B", t: license.transmission ?? "manual" });
      if (next === "fase") setDPhase({ phase, exam: toYmd(reg?.theoryExamAt) });
      if (next === "blocco") setDBlock({ mode: "indefinite", until: "" });
      if (next === "crediti") setDCredits({ dir: "grant", n: 1, hours: "" });
      if (next === "telefono") setDPhone(reg?.student.phone ?? "");
      if (next === "nuovo") {
        const cur = openPath(reg?.licensePaths ?? []);
        setDNew({ outcome: cur ? null : "obtained", number: cur?.licenseNumber ?? "", c: "B", t: "manual", phase: "PRATICA" });
      }
      if ((next === "percorso" || next === "nuovo") && !previewAsked.current) {
        previewAsked.current = true;
        void getNewLicensePathPreview({ studentId }).then((r) => {
          if (r.success) setNewPreview(r.data);
          else previewAsked.current = false;
        });
      }
      setSheet(next);
    },
    [license.licenseCategory, license.transmission, phase, reg?.theoryExamAt, reg?.student.phone, reg?.licensePaths, studentId],
  );
  const close = React.useCallback(() => setSheet(null), []);
  const back = sheet && PARENT[sheet] ? () => setSheet(PARENT[sheet]!) : null;

  /* ── azioni ───────────────────────────────────────────────────────────── */
  const markPaid = async () => {
    if (!unpaid.length || busy) return;
    setBusy("pay");
    let ok = 0;
    for (const l of unpaid) {
      const r = await setManualPaymentStatus({ appointmentId: l.id, status: "paid" });
      if (failMsg(r)) break;
      ok += 1;
    }
    const paidIds = new Set(unpaid.slice(0, ok).map((l) => l.id));
    if (ok) {
      patchReg((r) => ({ ...r, lessons: r.lessons.map((l) => (paidIds.has(l.id) ? { ...l, manualPaymentStatus: "paid" } : l)) }));
      toast.success({ description: ok === 1 ? "Guida segnata pagata." : `${ok} guide segnate pagate.` });
      onChanged();
      void reload();
    }
    setBusy(null);
  };

  const saveLicense = async () => {
    setBusy("license");
    const r = await updateStudentLicensePath({ studentId, licenseCategory: dLicense.c as LicenseCategory, transmission: dLicense.t as Transmission });
    setBusy(null);
    if (failMsg(r)) return;
    patchReg((x) => ({ ...x, licenseCategory: dLicense.c, transmission: dLicense.t }));
    patchRow({ licenseCategory: dLicense.c, transmission: dLicense.t });
    toast.success({ description: r.message ?? "Patente aggiornata." });
    setSheet("percorso");
    void reload();
  };

  const saveNewPath = async () => {
    const cur = openPath(reg?.licensePaths ?? []);
    if (cur && !dNew.outcome) return;
    setBusy("newpath");
    const qualification = isQualification(dNew.c);
    const r = await startNewLicensePath({
      studentId,
      closing: {
        outcome: dNew.outcome ?? "obtained",
        // assente = non toccare il numero già registrato
        licenseNumber: dNew.outcome === "obtained" ? dNew.number.trim() : undefined,
      },
      next: { licenseCategory: dNew.c as LicenseCategory, transmission: (qualification ? "manual" : dNew.t) as Transmission, startPhase: dNew.phase },
    });
    setBusy(null);
    if (failMsg(r)) return;
    const t = qualification ? "manual" : dNew.t;
    patchReg((x) => ({ ...x, licenseCategory: dNew.c, transmission: t, studentPhase: dNew.phase, examReady: false }));
    patchRow({ licenseCategory: dNew.c, transmission: t, studentPhase: dNew.phase, examReady: false, assignedInstructorId: null });
    toast.success({ description: r.message ?? "Nuovo percorso avviato." });
    previewAsked.current = false;
    setNewPreview(null);
    setSheet("percorso");
    onChanged();
    void reload();
  };

  const quiz = boot?.quiz ?? null;
  const phasesEnabled = quiz?.phasesEnabled ?? null;
  const hasSeat = Boolean(reg?.quizSeatGrantedAt);
  const needsSeat = dPhase.phase === "TEORIA" && !hasSeat;
  const seatBlocked = needsSeat && (quiz?.available ?? 0) <= 0;
  const savePhase = async () => {
    setBusy("phase");
    const examIso = dPhase.phase === "TEORIA" && dPhase.exam ? new Date(dPhase.exam).toISOString() : null;
    const r = await updateStudentPhase({
      studentId,
      phase: dPhase.phase,
      theoryExamDate: dPhase.phase === "TEORIA" ? examIso : undefined,
      ...(needsSeat ? { grantSeat: true } : {}),
    });
    setBusy(null);
    if (failMsg(r)) return;
    patchReg((x) => ({
      ...x,
      studentPhase: dPhase.phase,
      theoryExamAt: dPhase.phase === "TEORIA" ? examIso : x.theoryExamAt,
      quizSeatGrantedAt: needsSeat ? new Date().toISOString() : x.quizSeatGrantedAt,
    }));
    patchRow({ studentPhase: dPhase.phase, ...(dPhase.phase === "TEORIA" ? { theoryExamAt: examIso } : {}) });
    toast.success({ description: r.message ?? "Fase aggiornata." });
    setSheet("percorso");
    onChanged();
    void reload();
  };

  const grantSeat = async () => {
    setBusy("seat");
    const r = await grantQuizSeat({ studentId });
    setBusy(null);
    if (failMsg(r)) return;
    toast.success({ description: r.message ?? "Licenza assegnata." });
    onChanged();
    void reload();
  };

  const toggleReady = async (next: boolean) => {
    if (busy) return;
    setBusy("ready");
    const r = await setStudentExamReady({ studentId, ready: next });
    setBusy(null);
    if (failMsg(r)) return;
    const at = (r as { data?: { examReadyAt?: string | null } }).data?.examReadyAt ?? (next ? new Date().toISOString() : null);
    patchReg((x) => ({ ...x, examReady: next, examReadyAt: at }));
    patchRow({ examReady: next, examReadyAt: at });
    toast.success({ description: next ? "Segnato pronto per l'esame." : "Tolto dai pronti per l'esame." });
  };

  const setBlock = async (next: boolean) => {
    const until = next && dBlock.mode === "date" ? dBlock.until : null;
    setBusy("block");
    const r = await toggleStudentBookingBlock({ studentId, blocked: next, until });
    setBusy(null);
    if (failMsg(r)) return;
    const untilIso = until ? blockUntilDateToInstant(until)?.toISOString() ?? null : null;
    const patch = { bookingBlocked: next, bookingBlockReason: next ? ("manual" as const) : null, bookingBlockUntil: untilIso };
    patchReg((x) => ({ ...x, ...patch }));
    patchRow(patch);
    toast.success({ description: r.message ?? (next ? "Prenotazioni bloccate." : "Prenotazioni sbloccate.") });
    if (sheet === "blocco") setSheet("prenotazioni");
    void reload();
  };

  const toggleExempt = async (next: boolean) => {
    if (busy) return;
    setBusy("exempt");
    const r = await toggleWeeklyBookingLimitExempt({ studentId, exempt: next });
    setBusy(null);
    if (failMsg(r)) return;
    patchReg((x) => ({ ...x, weeklyBookingLimitExempt: next }));
    toast.success({ description: next ? "Esente dal limite settimanale." : "Limite riattivato." });
  };

  const setPriority = async (v: "auto" | "on" | "off") => {
    const override = v === "auto" ? null : v === "on";
    if (busy || (reg?.examPriorityOverride ?? null) === override) return;
    setBusy("priority");
    const r = await setExamPriorityOverride({ studentId, override });
    setBusy(null);
    if (failMsg(r)) return;
    patchReg((x) => ({ ...x, examPriorityOverride: override }));
    toast.success({ description: "Priorità esame aggiornata." });
    void reload();
  };

  const toggleGroup = async (next: boolean) => {
    if (busy) return;
    setBusy("group");
    const r = await updateStudentGroupLessonOptIn({ studentId, optIn: next });
    setBusy(null);
    if (failMsg(r)) return;
    patchReg((x) => ({ ...x, groupLessonsOptIn: next }));
    toast.success({ description: r.message ?? "Aggiornato." });
  };

  const assign = async (instructorId: string | null) => {
    if (busy) return;
    if (instructorId === assignedId) return setSheet("prenotazioni");
    setBusy("instructor");
    const r = await assignStudentToInstructor({ studentId, instructorId });
    setBusy(null);
    if (failMsg(r)) return;
    patchRow({ assignedInstructorId: instructorId });
    toast.success({
      description: instructorId ? `Assegnato a ${instructors.find((i) => i.id === instructorId)?.name ?? "istruttore"}.` : "Prenota con tutti gli istruttori.",
    });
    setSheet("prenotazioni");
  };

  const credits = profile?.credits ?? null;
  const creditUnit = credits?.unit ?? unit;
  const creditDelta = creditUnit === "minutes" ? parseHoursInput(dCredits.hours) ?? 0 : dCredits.n;
  const creditWhat = creditUnit === "minutes" ? formatCredits("minutes", creditDelta) : dCredits.n === 1 ? "1 guida" : `${dCredits.n} guide`;
  const saveCredits = async () => {
    if (!creditDelta) return;
    setBusy("credits");
    const r = await adjustAutoscuolaStudentLessonCredits({
      studentId,
      delta: creditDelta,
      reason: dCredits.dir === "grant" ? "manual_grant" : "manual_revoke",
      unit: creditUnit,
    });
    if (failMsg(r)) {
      setBusy(null);
      return;
    }
    toast.success({ description: r.message ?? (dCredits.dir === "grant" ? "Crediti assegnati." : "Crediti tolti.") });
    await reload();
    setBusy(null);
    setDCredits((d) => ({ ...d, n: 1, hours: "" }));
  };

  const locations = boot?.locations ?? [];
  const byLocation = Boolean(settings?.availabilityByLocation) && locations.length > 0;
  const toggleLocation = async (locationId: string) => {
    if (busy) return;
    const current = row?.locationIds ?? [];
    const next = current.includes(locationId) ? current.filter((x) => x !== locationId) : [...current, locationId];
    setBusy(`loc-${locationId}`);
    const r = await setStudentLocations({ studentId, locationIds: next });
    setBusy(null);
    if (failMsg(r) || !r.success) return;
    const { locationIds, defaultLocationId } = r.data;
    patchRow({ locationIds, defaultLocationId, defaultLocationName: locations.find((l) => l.id === defaultLocationId)?.name ?? null });
  };
  const setPrimary = async (locationId: string | null) => {
    if (busy) return;
    setBusy(`primary-${locationId ?? "none"}`);
    const r = await setStudentDefaultLocation({ studentId, locationId });
    setBusy(null);
    if (failMsg(r)) return;
    const data = (r as { data?: { defaultLocation?: { id: string } | null; locationIds?: string[] } }).data;
    const id = data?.defaultLocation?.id ?? null;
    patchRow({
      defaultLocationId: id,
      defaultLocationName: id ? locations.find((l) => l.id === id)?.name ?? null : null,
      ...(data?.locationIds ? { locationIds: data.locationIds } : {}),
    });
  };

  const savePhone = async () => {
    setBusy("phone");
    const r = await updateStudentPhone({ studentId, phone: dPhone });
    setBusy(null);
    if (failMsg(r)) return;
    const phone = (r as { data?: { phone?: string | null } }).data?.phone ?? (dPhone.trim() || null);
    patchReg((x) => ({ ...x, student: { ...x.student, phone } }));
    patchRow({ phone });
    toast.success({ description: r.message ?? "Numero aggiornato." });
    setSheet("contatti");
  };

  const fileRef = React.useRef<HTMLInputElement>(null);
  const uploadPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || busy) return;
    setBusy("photo");
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch(`/api/students/${studentId}/media/photo`, { method: "POST", body: form });
      const json = (await res.json().catch(() => null)) as { success?: boolean; data?: { url: string }; message?: string } | null;
      if (!res.ok || !json?.success || !json.data) {
        toast.error({ description: json?.message ?? "Caricamento non riuscito." });
        return;
      }
      setPhoto(json.data.url);
      invalidateUserPhoto(studentId);
      toast.success({ description: "Foto profilo aggiornata." });
      void reload();
    } catch {
      toast.error({ description: "Caricamento non riuscito." });
    } finally {
      setBusy(null);
    }
  };

  /* ── navigazione fuori dalla scheda ───────────────────────────────────── */
  const go = (params: Record<string, string>) => {
    const q = new URLSearchParams(params);
    router.push(`${pathname}?${q.toString()}`, { scroll: true });
  };
  const book = (type: "guida" | "esame") => go({ tab: "agenda", newFor: studentId, ...(type === "esame" ? { newType: "esame" } : {}) });
  /* ── tab: Panoramica, Guide, Fascicolo, Quiz ──────────────────────────── */
  const [tab, setTabState] = React.useState<Tab>(() =>
    typeof window === "undefined" ? "panoramica" : tabFromPane(new URLSearchParams(window.location.search).get("pane")),
  );
  const [visited, setVisited] = React.useState<Set<Tab>>(() => new Set([tab]));
  const setTab = React.useCallback((next: Tab) => {
    setTabState(next);
    setVisited((v) => (v.has(next) ? v : new Set(v).add(next)));
    const q = new URLSearchParams(window.location.search);
    if (next === "panoramica") q.delete("pane");
    else q.set("pane", PANE_OF[next]);
    window.history.replaceState(window.history.state, "", `${pathname}?${q.toString()}`);
  }, [pathname]);
  // i dati delle tab partono subito, in parallelo: aprendole ci sono già
  React.useEffect(() => {
    void loadQuiz(studentId);
    if (gestionale) void loadFascicolo(studentId);
  }, [studentId, gestionale]);
  const [panelHost, setPanelHost] = React.useState<HTMLDivElement | null>(null);
  const patchLesson = React.useCallback(
    (id: string, patch: Partial<Lesson>) => patchReg((r) => ({ ...r, lessons: r.lessons.map((l) => (l.id === id ? { ...l, ...patch } : l)) })),
    [patchReg],
  );

  /* ── WhatsApp ─────────────────────────────────────────────────────────── */
  if (canWrite && typeof window !== "undefined") prefetchWhatsAppWelcomeContext();
  const wa = useWhatsAppWelcomeContext(canWrite);
  const settingsHref = useWelcomeSettingsHref();
  // mentre il contesto arriva il bottone c'è già (niente salti); sparisce solo se il server dice di no
  const waAllowed = canWrite && wa !== null && (wa === undefined || wa.allowed);
  const waText =
    wa && wa.allowed && person
      ? renderWelcomeMessage(wa.template, {
          nome: person.firstName,
          cognome: person.lastName,
          staff: wa.staffName,
          autoscuola: wa.companyName,
          categoria: licenseCategoryWithArticle(license.licenseCategory),
          scuola: null,
        })
      : "";
  const waLink = buildWhatsAppLink(reg?.student.phone ?? row?.phone ?? null, waText);
  const [copied, setCopied] = React.useState(false);

  /* ── testata: azioni ──────────────────────────────────────────────────── */
  const manualBlock = blocked && blockReason !== "unpaid_threshold";
  const acts: React.ReactNode[] = [];
  if (manualBlock) {
    acts.push(
      <Btn key="unblock" variant="primary" className={p.actBtn} loading={busy === "block"} onClick={() => void setBlock(false)}>
        Sblocca
      </Btn>,
      <Btn key="book" variant="secondary" className={p.actBtn} onClick={() => book("guida")}>
        Prenota una guida
      </Btn>,
    );
  } else if (examReady && phase === "PRATICA") {
    acts.push(
      <Btn key="exam" variant="primary" className={p.actBtn} onClick={() => book("esame")}>
        Prenota l&apos;esame
      </Btn>,
      <Btn key="book" variant="secondary" className={p.actBtn} onClick={() => book("guida")}>
        Prenota una guida
      </Btn>,
    );
  } else {
    acts.push(
      <Btn key="book" variant="primary" className={p.actBtn} onClick={() => book("guida")}>
        Prenota una guida
      </Btn>,
    );
    if (waAllowed)
      acts.push(
        <Btn key="wa" variant="secondary" className={p.actBtn} onClick={() => open("whatsapp")}>
          Benvenuto WhatsApp
        </Btn>,
      );
  }

  const flag = manualBlock
    ? blockUntil
      ? `Bloccato fino al ${blockUntilInstantToDateLabel(blockUntil)}`
      : "Prenotazioni bloccate"
    : blocked
      ? "Bloccato per guide non pagate"
      : examReady && phase === "PRATICA"
        ? "Pronto per l'esame"
        : null;

  /* ── card in evidenza: esame fissato, poi guide da pagare ─────────────── */
  const exam = reg?.nextExam ?? null;
  const lessonsAll = (reg?.lessons as Lesson[] | undefined) ?? null;
  const upcoming = lessonsAll
    ? lessonsAll
        .filter((l) => !l.cancelledAt && !l.cancellationKind && new Date(l.startsAt).getTime() > Date.now())
        .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
    : null;
  const roadData = useStudentRoad(studentId, phase !== "AWAITING" && phase !== "TEORIA").data;
  const roadLine = (() => {
    if (!roadData) return "";
    const n = roadData.items.length;
    if (!n) return "Nessuna guida registrata";
    const worst = [...(roadData.hotspots ?? [])].sort((a, b) => b.errors - a.errors)[0];
    return [n === 1 ? "1 guida registrata" : `${n} guide registrate`, worst ? `sbaglia su ${worst.label.toLowerCase()}` : null]
      .filter(Boolean)
      .join(" · ");
  })();
  const lessonLine = (l: Lesson) =>
    [timeOf(l.startsAt), l.durationMinutes ? `${l.durationMinutes} min` : null, l.instructorName ? `con ${l.instructorName}` : null, l.vehicleName]
      .filter(Boolean)
      .join(" · ");
  const hero = exam ? (
    <div className={cn(p.hero, p.fade)}>
      <img src="/images/3d/esame-3d.png" alt="" className={p.heroArt} draggable={false} />
      <div className={p.heroTx}>
        <h3>Esame {weekdayLong(exam.startsAt).replace(/^./, (c) => c.toLowerCase())}</h3>
        <p>{[timeOf(exam.startsAt), exam.place, exam.instructorName].filter(Boolean).join(" · ")}</p>
      </div>
      <Btn variant="outline" className={p.heroBtn} onClick={() => go({ tab: "agenda", date: toYmd(exam.startsAt) })}>
        Apri in agenda
      </Btn>
    </div>
  ) : manual && unpaid.length > 0 ? (
    (() => {
      const c = unpaidCard(unpaid, unit);
      return (
        <div className={cn(p.hero, p.fade)}>
          <img src="/images/v2/3d/biglietto@3x.png" alt="" className={p.heroArt} draggable={false} />
          <div className={p.heroTx}>
            <h3>{c.title}</h3>
            <p>{c.when} · Pagamento in sede</p>
          </div>
          <Btn variant="primary" size="lg" className={p.heroBtn} loading={busy === "pay"} onClick={() => void markPaid()}>
            {c.cta}
          </Btn>
        </div>
      );
    })()
  ) : !profile && (row?.manualUnpaid ?? 0) > 0 ? (
    <div className={p.hero} aria-hidden>
      <div className={p.heroTx}>
        <SkBar w={180} h={18} />
        <div style={{ marginTop: 10 }}>
          <SkBar w={240} h={12} />
        </div>
      </div>
      <SkBar w={188} h={48} />
    </div>
  ) : null;

  /* ── tessere ──────────────────────────────────────────────────────────── */
  const sub = (text: string | null) => (profile && text !== null ? <span className={p.fade}>{text}</span> : <SkBar w={150} h={12} />);
  const hours = summary ? hoursFigure(summary) : null;
  const tiles: Array<{ k: Sheet; icon: string; title: string; text: string | null }> = [
    {
      k: "percorso",
      icon: TILE_3D.percorso,
      title: "Percorso",
      text: [hours?.long, license.licenseCategory ? pathLabel(license) : null, PHASE_LABEL[phase]].filter(Boolean).join(" · "),
    },
    { k: "prenotazioni", icon: TILE_3D.prenotazioni, title: "Prenotazioni", text: reg ? bookingsLine(reg, assignedName) : null },
    ...(hasCredits(mode) ? [{ k: "crediti" as Sheet, icon: TILE_3D.crediti, title: "Crediti", text: profile ? creditsLine(credits) || "Nessun credito" : null }] : []),
    {
      k: "luoghi",
      icon: TILE_3D.luoghi,
      title: locations.length ? "Luoghi e disponibilità" : "Disponibilità",
      text: profile ? placesLine(row, profile.availability, locations) : null,
    },
    { k: "contatti", icon: TILE_3D.contatti, title: "Contatti e accesso", text: reg ? contactsLine(reg, Boolean(row?.neverAccessed)) : null },
    { k: "documenti", icon: TILE_3D.documenti, title: "Documenti", text: profile ? documentsLine(profile.media) : null },
  ];

  /* ── contenuto del pannello ───────────────────────────────────────────── */
  const panel = sheet && reg ? sheetContent() : null;
  const lastPanel = React.useRef(panel);
  if (panel) lastPanel.current = panel;
  const shown = panel ?? lastPanel.current;

  function sheetContent(): { key: string; body: React.ReactNode; footer?: React.ReactNode } | null {
    if (!reg) return null;
    const head = (title: string, lead?: React.ReactNode) => (
      <>
        {back && <Back onClick={back} />}
        <div className={s.ptitle}>{title}</div>
        {lead && <p className={s.plead}>{lead}</p>}
      </>
    );
    switch (sheet) {
      case "percorso": {
        const h = hoursFigure(reg.summary);
        const remaining = reg.summary.remainingMinutes;
        const closed = closedPathsNewestFirst(reg.licensePaths ?? []);
        return {
          key: "percorso",
          body: (
            <>
              {head("Percorso")}
              <div className={p.figure}>
                <b className={s.num}>{h.short}</b>
                <span>{h.label.toLowerCase()}</span>
              </div>
              <div className={p.bar}>
                <i style={{ width: `${Math.round(h.ratio * 100)}%` }} />
              </div>
              <p className={p.hint} style={{ marginTop: 0 }}>
                {reg.summary.isCompleted
                  ? "Obbligo completato"
                  : remaining != null
                    ? `Mancano ${remaining >= 60 ? `${Math.round((remaining / 60) * 2) / 2} ore`.replace(".", ",") : `${remaining} minuti`}`
                    : `Mancano ${reg.summary.remaining} guide`}
              </p>
              <div style={{ marginTop: 16 }}>
                <Rows>
                  <Row k="Patente" onClick={() => open("patente")}>
                    {license.licenseCategory ? pathLabel(license) : "Da scegliere"}
                  </Row>
                  <Row k="Fase" onClick={() => open("fase")}>
                    {PHASE_LABEL[phase]}
                  </Row>
                  {phase === "TEORIA" && (
                    <Row k="Esame di teoria" onClick={() => open("fase")}>
                      {reg.theoryExamAt ? dayMonthLong(reg.theoryExamAt) : "Da fissare"}
                    </Row>
                  )}
                </Rows>
                {phase === "AWAITING" && (
                  <div className={p.closed}>
                    <span>
                      Licenza quiz
                      <small>{(quiz?.available ?? 0) <= 0 ? "Nessuna licenza quiz disponibile" : "Assegnala per attivare la teoria"}</small>
                    </span>
                    <Btn variant="outline" loading={busy === "seat"} disabled={(quiz?.available ?? 0) <= 0} onClick={() => void grantSeat()}>
                      Assegna quiz
                    </Btn>
                  </div>
                )}
                {phase === "PRATICA" && (
                  <Switch checked={Boolean(reg.examReady)} onChange={(v) => void toggleReady(v)}>
                    Pronto per l&apos;esame
                    <small className={kit.small}>
                      {reg.examReady && reg.examReadyAt ? `Dal ${dayMonthLong(reg.examReadyAt)}` : "Lo vedi nella lista con «Solo pronti»"}
                    </small>
                  </Switch>
                )}
              </div>
              <Btn variant="secondary" size="lg" block className={p.secondaryWide} onClick={() => open("nuovo")}>
                Avvia un nuovo percorso
              </Btn>
              {closed.length > 0 && (
                <>
                  <div className={s.lbl}>Percorsi chiusi</div>
                  {closed.map((cp) => (
                    <div key={cp.id} className={p.closed}>
                      <span>
                        {pathLabel(cp)}
                        <small>{cp.closedAt ? `Chiuso il ${dayMonthLong(String(cp.closedAt))}` : "Chiuso"}</small>
                      </span>
                      <TextLink className="!font-normal !no-underline" onClick={() => setTab("guide")}>Vedi guide</TextLink>
                    </div>
                  ))}
                </>
              )}
            </>
          ),
        };
      }
      case "nuovo": {
        const cur = openPath(reg.licensePaths ?? []);
        const curShort = cur?.licenseCategory ? licenseCategoryShort(cur.licenseCategory) : null;
        const qualification = isQualification(dNew.c);
        const theory = Boolean(phasesEnabled?.includes("TEORIA"));
        const c = newPreview?.current;
        const resets: Array<[string, string]> = [];
        if (c?.assignedInstructorName) resets.push(["Istruttore assegnato", c.assignedInstructorName]);
        if (c?.groupLessonsOptIn) resets.push(["Guide di gruppo", "Abilitate"]);
        if (c?.weeklyBookingLimitExempt) resets.push(["Limite settimanale", "Esente"]);
        if (c && c.examPriorityOverride !== null) resets.push(["Priorità esame", c.examPriorityOverride ? "Sì" : "No"]);
        if (c?.examReady) resets.push(["Pronto per l'esame", "Sì"]);
        const upcoming = newPreview?.upcoming ?? [];
        return {
          key: "nuovo",
          footer: (
            <Btn variant="primary" size="lg" block disabled={Boolean(cur) && !dNew.outcome} loading={busy === "newpath"} onClick={() => void saveNewPath()}>
              Avvia il percorso {licenseCategoryShort(dNew.c)}
            </Btn>
          ),
          body: (
            <>
              {head(
                "Nuovo percorso",
                cur ? `Il percorso ${pathLabel(cur)} si chiude e resta nei percorsi chiusi con le sue guide.` : "Non c'è un percorso aperto: si apre subito il nuovo.",
              )}
              {cur && (
                <>
                  <div className={s.lbl}>Com&apos;è finito il {curShort ?? "percorso"}</div>
                  <Choice
                    value={dNew.outcome}
                    onChange={(outcome) => setDNew((d) => ({ ...d, outcome }))}
                    options={[
                      { value: "obtained", label: "Ha preso la patente" },
                      { value: "abandoned", label: "L'ha lasciato a metà" },
                    ]}
                  />
                  {dNew.outcome === "obtained" && (
                    <FieldInput
                      style={{ marginTop: 12 }}
                      value={dNew.number}
                      maxLength={40}
                      placeholder="Numero di patente (facoltativo)"
                      onChange={(e) => setDNew((d) => ({ ...d, number: e.target.value }))}
                    />
                  )}
                </>
              )}
              <div className={s.lbl}>Patente</div>
              <div className={s.chips}>
                {(NEXT_COMMON.includes(dNew.c) ? NEXT_COMMON : [...NEXT_COMMON, dNew.c]).map((cat) => (
                  <button key={cat} type="button" aria-pressed={dNew.c === cat} className={cn(s.chip, dNew.c === cat && s.chipOn)} onClick={() => setDNew((d) => ({ ...d, c: cat }))}>
                    {licenseCategoryShort(cat)}
                  </button>
                ))}
                <button type="button" className={s.chip} onClick={() => setSheet("nuovoPatente")}>
                  Altre
                </button>
              </div>
              {!qualification && (
                <>
                  <div className={s.lbl}>Cambio</div>
                  <SegmentedControl
                    fluid
                    value={dNew.t}
                    onChange={(t) => setDNew((d) => ({ ...d, t }))}
                    options={TRANSMISSIONS.map((t) => ({ value: t, label: t === "manual" ? "Manuale" : "Automatico" }))}
                  />
                </>
              )}
              {theory && (
                <>
                  <div className={s.lbl}>Parte da</div>
                  <SegmentedControl
                    fluid
                    value={dNew.phase}
                    onChange={(phase) => setDNew((d) => ({ ...d, phase }))}
                    options={[
                      { value: "TEORIA", label: "Teoria" },
                      { value: "PRATICA", label: "Pratica" },
                    ]}
                  />
                  {dNew.phase === "TEORIA" && !reg.quizSeatGrantedAt && <p className={p.hint}>Prima assegnagli una licenza quiz.</p>}
                </>
              )}
              {resets.length > 0 && (
                <>
                  <div className={s.lbl}>Si azzera</div>
                  <Rows>
                    {resets.map(([k, v]) => (
                      <Row key={k} k={k}>
                        {v}
                      </Row>
                    ))}
                  </Rows>
                </>
              )}
              {upcoming.length > 0 && (
                <>
                  <div className={s.lbl}>Restano in agenda</div>
                  <Rows>
                    {upcoming.map((u) => (
                      <Row key={u.id} k={whenShort(u.startsAt)}>
                        {UPCOMING_KIND[u.kind]}
                      </Row>
                    ))}
                  </Rows>
                </>
              )}
              <p className={p.hint}>Crediti e pagamenti restano a {firstName}.</p>
            </>
          ),
        };
      }
      case "nuovoPatente":
        return {
          key: "nuovoPatente",
          body: (
            <>
              {head("Patente")}
              <PickList<string>
                items={CATEGORY_ORDER.map((c) => ({ value: c, label: licenseCategoryShort(c) }))}
                value={dNew.c}
                onPick={(c) => {
                  setDNew((d) => ({ ...d, c }));
                  setSheet("nuovo");
                }}
              />
            </>
          ),
        };
      case "patente": {
        const unchanged = dLicense.c === (license.licenseCategory ?? null) && dLicense.t === (license.transmission ?? null);
        return {
          key: "patente",
          footer: (
            <Btn variant="primary" size="lg" block disabled={unchanged} loading={busy === "license"} onClick={() => void saveLicense()}>
              Salva
            </Btn>
          ),
          body: (
            <>
              {head("Patente")}
              <div className={s.lbl}>Categoria</div>
              <div className={s.chips}>
                {CATEGORY_ORDER.map((c) => (
                  <button key={c} type="button" aria-pressed={dLicense.c === c} className={cn(s.chip, dLicense.c === c && s.chipOn)} onClick={() => setDLicense((d) => ({ ...d, c }))}>
                    {licenseCategoryShort(c)}
                  </button>
                ))}
              </div>
              <div className={s.lbl}>Cambio</div>
              <SegmentedControl
                fluid
                value={dLicense.t}
                onChange={(t) => setDLicense((d) => ({ ...d, t }))}
                options={TRANSMISSIONS.map((t) => ({ value: t, label: t === "manual" ? "Manuale" : "Automatico" }))}
              />
              <p className={p.hint}>Decide i veicoli adatti quando prenoti.</p>
            </>
          ),
        };
      }
      case "fase": {
        const options = (["AWAITING", "TEORIA", "PRATICA", "PATENTATO"] as Phase[]).filter((ph) => {
          if (!phasesEnabled || ph === "PATENTATO") return true;
          if (ph === "AWAITING" || ph === "TEORIA") return phasesEnabled.includes("TEORIA");
          return phasesEnabled.includes("PRATICA");
        });
        const unchanged = dPhase.phase === phase && (dPhase.phase !== "TEORIA" || dPhase.exam === toYmd(reg.theoryExamAt));
        return {
          key: "fase",
          footer: (
            <Btn variant="primary" size="lg" block disabled={unchanged || seatBlocked} loading={busy === "phase"} onClick={() => void savePhase()}>
              Salva
            </Btn>
          ),
          body: (
            <>
              {head("Fase")}
              <Choice
                value={dPhase.phase}
                onChange={(ph) => setDPhase((d) => ({ ...d, phase: ph }))}
                options={options.map((ph) => ({ value: ph, label: PHASE_LABEL[ph], sub: PHASE_SUB[ph] }))}
              />
              {dPhase.phase === "TEORIA" && (
                <>
                  <div className={s.lbl}>Esame di teoria</div>
                  <DatePickerInput value={dPhase.exam} onChange={(v) => setDPhase((d) => ({ ...d, exam: v }))} placeholder="Da fissare" />
                </>
              )}
              {needsSeat && (
                <p className={p.hint}>
                  {seatBlocked ? "Non ci sono licenze quiz libere: liberane una per passare alla teoria." : "Salvando gli assegni una licenza quiz."}
                </p>
              )}
            </>
          ),
        };
      }
      case "prenotazioni": {
        const pr = reg.examPriorityOverride == null ? "auto" : reg.examPriorityOverride ? "on" : "off";
        return {
          key: "prenotazioni",
          body: (
            <>
              {head("Prenotazioni")}
              <Rows>
                <Row k="Prenota dall'app" onClick={() => open("blocco")}>
                  {blocked ? bookingsLine(reg, null) : "Sì"}
                </Row>
                {autonomous.length > 0 && (
                  <Row k="Istruttore" face={assignedName ? { name: assignedName } : undefined} onClick={() => open("istruttore")}>
                    {assignedName ?? "Tutti"}
                  </Row>
                )}
              </Rows>
              {settings?.weeklyLimit && (
                <Switch checked={Boolean(reg.weeklyBookingLimitExempt)} onChange={(v) => void toggleExempt(v)}>
                  Esente dal limite settimanale
                  <small className={kit.small}>{reg.weeklyBookingLimitExempt ? "Può prenotare oltre il limite" : "Conta nel limite della settimana"}</small>
                </Switch>
              )}
              {settings?.groupLessons && (
                <Switch checked={Boolean(reg.groupLessonsOptIn)} onChange={(v) => void toggleGroup(v)}>
                  Guide di gruppo
                  <small className={kit.small}>{reg.groupLessonsOptIn ? "Può partecipare" : "Non partecipa"}</small>
                </Switch>
              )}
              {settings?.weeklyLimit && settings.examPriority && (
                <>
                  <div className={s.lbl}>Priorità esame</div>
                  <SegmentedControl
                    fluid
                    value={pr}
                    onChange={(v) => void setPriority(v)}
                    options={[
                      { value: "auto", label: "Automatica" },
                      { value: "on", label: "Sì" },
                      { value: "off", label: "No" },
                    ]}
                  />
                  <p className={p.hint}>{reg.examPriorityActive ? "Ora ha la priorità." : "Ora non ha la priorità."}</p>
                </>
              )}
            </>
          ),
        };
      }
      case "blocco": {
        if (blocked) {
          const auto = blockReason === "unpaid_threshold";
          return {
            key: "blocco-on",
            footer: auto ? undefined : (
              <Btn variant="primary" size="lg" block loading={busy === "block"} onClick={() => void setBlock(false)}>
                Sblocca
              </Btn>
            ),
            body: (
              <>
                {head(
                  "Prenotazioni bloccate",
                  auto
                    ? `${firstName} ha guide da pagare: si sblocca da solo quando le segni pagate.`
                    : blockUntil
                      ? `${firstName} non può prenotare dall'app fino al ${blockUntilInstantToDateLabel(blockUntil)}, poi si sblocca da solo.`
                      : `${firstName} non può prenotare dall'app finché non lo sblocchi.`,
                )}
              </>
            ),
          };
        }
        const tomorrow = new Date();
        tomorrow.setDate(tomorrow.getDate() + 1);
        const untilLabel = dBlock.until ? blockUntilInstantToDateLabel(blockUntilDateToInstant(dBlock.until)?.toISOString() ?? null) : null;
        return {
          key: "blocco",
          footer: (
            <Btn variant="primary" size="lg" block disabled={dBlock.mode === "date" && !dBlock.until} loading={busy === "block"} onClick={() => void setBlock(true)}>
              {dBlock.mode === "date" && untilLabel ? `Blocca fino al ${untilLabel}` : "Blocca"}
            </Btn>
          ),
          body: (
            <>
              {head("Blocca le prenotazioni", `${firstName} non potrà prenotare dall'app. Le guide già prese restano.`)}
              <Choice
                value={dBlock.mode}
                onChange={(m) => setDBlock((d) => ({ ...d, mode: m }))}
                options={[
                  { value: "indefinite", label: "Finché non lo sblocchi" },
                  { value: "date", label: "Fino a una data" },
                ]}
              />
              {dBlock.mode === "date" && (
                <div style={{ marginTop: 12 }}>
                  <DatePickerInput value={dBlock.until} onChange={(v) => setDBlock((d) => ({ ...d, until: v }))} minDate={tomorrow} placeholder="Ultimo giorno bloccato" />
                </div>
              )}
            </>
          ),
        };
      }
      case "istruttore": {
        // suggeriti: chi ha già fatto guide con l'allievo
        const done = new Map<string, number>();
        for (const l of reg.lessons) if (l.instructorName) done.set(l.instructorName, (done.get(l.instructorName) ?? 0) + 1);
        const withCount = autonomous.map((i) => ({ ...i, n: done.get(i.name) ?? 0 }));
        const suggested = withCount.filter((i) => i.n > 0).sort((a, b) => b.n - a.n);
        const rest = withCount.filter((i) => i.n === 0).sort((a, b) => a.name.localeCompare(b.name, "it"));
        const item = (i: (typeof withCount)[number]) => ({ value: i.id as string | null, label: i.name, sub: i.n ? (i.n === 1 ? "1 guida" : `${i.n} guide`) : undefined, face: true });
        return {
          key: "istruttore",
          body: (
            <>
              {head("Istruttore")}
              <PickList items={[{ value: null, label: "Nessuno", sub: "Prenota con tutti" }]} value={assignedId} onPick={(v) => void assign(v)} />
              {suggested.length > 0 && (
                <>
                  <div className={s.lbl}>Suggeriti</div>
                  <PickList items={suggested.map(item)} value={assignedId} onPick={(v) => void assign(v)} />
                </>
              )}
              {rest.length > 0 && (
                <>
                  <div className={s.lbl}>{suggested.length ? "Tutti" : "Istruttori"}</div>
                  <PickList items={rest.map(item)} value={assignedId} onPick={(v) => void assign(v)} />
                </>
              )}
            </>
          ),
        };
      }
      case "crediti": {
        const rows = ledgerRows(credits?.ledger ?? []).slice(0, 8);
        const balance = credits ? (credits.unit === "minutes" ? credits.availableCreditsLabel : formatCredits("lessons", credits.availableCredits)) : "—";
        return {
          key: "crediti",
          footer: (
            <Btn variant="primary" size="lg" block disabled={!creditDelta} loading={busy === "credits"} onClick={() => void saveCredits()}>
              {dCredits.dir === "grant" ? "Assegna" : "Togli"} {creditDelta ? creditWhat : ""}
            </Btn>
          ),
          body: (
            <>
              {head("Crediti", <span className={s.num}>{credits && credits.availableCredits > 0 ? `Ne ha ${balance} da usare.` : "Non ha crediti da usare."}</span>)}
              <SegmentedControl
                fluid
                value={dCredits.dir}
                onChange={(dir) => setDCredits((d) => ({ ...d, dir }))}
                options={[
                  { value: "grant", label: "Assegna" },
                  { value: "revoke", label: "Togli" },
                ]}
              />
              <div className={s.lbl}>{creditUnit === "minutes" ? "Quante ore" : "Quante guide"}</div>
              {creditUnit === "minutes" ? (
                <>
                  <input
                    className={p.input}
                    inputMode="decimal"
                    value={dCredits.hours}
                    placeholder="Es. 2 oppure 2:30"
                    aria-label="Ore"
                    onChange={(e) => setDCredits((d) => ({ ...d, hours: e.target.value }))}
                  />
                  <p className={p.hint}>{creditDelta ? formatCredits("minutes", creditDelta) : "Scrivi le ore: 2, 1,5 oppure 2:30"}</p>
                </>
              ) : (
                <div className={p.stepper}>
                  <button type="button" className={p.round} aria-label="Meno" disabled={dCredits.n <= 1} onClick={() => setDCredits((d) => ({ ...d, n: Math.max(1, d.n - 1) }))}>
                    <IcoMinus />
                  </button>
                  <span className={p.count}>{dCredits.n}</span>
                  <button type="button" className={p.round} aria-label="Più" disabled={dCredits.n >= 99} onClick={() => setDCredits((d) => ({ ...d, n: Math.min(99, d.n + 1) }))}>
                    <IcoPlus />
                  </button>
                  <span className={p.unitLabel}>{dCredits.n === 1 ? "guida" : "guide"}</span>
                </div>
              )}
              {rows.length > 0 && (
                <>
                  <div className={s.lbl}>Ultimi movimenti</div>
                  {rows.map((r) => (
                    <div key={r.id} className={p.mv}>
                      <span>
                        {r.label}
                        <small>{r.sub}</small>
                      </span>
                      <span className={cn(s.num, r.positive && p.mvPos)}>{r.value}</span>
                    </div>
                  ))}
                </>
              )}
            </>
          ),
        };
      }
      case "luoghi": {
        const av = profile?.availability ?? null;
        const ids = row?.locationIds ?? [];
        const primaryId = row?.defaultLocationId ?? null;
        return {
          key: "luoghi",
          body: (
            <>
              {head(locations.length ? "Luoghi e disponibilità" : "Disponibilità")}
              {byLocation ? (
                <>
                  <p className={s.plead}>{ids.length ? `Dove ${firstName} può iniziare le guide.` : "Nessun luogo scelto: vede tutti i luoghi."}</p>
                  {locations.map((l) => {
                    const on = ids.includes(l.id);
                    return (
                      <div key={l.id} style={{ display: "flex", alignItems: "center", gap: 12 }}>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <Check checked={on} onChange={() => void toggleLocation(l.id)}>
                            {l.name}
                            {on && primaryId === l.id && <small className={kit.small}>Principale</small>}
                          </Check>
                        </div>
                        {on && primaryId !== l.id && <TextLink className="!inline-flex !h-10 !items-center !rounded-[12px] !bg-[#f2f2f2] !px-4 !text-[14px] !font-semibold !no-underline hover:!bg-[#e8e8e8]" onClick={() => void setPrimary(l.id)}>Rendi principale</TextLink>}
                      </div>
                    );
                  })}
                </>
              ) : locations.length > 0 ? (
                <>
                  <p className={s.plead}>Il luogo che si mette da solo quando prenoti una guida per {firstName}.</p>
                  <Choice<string>
                    value={primaryId ?? "__none__"}
                    onChange={(v) => void setPrimary(v === "__none__" ? null : v)}
                    options={[
                      { value: "__none__", label: "Sede dell'autoscuola" },
                      ...locations.filter((l) => !l.isDefault).map((l) => ({ value: l.id, label: l.name })),
                    ]}
                  />
                </>
              ) : null}
              <div className={s.lbl}>Disponibilità</div>
              {av?.hasAvailability ? (
                <>
                  {DAYS.map(([k, label]) => {
                    const r = av.ranges?.[k] ?? [];
                    return (
                      <div key={k} className={p.day}>
                        <span>{label}</span>
                        <span>{r.length ? <b>{r.map((x) => `${hm(x.startMinutes)}–${hm(x.endMinutes)}`).join(", ")}</b> : "—"}</span>
                      </div>
                    );
                  })}
                  <p className={p.hint}>
                    {av.confirmedAt ? `Indicate da ${firstName} il ${dayMonthLong(av.confirmedAt)}. ` : ""}Non vincolano le prenotazioni.
                  </p>
                </>
              ) : (
                <p className={p.hint} style={{ marginTop: 0 }}>
                  Non ancora indicate: l&apos;app gliele chiede al prossimo accesso.
                </p>
              )}
            </>
          ),
        };
      }
      case "contatti":
        return {
          key: "contatti",
          body: (
            <>
              {head("Contatti e accesso")}
              <Rows>
                <Row k="Email" wrap>
                  {reg.student.email || "—"}
                </Row>
                <Row k="Telefono" onClick={() => open("telefono")}>
                  {reg.student.phone || "Aggiungi"}
                </Row>
                <Row k="App" wrap>
                  {reg.student.activatedAt
                    ? `Dal ${dayMonthLong(reg.student.activatedAt)}`
                    : row?.neverAccessed
                      ? "Mai entrato"
                      : reg.student.loginPhone
                        ? "Primo accesso da fare"
                        : "Sì"}
                </Row>
              </Rows>
              {reg.student.loginPhone && !reg.student.activatedAt && (
                <p className={p.hint}>Nell&apos;app tocca «Primo accesso» e scrive il suo numero: poi sceglie email e password.</p>
              )}
            </>
          ),
        };
      case "telefono": {
        const unchanged = dPhone.trim() === (reg.student.phone ?? "");
        return {
          key: "telefono",
          footer: (
            <Btn variant="primary" size="lg" block disabled={unchanged} loading={busy === "phone"} onClick={() => void savePhone()}>
              Salva
            </Btn>
          ),
          body: (
            <>
              {head("Telefono")}
              <input
                className={p.input}
                type="tel"
                inputMode="tel"
                autoComplete="off"
                value={dPhone}
                placeholder="+39 347 555 0100"
                aria-label="Telefono"
                onChange={(e) => setDPhone(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !unchanged) void savePhone();
                }}
              />
              <p className={p.hint}>Lascialo vuoto per toglierlo.</p>
            </>
          ),
        };
      }
      case "documenti": {
        const media = profile?.media ?? null;
        const sigBase = `/api/students/${studentId}/media/signature`;
        const photoBase = `/api/students/${studentId}/media/photo`;
        return {
          key: "documenti",
          body: (
            <>
              {head("Documenti", "Da scaricare in originale o nel formato del Portale dell'automobilista.")}
              <div className={p.doc}>
                <div className={p.docK}>
                  Firma
                  {!media?.signatureUrl && <small>In attesa dell&apos;allievo</small>}
                </div>
                {media?.signatureUrl && (
                  <>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img className={p.sig} src={media.signatureUrl} alt="Firma" />
                    <span className={p.links}>
                      <a href={`${sigBase}?variant=original`} download>
                        Originale
                      </a>
                      <a href={`${sigBase}?variant=portale`} download>
                        Portale
                      </a>
                    </span>
                  </>
                )}
              </div>
              <div className={p.doc}>
                <Face name={name} src={photoUrl} size={48} />
                <div className={p.docK}>
                  Foto profilo
                  {!photoUrl && <small>Nessuna foto</small>}
                </div>
                {photoUrl && (
                  <span className={p.links}>
                    <a href={`${photoBase}?variant=original`} download>
                      Originale
                    </a>
                    <a href={`${photoBase}?variant=portale`} download>
                      Portale
                    </a>
                  </span>
                )}
              </div>
              <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => void uploadPhoto(e)} />
              <Btn variant="secondary" size="lg" block className={p.secondaryWide} loading={busy === "photo"} onClick={() => fileRef.current?.click()}>
                {photoUrl ? "Cambia la foto" : "Carica una foto"}
              </Btn>
            </>
          ),
        };
      }
      case "whatsapp":
        return {
          key: "whatsapp",
          footer:
            waLink.state === "ready" ? (
              <div className={s.pfRow}>
                <Btn
                  variant="secondary"
                  size="lg"
                  style={{ flex: "0 0 auto" }}
                  onClick={() => {
                    void navigator.clipboard.writeText(waText);
                    setCopied(true);
                    window.setTimeout(() => setCopied(false), 1800);
                  }}
                >
                  {copied ? "Copiato" : "Copia"}
                </Btn>
                <a className={cn(kit.btn, kit.primary, kit.lg)} style={{ flex: 1, textDecoration: "none" }} href={waLink.href} target="_blank" rel="noopener noreferrer">
                  <span className={kit.btnLabel}>Apri WhatsApp</span>
                </a>
              </div>
            ) : (
              <Btn variant="primary" size="lg" block onClick={() => open("telefono")}>
                {waLink.state === "missing" ? "Aggiungi il numero" : "Correggi il numero"}
              </Btn>
            ),
          body: (
            <>
              {head(
                "Benvenuto WhatsApp",
                waLink.state === "ready"
                  ? "Il messaggio ha il link per entrare nell'app."
                  : waLink.state === "missing"
                    ? `Manca il numero di ${firstName}.`
                    : "Il numero non va bene per WhatsApp.",
              )}
              <div className={p.msg}>{waText}</div>
              <p className={p.hint}>
                <a href={settingsHref} style={{ color: "inherit", textDecoration: "underline", textUnderlineOffset: 2 }}>
                  Modifica il messaggio
                </a>
              </p>
            </>
          ),
        };
      default:
        return null;
    }
  }

  /* ── disegno ──────────────────────────────────────────────────────────── */
  if (failed && !row && !profile) {
    return (
      <div className={p.page} style={{ display: "block" }}>
        <button type="button" className={p.back} onClick={onBack}>
          <IcoBack />
          Allievi
        </button>
        <div className={s.empty}>
          <b>Non siamo riusciti ad aprire la scheda</b>
          <span style={{ marginBottom: 16 }}>L&apos;allievo non c&apos;è più o la connessione è caduta.</span>
          <Btn variant="outline" onClick={() => void reload()}>
            Riprova
          </Btn>
        </div>
      </div>
    );
  }

  const guides = reg?.lessons.length ?? null;
  const showGuides = phase !== "AWAITING" && phase !== "TEORIA";
  // «mai entrato» viene dalla lista (ultimo accesso), il resto dal registro
  const appLine = reg?.student.activatedAt
    ? `Nell'app dal ${dayMonthLong(reg.student.activatedAt)}`
    : row?.neverAccessed
      ? "Non è mai entrato nell'app"
      : reg?.student.loginPhone
        ? "Primo accesso da fare"
        : row || reg
          ? "Nell'app"
          : null;
  const appMuted = !reg?.student.activatedAt && Boolean(row?.neverAccessed || reg?.student.loginPhone);
  const placeName = row?.defaultLocationName ?? (row?.defaultLocationId ? locations.find((l) => l.id === row.defaultLocationId)?.name : null) ?? null;

  return (
    <>
    <div className={p.page} data-testid="student-profile-v2">
      {/* ── sinistra: identità ─────────────────────────────────────────── */}
      <aside className={p.side}>
        <button type="button" className={p.back} onClick={onBack}>
          <IcoBack />
          Allievi
        </button>
        <div className={p.idc}>
          <div className={p.idLeft}>
            {person ? <Face name={name} src={photoUrl} size={96} className={p.avatar} /> : <SkCircle size={96} />}
            {person ? <FitName text={name} /> : <div className={p.name}><SkBar w={160} h={24} /></div>}
            <div className={p.lic}>{person ? licenseLine(license) : <SkBar w={120} h={12} />}</div>
            {flag && (
              <div className={p.flag}>
                {examReady && !blocked && <IcoTick />}
                {flag}
              </div>
            )}
          </div>
          <div className={p.stats}>
            <div className={p.st}>
              <b className={s.num}>{hours ? hours.short.replace("/", " di ") : <SkBar w={44} h={16} />}</b>
              <span>{hours?.label ?? "Ore di guida"}</span>
            </div>
            <div className={p.st}>
              <b className={s.num}>{guides !== null ? <span className={p.fade}>{guides}</span> : <SkBar w={28} h={20} />}</b>
              <span>{guides === 1 ? "Guida" : "Guide"}</span>
            </div>
            <div className={p.st}>
              <b>{person ? PHASE_LABEL[phase] : <SkBar w={64} h={20} />}</b>
              <span>Fase</span>
            </div>
          </div>
        </div>
        <div className={p.acts} style={acts.length === 1 ? { gridTemplateColumns: "1fr" } : undefined}>
          {acts}
        </div>
        <div className={p.facts}>
          <div className={p.fact}>
            <LineIcon name="mail" size={22} />
            <span>{person ? person.email || <span className={p.muted}>Nessuna email</span> : <SkBar w={180} h={12} />}</span>
          </div>
          <div className={p.fact}>
            <LineIcon name="phone" size={22} />
            {person ? (
              (reg?.student.phone ?? row?.phone) ? (
                <span>{reg?.student.phone ?? row?.phone}</span>
              ) : (
                <span>
                  <span className={p.muted}>Nessun telefono</span>
                  <button type="button" className={p.inline} onClick={() => reg && open("telefono")}>
                    Aggiungi
                  </button>
                </span>
              )
            ) : (
              <SkBar w={140} h={12} />
            )}
          </div>
          <div className={p.fact}>
            <FactIcon>{I.phone}</FactIcon>
            <span className={cn(appMuted && p.muted)}>{appLine ?? <SkBar w={160} h={12} />}</span>
          </div>
          {locations.length > 0 && (
            <div className={p.fact}>
              <LineIcon name="pin" size={22} />
              <span>{placeName ?? (row?.locationIds?.length ? `${row.locationIds.length} luoghi` : "Sede dell'autoscuola")}</span>
            </div>
          )}
        </div>
      </aside>

      {/* ── destra: Panoramica ─────────────────────────────────────────── */}
      <div className={p.main}>
        <nav className={p.tabs} aria-label="Scheda allievo">
          <button type="button" className={cn(p.tab, tab === "panoramica" && p.tabOn)} aria-current={tab === "panoramica" ? "page" : undefined} onClick={() => setTab("panoramica")}>
            Panoramica
          </button>
          {showGuides && (
            <button type="button" className={cn(p.tab, tab === "guide" && p.tabOn)} aria-current={tab === "guide" ? "page" : undefined} onClick={() => setTab("guide")}>
              Guide {guides !== null ? <span className={cn(p.n, s.num, p.fade)}>{guides}</span> : <SkBar w={14} h={12} style={{ alignSelf: "center" }} />}
            </button>
          )}
          {gestionale && (
            <button type="button" className={cn(p.tab, tab === "fascicolo" && p.tabOn)} aria-current={tab === "fascicolo" ? "page" : undefined} onClick={() => setTab("fascicolo")}>
              Fascicolo
            </button>
          )}
          <button type="button" className={cn(p.tab, tab === "quiz" && p.tabOn)} aria-current={tab === "quiz" ? "page" : undefined} onClick={() => setTab("quiz")}>
            Quiz
          </button>
        </nav>

        <div hidden={tab !== "panoramica"}>
          {hero}

          <div className={p.tiles}>
            {tiles.map((t) => (
              <button key={t.k} type="button" className={p.tile} onClick={() => reg && open(t.k)} aria-disabled={!reg || undefined}>
                <TileIcon src={t.icon} />
                <h3>{t.title}</h3>
                <div className={p.tileSub}>{sub(t.text)}</div>
                {/* sul desktop (piano ui/009) la tessera è una riga «voce · valore · Modifica», come le Info personali di Airbnb */}
                <span className={p.tileAct} aria-hidden>
                  Modifica
                </span>
              </button>
            ))}
          </div>

          {/* «Prossime guide» del mobile, SEMPRE: righe semplici; vuota = una riga discreta con «Prenota una guida» */}
          {reg ? (
            <section className={cn(p.next, p.fade)}>
              <h2 className={p.nextTitle}>Prossime guide</h2>
              {upcoming && upcoming.length ? (
                upcoming.slice(0, 3).map((l) => (
                  <button key={l.id} type="button" className={p.nextRow} onClick={() => go({ tab: "agenda", date: toYmd(l.startsAt) })}>
                    <span className={p.nextDay}>
                      <b>{new Date(l.startsAt).getDate()}</b>
                      <span>{new Date(l.startsAt).toLocaleDateString("it-IT", { month: "short" }).replace(".", "")}</span>
                    </span>
                    <span className={p.nextTx}>
                      <span>{weekdayLong(l.startsAt).replace(/^./, (c) => c.toUpperCase())}</span>
                      <span>{lessonLine(l)}</span>
                    </span>
                  </button>
                ))
              ) : (
                <div className={p.nextEmpty}>
                  <span>Nessuna guida in programma</span>
                  <Btn variant="secondary" onClick={() => book("guida")}>
                    Prenota una guida
                  </Btn>
                </div>
              )}
              {showGuides && upcoming && upcoming.length > 3 ? (
                <Btn variant="secondary" className={p.nextAll} onClick={() => setTab("guide")}>
                  Mostra tutte ({upcoming.length})
                </Btn>
              ) : null}
            </section>
          ) : (
            <section className={p.next} aria-hidden>
              <SkBar w={160} h={20} />
              {[0, 1].map((i) => (
                <div key={i} className={p.nextRow} style={{ cursor: "default" }}>
                  <SkBar w={56} h={56} />
                  <span className={p.nextTx}>
                    <SkBar w={140} h={14} />
                    <span style={{ marginTop: 8 }}>
                      <SkBar w={200} h={12} />
                    </span>
                  </span>
                </div>
              ))}
            </section>
          )}

          {/* riga-card Road come nel mobile: apre le guide con «Dove sbaglia» */}
          {showGuides ? (
            <button type="button" className={p.roadCard} onClick={() => setTab("guide")}>
              <span className={p.roadThumb}>
                {/* eslint-disable-next-line @next/next/no-img-element -- icona 3D statica */}
                <img src="/images/nav/road-3d.png" alt="" draggable={false} />
              </span>
              <span className={p.nextTx}>
                <span className={p.roadTitle}>Road</span>
                <span>{roadData === null ? <SkBar w={160} h={12} /> : roadLine}</span>
              </span>
              <IcoChev className={p.roadChev} />
            </button>
          ) : null}
        </div>

        {visited.has("guide") && showGuides && (
          <div hidden={tab !== "guide"}>
            <GuidesTab
              studentId={studentId}
              firstName={firstName}
              lessons={(reg?.lessons as Lesson[] | undefined) ?? null}
              manual={manual}
              mode={mode}
              phase={phase}
              availableCredits={credits?.availableCredits ?? 0}
              creditUnitMinutes={(credits?.unit ?? unit) === "minutes"}
              host={tab === "guide" ? panelHost : null}
              patchLesson={patchLesson}
              reload={reload}
              onChanged={(patch) => {
                if (patch?.studentPhase) {
                  patchReg((x) => ({ ...x, studentPhase: patch.studentPhase as Phase, ...(patch.licenseNumber ? { licenseNumber: patch.licenseNumber } : {}) }));
                  patchRow({ studentPhase: patch.studentPhase as Phase });
                }
                onChanged();
              }}
            />
          </div>
        )}
        {visited.has("fascicolo") && gestionale && (
          <div hidden={tab !== "fascicolo"}>
            <FascicoloTab
              studentId={studentId}
              reloadKey={row}
              host={tab === "fascicolo" ? panelHost : null}
              onGiveGo={(goNote, v) =>
                onGiveGo({
                  studentId,
                  name,
                  firstName: person?.firstName ?? v.studentFirstName,
                  lastName: person?.lastName ?? "",
                  phase: reg?.studentPhase ?? row?.studentPhase ?? null,
                  goNote,
                })
              }
              onBlock={(v) => onBlockApp({ studentId, firstName: v.studentFirstName })}
              onChanged={onChanged}
            />
          </div>
        )}
        {visited.has("quiz") && (
          <div hidden={tab !== "quiz"}>
            <QuizTab
              studentId={studentId}
              firstName={firstName}
              theoryEnabled={phasesEnabled ? phasesEnabled.includes("TEORIA") : null}
              hasSeat={hasSeat}
              host={tab === "quiz" ? panelHost : null}
              canGrant={(quiz?.available ?? 0) > 0}
              granting={busy === "seat"}
              onGrantSeat={() => void grantSeat()}
            />
          </div>
        )}
      </div>
    </div>

      {/* fuori dalla pagina: la sua animazione d'ingresso (transform) farebbe da contenitore al pannello fisso */}
      <SidePanel open={sheet !== null && Boolean(reg)} onClose={close} contentKey={shown?.key ?? "none"} footer={shown?.footer}>
        {shown?.body}
      </SidePanel>
      {/* qui le tab montano il loro pannello (Guide, Fascicolo, Quiz) */}
      <div ref={setPanelHost} />

    </>
  );
}

export type { Profile };

/**
 * Nome su una riga: parte da 28 px (anteprima A3) e scende a passi di 1 px fino
 * a 22; oltre, puntini. Misura prima del disegno, quindi niente salti.
 */
export function FitName({ text }: { text: string }) {
  const ref = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      el.style.fontSize = "";
      const base = parseFloat(getComputedStyle(el).fontSize) || 28;
      let size = base;
      while (el.scrollWidth > el.clientWidth && size > base - 6) {
        size -= 1;
        el.style.fontSize = `${size}px`;
      }
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [text]);
  return (
    <div ref={ref} className={`${p.name} ${p.nameFit}`} title={text}>
      {text}
    </div>
  );
}
