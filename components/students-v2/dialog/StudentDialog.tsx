"use client";

/**
 * La scheda allievo: grande dialog sopra la lista (piano ui/009 fasi 18-19).
 * A sinistra l'identità, ferma; a destra le tab (Panoramica, Guide, Quiz,
 * Fascicolo) e, sopra, le sotto-viste con la freccia indietro (`useStack`).
 * Il piede c'è solo nelle sotto-viste che salvano qualcosa.
 */

import { countsInTotal } from "@/lib/autoscuole/lesson-totals";
import { LineIcon } from "@/components/ui/line-icon";
import { useAtomValue } from "jotai";
import { companyAtom } from "@/atoms/company.store";
import { isOwner } from "@/lib/autoscuole/roles";
import * as React from "react";
import { buttonVariants } from "@/components/ui/button";
import { usePathname, useRouter } from "next/navigation";

import { PickList } from "@/components/agenda-v3/panel-kit";
import { Btn, Check, Choice, Face, FieldInput, Row, Rows, Switch, TextLink, styles as kit } from "@/components/agenda-v3/kit";
import {
  prefetchWhatsAppWelcomeContext,
  useWelcomeSettingsHref,
  useWhatsAppWelcomeContext,
} from "@/components/pages/Autoscuole/StudentWhatsAppButton";
import { DatePickerInput } from "@/components/ui/date-picker";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { invalidateUserPhoto, useUserPhotoUrl } from "@/components/ui/user-photo";
import {
  adjustAutoscuolaStudentLessonCredits,
  assignStudentToInstructor,
  setExamPriorityOverride,
  setStudentDefaultLocation,
  setStudentExamReady,
  toggleStudentBookingBlock,
  toggleUnpaidAutoBlockExempt,
  toggleWeeklyBookingLimitExempt,
  updateStudentGroupLessonOptIn,
  updateStudentLicensePath,
  updateStudentPhase,
  updateStudentPhone,
} from "@/lib/actions/autoscuole.actions";
import { grantQuizSeat } from "@/lib/actions/autoscuole-settings.actions";
import { getNewLicensePathPreview, startNewLicensePath, type NewLicensePathPreviewDto } from "@/lib/actions/autoscuole-license-paths.actions";
import { setStudentLocations } from "@/lib/actions/autoscuole-student-locations.actions";
import { canRecordExamOutcome } from "@/lib/autoscuole/exam-outcome";
import { isAnyExam } from "@/lib/autoscuole/exam-kind";
import { blockUntilDateToInstant, blockUntilInstantToDateLabel } from "@/lib/autoscuole/booking-block";
import { formatCredits } from "@/lib/autoscuole/lesson-credit-unit";
import { LICENSE_CATEGORIES, TRANSMISSIONS, licenseCategoryShort, type LicenseCategory, type Transmission } from "@/lib/autoscuole/license";
import { closedPathsNewestFirst, isQualification, openPath, pathLabel } from "@/lib/autoscuole/license-paths";
import { formatStudentName, type StudentNameOrder } from "@/lib/autoscuole/student-name-order";
import { parseHoursInput } from "@/lib/autoscuole/weekly-limit";
import { buildWhatsAppLink, licenseCategoryWithArticle, renderWelcomeMessage } from "@/lib/autoscuole/whatsapp-welcome";
import { cn } from "@/lib/utils";

import type { TodoPerson } from "@/lib/autoscuole/fascicolo/todo";
import { useStudentRoad } from "@/components/pages/Autoscuole/road/StudentRoad";
import type { Student, StudentsBoot } from "../model";
import { patchProfile, useStudentProfile } from "../profile-cache";
import { loadPratica } from "../ProfilePortalePratica";
import {
  CATEGORY_ORDER,
  PHASE_LABEL,
  bookingsLine,
  contactsLine,
  usesApp,
  creditsLine,
  dayMonthLong,
  documentsLine,
  hasCredits,
  hoursFigure,
  hoursNum,
  isManual,
  ledgerRows,
  licenseLine,
  payModeOf,
  placesLine,
  timeOf,
  unpaidLessons,
  weekdayLong,
  type Phase,
  type Register,
} from "../profile-model";
import { heroAwayOn, reviewCtaTarget, studentSituation, type SituationAction as BaseAction } from "../situation";
import { aggiornaPraticaDalPortale, usePortaleVista } from "../portale-vista";
import { situazioneConPortale, type PortaleAction } from "@/lib/portale/vista-allievo-situazione";

type SituationAction = BaseAction | PortaleAction;
import { patchBoot } from "../students-cache";
import { AskView, FascicoloTab, EntryView, useFascicolo } from "./DialogFascicolo";
import {
  GuideExtraLines,
  GuidesView,
  LateOneView,
  LateView,
  lateLessons,
  LessonLine,
  lessonAttempts,
  LessonView,
  LevelsView,
  SpotsView,
  evalSheetLoaded,
  pastLessons,
  useGuideExtras,
  warmEvalSheet,
  type GuideFilter,
  type Lesson,
} from "./DialogGuides";
import { QuizTab, SalaView, useQuiz } from "./DialogQuiz";
import { DialogSkeleton } from "./DialogSkeleton";
import { Layer, ProfileDialog, Section, TabsLayer, useStack, type LayerState } from "./ProfileDialog";
import { DataList } from "@/components/ui/v2/data";
import d from "./dialog.module.css";
import p from "../profile.module.css";
import s from "../students.module.css";

/* ── icone ─────────────────────────────────────────────────────────────── */

const IcoApp = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#222" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <rect x="6" y="2" width="12" height="20" rx="3" />
    <path d="M11 18h2" />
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

/** Una sotto-vista della colonna destra. */
type Route =
  | { k: "sheet"; id: Sheet }
  | { k: "guides"; f: GuideFilter }
  | { k: "lesson"; id: string }
  | { k: "levels" }
  | { k: "spots" }
  | { k: "late" }
  | { k: "lateOne"; id: string }
  | { k: "sala" }
  | { k: "entry"; key: string }
  | { k: "ask" };
type Tab = "panoramica" | "guide" | "quiz" | "fascicolo";
/** `&pane=` nell'URL (lo usano Road e i link di prima). */
const tabFromPane = (pane: string | null): Tab =>
  pane === "lessons" || pane === "notes" || pane === "road" ? "guide" : pane === "fascicolo" || pane === "quiz" ? pane : "panoramica";
const PANE: Record<Tab, string | null> = { panoramica: null, guide: "lessons", quiz: "quiz", fascicolo: "fascicolo" };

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

export function StudentDialog({
  studentId,
  companyId,
  boot,
  order,
  gestionale,
  canWrite,
  open: isOpen,
  origin,
  onClose,
  onExited,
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
  /** Falso mentre si richiude verso la riga. */
  open: boolean;
  origin: HTMLElement | null;
  onClose: () => void;
  onExited: () => void;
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
  // Blocco a mano ed esenzione dal blocco per pagamenti: solo titolare e admin,
  // sempre disponibili nella scheda, in ogni fase e con o senza blocco automatico.
  const company = useAtomValue(companyAtom);
  const canManageBlock = company?.role === "admin" || isOwner(company?.autoscuolaRole ?? null);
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
  const nav = useStack<Route>(() => []);
  const [picked, setTab] = React.useState<Tab>(() => (typeof window === "undefined" ? "panoramica" : tabFromPane(new URLSearchParams(window.location.search).get("pane"))));
  const { push, pop } = nav;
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
      push({ k: "sheet", id: next });
    },
    [push, license.licenseCategory, license.transmission, phase, reg?.theoryExamAt, reg?.student.phone, reg?.licensePaths, studentId],
  );

  /* ── azioni ───────────────────────────────────────────────────────────── */
  const saveLicense = async () => {
    setBusy("license");
    const r = await updateStudentLicensePath({ studentId, licenseCategory: dLicense.c as LicenseCategory, transmission: dLicense.t as Transmission });
    setBusy(null);
    if (failMsg(r)) return;
    patchReg((x) => ({ ...x, licenseCategory: dLicense.c, transmission: dLicense.t }));
    patchRow({ licenseCategory: dLicense.c, transmission: dLicense.t });
    toast.success({ description: r.message ?? "Patente aggiornata." });
    pop();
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
    pop();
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
    // la data che ha scritto il server, non quella chiesta
    const savedExam = ("data" in r ? r.data?.theoryExamAt : undefined) ?? null;
    patchReg((x) => ({
      ...x,
      studentPhase: dPhase.phase,
      theoryExamAt: dPhase.phase === "TEORIA" ? savedExam : x.theoryExamAt,
      quizSeatGrantedAt: needsSeat ? new Date().toISOString() : x.quizSeatGrantedAt,
    }));
    patchRow({ studentPhase: dPhase.phase, ...(dPhase.phase === "TEORIA" ? { theoryExamAt: savedExam } : {}) });
    toast.success({ description: r.message ?? "Fase aggiornata." });
    pop();
    onChanged();
    void reload();
  };

  /** Il foglio «Fase» già sulla fase proposta: si salva da lì. */
  const openPhase = (next: Phase) => {
    open("fase");
    setDPhase({ phase: next, exam: toYmd(reg?.theoryExamAt) });
  };

  const grantSeat = async () => {
    setBusy("seat");
    // `grantQuizSeat` accetta solo chi è «In attesa»: chi è già in Teoria la riceve col cambio fase
    const r = phase === "TEORIA" ? await updateStudentPhase({ studentId, phase: "TEORIA", grantSeat: true }) : await grantQuizSeat({ studentId });
    setBusy(null);
    if (failMsg(r)) return;
    patchReg((x) => ({ ...x, studentPhase: "TEORIA", quizSeatGrantedAt: new Date().toISOString() }));
    patchRow({ studentPhase: "TEORIA" });
    toast.success({ description: "Licenza quiz assegnata." });
    onChanged();
    void reload();
  };

  const toggleReady = async (next: boolean) => {
    if (busy) return;
    setBusy("ready");
    const r = await setStudentExamReady({ studentId, ready: next });
    setBusy(null);
    if (failMsg(r)) return;
    const rd = (r as { data?: { examReadyAt?: string | null; examReadyByName?: string | null } }).data;
    const at = rd?.examReadyAt ?? (next ? new Date().toISOString() : null);
    patchReg((x) => ({ ...x, examReady: next, examReadyAt: at, examReadyByName: next ? rd?.examReadyByName ?? null : null }));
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
    if (nav.top?.k === "sheet" && nav.top.id === "blocco") pop();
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

  const toggleUnpaidExempt = async (next: boolean) => {
    if (busy) return;
    setBusy("unpaidExempt");
    const r = await toggleUnpaidAutoBlockExempt({ studentId, exempt: next });
    setBusy(null);
    if (failMsg(r) || !r.success) return;
    // Accesa, un blocco per debito si scioglie subito; spenta, l'allievo sopra
    // soglia si riblocca: la riga «Prenota dall'app» segue lo stato vero.
    const { bookingBlocked, bookingBlockReason } = r.data;
    patchReg((x) => ({ ...x, unpaidAutoBlockExempt: next, bookingBlocked, bookingBlockReason }));
    patchRow({ bookingBlocked, bookingBlockReason });
    toast.success({ description: next ? "Non verrà bloccato per i pagamenti." : "Blocco per pagamenti riattivato." });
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
    if (instructorId === assignedId) return pop();
    setBusy("instructor");
    const r = await assignStudentToInstructor({ studentId, instructorId });
    setBusy(null);
    if (failMsg(r)) return;
    patchRow({ assignedInstructorId: instructorId });
    toast.success({
      description: instructorId ? `Assegnato a ${instructors.find((i) => i.id === instructorId)?.name ?? "istruttore"}.` : "Prenota con tutti gli istruttori.",
    });
    pop();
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
    pop();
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
  const book = (type: "guida" | "esame" | "esame_teoria") => go({ tab: "agenda", newFor: studentId, ...(type !== "guida" ? { newType: type } : {}) });
  /* i dati delle sezioni partono subito, in parallelo; `pane` nell'URL segue la pill (il ritorno da Road la ritrova) */
  const entered = React.useRef(false);
  const quizData = useQuiz(studentId);
  const fascicolo = useFascicolo(studentId, gestionale, row);
  // REG-882 piano 023: ciò che dice il Portale (solo col Gestionale; spento = scheda identica a oggi)
  const portale = usePortaleVista(studentId, gestionale);
  const [evalReady, setEvalReady] = React.useState(evalSheetLoaded);
  React.useEffect(() => {
    let live = true;
    void warmEvalSheet().then(() => live && setEvalReady(true));
    return () => {
      live = false;
    };
  }, []);
  const pane = PANE[picked];
  React.useEffect(() => {
    if (!isOpen) return;
    const q = new URLSearchParams(window.location.search);
    if (q.get("student") !== studentId || q.get("pane") === pane) return;
    if (pane) q.set("pane", pane);
    else q.delete("pane");
    window.history.replaceState(window.history.state, "", `${pathname}?${q.toString()}`);
  }, [pane, isOpen, studentId, pathname]);
  // REG-882: la pratica del Portale parte con la scheda (solo col Gestionale), come il fascicolo.
  React.useEffect(() => {
    if (gestionale) void loadPratica(studentId);
  }, [studentId, gestionale]);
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

  /* ── testata ──────────────────────────────────────────────────────────── */
  const manualBlock = blocked && blockReason !== "unpaid_threshold";
  const unpaidBlock = blocked && blockReason === "unpaid_threshold";

  /* ── quello che serve al punto della situazione ─────────────── */
  const exam = reg?.nextExam ?? null;
  const lessonsAll = (reg?.lessons as Lesson[] | undefined) ?? null;
  const upcoming = lessonsAll
    ? lessonsAll
        .filter((l) => !l.cancelledAt && !l.cancellationKind && new Date(l.startsAt).getTime() > Date.now())
        .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
    : null;
  const roadOn = phase !== "AWAITING" && phase !== "TEORIA";

  const road = useStudentRoad(studentId, roadOn);
  const extras = useGuideExtras(lessonsAll, road);
  /* ── il punto della situazione: una protagonista, i passi, cosa si vede ── */
  const now = Date.now();
  const lessons = lessonsAll ?? [];
  const fasc = gestionale ? fascicolo.view ?? null : null;
  const lastDone = lessons
    .filter((l) => !l.cancelledAt && !l.cancellationKind && new Date(l.startsAt).getTime() <= now)
    .sort((a, b) => b.startsAt.localeCompare(a.startsAt))[0];
  const examToRecord =
    isAnyExam(lastDone?.type) && lastDone && !lastDone.examOutcome && canRecordExamOutcome({ type: lastDone.type, status: lastDone.status, studentId, startsAt: lastDone.startsAt }) ? lastDone : null;
  const lastTheory = reg?.examResults?.find((r) => r.kind === "theory") ?? null;
  const situation = situazioneConPortale(studentSituation({
    phase,
    quiz,
    hasSeat,
    gestionale,
    dossier: fasc
      ? {
          lead: fasc.lead.kind,
          awaitingGo: fasc.awaitingGo,
          revoked: Boolean(fasc.revoked),
          incomplete: fasc.canRevoke,
          waiting: fasc.scope === "requests" && fasc.sentBack.length > 0,
        }
      : null,
    theoryExamAt: reg ? reg.theoryExamAt ?? null : row?.theoryExamAt ?? null,
    manualBlock,
    unpaidBlock,
    hasNextExam: Boolean(exam),
    examToRecord: Boolean(examToRecord),
    theoryRetry: Boolean(lastTheory && (lastTheory.outcome === "respinto" || lastTheory.outcome === "assente") && !reg?.nextTheoryExam),
    examReady,
    hoursDone: Boolean(summary?.isCompleted),
    readyByHand: gestionale,
    hasUpcoming: Boolean(upcoming?.length),
    hasLessons: lessonsAll ? lessonsAll.length > 0 : (row?.summary.completedLessons ?? 0) > 0,
    hasQuizHistory: (quizData.data?.detail?.totalSessions ?? 0) > 0,
    now,
  }), portale.vista ?? null);
  const { drives, showBookingData } = situation;
  const hours = summary ? hoursFigure(summary) : null;
  // finché non guida, le ore contano solo se ne ha già fatte
  const hoursMatter = drives || ((phase === "PRATICA" || phase === "PATENTATO") && (hours?.ratio ?? 0) > 0);

  /* ── tessere ──────────────────────────────────────────────────────────── */
  const tiles: Array<{ k: Sheet; title: string; text: string | null }> = [
    {
      k: "percorso",
      
      title: "Percorso",
      text: [hoursMatter ? hours?.long : null, license.licenseCategory ? pathLabel(license) : null, PHASE_LABEL[phase]].filter(Boolean).join(" · "),
    },
    ...(showBookingData || canManageBlock ? [{ k: "prenotazioni" as Sheet, title: "Prenotazioni", text: reg ? bookingsLine(reg, assignedName) : null }] : []),
    ...(hasCredits(mode) && (showBookingData || (credits?.availableCredits ?? 0) > 0) ? [{ k: "crediti" as Sheet, title: "Crediti", text: profile ? creditsLine(credits) || "Nessun credito" : null }] : []),
    ...(showBookingData
      ? [
          {
            k: "luoghi" as Sheet,
            title: locations.length ? "Luoghi e disponibilità" : "Disponibilità",
            text: profile ? placesLine(row, profile.availability, locations) : null,
          },
        ]
      : []),
    { k: "contatti", title: "Contatti e accesso", text: reg ? contactsLine(reg, Boolean(row?.neverAccessed)) : null },
    { k: "documenti", title: "Documenti", text: profile ? documentsLine(profile.media) : null },
  ];

  /* ── contenuto del pannello ───────────────────────────────────────────── */
  function sheetContent(sheet: Sheet): { key: string; body: React.ReactNode; footer?: React.ReactNode } | null {
    if (!reg) return null;
    const head = (title: string, lead?: React.ReactNode) => (
      <>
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
                  {phase === "TEORIA" &&
                    (reg.nextTheoryExam ? (
                      <Row k="Esame di teoria" onClick={() => go({ tab: "agenda", date: toYmd(reg.nextTheoryExam!.startsAt) })}>
                        {dayMonthLong(reg.nextTheoryExam.startsAt)}
                      </Row>
                    ) : (
                      <Row k="Esame di teoria" onClick={() => open("fase")}>
                        {reg.theoryExamAt ? dayMonthLong(reg.theoryExamAt) : "Da fissare"}
                      </Row>
                    ))}
                  {phase !== "AWAITING" && phase !== "TEORIA" && reg.pinkSheet?.expiresAt && (
                    <Row k="Foglio rosa">Fino al {dayMonthLong(reg.pinkSheet.expiresAt)} {new Date(reg.pinkSheet.expiresAt).getFullYear()}</Row>
                  )}
                </Rows>
                {phase === "AWAITING" && (
                  <div className={p.closed}>
                    <span>
                      Licenza quiz
                      <small>{(quiz?.available ?? 0) <= 0 ? "Nessuna licenza quiz disponibile" : "Assegnala per attivare la teoria"}</small>
                    </span>
                    <Btn variant="secondary" loading={busy === "seat"} disabled={(quiz?.available ?? 0) <= 0} onClick={() => void grantSeat()}>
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
              <Btn variant="secondary" size="lg" className={p.secondaryWide} onClick={() => open("nuovo")}>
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
                      <TextLink className="!font-normal !no-underline" onClick={() => push({ k: "guides", f: "all" })}>Vedi guide</TextLink>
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
                <button type="button" className={s.chip} onClick={() => open("nuovoPatente")}>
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
                  pop();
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
              {canManageBlock && (
                <Switch checked={Boolean(reg.unpaidAutoBlockExempt)} onChange={(v) => void toggleUnpaidExempt(v)}>
                  Esente dal blocco per pagamenti
                  {reg.unpaidAutoBlockExempt ? (
                    <small className={kit.small}>Prenota anche con guide da pagare</small>
                  ) : settings?.unpaidAutoBlock ? (
                    <small className={kit.small}>Si blocca con le guide da pagare</small>
                  ) : null}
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
            footer: (
              <Btn variant="primary" size="lg" block loading={busy === "block"} onClick={() => void setBlock(false)}>
                Sblocca
              </Btn>
            ),
            body: (
              <>
                {head(
                  "Prenotazioni bloccate",
                  auto
                    ? `${firstName} ha guide da pagare: si sblocca da solo quando le segni pagate, o subito da qui.`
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
                        {on && primaryId !== l.id && <Btn variant="secondary" onClick={() => void setPrimary(l.id)}>Rendi principale</Btn>}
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
                    ? `La usa dal ${dayMonthLong(reg.student.activatedAt)}`
                    : inApp
                      ? "La usa"
                      : "Non la usa ancora"}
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
              <Btn variant="secondary" size="lg" className={p.secondaryWide} loading={busy === "photo"} onClick={() => fileRef.current?.click()}>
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
                <a className={buttonVariants()} style={{ flex: 1, textDecoration: "none" }} href={waLink.href} target="_blank" rel="noopener noreferrer">
                  Apri WhatsApp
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
  if (failed && !profile) {
    return (
      <ProfileDialog open={isOpen} origin={origin} label="Scheda allievo" onClose={onClose} onExited={onExited}>
        <Layer>
          <div className={s.empty}>
            <b>Non siamo riusciti ad aprire la scheda</b>
            <span style={{ marginBottom: 16 }}>L&apos;allievo non c&apos;è più o la connessione è caduta.</span>
            <Btn variant="secondary" onClick={() => void reload()}>
              Riprova
            </Btn>
          </div>
        </Layer>
      </ProfileDialog>
    );
  }

  const theoryEnabled = phasesEnabled ? phasesEnabled.includes("TEORIA") : null;
  const dueCount = reg ? unpaid.length : (row?.manualUnpaid ?? 0);
  const past = lessonsAll ? pastLessons(lessonsAll, manual) : [];
  const total = lessons.filter((l) => countsInTotal(l.status)).length;
  // «non usa ancora l'app» viene dalla lista (ultimo accesso), il resto dal registro
  const inApp = row || reg ? usesApp(reg, Boolean(row?.neverAccessed)) : null;
  const appLine = inApp === null ? null : !inApp ? "Non usa ancora l'app" : reg?.student.activatedAt ? `Usa l'app dal ${dayMonthLong(reg.student.activatedAt)}` : "Usa l'app";
  // l'invito solo se serve e se c'è un numero a cui mandarlo
  const phone = reg?.student.phone ?? row?.phone ?? null;
  const canInvite = waAllowed && inApp === false && Boolean(phone);
  const placeName = row?.defaultLocationName ?? (row?.defaultLocationId ? locations.find((l) => l.id === row.defaultLocationId)?.name : null) ?? null;
  const meta = `${PHASE_LABEL[phase]} · ${licenseLine(license)}`;
  const readiness = quizData.data?.detail && (hasSeat || quizData.data.detail.hasQuizAccess) && situation.showQuiz ? quizData.data.detail.readinessScore : null;

  const hasTheoryLessons = (quizData.data?.theoryLessons?.length ?? 0) > 0;
  /* ── UN solo stato di caricamento: la scheda entra quando c'è tutto, e poi resta ── */
  const loaded =
    Boolean(profile && boot) &&
    (!canWrite || wa !== undefined) &&
    (!roadOn || road.data !== null) &&
    evalReady &&
    quizData.data !== undefined &&
    (!gestionale || fascicolo.view !== undefined) &&
    (!gestionale || portale.vista !== undefined);
  if (loaded) entered.current = true;
  const ready = entered.current;

  const openLesson = (id: string) => push({ k: "lesson", id });
  const giveGo = (goNote: string | null, v: { studentFirstName: string }) =>
    onGiveGo({
      studentId,
      name,
      firstName: person?.firstName ?? v.studentFirstName,
      lastName: person?.lastName ?? "",
      phase: reg?.studentPhase ?? row?.studentPhase ?? null,
      goNote,
    });
  const attempts = lessonAttempts(lessons);
  const line = (l: Lesson, stateless = false) => (
    <LessonLine key={l.id} l={l} road={road.byLesson.get(l.id) ?? null} manual={manual} now={now} stateless={stateless} attempt={attempts.get(l.id)} onOpen={() => openLesson(l.id)} />
  );
  const all = (label: string, n: number, f: GuideFilter) => (
    <Btn variant="secondary" className={d.more} onClick={() => push({ k: "guides", f })}>
      {label} ({n})
    </Btn>
  );

  const goTo = (action: SituationAction) => {
    switch (action) {
      case "entry":
        // Una voce: si apre la sua conferma. Più voci: «Vai al fascicolo», dove stanno tutte in «Richieste» (Tiziano, 26/12).
        return fasc?.lead.kind === "review" && reviewCtaTarget(fasc.reviews.length) === "entry" ? push({ k: "entry", key: fasc.lead.entry }) : setTab("fascicolo");
      case "go":
        return fasc ? giveGo(fasc.goNote, fasc) : undefined;
      case "seat":
        return void grantSeat();
      case "to-theory":
        return openPhase("TEORIA");
      case "theory-date":
        // REG-1005: l'esame di teoria si fissa in agenda (la data della pratica la segue da sola)
        return book("esame_teoria");
      case "to-practice":
        return openPhase("PRATICA");
      case "unblock":
        return void setBlock(false);
      case "agenda":
        return exam ? go({ tab: "agenda", date: toYmd(exam.startsAt) }) : undefined;
      case "outcome":
        return examToRecord ? openLesson(examToRecord.id) : undefined;
      case "book-exam":
        return book("esame");
      case "book":
        return book("guida");
      case "ready":
        return void toggleReady(true);
      case "unready":
        return void toggleReady(false);
      case "exam-to-agenda":
        // l'esame c'è già sul Portale: si mette in agenda (Nuovo esame con l'allievo)
        return book("esame");
      case "dossier":
        return setTab("fascicolo");
      case "quiz":
        return setTab("quiz");
    }
  };
  const ACTION_LABEL: Record<SituationAction, string> = {
    entry: fasc?.lead.kind === "review" ? fasc.lead.cta : "Guarda",
    go: "Dai il via",
    seat: "Assegna la licenza",
    "to-theory": "Passa a Teoria",
    "to-practice": "Passa a Foglio rosa",
    "theory-date": "Fissa l'esame",
    unblock: "Sblocca",
    agenda: "Apri in agenda",
    outcome: "Segna l'esito",
    "book-exam": "Prenota l'esame",
    book: "Prenota guida",
    ready: "Segna pronto",
    unready: "Togli",
    "exam-to-agenda": "Mettilo in agenda",
    dossier: "Vedi",
    quiz: "Vedi",
  };
  const ACTION_BUSY: Partial<Record<SituationAction, string>> = { seat: "seat", unblock: "block", ready: "ready", unready: "ready" };
  const theoryAt = reg?.theoryExamAt ?? row?.theoryExamAt ?? null;
  const next = upcoming?.[0] ?? null;
  const dayOf = (iso: string) => weekdayLong(iso).replace(/^./, (c) => c.toLowerCase());
  const missingCount = fasc ? fasc.missingTitles.length + fasc.sentBack.length : 0;
  const heroState = situation.hero;
  const stuckGo = heroState?.kind === "go" && heroState.action !== "go";
  const unpaidTitle = dueCount > 1 ? `${dueCount} guide da pagare` : dueCount === 1 ? "1 guida da pagare" : "Guide da pagare";
  const heroOf = (state: NonNullable<typeof heroState>): { img: string; title: string; text: string } => {
    const v2 = (n: string) => `/images/v2/3d/${n}@3x.png`;
    switch (state.kind) {
      case "review":
        return { img: v2("certificato"), title: fasc?.lead.title ?? "", text: fasc?.lead.text ?? "" };
      case "go":
        return {
          img: fasc?.revoked ? v2("barriera") : v2("chiavi"),
          title: fasc?.revoked ? "App bloccata" : `${firstName} aspetta il tuo via`,
          text: stuckGo
            ? "Non ci sono licenze quiz libere"
            : missingCount
              ? `Nel fascicolo ${missingCount === 1 ? "manca una cosa" : `mancano ${missingCount} cose`}`
              : "Il fascicolo è completo",
        };
      case "awaiting":
        return {
          img: v2("libri"),
          title: "Non ha ancora iniziato",
          text: state.action === "seat" ? "Con la licenza quiz comincia la teoria" : state.action === "to-theory" ? "Ha già la licenza quiz" : "Scegli da dove parte",
        };
      case "no-seats":
        return { img: v2("libri"), title: "Licenze quiz finite", text: "Se ha già il foglio rosa può iniziare le guide" };
      case "theory":
        return { img: v2("libri"), title: "Studia per la teoria", text: "Quando la passa, inizia le guide" };
      case "theory-date":
        return { img: v2("calendario"), title: "Esame di teoria da fissare", text: "Scrivila quando l'hai prenotata" };
      case "theory-exam": {
        const days = theoryAt ? Math.round((new Date(toYmd(theoryAt)).getTime() - new Date(toYmd(new Date(now).toISOString())).getTime()) / 86_400_000) : 0;
        return { img: v2("calendario"), title: `Esame di teoria ${theoryAt ? dayOf(theoryAt) : ""}`, text: days <= 0 ? "È oggi" : days === 1 ? "È domani" : `Tra ${days} giorni` };
      }
      case "theory-done":
        return { img: v2("calendario"), title: "Com'è andata la teoria?", text: theoryAt ? `L'esame era ${dayOf(theoryAt)}` : "" };
      case "theory-retry":
        return {
          img: v2("calendario"),
          title: "Esame di teoria da rifissare",
          text: lastTheory ? `${lastTheory.outcome === "assente" ? "Assente" : "Respinto"} ${dayOf(lastTheory.startsAt)} · ${lastTheory.attempt}° tentativo` : "",
        };
      case "blocked":
        return { img: v2("barriera"), title: "Prenotazioni bloccate", text: blockUntil ? `Fino al ${blockUntilInstantToDateLabel(blockUntil)}` : `Finché non sblocchi ${firstName}` };
      case "unpaid":
        return { img: v2("barriera"), title: unpaidTitle, text: "Finché non paga non prenota dall'app" };
      case "exam":
        return { img: "/images/3d/esame-3d.png", title: `Esame di guida ${exam ? dayOf(exam.startsAt) : ""}`, text: exam ? [timeOf(exam.startsAt), exam.place, exam.instructorName].filter(Boolean).join(" · ") : "" };
      case "exam-outcome":
        return { img: "/images/3d/esame-3d.png", title: "Com'è andato l'esame?", text: examToRecord ? `Era ${dayOf(examToRecord.startsAt)}` : "" };
      case "ready":
        return { img: "/images/3d/esame-3d.png", title: "Pronto per l'esame", text: reg?.examReadyAt ? `Dal ${dayMonthLong(reg.examReadyAt)}` : "Manca solo la data" };
      case "exam-portale":
        return { img: "/images/3d/esame-3d.png", title: "Esame prenotato sul Portale", text: "Non è ancora in agenda" };
      case "lesson":
        return { img: v2("auto"), title: `Prossima guida ${next ? dayOf(next.startsAt) : ""}`, text: next ? [timeOf(next.startsAt), next.instructorName].filter(Boolean).join(" · ") : "" };
      case "no-lesson":
        return { img: v2("auto"), title: "Nessuna guida in programma", text: lastDone ? `L'ultima è stata ${dayOf(lastDone.startsAt)}` : "Non ha ancora fatto guide" };
      case "licensed":
        return { img: v2("festa"), title: "Ha preso la patente", text: license.licenseCategory ? pathLabel(license) : "Percorso completato" };
    }
  };
  const h = heroState && heroOf(heroState);
  const heroAction = heroState?.action ?? null;
  const hero = heroState && h && (
    <div key={heroState.kind} className={cn(p.hero, p.fade)} data-testid="student-hero" data-kind={heroState.kind}>
      <img src={h.img} alt="" className={p.heroArt} draggable={false} />
      <div className={p.heroTx}>
        <h3>{h.title}</h3>
        {h.text && <p>{h.text}</p>}
      </div>
      {heroAction && (
        <Btn
          variant="primary"
          size="lg"
          className={p.heroBtn}
          loading={busy !== null && ACTION_BUSY[heroAction] === busy}
          onClick={() => goTo(heroAction)}
        >
          {ACTION_LABEL[heroAction]}
        </Btn>
      )}
    </div>
  );
  const remainingMin = summary?.remainingMinutes ?? null;
  const stepOf = (kind: (typeof situation.steps)[number]["kind"]): { title: string; text: string } | null => {
    switch (kind) {
      case "review":
        return { title: "Da confermare", text: "Guarda, poi conferma o chiedi di rifare" };
      case "missing":
      case "dossier":
        // piano 012: un già iscritto con richieste aperte aspetta solo quelle
        if (fasc?.scope === "requests")
          return { title: `In attesa di ${firstName}`, text: fasc.sentBack.map((r) => r.message.replace(/( da (?:rifare|caricare))[:.][\s\S]*$/, "$1")).join(", ") };
        return missingCount
          ? {
              title: fasc?.missingTitles.length ? "Manca nel fascicolo" : "Da rifare",
              text: fasc?.missingTitles.length ? fasc.missingTitles.map((t, n) => (n ? t.replace(/^./, (c) => c.toLowerCase()) : t)).join(", ") : (fasc?.sentBack.map((r) => r.message).join(" ") ?? ""),
            }
          : null;
      case "blocked":
        return { title: "Prenotazioni bloccate", text: blockUntil ? `Fino al ${blockUntilInstantToDateLabel(blockUntil)}` : `Finché non sblocchi ${firstName}` };
      case "unpaid":
        return { title: unpaidTitle, text: "Finché non paga non prenota dall'app" };
      case "exam":
        return { title: "Esame di guida", text: exam ? `${weekdayLong(exam.startsAt)}, ${timeOf(exam.startsAt)}` : "" };
      case "exam-outcome":
        return { title: "Com'è andato l'esame?", text: examToRecord ? `Era ${dayOf(examToRecord.startsAt)}` : "" };
      case "book-exam":
        return { title: "Pronto per l'esame", text: reg?.examReadyAt ? `Dal ${dayMonthLong(reg.examReadyAt)}` : "Manca solo la data" };
      case "go":
        return { title: "Poi dagli il via", text: "Entra nell'app" };
      case "seat":
        return { title: "Senza licenza quiz", text: "Gli serve per esercitarsi" };
      case "more-seats":
        return { title: "Altre licenze quiz", text: "Le chiedi a Reglo" };
      case "to-practice":
        return phase === "TEORIA" ? { title: "Ha passato la teoria?", text: "Inizia le guide" } : { title: "Ha già il foglio rosa?", text: "Salta la teoria" };
      case "theory-date":
        return { title: "Non è passato?", text: "Fissa un'altra data" };
      case "quiz":
        return { title: "Quiz", text: quizData.data?.detail?.examsTaken ? `${quizData.data.detail.examsPassed} ${quizData.data.detail.examsPassed === 1 ? "simulazione passata" : "simulazioni passate"} su ${quizData.data.detail.examsTaken}` : "Ancora nessuna simulazione" };
      case "ready":
        // Col Gestionale «Pronto per l'esame» solo quando lo è (Tiziano 31/12): prima si dice quanto manca.
        // Spento resta com'era.
        if (!gestionale)
          return {
            title: "Pronto per l'esame",
            text: summary?.isCompleted
              ? "Ha finito le guide obbligatorie"
              : remainingMin != null
                ? remainingMin === 60 ? "Manca 1 ora di guida" : remainingMin < 60 ? `Mancano ${remainingMin} minuti di guida` : `Mancano ${hoursNum(remainingMin)} ore di guida`
                : `Mancano ${summary?.remaining ?? 0} guide`,
          };
        return {
          title: summary?.isCompleted
            ? "Ha finito le guide obbligatorie"
            : remainingMin != null
              ? remainingMin === 60 ? "Manca 1 ora di guida" : remainingMin < 60 ? `Mancano ${remainingMin} minuti di guida` : `Mancano ${hoursNum(remainingMin)} ore di guida`
              : `Mancano ${summary?.remaining ?? 0} guide`,
          text: "Poi è pronto per l'esame",
        };
      case "ready-on":
        return {
          title: "Segnato pronto",
          text: reg?.examReadyAt ? `Dal ${dayMonthLong(reg.examReadyAt)}${reg.examReadyByName ? `, da ${reg.examReadyByName}` : ""}` : "",
        };
      case "case-status":
        return portale.vista?.statoPratica ? { title: "Pratica sul Portale", text: portale.vista.statoPratica.testo } : null;
      case "exam-portale":
        return { title: "Esame prenotato sul Portale", text: "Non è ancora in agenda" };
      case "pink-expired":
        return portale.vista?.foglioRosa ? { title: "Foglio rosa scaduto", text: `È scaduto ${dayOf(portale.vista.foglioRosa.scadenza)}` } : null;
      case "pink-expiring":
        return portale.vista?.foglioRosa ? { title: "Foglio rosa in scadenza", text: `Scade ${dayOf(portale.vista.foglioRosa.scadenza)}` } : null;
      case "exam-not-booked":
        return { title: "Esame sul Portale", text: "Non ancora prenotato" };
      case "guides-not-on-portale": {
        const n = portale.vista?.guideNonSulPortale ?? 0;
        return n ? { title: "Guide sul Portale", text: n === 1 ? "1 guida obbligatoria non risulta" : `${n} guide obbligatorie non risultano` } : null;
      }
    }
  };
  const steps = situation.steps.flatMap((x) => {
    const t = stepOf(x.kind);
    return t ? [{ ...x, ...t }] : [];
  });
  // la guida in evidenza e l'esame già nei passi non si ripetono; l'esame in evidenza sì: da lì si apre
  const others = (upcoming ?? []).filter((l) => (heroState?.kind === "lesson" ? l.id !== next?.id : heroState?.kind === "exam" || l.id !== exam?.appointmentId));
  const canBookBelow = drives && heroAction !== "book";

  /* i numeri della fase: quiz finché studia, ore quando guida; quelli vuoti non ci sono */
  const quizDetail = readiness != null ? quizData.data?.detail ?? null : null;
  const figures: Array<{ label: string; value: string; ratio?: number; note?: string }> = [
    ...(phase === "TEORIA" && quizDetail
      ? [
          { label: "Preparazione quiz", value: `${readiness}%`, ratio: Math.min(1, (readiness ?? 0) / 100) },
          { label: "Domande fatte", value: `${quizDetail.coverage.attemptedCount} di ${quizDetail.coverage.totalQuestions}` },
        ]
      : []),
    ...(hoursMatter && hours
      ? [hours.done ? { label: hours.label, value: hours.value, note: "Obbligo raggiunto" } : { label: hours.label, value: hours.value, ratio: hours.ratio }]
      : []),
    ...((phase === "PRATICA" || phase === "PATENTATO") && total ? [{ label: "Guide in tutto", value: String(total) }] : []),
    ...(manual && dueCount > 0 ? [{ label: "Da pagare", value: String(dueCount) }] : []),
  ];

  const aside = (
    <>
      <div className={d.who}>
        <Face name={name} src={photoUrl} size={128} />
        <div className={d.name}>{name}</div>
        <div className={d.meta}>{meta}</div>
      </div>
      <div className={cn(d.figures, !figures.length && d.figuresNone)}>
        {figures.map((f) => (
          <React.Fragment key={f.label}>
            <div className={d.figure}>
              <span>{f.label}</span>
              <b>{f.value}</b>
            </div>
            {f.note ? <span className={d.reached}>{f.note}</span> : null}
            {f.ratio != null ? (
              <span className={d.meter} aria-hidden>
                <i style={{ transform: `scaleX(${f.ratio})` }} />
              </span>
            ) : null}
          </React.Fragment>
        ))}
      </div>
      <div className={d.facts}>
        <div className={d.fact}>
          <LineIcon name="mail" size={22} />
          <span>{person?.email || <span className={p.muted}>Nessuna email</span>}</span>
        </div>
        <div className={d.fact}>
          <LineIcon name="phone" size={22} />
          {phone ? (
            <span>{phone}</span>
          ) : (
            <span>
              <span className={p.muted}>Nessun telefono</span>
              <button type="button" className={p.inline} onClick={() => reg && open("telefono")}>
                Aggiungi
              </button>
            </span>
          )}
        </div>
        <div className={d.fact}>
          <IcoApp />
          <span>
            {appLine}
            {canInvite && (
              <button type="button" className={cn(p.inline, p.invite)} style={{ marginLeft: 0 }} onClick={() => reg && open("whatsapp")}>
                Invita su WhatsApp
              </button>
            )}
          </span>
        </div>
        {locations.length > 0 && (
          <div className={d.fact}>
            <LineIcon name="pin" size={22} />
            <span>{placeName ?? (row?.locationIds?.length ? `${row.locationIds.length} luoghi` : "Sede dell'autoscuola")}</span>
          </div>
        )}
      </div>
    </>
  );

  const lateRows = lateLessons(lessons);
  const tabs: Array<{ key: Tab; label: string; content: React.ReactNode }> = [
    {
      key: "panoramica",
      label: "Panoramica",
      content: (
        <>
          {steps.length ? (
            <Section title="Prossimi passi" testId="student-steps">
              {steps.map((x) => (
                <div key={x.kind} className={d.kv}>
                  <span>{x.title}</span>
                  <span>{x.text}</span>
                  {x.action ? (
                    <Btn variant="secondary" aria-label={`${ACTION_LABEL[x.action]}: ${x.title}`} loading={busy !== null && ACTION_BUSY[x.action] === busy} onClick={() => goTo(x.action!)}>
                      {ACTION_LABEL[x.action]}
                    </Btn>
                  ) : null}
                </div>
              ))}
            </Section>
          ) : null}
          {others.length || canBookBelow ? (
            <Section title={heroState?.kind === "lesson" ? "Altre guide in programma" : "Prossime guide"}>
              {others.length ? <DataList>{others.slice(0, 3).map((l) => line(l, true))}</DataList> : <p className={d.none}>Nessuna guida in programma</p>}
              {canBookBelow ? (
                <Btn variant="secondary" className={d.more} onClick={() => book("guida")}>
                  Prenota guida
                </Btn>
              ) : null}
            </Section>
          ) : null}
          {manual && unpaid.length > 0 ? (
            <Section title="Da pagare" n={unpaid.length}>
              <DataList>{unpaid.slice(0, 3).map((l) => line(l as Lesson, true))}</DataList>
              {unpaid.length > 3 ? all("Mostra tutte le guide da pagare", unpaid.length, "unpaid") : null}
            </Section>
          ) : null}
          <Section title="Dati">
            {tiles.map((x) => (
              <div key={x.k} className={d.kv}>
                <span>{x.title}</span>
                <span>{x.text}</span>
                <Btn variant="secondary" aria-label={`Modifica ${x.title}`} onClick={() => reg && open(x.k)}>
                  Modifica
                </Btn>
              </div>
            ))}
          </Section>
        </>
      ),
    },
    ...(situation.showGuides || (!ready && picked === "guide") ? [{
      key: "guide" as const,
      label: "Guide",
      content: (
        <>
          {upcoming?.length ? (
            <Section title="Prossime guide">
              <DataList>{upcoming.slice(0, 5).map((l) => line(l, true))}</DataList>
              {upcoming.length > 5 ? all("Mostra tutte le prossime guide", upcoming.length, "future") : null}
            </Section>
          ) : null}
          <Section title="Guide fatte">
            {past.length ? <DataList>{past.slice(0, 6).map((l) => line(l))}</DataList> : <p className={d.none}>Nessuna guida ancora</p>}
            {lessons.length ? all("Mostra tutte le guide", total, "all") : null}
          </Section>
          {extras.levels || extras.spots.length || lateRows.length ? (
            <Section title="Come va">
              <GuideExtraLines extras={extras} onLevels={() => push({ k: "levels" })} onRoad={() => push({ k: "spots" })} late={lateRows} onLate={() => push({ k: "late" })} />
            </Section>
          ) : null}
        </>
      ),
    }] : []),
    // REG-1004: anche chi non fa quiz ma ha seguito lezioni di teoria (il tab mostra solo quelle)
    ...(situation.showQuiz || hasTheoryLessons || (!ready && picked === "quiz")
      ? [
          {
            key: "quiz" as const,
            label: "Quiz",
            content: (
              <QuizTab
                quiz={quizData}
                firstName={firstName}
                theoryEnabled={theoryEnabled}
                onlyTheoryLessons={!situation.showQuiz && hasTheoryLessons}
                hasSeat={hasSeat}
                onSala={() => push({ k: "sala" })}
                canGrant={situation.canGrantSeat}
                granting={busy === "seat"}
                onGrantSeat={() => void grantSeat()}
              />
            ),
          },
        ]
      : []),
    ...(gestionale
      ? [
          {
            key: "fascicolo" as const,
            label: "Fascicolo",
            content: (
              <FascicoloTab
                view={fascicolo.view}
                reload={fascicolo.reload}
                onEntry={(key) => push({ k: "entry", key })}
                onBlock={(v) => onBlockApp({ studentId, firstName: v.studentFirstName })}
                onAsk={() => push({ k: "ask" })}
                onChanged={onChanged}
              />
            ),
          },
        ]
      : []),
  ];
  // una pill che in questo stato non c'è (link, o fase appena cambiata) apre la Panoramica
  const tab = tabs.some((x) => x.key === picked) ? picked : "panoramica";
  // Sulla tab Fascicolo la protagonista «da confermare» si ritira in dissolvenza: lì le voci sono già in «Richieste».
  const heroAway = heroAwayOn(tab, heroState?.kind);
  const heroFold = hero ? (
    <div className={p.heroFold} data-away={heroAway || undefined} inert={heroAway || undefined} data-testid="student-hero-fold">
      <div className={p.heroFoldIn}>{hero}</div>
    </div>
  ) : null;

  const renderRoute = (route: Route, st: LayerState) => {
    const layer = { ...st, onBack: pop };
    switch (route.k) {
      case "sheet": {
        const c = sheetContent(route.id);
        return (
          <Layer {...layer} footer={c?.footer}>
            {c?.body}
          </Layer>
        );
      }
      case "guides":
        return <GuidesView {...layer} lessons={lessons} manual={manual} road={road} start={route.f} onOpen={openLesson} />;
      case "lesson":
        return (
          <LessonView
            {...layer}
            lesson={lessons.find((l) => l.id === route.id) ?? null}
            studentId={studentId}
            firstName={firstName}
            manual={manual}
            mode={mode}
            phase={phase}
            availableCredits={credits?.availableCredits ?? 0}
            creditUnitMinutes={creditUnit === "minutes"}
            evalSheet={extras.sheet}
            roadItem={road.byLesson.get(route.id) ?? null}
            roadAll={road.data?.items ?? []}
            patchLesson={patchLesson}
            reload={reload}
            onClose={pop}
            onChanged={(patch) => {
              if (patch?.studentPhase) {
                patchReg((x) => ({ ...x, studentPhase: patch.studentPhase as Phase, ...(patch.licenseNumber ? { licenseNumber: patch.licenseNumber } : {}) }));
                patchRow({ studentPhase: patch.studentPhase as Phase });
              }
              onChanged();
            }}
          />
        );
      case "levels":
        return <LevelsView {...layer} extras={extras} />;
      case "spots":
        return <SpotsView {...layer} extras={extras} />;
      case "late":
        return <LateView {...layer} rows={lateRows} onOpen={(l, pending) => (pending ? push({ k: "lateOne", id: l.id }) : openLesson(l.id))} />;
      case "lateOne":
        return <LateOneView {...layer} id={route.id} onDecided={reload} />;
      case "sala":
        return <SalaView {...layer} studentId={studentId} quiz={quizData} />;
      case "ask":
        return (
          <AskView
            {...layer}
            view={fascicolo.view}
            onDone={() => {
              void fascicolo.reload();
              onChanged();
              nav.pop();
            }}
          />
        );
      case "entry":
        return (
          <EntryView
            {...layer}
            view={fascicolo.view}
            entryKey={route.key}
            onSaved={() => {
              void fascicolo.reload();
              onChanged();
            }}
          />
        );
    }
  };

  return (
    <ProfileDialog
      open={isOpen}
      origin={origin}
      label={name || "Scheda allievo"}
      testId="student-dialog"
      onClose={onClose}
      onExited={onExited}
      ready={ready}
      aside={aside}
      skeleton={
        <DialogSkeleton
          name={name}
          meta={meta}
          figures={figures.map((x) => x.label)}
          facts={[person?.email || "Nessuna email", phone || "Nessun telefono", appLine ?? "Usa l'app", ...(locations.length ? ["Sede dell'autoscuola"] : [])]}
          steps={gestionale && phase === "AWAITING" ? 1 : steps.length}
          lessons={canBookBelow}
          due={manual ? dueCount : 0}
          done={row?.summary.completedLessons ?? 0}
          tiles={tiles.map((x) => x.title)}
          tabs={tabs.map((x) => x.label)}
          tab={tab}
        />
      }
    >
      <TabsLayer lead={heroFold} label="Scheda allievo" tabs={tabs} value={tab} onChange={setTab} covered={nav.depth > 0} />
      {nav.items.map((it) => (
        <React.Fragment key={it.id}>{renderRoute(it.route, { open: it.open, covered: it.covered, initial: it.initial })}</React.Fragment>
      ))}
    </ProfileDialog>
  );
}
