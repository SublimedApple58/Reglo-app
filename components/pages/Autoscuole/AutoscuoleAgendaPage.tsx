"use client";

import { useLessonCreditsConfirm } from "@/components/pages/Autoscuole/dialogs/LessonCreditsConfirmDialog";
import React from "react";
import Link from "next/link";
import { useLocale } from "next-intl";
import { useSearchParams } from "next/navigation";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { useAtomValue } from "jotai";
import { useIsMobile } from "@/hooks/use-mobile";
import { Plus, Layers, SlidersHorizontal, Users, Link2, Send, ChevronLeft, ChevronRight, Check, AlertTriangle, LayoutGrid, Ban, GraduationCap, Search, Info, Car, Bike, Maximize2, Minimize2, ZoomIn, ZoomOut, History, X, Trash2, BookOpen, Lock, Printer, TrafficCone, Route, Truck, NotebookPen } from "lucide-react";

import { companyAtom } from "@/atoms/company.store";
import { isConsortium } from "@/lib/services";
import * as PopoverPrimitive from "@radix-ui/react-popover";

import { PageWrapper } from "@/components/Layout/PageWrapper";
import { PageHeader } from "@/components/ui/page-header";
import { SegmentedPill } from "@/components/ui/segmented-pill";
import {
  ExamOutcomePanel,
  ExamOutcomePill,
  type ExamOutcomeRow,
} from "@/components/pages/Autoscuole/ExamOutcomePanel";
import { asExamOutcome, canRecordExamOutcome } from "@/lib/autoscuole/exam-outcome";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CancelAppointmentDialog, type CancelDialogTarget, type CancelFault, type LateOutcome } from "@/components/pages/Autoscuole/CancelAppointmentDialog";
import { CoInstructorPicker } from "@/components/pages/Autoscuole/CoInstructorPicker";
import { ExaminersField } from "@/components/pages/Autoscuole/ExaminersField";
import { normalizeExaminers } from "@/lib/autoscuole/exam-examiners";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import {
  createAutoscuolaAppointment,
  createAutoscuolaAppointmentBatch,
  checkAutoscuolaAppointmentBatch,
  annulAutoscuolaAppointment,
  hardCleanupAutoscuolaAppointment,
  updateAutoscuolaAppointmentStatus,
  getInstructorAvailabilityForAgenda,
  type AgendaAvailabilityRange,
  createInstructorBlock,
  updateInstructorBlock,
  deleteInstructorBlock,
  deleteInstructorBlockRecurrence,
  createExamEvent,
  addExamStudent,
  removeExamStudent,
  updateExamInstructor,
  updateExamTime,
  updateExamDetails,
  listExamExaminerSuggestions,
  cancelExamEvent,
  dismissCancelledAppointmentsFromAgenda,
  updateCancelledLessonAgendaNote,
} from "@/lib/actions/autoscuole.actions";
import {
  acceptConsorzioGuideRequest,
  getConsorzioGuideRequest,
  proposeConsorzioGuideRequestSlot,
  rejectConsorzioGuideRequest,
  type ConsorzioGuideRequestDetail,
} from "@/lib/actions/consorzio.actions";
import { GuideRequestCard } from "@/components/pages/Consorzio/GuideRequestCard";
import { ProposeSlotDialog } from "@/components/pages/Consorzio/ProposeSlotDialog";
import { getAutoscuolaLocations } from "@/lib/actions/autoscuola-locations.actions";
import { Skeleton } from "@/components/ui/skeleton";
import { FadeIn } from "@/components/ui/fade-in";
import { Checkbox } from "@/components/animate-ui/radix/checkbox";
import { DatePickerInput } from "@/components/ui/date-picker";
import { TimePickerInput } from "@/components/ui/time-picker";
import { DurationField } from "@/components/pages/Autoscuole/DurationField";
import { CreateEventPopover } from "@/components/pages/Autoscuole/dialogs/CreateEventPopover";
import { CancelledLessonBlock } from "@/components/pages/Autoscuole/CancelledLessonBlock";
import { findCancelledLessonBlocks, type CancelledByRole } from "@/lib/autoscuole/cancelled-lesson-blocks";
import { HolidayModal } from "@/components/pages/Autoscuole/dialogs/HolidayModal";
import { DayNoteDialog } from "@/components/pages/Autoscuole/dialogs/DayNoteDialog";
import type { AgendaDayNote } from "@/lib/autoscuole/day-notes";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { SELECTABLE_CARD, SELECTABLE_CARD_OFF, SELECTABLE_CARD_ON } from "@/components/ui/proto-styles";
import {
  FollowCarConflictPane,
  countCreatable,
  type ConflictChoice,
  type ConflictStepState,
} from "@/components/pages/Autoscuole/dialogs/FollowCarConflictPane";
import { FieldGroup } from "@/components/ui/field-group";
import { TRANSMISSION_LABELS, isMotoLicenseCategory, licenseBlockTag, licenseCategoryShort, licensePathPhrase, vehicleServesLicense, type Transmission } from "@/lib/autoscuole/license";
import { isQualification, pathForDate } from "@/lib/autoscuole/license-paths";
import { lessonLicense, resolvePrefilledLocation } from "@/lib/autoscuole/location-for-license";
import { MOTO_LESSON_TYPES, MOTO_LESSON_TYPE_LABELS, MOTO_LESSON_TYPE_HINTS, motoLessonTypeLabel, type MotoLessonType } from "@/lib/autoscuole/moto-lesson-type";
import { instructorTintStyles } from "@/lib/autoscuole/instructor-colors";
import { bandLabelStartMinutes, bandLocationLabel } from "@/lib/autoscuole/agenda-band-label";
import {
  BandLocationMenu,
  type BandLocationChange,
  type BandMenuLocation,
} from "@/components/pages/Autoscuole/locations/BandLocationMenu";
import { undoAgendaBandLocation } from "@/lib/actions/autoscuole-band-location.actions";
import { useToast } from "@/hooks/use-toast";
import { ToastAction } from "@/components/ui/toast";
import { getAutoscuolaSettings } from "@/lib/actions/autoscuole-settings.actions";
import {
  agendaInstructorComparator,
  sortInstructorsForAgenda,
} from "@/lib/autoscuole/agenda-instructor-order";
import {
  DEFAULT_STUDENT_NAME_ORDER,
  formatStudentName,
  formatStudentNameShort,
  sortStudentsByName,
  studentInitials,
  studentMatchesQuery,
  type StudentNameOrder,
} from "@/lib/autoscuole/student-name-order";
import { agendaVehicleLabel } from "@/lib/autoscuole/agenda-vehicle-label";
import { useStudentNameOrder } from "@/components/pages/Autoscuole/student-name-order-context";
import { inlineLinkClass } from "@/components/pages/Autoscuole/student-detail-ui";
import {
  AGENDA_COLOR_EXCEPTIONS,
  DEFAULT_AGENDA_COLOR_CRITERION,
  DURATION_COLOR_ENTRIES,
  agendaBlockStyle,
  asAgendaColorExceptions,
  automaticMarkerStyle,
  durationColorEntry,
  licenseColorEntryForTag,
  licenseLegendEntries,
  resolveColorOverride,
  type AgendaColorCriterion,
  type AgendaColorExceptions,
  type AgendaColorOverrides,
} from "@/lib/autoscuole/agenda-color-criterion";
import { InlineToggle } from "@/components/ui/inline-toggle";
import { ExpandingSearch } from "@/components/ui/expanding-search";
import { LockedToolbarTip } from "@/components/pages/Autoscuole/locked/LockedToolbarTip";
import { LockedPlusItem, type PlusTipKey } from "@/components/pages/Autoscuole/locked/LockedPlusTip";
import { ToolbarFilters } from "./filters/ToolbarFilters";
import {
  OutOfAvailabilitySheet,
  type OutOfAvailabilityAppointment,
} from "@/components/pages/Autoscuole/OutOfAvailabilitySheet";
import {
  EditAppointmentDialog,
  type EditAppointmentDialogAppointment,
} from "@/components/pages/Autoscuole/EditAppointmentDialog";
import { GroupLessonManageDialog } from "@/components/pages/Autoscuole/dialogs/GroupLessonManageDialog";
import { GroupLessonCreateDialog } from "@/components/pages/Autoscuole/dialogs/GroupLessonCreateDialog";
import {
  AgendaPrintDialog,
  type ExamPrintSource,
  type AgendaPrintData,
  type AgendaPrintBlock,
  type AgendaPrintColumn,
} from "@/components/pages/Autoscuole/AgendaPrintDialog";
import { buildExamPrintDays } from "@/lib/autoscuole/exam-print";
import { NeverAccessedNudge } from "@/components/pages/Autoscuole/NeverAccessedNudge";
import { UserPhotoCircle } from "@/components/ui/user-photo";

type StudentOption = { id: string; firstName: string; lastName: string; email?: string | null; phone?: string | null; licenseCategory?: string | null; transmission?: string | null; assignedInstructorId?: string | null; lastInstructorId?: string | null; lastVehicleId?: string | null; neverAccessed?: boolean; studentPhase?: "AWAITING" | "TEORIA" | "PRATICA" | "PATENTATO"; examReady?: boolean; examReadyAt?: string | null; licenseNumber?: string | null; defaultLocationId?: string | null; /** REG-705: luoghi dell'allievo (vuoto = tutti). */ locationIds?: string[]; consorzioSchoolId?: string | null; consorzioSchoolName?: string | null; /** REG-458 — presente solo con piu' di un percorso alle spalle. */ licenseHistory?: { licenseCategory: string | null; transmission: string | null; startedAt: string }[] };
type ResourceOption = {
  id: string;
  name: string;
  assignedInstructorId?: string | null;
  poolInstructorIds?: string[] | null;
  licenseCategory?: string | null;
  transmission?: string | null;
  /** Instructor display color (hex) picked by the owner. Null = automatic. */
  color?: string | null;
};
type AppointmentRow = {
  id: string;
  type: string;
  types?: string[];
  rating?: number | null;
  /** Pagellino della guida (REG-443): compilabile dal dialog "Modifica guida". */
  evaluations?: Array<{ itemId: string; label: string; scaleMax: number; score: number }>;
  status: string;
  startsAt: string | Date;
  endsAt?: string | Date | null;
  student: StudentOption;
  instructor?: ResourceOption | null;
  vehicle?: ResourceOption | null;
  followVehicle?: ResourceOption | null;
  extraMotoVehicles?: ResourceOption[] | null;
  location?: { id: string; name: string; isDefault: boolean } | null;
  replacedByAppointmentId?: string | null;
  cancellationKind?: string | null;
  // REG-623: blocco "guida annullata" e il suo riquadro.
  cancellationReason?: string | null;
  cancelledAt?: string | Date | null;
  cancelledBy?: { name: string | null; role: CancelledByRole } | null;
  lateCancellationAction?: string | null;
  creditRefundedAt?: string | Date | null;
  agendaDismissedAt?: string | Date | null;
  /** REG-624: nota dell'ufficio sul blocco annullato (solo web, solo ufficio). */
  agendaNote?: string | null;
  slotFillOffer?: { sentAt: string | Date; expiresAt: string | Date; declined: number } | null;
  creditApplied?: boolean | null;
  paymentRequired?: boolean | null;
  /** REG-585: istruttori aggiuntivi (il principale resta in `instructor`). */
  coInstructors?: Array<{ id: string; name: string }> | null;
  penaltyCutoffAt?: string | Date | null;
  penaltyAmount?: number | null;
  groupLessonId?: string | null;
  groupLessonCapacity?: number | null;
  groupLessonKind?: string | null;
  // Guida moto: "birilli" (area chiusa) | "strada" | null (non-moto / non impostato).
  motoLessonType?: string | null;
  // Tipo guida moto di una guida di GRUPPO moto (vive sul container, non sul
  // posto): stesso badge, sorgente diversa da motoLessonType.
  groupLessonMotoType?: string | null;
  /** Esito esame: "idoneo" | "respinto" | null = non ancora registrato. */
  examOutcome?: string | null;
  notes?: string | null;
  /** REG-640: esaminatori esterni (solo esami). */
  examiners?: string[];
};

// Group-lesson cards: standard = teal, moto = orange (same style, different
// tint so the two flavours are distinguishable at a glance).
const groupLessonTint = (item: { groupLessonKind?: string | null }) => {
  const moto = item.groupLessonKind === "moto";
  return {
    card: moto
      ? "bg-[#FFEDD5] [--agenda-card-shadow:rgba(249,115,22,0.22)]"
      : "bg-[#ECFDF5] [--agenda-card-shadow:rgba(16,185,129,0.22)]",
    badge: moto
      ? "border-orange-200 bg-orange-200/60 text-orange-700"
      : "border-teal-200 bg-teal-200/60 text-teal-700",
    time: moto ? "text-orange-600" : "text-teal-600",
    name: moto ? "text-orange-800" : "text-teal-800",
    detailBadge: moto
      ? "border-orange-200 bg-orange-100 text-orange-700"
      : "border-teal-200 bg-teal-100 text-teal-700",
    label: moto ? "Gruppo moto" : "Gruppo",
  };
};

type ExamGroup = {
  key: string;
  startsAt: string;
  endsAt: string | null;
  instructorId: string | null;
  instructor: ResourceOption | null;
  /**
   * REG-589 — i colleghi che accompagnano l'esame. Senza questo campo il
   * raggruppamento perdeva il dato e l'esame finiva SOLO nella colonna del
   * principale: il co-istruttore non lo vedeva in agenda (segnalato da
   * Autoscuola Robatto). Le guide di gruppo non ne soffrivano perché restano
   * righe appuntamento complete, mentre gli esami vengono ricostruiti qui.
   */
  coInstructors: Array<{ id: string; name: string }>;
  appointments: AppointmentRow[];
  notes: string | null;
  examiners: string[];
};

// A studentless "placeholder" row for an exam created before its participants
// are known (its student is a synthetic `exam-empty:` pseudo-student). Such rows
// keep the exam slot visible/manageable but must be excluded from the real
// student list, counts and the manage panel. See materializeExamSlot (backend).
const isExamPlaceholder = (a: AppointmentRow) =>
  a.type === "esame" && a.student.id.startsWith("exam-empty");

/**
 * Sorgente alternativa dell'agenda (REG-429).
 *
 * L'agenda è **una sola**: griglia, colonne, card, colori, hover, toolbar.
 * Quello che cambia, per la consorziata o per un'anteprima, è **da dove
 * arrivano i dati** e **cosa si può fare**. Il primo giro aveva una griglia
 * riscritta a mano: sembrava un'altra app, ed era giusto bocciarla.
 */
export type AgendaSource = {
  /** Sostituisce il bootstrap HTTP. Stessa forma, origine diversa. */
  fetchBootstrap: (from: Date, to: Date) => Promise<AgendaBootstrapPayload>;
  /** Niente pannello d'azione sulle card, niente creazione dagli slot. */
  readOnly?: boolean;
  /** Click su una card, al posto del pannello standard. */
  onCardClick?: (appointmentId: string) => void;
  /**
   * Cartello sopra la **sola griglia**: la toolbar (titolo, frecce data,
   * Settimana/Giorno, zoom, Filtri, ricerca, "+") resta nitida e usabile.
   * Serve alle anteprime delle sezioni non comprate: sfocare anche i comandi
   * significherebbe chiudere l'utente lì dentro.
   */
  overlay?: { node: React.ReactNode; blur?: boolean };
  /** X in hover su una card: la sorgente dice su quali e cosa fare. */
  dismissCard?: {
    can: (appointmentId: string) => boolean;
    /** `false` = non riuscito, la card torna al suo posto. */
    run: (appointmentId: string) => Promise<boolean>;
    title?: string;
  };
  /**
   * Strumenti della toolbar (legenda, visualizzazione, zoom, schermo intero,
   * stampa, filtri, ricerca) **bloccati**: restano al loro posto, grigi, e
   * aprono il pannello che spiega cosa fanno — come nel prototipo, dove ogni
   * icona ha il suo. Vedi `LockedToolbarTip`.
   */
  toolbarLocked?: boolean;
  /** Voci del menu "+" e del menu-slot. Sostituiscono quelle standard. */
  menu?: {
    items: Array<{
      key: string;
      label: string;
      icon: React.ReactNode;
      onSelect: (slot?: { ymd: string; time: string; instructorId: string | null }) => void;
      /**
       * Cartello esplicativo al passaggio del mouse, come nel prototipo.
       * La voce resta cliccabile: spiega, non blocca.
       */
      tip?: PlusTipKey;
    }>;
    /** Voci presenti ma non comprate: grigie, col lucchetto. */
    locked?: Array<{
      key: string;
      label: string;
      icon: React.ReactNode;
      /** Divisore sopra la voce, come nel prototipo. */
      separatorBefore?: boolean;
    }>;
  };
};

export type AgendaBootstrapPayload = {
  appointments: AppointmentRow[];
  students: Array<{
    id: string;
    firstName: string;
    lastName: string;
    phone?: string | null;
    licenseCategory?: string | null;
    transmission?: string | null;
    assignedInstructorId?: string | null;
    lastInstructorId?: string | null;
    // Ultimo veicolo con cui l'allievo ha guidato (REG-586): precompila il
    // campo Veicolo nel form di creazione guida.
    lastVehicleId?: string | null;
    // True quando l'allievo non ha mai fatto accesso in app (account creato dal
    // titolare, mai usato → non riceve i promemoria). Guida il badge megafono.
    neverAccessed?: boolean;
    // Luogo di default dell'allievo (REG-392): precompila il campo Luogo alla
    // selezione dell'allievo nel form di creazione guida.
    defaultLocationId?: string | null;
  }>;
  instructors: ResourceOption[];
  vehicles: ResourceOption[];
  /** REG-586: ultimo veicolo usato da ciascun istruttore. */
  lastVehicleByInstructor?: Array<{ instructorId: string; vehicleId: string }>;
  vehiclesEnabled?: boolean;
  followCarRules?: Record<string, { enabled: boolean }>;
  groupLessonsEnabled?: boolean;
  holidays?: Array<{ date: string; label: string | null }>;
  /** REG-632: note del giorno, solo per l'ufficio. */
  dayNotes?: AgendaDayNote[];
  instructorBlocks?: Array<Record<string, unknown>>;
  meta: {
    from: string | Date;
    to: string | Date;
    generatedAt: string | Date;
    count: number;
    cache?: boolean;
    /** REG-624: chi guarda è l'ufficio e riceve le note dei blocchi annullati. */
    officeNotes?: boolean;
  };
};

/**
 * I veicoli che il picker "Veicolo" del form Nuova guida offre davvero: quelli
 * della modalità scelta (auto o moto) che servono la patente dell'allievo.
 * Usato sia per disegnare le opzioni sia per precompilare il campo, così le
 * due cose non possono divergere.
 */
const vehicleOfferedInCreate = (
  vehicle: ResourceOption,
  student: StudentOption | null,
  bookingMode: "auto" | "moto",
) =>
  (bookingMode === "moto"
    ? isMotoLicenseCategory(vehicle.licenseCategory)
    : !isMotoLicenseCategory(vehicle.licenseCategory)) &&
  (student ? vehicleServesLicense(vehicle, student) : true);

/**
 * Come sopra, ma anche "usabile da QUESTO istruttore": un veicolo esclusivo di
 * un altro istruttore non è suo, la risoluzione veicoli lato server non glielo
 * assegnerebbe mai. Resta scegliibile a mano nella Select (che non filtra per
 * istruttore, vedi docs/features/vehicles.md), ma non glielo suggeriamo e non
 * glielo lasciamo addosso quando l'istruttore cambia.
 */
const vehicleUsableInCreate = (
  vehicle: ResourceOption,
  student: StudentOption | null,
  bookingMode: "auto" | "moto",
  instructorId: string,
) =>
  vehicleOfferedInCreate(vehicle, student, bookingMode) &&
  (!instructorId ||
    !vehicle.assignedInstructorId ||
    vehicle.assignedInstructorId === instructorId);

/**
 * REG-586 — veicolo precompilato nel form "Nuova guida", stessa idea del mobile
 * (`BookingForm.presetVehiclesForStudent`). Tra i veicoli che il picker offre
 * davvero, tolti quelli esclusivi di un ALTRO istruttore, si sceglie in ordine:
 *   1. un veicolo ESCLUSIVO dell'istruttore: a quello il backend lo obbliga
 *      comunque (`lib/autoscuole/vehicle-resolution.ts`), suggerirgliene un
 *      altro sarebbe fuorviante;
 *   2. l'ultimo veicolo usato da quell'istruttore;
 *   3. l'ultimo veicolo usato dall'allievo;
 *   4. l'unico candidato rimasto, se ne resta uno solo.
 * Se i candidati sono molti e non c'è storico utile il campo resta vuoto:
 * meglio farlo scegliere che indovinare.
 */
const resolveCreateVehicleId = (args: {
  vehicles: ResourceOption[];
  student: StudentOption | null;
  instructorId: string;
  bookingMode: "auto" | "moto";
  lastVehicleByInstructor: Record<string, string>;
}): string => {
  const candidates = args.vehicles.filter((vehicle) =>
    vehicleUsableInCreate(vehicle, args.student, args.bookingMode, args.instructorId),
  );
  if (!candidates.length) return "";
  const exclusive = args.instructorId
    ? candidates.filter((vehicle) => vehicle.assignedInstructorId === args.instructorId)
    : [];
  const pool = exclusive.length ? exclusive : candidates;
  const pick = (id: string | null | undefined) =>
    id ? pool.find((vehicle) => vehicle.id === id)?.id : undefined;
  return (
    pick(args.instructorId ? args.lastVehicleByInstructor[args.instructorId] : null) ??
    pick(args.student?.lastVehicleId) ??
    (exclusive.length ? exclusive[0].id : pool.length === 1 ? pool[0].id : "")
  );
};

/**
 * REG-585 — una guida condivisa appartiene alla colonna di OGNI istruttore
 * coinvolto, non solo del principale: è così che il collega la vede in agenda.
 */
const appointmentBelongsToInstructor = (
  appointment: { instructor?: { id: string } | null; coInstructors?: Array<{ id: string }> | null },
  instructorId: string,
) =>
  appointment.instructor?.id === instructorId ||
  (appointment.coInstructors ?? []).some((co) => co.id === instructorId);

/**
 * REG-585 — il popover di un evento condiviso: "Marco Bianchi + Chiara Marino".
 * Con un solo istruttore resta identico a prima.
 */
/**
 * REG-585 — gli ALTRI istruttori di una guida condivisa, visti dalla colonna di
 * uno di loro. È il segnale che lega i due blocchi su colonne diverse: nella
 * colonna di Marco si legge "con Luca Ferrari", in quella di Luca "con Marco
 * Bianchi", quindi si capisce che sono la stessa guida e non due.
 */
const sharedWithNames = (
  appointment: {
    instructor?: { id: string; name?: string | null } | null;
    coInstructors?: Array<{ id: string; name: string }> | null;
  },
  columnInstructorId: string | null,
) => {
  const co = appointment.coInstructors ?? [];
  if (!co.length) return [];
  return [
    ...(appointment.instructor ? [appointment.instructor] : []),
    ...co,
  ]
    .filter((i) => i.id !== columnInstructorId)
    .map((i) => i.name)
    .filter((n): n is string => Boolean(n));
};

/** "Luca Ferrari" · "Luca Ferrari e Sara Greco" · "Luca Ferrari e altri 2". */
const formatSharedWith = (names: string[]) => {
  if (names.length <= 1) return names[0] ?? "";
  if (names.length === 2) return `${names[0]} e ${names[1]}`;
  return `${names[0]} e altri ${names.length - 1}`;
};

/** REG-589 — l'esame è di chi lo accompagna, principale o aggiunto. */
const examGroupBelongsToInstructor = (
  group: { instructorId: string | null; coInstructors?: Array<{ id: string }> },
  instructorId: string,
) =>
  group.instructorId === instructorId ||
  (group.coInstructors ?? []).some((co) => co.id === instructorId);

const instructorLine = (appointment: {
  instructor?: { name: string } | null;
  coInstructors?: Array<{ name: string }> | null;
}) => {
  const names = [
    appointment.instructor?.name,
    ...(appointment.coInstructors ?? []).map((co) => co.name),
  ].filter((n): n is string => Boolean(n));
  return {
    label: names.length > 1 ? "Istruttori" : "Istruttore",
    value: names.length ? names.join(" + ") : "Non assegnato",
  };
};

const DAY_START_HOUR = 0;
const DAY_END_HOUR = 24;
const SLOT_MINUTES = 30;

/**
 * Tinta del blocco tratteggiato in anteprima, per durata — le stesse fasce di
 * colore dei blocchi veri in agenda. Era ricopiata in ogni ramo del ghost;
 * REG-590 ne ha aggiunto un terzo (le guide della prenotazione multipla), e
 * tre copie delle stesse cinque soglie divergono al primo ritocco.
 */
const ghostTint = (durMin: number) => ({
  cardClass:
    durMin <= 30 ? "bg-[#E3EEFF]/80 border-[#8fb8f2]" :
    durMin <= 45 ? "bg-[#EAF7CE]/80 border-[#aecb6b]" :
    durMin <= 60 ? "bg-[#FCEFC7]/80 border-[#dcb84f]" :
    durMin <= 90 ? "bg-[#F9DDF3]/80 border-[#d98cc7]" :
    "bg-[#FBD9DD]/80 border-[#dd8f99]",
  dotClass:
    durMin <= 30 ? "bg-[#3b82f6]" : durMin <= 45 ? "bg-[#84cc16]" : durMin <= 60 ? "bg-[#f59e0b]" : durMin <= 90 ? "bg-[#d946ef]" : "bg-[#f43f5e]",
});
// Scala base della griglia (px per minuto) = altezza riga oraria / 60. 1.2 ⇒ 72px/h,
// densità stile Google Calendar (prima era 1.6 ⇒ 96px/h, agenda troppo estesa in
// verticale). Il componente ombreggia questa costante col fattore di zoom scelto
// dall'utente (persistito), così le righe orarie scalano con lo zoom; qui resta la
// base usata dallo skeleton.
const BASE_PIXELS_PER_MINUTE = 1.2;
const PIXELS_PER_MINUTE = BASE_PIXELS_PER_MINUTE;
// Limiti dello zoom verticale dell'agenda (moltiplicatore della densità base).
// REG-764: minimo sceso da 70% a 40% (0.7 → 0.55 → 0.4).
const AGENDA_ZOOM_MIN = 0.4;
// Sotto questa altezza in un blocco guida entra una riga sola: resta il nome,
// il resto si nasconde invece di uscire tagliato a metà.
const AGENDA_TINY_BLOCK_PX = 25;
// A schermo intero testo e larghezza colonne seguono lo zoom, ma non sotto il
// vecchio minimo: più giù le scritte non si leggono.
const AGENDA_FS_SCALE_MIN = 0.7;
const AGENDA_ZOOM_MAX = 2.2;
const AGENDA_ZOOM_STEP = 0.15;
const clampAgendaZoom = (z: number) =>
  Math.min(AGENDA_ZOOM_MAX, Math.max(AGENDA_ZOOM_MIN, Math.round(z * 100) / 100));
// Preferenze di visualizzazione agenda (giorni + fascia oraria) persistite in
// localStorage, indipendenti dai filtri dati. Si resettano solo con "Ripristina".
// `totalMinutes` è ridefinito nel componente (dipende dalla fascia oraria scelta);
// DAY_START_HOUR/DAY_END_HOUR restano 0/24 qui per gli orari prenotabili completi.
const AGENDA_VIEW_PREFS_KEY = "reglo-agenda-view-prefs";
// weekMode: "classic" = settimana lun–dom; "rolling" = 7 giorni a partire da
// oggi (es. mercoledì → mer…mar). In entrambi i casi si rispettano i giorni
// visibili scelti.
type WeekMode = "classic" | "rolling";
// columnsBy: colonne dell'agenda per ISTRUTTORE (default storico) o per
// VEICOLO (prototipo consorzio: "le colonne diventano i mezzi del consorzio").
// Il toggle è visibile SOLO per gli account consorzio; per le autoscuole
// normali la preferenza resta "instructor" e non c'è UI per cambiarla.
type ColumnsBy = "instructor" | "vehicle";
type AgendaViewPrefs = { days: number[]; startHour: number; endHour: number; weekMode: WeekMode; zoom: number; columnsBy: ColumnsBy };
// days = giorni della settimana visibili, convenzione getDay() (0 = domenica).
// zoom = moltiplicatore altezza righe orarie (1 = densità base 72px/h), persistito.
const DEFAULT_VIEW_PREFS: AgendaViewPrefs = { days: [0, 1, 2, 3, 4, 5, 6], startHour: 0, endHour: 24, weekMode: "classic", zoom: 1, columnsBy: "instructor" };
const WEEKDAY_CHIPS: Array<{ dow: number; label: string }> = [
  { dow: 1, label: "Lun" }, { dow: 2, label: "Mar" }, { dow: 3, label: "Mer" },
  { dow: 4, label: "Gio" }, { dow: 5, label: "Ven" }, { dow: 6, label: "Sab" }, { dow: 0, label: "Dom" },
];
const hourToTime = (h: number) => `${pad(h)}:00`;
const timeToHour = (t: string) => Number.parseInt(t.split(":")[0] ?? "0", 10);
function readAgendaViewPrefs(): AgendaViewPrefs {
  if (typeof window === "undefined") return DEFAULT_VIEW_PREFS;
  try {
    const raw = window.localStorage.getItem(AGENDA_VIEW_PREFS_KEY);
    if (!raw) return DEFAULT_VIEW_PREFS;
    const p = JSON.parse(raw) as Partial<AgendaViewPrefs>;
    const days = Array.isArray(p.days)
      ? p.days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
      : DEFAULT_VIEW_PREFS.days;
    const startHour =
      Number.isInteger(p.startHour) && (p.startHour as number) >= 0 && (p.startHour as number) <= 23
        ? (p.startHour as number)
        : DEFAULT_VIEW_PREFS.startHour;
    let endHour =
      Number.isInteger(p.endHour) && (p.endHour as number) >= 1 && (p.endHour as number) <= 24
        ? (p.endHour as number)
        : DEFAULT_VIEW_PREFS.endHour;
    if (endHour <= startHour) endHour = DEFAULT_VIEW_PREFS.endHour;
    const weekMode: WeekMode = p.weekMode === "rolling" ? "rolling" : "classic";
    const zoom =
      typeof p.zoom === "number" && Number.isFinite(p.zoom)
        ? clampAgendaZoom(p.zoom)
        : DEFAULT_VIEW_PREFS.zoom;
    const columnsBy: ColumnsBy = p.columnsBy === "vehicle" ? "vehicle" : "instructor";
    return { days: days.length ? days : DEFAULT_VIEW_PREFS.days, startHour, endHour, weekMode, zoom, columnsBy };
  } catch {
    return DEFAULT_VIEW_PREFS;
  }
}

// Ancora della settimana visibile: "classic" → lunedì della settimana;
// "rolling" → mezzanotte del giorno stesso (finestra di 7 giorni da oggi).
function weekAnchor(date: Date, mode: WeekMode) {
  if (mode === "rolling") {
    const copy = new Date(date);
    copy.setHours(0, 0, 0, 0);
    return copy;
  }
  return startOfWeek(date);
}

// Persistenza dei filtri agenda in localStorage: restano applicati tra refresh e
// uscita/rientro nella sezione, si azzerano solo esplicitamente ("Rimuovi filtri").
const AGENDA_FILTERS_KEY = "reglo-agenda-filters";
type PersistedAgendaFilters = { instructor: string[]; vehicle: string[]; status: string[]; type: string[] };
function readAgendaFilters(): PersistedAgendaFilters {
  const empty: PersistedAgendaFilters = { instructor: [], vehicle: [], status: [], type: [] };
  if (typeof window === "undefined") return empty;
  try {
    const raw = window.localStorage.getItem(AGENDA_FILTERS_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<PersistedAgendaFilters>;
    return {
      instructor: Array.isArray(parsed.instructor) ? parsed.instructor : [],
      vehicle: Array.isArray(parsed.vehicle) ? parsed.vehicle : [],
      status: Array.isArray(parsed.status) ? parsed.status : [],
      type: Array.isArray(parsed.type) ? parsed.type : [],
    };
  } catch {
    return empty;
  }
}
const LESSON_TYPE_OPTIONS = [
  { value: "guida", label: "Guida" },
  { value: "manovre", label: "Manovre" },
  { value: "urbano", label: "Urbano" },
  { value: "extraurbano", label: "Extraurbano" },
  { value: "notturna", label: "Notturna" },
  { value: "autostrada", label: "Autostrada" },
  { value: "parcheggio", label: "Parcheggio" },
  { value: "altro", label: "Altro" },
  { value: "esame", label: "Esame" },
] as const;
// Human label for an appointment type (incl. the synthetic group_lesson type).
const formatEventType = (type: string) =>
  type === "group_lesson"
    ? "Guida di gruppo"
    : LESSON_TYPE_OPTIONS.find((o) => o.value === type)?.label ?? type;
const TIME_OPTIONS = Array.from({ length: (DAY_END_HOUR - DAY_START_HOUR) * 4 }, (_, index) => {
  const total = DAY_START_HOUR * 60 + index * 15;
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  return `${pad(hours)}:${pad(minutes)}`;
});

type InstructorAvailabilityWeek = {
  instructorId: string;
  instructorName: string;
  days: Record<string, AgendaAvailabilityRange[]>;
};

/** Resolved instructor tint: custom hex → inline styles; legacy → classes. */
type InstructorTint = {
  avatarClass?: string;
  avatarStyle?: React.CSSProperties;
  bandClass?: string;
  bandStyle?: React.CSSProperties;
};

// Hex posizionali di fallback (istruttori senza colore scelto): stessi hue di
// INSTRUCTOR_COLORS qui sotto. Usati da stampa e criterio colore "istruttore".
const LEGACY_INSTRUCTOR_HEX = [
  "#64748B", "#0EA5E9", "#10B981", "#F59E0B",
  "#8B5CF6", "#14B8A6", "#F97316", "#F43F5E",
];

// Palette posizionale di fallback (istruttori senza colore scelto). Redesign
// 2026-07: il primo slot è neutro slate — niente più rosa di default.
// REG-468: bande al 45% (erano al 60%) — stessa logica dei colori custom.
const INSTRUCTOR_COLORS = [
  { bg: "bg-slate-100/45", border: "border-slate-200/40", text: "text-slate-700", avatar: "bg-slate-200 text-slate-700" },
  { bg: "bg-sky-50/45", border: "border-sky-200/40", text: "text-sky-700", avatar: "bg-sky-100 text-sky-700" },
  { bg: "bg-emerald-50/45", border: "border-emerald-200/40", text: "text-emerald-700", avatar: "bg-emerald-100 text-emerald-700" },
  { bg: "bg-amber-50/45", border: "border-amber-200/40", text: "text-amber-700", avatar: "bg-amber-100 text-amber-700" },
  { bg: "bg-violet-50/45", border: "border-violet-200/40", text: "text-violet-700", avatar: "bg-violet-100 text-violet-700" },
  { bg: "bg-teal-50/45", border: "border-teal-200/40", text: "text-teal-700", avatar: "bg-teal-100 text-teal-700" },
  { bg: "bg-orange-50/45", border: "border-orange-200/40", text: "text-orange-700", avatar: "bg-orange-100 text-orange-700" },
  { bg: "bg-rose-50/45", border: "border-rose-200/40", text: "text-rose-700", avatar: "bg-rose-100 text-rose-700" },
];

type FilterKind = "instructor" | "vehicle" | "type" | "status";

const AGENDA_STATUS_OPTIONS = [
  { value: "scheduled", label: "In programma" },
  { value: "checked_in", label: "Presente" },
  { value: "completed", label: "Completata" },
  { value: "no_show", label: "Assente" },
];


/**
 * Filtro "Autoscuola" (solo modalità consorzio) da mettere SOPRA ogni picker
 * allievo dell'agenda: gli allievi del consorzio sono taggati con la loro
 * autoscuola consorziata, sceglierla prima accorcia la lista da cui pescare.
 * `value` "" = tutte; "__none__" = allievi senza autoscuola.
 */
const NO_SCHOOL = "__none__";

function SchoolFilterSelect({
  schools,
  value,
  onChange,
  label = "Autoscuola",
}: {
  schools: Array<{ id: string; name: string }>;
  value: string;
  onChange: (value: string) => void;
  label?: string;
}) {
  return (
    <div>
      <p className="mb-1.5 text-xs font-semibold text-[#555555]">{label}</p>
      <Select value={value || "__all__"} onValueChange={(v) => onChange(v === "__all__" ? "" : v)}>
        <SelectTrigger><SelectValue placeholder="Tutte le autoscuole" /></SelectTrigger>
        <SelectContent>
          <SelectItem value="__all__">Tutte le autoscuole</SelectItem>
          {schools.map((school) => (
            <SelectItem key={school.id} value={school.id}>{school.name}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/** Allievi della scuola selezionata ("" = tutti). */
const filterStudentsBySchool = <T extends { consorzioSchoolId?: string | null }>(
  list: T[],
  schoolId: string,
): T[] => {
  if (!schoolId) return list;
  if (schoolId === NO_SCHOOL) return list.filter((s) => !s.consorzioSchoolId);
  return list.filter((s) => s.consorzioSchoolId === schoolId);
};

/**
 * Selettore allievo dell'agenda: un campo che apre un flyout **affiancato**
 * alla card, con ricerca e lista. È il pattern della creazione guida, e lo usa
 * anche la richiesta al consorzio (REG-429) — un secondo selettore scritto a
 * parte sarebbe un secondo posto dove sbagliare.
 */

/** REG-638 Road libero: guida avviata da Reglo Road senza guida in agenda. */
const isRoadLesson = (item: unknown) => (item as { bookingSource?: string | null }).bookingSource === "road";

export function StudentSearchSelect({
  students,
  instructors,
  value,
  onChange,
  nameOrder = DEFAULT_STUDENT_NAME_ORDER,
  placeholder = "Cerca allievo...",
  footer,
}: {
  students: StudentOption[];
  /** Per mostrare in lista il nome dell'istruttore assegnato all'allievo. */
  instructors?: ResourceOption[];
  value: string;
  onChange: (id: string) => void;
  nameOrder?: StudentNameOrder;
  placeholder?: string;
  /** Azione in fondo al flyout (es. "Nuovo allievo"). */
  footer?: (close: () => void) => React.ReactNode;
}) {
  const [query, setQuery] = React.useState("");
  const [open, setOpen] = React.useState(false);
  // Posizione del flyout: AFFIANCATO alla card del popover (non dentro, dove
  // coprirebbe i campi successivi). A destra della card, o a sinistra se non
  // c'è spazio; allineato verticalmente all'input.
  const [panelPos, setPanelPos] = React.useState<{ left: number; top: number } | null>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const dropdownRef = React.useRef<HTMLDivElement>(null);

  const PANEL_W = 340;
  const PANEL_MAX_H = 380;

  const selected = students.find((s) => s.id === value);

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    const matching = q
      ? students.filter(
          (s) => studentMatchesQuery(s, q) || (s.email && s.email.toLowerCase().includes(q)),
        )
      : students;
    return sortStudentsByName(matching, nameOrder);
  }, [students, query, nameOrder]);

  const openPanel = React.useCallback(() => {
    const input = inputRef.current;
    if (!input) return;
    const rect = input.getBoundingClientRect();
    const card = input.closest('[role="dialog"]')?.getBoundingClientRect();
    const gap = 14;
    let left = (card ? card.right : rect.right) + gap;
    if (left + PANEL_W > window.innerWidth - 8) {
      left = (card ? card.left : rect.left) - gap - PANEL_W;
    }
    left = Math.max(8, left);
    const top = Math.max(16, Math.min(rect.top, window.innerHeight - PANEL_MAX_H - 16));
    setPanelPos({ left, top });
    setOpen(true);
  }, []);

  React.useEffect(() => {
    const handler = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        inputRef.current?.contains(target) ||
        dropdownRef.current?.contains(target)
      ) return;
      setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  return (
    <div className="relative">
      <input
        ref={inputRef}
        className="h-11 w-full rounded-[14px] border-0 bg-white px-3.5 text-sm font-medium shadow-clay-sink outline-none transition-colors duration-200 placeholder:text-[#b0b0b0] focus:shadow-clay-focus"
        placeholder={placeholder}
        value={open ? query : selected ? formatStudentName(selected, nameOrder) : query}
        onChange={(e) => {
          setQuery(e.target.value);
          if (!open) openPanel();
        }}
        onFocus={() => {
          openPanel();
          setQuery("");
        }}
      />
      {open && panelPos &&
        createPortal(
          <div
            ref={dropdownRef}
            className="fixed z-[60] overflow-y-auto rounded-[14px] border border-[#e3e3e3] bg-white p-1.5 shadow-[0_16px_48px_rgba(0,0,0,0.16)]"
            style={{ left: panelPos.left, top: panelPos.top, width: PANEL_W, maxHeight: PANEL_MAX_H }}
          >
            {filtered.length === 0 && !footer ? (
              <div className="px-3 py-2 text-sm text-muted-foreground">Nessun risultato</div>
            ) : filtered.length === 0 ? (
              <div className="px-3 py-2 text-sm text-muted-foreground">Nessun allievo trovato</div>
            ) : (
              filtered.map((s) => {
                const assignedInstructor = s.assignedInstructorId
                  ? instructors?.find((i) => i.id === s.assignedInstructorId)
                  : null;
                return (
                  <button
                    key={s.id}
                    type="button"
                    className={cn(
                      "flex w-full items-center justify-between gap-2 rounded-[9px] px-3 py-2 text-left text-sm transition-colors hover:bg-[#f7f7f7]",
                      s.id === value && "bg-[#f2f2f2]",
                    )}
                    onClick={() => {
                      onChange(s.id);
                      setQuery("");
                      setOpen(false);
                    }}
                  >
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate font-medium">{formatStudentName(s, nameOrder)}</span>
                      {s.email && <span className="truncate text-[11px] text-muted-foreground">{s.email}</span>}
                      {assignedInstructor && (
                        <span className="mt-px truncate text-[11px] font-medium text-[#555555]">
                          Istruttore · {assignedInstructor.name}
                        </span>
                      )}
                    </span>
                    {s.licenseCategory ? (
                      <span className="shrink-0 text-[12px] font-medium text-[#929292]">
                        {licenseCategoryShort(s.licenseCategory)}
                      </span>
                    ) : null}
                  </button>
                );
              })
            )}
            {footer ? (
              <>
                <div className="my-1 h-px bg-[#f0f0f0]" />
                {footer(() => setOpen(false))}
              </>
            ) : null}
          </div>,
          document.body,
        )}
    </div>
  );
}

// Recapiti dell'allievo nel dettaglio della guida (REG-507). Chiesto dal
// Consorzio: la segreteria deve poter chiamare senza aprire la scheda allievo,
// e con due autoscuole "Pontedera" nel consorzio il nome da solo non basta a
// capire di chi è l'allievo.
//
// L'autoscuola compare solo in modalità consorzio e solo se ce n'è più d'una:
// stessa regola del filtro "Autoscuola" sopra i picker: dove non distingue
// niente, non si mostra.
function StudentContactLines({
  phone,
  schoolName,
  schoolHref,
}: {
  phone?: string | null;
  schoolName?: string | null;
  /** Scheda dell'autoscuola consorziata. Assente → nome non cliccabile. */
  schoolHref?: string | null;
}) {
  if (!phone && !schoolName) return null;
  return (
    <>
      {phone ? (
        <div>
          Telefono: <span className="font-medium text-foreground/85">{phone}</span>
        </div>
      ) : null}
      {schoolName ? (
        <div>
          Autoscuola:{" "}
          {schoolHref ? (
            <Link
              href={schoolHref}
              className={inlineLinkClass}
              // Il pannello è trascinabile: senza fermare il pointerdown, il
              // gesto di drag si mangerebbe il click sul link.
              onPointerDownCapture={(event) => event.stopPropagation()}
            >
              {schoolName}
            </Link>
          ) : (
            <span className="font-medium text-foreground/85">{schoolName}</span>
          )}
        </div>
      ) : null}
    </>
  );
}

// Vehicle lines in the agenda detail. A moto guide with companions (follow car
// and/or extra motos) is grouped into "Moto" (primary marked) + "Auto al seguito"
// instead of one cramped line; a single-vehicle guide keeps the "Veicolo" line.
function VehicleDetailLines({
  item,
  vehiclesEnabled,
}: {
  item: {
    vehicle?: ResourceOption | null;
    followVehicle?: ResourceOption | null;
    extraMotoVehicles?: ResourceOption[] | null;
  };
  vehiclesEnabled: boolean;
}) {
  if (!vehiclesEnabled) return null;
  const extras = item.extraMotoVehicles ?? [];
  const follow = item.followVehicle ?? null;
  if (!follow && extras.length === 0) {
    return (
      <div>
        Veicolo: <span className="font-medium text-foreground/85">{item.vehicle?.name ?? "Non assegnato"}</span>
      </div>
    );
  }
  const motoNames = [
    item.vehicle ? `${item.vehicle.name} (principale)` : null,
    ...extras.map((v) => v.name),
  ]
    .filter(Boolean)
    .join(", ");
  return (
    <>
      {motoNames ? (
        <div>
          Moto: <span className="font-medium text-foreground/85">{motoNames}</span>
        </div>
      ) : null}
      {follow ? (
        <div>
          Auto al seguito: <span className="font-medium text-foreground/85">{follow.name}</span>
        </div>
      ) : null}
    </>
  );
}

export function AutoscuoleAgendaPage({
  tabs,
  consorzioScope,
  source,
}: {
  tabs?: React.ReactNode;
  /** Sorgente dati alternativa + permessi. Vedi `AgendaSource`. */
  source?: AgendaSource;
  /**
   * Autoscuola **consorziata con Reglo attivo** (REG-429, Fase 8): accanto alla
   * navigazione data compare il segmented `Consorzio | Autoscuola` del
   * prototipo. Questa pagina è la vista "Autoscuola"; l'altra la monta il
   * chiamante, che tiene lo stato — sono due componenti diversi.
   */
  consorzioScope?: { value: "consorzio" | "autoscuola"; onChange: (value: "consorzio" | "autoscuola") => void };
} = {}) {
  const studentNameOrder = useStudentNameOrder();
  const toast = useFeedbackToast();
  // REG-784: avviso «allievo senza crediti» con «Prenota comunque».
  const { ask: askLessonCredits, dialog: lessonCreditsDialog } = useLessonCreditsConfirm();
  const { toast: rawToast } = useToast();
  const [appointments, setAppointments] = React.useState<AppointmentRow[]>([]);
  const [manageGroupLessonId, setManageGroupLessonId] = React.useState<string | null>(null);
  const [createGroupLessonOpen, setCreateGroupLessonOpen] = React.useState(false);
  const [students, setStudents] = React.useState<StudentOption[]>([]);
  const [instructorsRaw, setInstructors] = React.useState<ResourceOption[]>([]);
  // Ordine custom delle colonne istruttore (Impostazioni → Aspetto, REG-449).
  // Elenco di id anche parziale: chi non c'è resta in coda in ordine alfabetico.
  // Arriva coi settings (cache Redis) insieme al criterio colore, vedi sotto.
  const [agendaInstructorOrder, setAgendaInstructorOrder] = React.useState<string[]>([]);
  // Ordinata UNA volta qui: tutto ciò che discende da `instructors` (colonne
  // vista Giorno, filtro Istruttori, select dei dialoghi, stampa) eredita
  // l'ordine dell'autoscuola. La palette colori posizionale NO — resta
  // agganciata all'alfabeto, vedi `instructorColorMap`.
  const instructors = React.useMemo(
    () => sortInstructorsForAgenda(instructorsRaw, agendaInstructorOrder),
    [instructorsRaw, agendaInstructorOrder],
  );
  // Stesso comparatore per le righe "colonna" (id+nome) che arrivano dalla
  // disponibilità istruttori, dove il campo si chiama instructorId/Name.
  const columnOrderComparator = React.useMemo(() => {
    const compare = agendaInstructorComparator(agendaInstructorOrder);
    return (
      a: { instructorId: string; instructorName: string },
      b: { instructorId: string; instructorName: string },
    ) =>
      compare(
        { id: a.instructorId, name: a.instructorName },
        { id: b.instructorId, name: b.instructorName },
      );
  }, [agendaInstructorOrder]);
  const [vehicles, setVehicles] = React.useState<ResourceOption[]>([]);
  /** REG-586: istruttore → ultimo veicolo che ha usato (dal bootstrap). */
  const [lastVehicleByInstructor, setLastVehicleByInstructor] = React.useState<
    Record<string, string>
  >({});
  const [vehiclesEnabled, setVehiclesEnabled] = React.useState(true);
  const [followCarRules, setFollowCarRules] = React.useState<
    Record<string, { enabled: boolean }>
  >({});
  const [groupLessonsEnabled, setGroupLessonsEnabled] = React.useState(false);
  const [loading, setLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);
  const [search, setSearch] = React.useState("");
  const [searchOpen, setSearchOpen] = React.useState(false);
  const [plusMenuOpen, setPlusMenuOpen] = React.useState(false);
  // Filtri multi-selezione (redesign 2026-07): array vuoto = nessun filtro.
  // Applicati client-side sul bootstrap già caricato — cambiare filtro non
  // rifà la fetch.
  const [instructorFilter, setInstructorFilter] = React.useState<string[]>(() => readAgendaFilters().instructor);
  const [vehicleFilter, setVehicleFilter] = React.useState<string[]>(() => readAgendaFilters().vehicle);
  const [statusFilter, setStatusFilter] = React.useState<string[]>(() => readAgendaFilters().status);
  const [typeFilter, setTypeFilter] = React.useState<string[]>(() => readAgendaFilters().type);
  // Salva i filtri a ogni cambio: persistono tra refresh e uscita/rientro nella
  // sezione. Si azzerano solo con "Rimuovi filtri" (che scrive gli array vuoti).
  React.useEffect(() => {
    try {
      window.localStorage.setItem(
        AGENDA_FILTERS_KEY,
        JSON.stringify({ instructor: instructorFilter, vehicle: vehicleFilter, status: statusFilter, type: typeFilter }),
      );
    } catch {
      /* localStorage non disponibile: ignora */
    }
  }, [instructorFilter, vehicleFilter, statusFilter, typeFilter]);
  // Rimuove dai filtri gli ID che non esistono più (istruttore/veicolo cancellato
  // o cambio autoscuola), così i filtri salvati non svuotano l'agenda per errore.
  React.useEffect(() => {
    if (loading) return;
    if (instructors.length > 0) {
      setInstructorFilter((prev) => {
        const valid = prev.filter((id) => instructors.some((i) => i.id === id));
        return valid.length === prev.length ? prev : valid;
      });
    }
    if (vehicles.length > 0) {
      setVehicleFilter((prev) => {
        const valid = prev.filter((id) => vehicles.some((v) => v.id === id));
        return valid.length === prev.length ? prev : valid;
      });
    }
  }, [loading, instructors, vehicles]);
  const [viewMode, setViewMode] = React.useState<"week" | "day">("week");
  // Su telefono l'agenda apre in vista Giorno (design-system §8b): la
  // settimana con N istruttori non sta in 390px.
  const isNarrowViewport = useIsMobile();
  React.useEffect(() => {
    if (window.matchMedia("(max-width: 767.98px)").matches) setViewMode("day");
  }, []);
  // Anteprima di stampa dell'agenda (foglio PDF della vista corrente).
  const [printOpen, setPrintOpen] = React.useState(false);
  // Schermo intero: overlay `fixed inset-0` (NON la Fullscreen API del browser,
  // che metterebbe i popup Radix — portati su document.body — sotto al top-layer
  // rendendoli invisibili). z-40 copre header (z-30) e sidebar (z-10) dell'app ma
  // resta sotto a dialog/menu/popover (z-50+), che restano cliccabili. Stessa
  // identica agenda, solo a tutta viewport: il container perde il max-width così
  // le colonne si allargano.
  const [isAgendaFullscreen, setIsAgendaFullscreen] = React.useState(false);
  const toggleAgendaFullscreen = React.useCallback(() => setIsAgendaFullscreen((v) => !v), []);
  React.useEffect(() => {
    if (!isAgendaFullscreen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, [isAgendaFullscreen]);
  // Preferenze di visualizzazione (giorni + fascia oraria): persistite, resettabili
  // solo da "Ripristina". Ombreggiamo DAY_START_HOUR/DAY_END_HOUR/totalMinutes così
  // la griglia si "taglia" alla fascia scelta senza toccare i ~30 punti d'uso, che
  // sono già parametrizzati su queste costanti.
  const [viewPrefs, setViewPrefs] = React.useState<AgendaViewPrefs>(() => readAgendaViewPrefs());
  const [viewPrefsOpen, setViewPrefsOpen] = React.useState(false);
  // Account consorzio: abilita il toggle "Visualizza per" (Istruttori/Veicoli)
  // e la vista a colonne-veicolo del prototipo. Vedi docs/features/consorzio.md.
  const company = useAtomValue(companyAtom);
  const consortium = isConsortium(company?.services ?? null);
  const columnsByVehicle = consortium && viewPrefs.columnsBy === "vehicle";

  // Filtro "Autoscuola" a monte dei picker allievo (solo consorzio): uno stato
  // per form, così il filtro di un dialog non condiziona gli altri.
  const [createSchoolFilter, setCreateSchoolFilter] = React.useState("");
  const [examSchoolFilter, setExamSchoolFilter] = React.useState("");
  const [examPanelSchoolFilter, setExamPanelSchoolFilter] = React.useState("");
  React.useEffect(() => {
    try {
      window.localStorage.setItem(AGENDA_VIEW_PREFS_KEY, JSON.stringify(viewPrefs));
    } catch {
      /* localStorage non disponibile: ignora */
    }
  }, [viewPrefs]);
  // eslint-disable-next-line @typescript-eslint/no-shadow
  const DAY_START_HOUR = viewPrefs.startHour;
  // eslint-disable-next-line @typescript-eslint/no-shadow
  const DAY_END_HOUR = viewPrefs.endHour;
  // eslint-disable-next-line @typescript-eslint/no-shadow
  const totalMinutes = (DAY_END_HOUR - DAY_START_HOUR) * 60;
  // Zoom dell'agenda (attivo in vista normale E fullscreen, persistito nelle
  // preferenze): scala la densità verticale così l'utente decide l'altezza delle
  // righe orarie. Ombreggiamo PIXELS_PER_MINUTE così tutti i calcoli (posizioni,
  // altezze, drag/click, auto-scroll) si adeguano da soli. In fullscreen il testo
  // dei blocchi scala insieme via la CSS var --agenda-fs-scale.
  const agendaZoom = viewPrefs.zoom;
  const setAgendaZoom = React.useCallback(
    (updater: number | ((z: number) => number)) =>
      setViewPrefs((p) => ({
        ...p,
        zoom: clampAgendaZoom(typeof updater === "function" ? updater(p.zoom) : updater),
      })),
    [],
  );
  const agendaZoomFactor = agendaZoom;
  // eslint-disable-next-line @typescript-eslint/no-shadow
  const PIXELS_PER_MINUTE = BASE_PIXELS_PER_MINUTE * agendaZoomFactor;
  // eslint-disable-next-line @typescript-eslint/no-shadow
  const calendarHeight = totalMinutes * PIXELS_PER_MINUTE;
  const agendaFrameClass = isAgendaFullscreen
    ? "agenda-grid-zoom"
    : "rounded-[14px] border border-[#dddddd]";
  const agendaFrameStyle: React.CSSProperties | undefined = isAgendaFullscreen
    ? ({ "--agenda-fs-scale": String(Math.max(AGENDA_FS_SCALE_MIN, agendaZoomFactor)) } as React.CSSProperties)
    : undefined;
  // Larghezza colonne in fullscreen: ogni colonna ha una larghezza minima comoda
  // (base 180px) che scala con lo zoom. Quando le colonne eccedono lo schermo parte
  // lo scroll orizzontale, altrimenti 1fr riempie. Così l'agenda "si apre" in
  // larghezza già di default (soprattutto nel modo istruttori, prima a 80px).
  // Fuori fullscreen fsCols() → undefined → template originale invariato.
  // Su telefono (sotto md) vale lo stesso principio: colonne di almeno 128px
  // e scroll orizzontale DENTRO la griglia, invece di 10 colonne da 30px con i
  // nomi troncati (design-system §8b).
  const fsColMin = isAgendaFullscreen ? Math.round(90 * Math.max(AGENDA_FS_SCALE_MIN, agendaZoom)) : isNarrowViewport ? 128 : 0;
  const fsCols = (n: number) =>
    isAgendaFullscreen || isNarrowViewport
      ? `56px repeat(${n}, minmax(${fsColMin}px, 1fr))`
      : undefined;
  const [createOpen, setCreateOpen] = React.useState(false);
  // Luogo precompilato (REG-392 + REG-409): default dell'allievo → luogo del
  // tipo di patente della guida (categoria del veicolo se scelto, altrimenti
  // percorso dell'allievo) → sede. Il flag "toccato" protegge una scelta
  // manuale dal ricalcolo al cambio veicolo; si azzera al cambio allievo, che
  // è un cambio di contesto completo.
  const createLocationTouchedRef = React.useRef(false);
  const [creating, setCreating] = React.useState(false);
  // Conferma "prenotazione nel passato" (vedi handleCreate): teniamo lo start
  // scelto per mostrarlo nell'alert prima di procedere con allowPast.
  const [pastConfirmOpen, setPastConfirmOpen] = React.useState(false);
  const [pendingPastStart, setPendingPastStart] = React.useState<Date | null>(null);
  const [weekStart, setWeekStart] = React.useState(() =>
    weekAnchor(new Date(), readAgendaViewPrefs().weekMode),
  );
  const [dayFocus, setDayFocus] = React.useState(() => normalizeDay(new Date()));
  const [pendingEventActionId, setPendingEventActionId] = React.useState<string | null>(null);
  // Blocco agenda su cui è aperto il popover-nota in hover (REG-397): portale
  // Radix così la card può sbordare fuori dalla colonna senza essere tagliata.
  const [hoveredNoteId, setHoveredNoteId] = React.useState<string | null>(null);
  const [editAppointmentTarget, setEditAppointmentTarget] =
    React.useState<EditAppointmentDialogAppointment | null>(null);
  const [form, setForm] = React.useState({
    studentId: "",
    type: "guida",
    types: ["guida"] as string[],
    day: "",
    time: "09:00",
    instructorId: "",
    bookingMode: "auto" as "auto" | "moto",
    vehicleId: "",
    followVehicleId: "",
    extraMotoVehicleIds: [] as string[],
    motoLessonType: null as MotoLessonType | null,
    locationId: "",
    duration: "30",
    notes: "",
  });
  /**
   * REG-590 — prenotazione multipla, come da app: acceso il toggle, Giorno/
   * Orario/Durata singoli lasciano il posto a una lista di guide. Tutto il
   * resto (allievo, veicoli, tipo, luogo, nota) resta CONDIVISO, esattamente
   * come nel batch del backend.
   */
  /** `notes` (REG-625): nota di questa sola data; vuota = eredita la nota comune. */
  type BookingEntry = { id: string; day: string; time: string; duration: string; notes?: string };
  const [multiMode, setMultiMode] = React.useState(false);
  /**
   * REG-613 — passo "Auto al seguito occupata". La prova a vuoto dice quali
   * date non si possono creare e perche'; qui si tiene il suo esito e la
   * risposta data a ciascuna. `undefined` = non ancora risposto.
   */
  const [conflictStep, setConflictStep] = React.useState<ConflictStepState | null>(null);
  const [conflictChoice, setConflictChoice] = React.useState<Record<number, ConflictChoice>>({});
  const [entries, setEntries] = React.useState<BookingEntry[]>([]);
  type AgendaLocationOption = {
    id: string;
    name: string;
    address: string | null;
    isDefault: boolean;
    isPrecise: boolean;
    /** Tipi di patente serviti dal luogo (REG-409). */
    licenseCategories: string[];
    /** REG-725: cambio per patente (assente = entrambi). */
    licenseTransmissions: unknown;
  };
  const [agendaLocations, setAgendaLocations] = React.useState<AgendaLocationOption[]>([]);
  const defaultLocationId = React.useMemo(
    () => agendaLocations.find((l) => l.isDefault)?.id ?? "",
    [agendaLocations],
  );
  const [instructorAvailability, setInstructorAvailability] = React.useState<InstructorAvailabilityWeek[]>([]);
  // REG-717: ricarica delle fasce dopo un cambio di luogo e lampo sulla fascia cambiata.
  const [availabilityReload, setAvailabilityReload] = React.useState(0);
  const [bandFlash, setBandFlash] = React.useState<BandFlash | null>(null);
  const [outOfAvailAppointments, setOutOfAvailAppointments] = React.useState<OutOfAvailabilityAppointment[]>([]);
  const [outOfAvailSheetOpen, setOutOfAvailSheetOpen] = React.useState(false);
  const [holidays, setHolidays] = React.useState<Array<{ date: string; label: string | null }>>([]);
  const [instructorBlocks, setInstructorBlocks] = React.useState<Array<{
    id: string; instructorId: string; startsAt: string; endsAt: string; reason: string | null; description: string | null; recurrenceGroupId: string | null;
  }>>([]);
  const [blockDialogOpen, setBlockDialogOpen] = React.useState(false);
  // Se valorizzato, il dialog blocco è in modalità MODIFICA (aggiorna quel blocco
  // invece di crearne di nuovi). null = creazione.
  const [blockEditId, setBlockEditId] = React.useState<string | null>(null);
  const [blockForm, setBlockForm] = React.useState({ instructorId: "", date: "", startTime: "09:00", duration: "60", reason: "", description: "", recurring: false, recurringWeeks: 12 });
  const [blockDeleteConfirm, setBlockDeleteConfirm] = React.useState<{ id: string; recurrenceGroupId: string | null } | null>(null);
  const [examDialogOpen, setExamDialogOpen] = React.useState(false);
  const [examForm, setExamForm] = React.useState({ date: "", time: "09:00", duration: "60", timeSet: true, instructorId: "", coInstructorIds: [] as string[], studentIds: [] as string[], note: "", examiners: [] as string[] });
  const [examCreating, setExamCreating] = React.useState(false);
  const [examStudentSearch, setExamStudentSearch] = React.useState("");
  // Pannello laterale "Aggiungi allievi" (stesso pattern delle guide di gruppo).
  const [examBrowseOpen, setExamBrowseOpen] = React.useState(false);
  React.useEffect(() => {
    if (!examDialogOpen) { setExamBrowseOpen(false); setExamStudentSearch(""); }
  }, [examDialogOpen]);
  const examStudentInitials = studentInitials;
  // Tooltip del badge "Pronto" nel picker esame: "Segnato pronto (da N giorni)".
  const examReadyTitle = (readyAt?: string | null) => {
    if (!readyAt) return "Segnato pronto per l'esame";
    const then = new Date(readyAt);
    if (Number.isNaN(then.getTime())) return "Segnato pronto per l'esame";
    const days = Math.floor((Date.now() - then.getTime()) / 86_400_000);
    const since = days <= 0 ? "da oggi" : days === 1 ? "da 1 giorno" : `da ${days} giorni`;
    return `Segnato pronto per l'esame ${since}`;
  };
  // Autoscuole consorziate ricavate dagli allievi stessi (nessuna fetch in più):
  // sono le opzioni del filtro "Autoscuola" sopra i picker allievo.
  const consortiumSchools = React.useMemo(() => {
    if (!consortium) return [] as Array<{ id: string; name: string }>;
    const byId = new Map<string, string>();
    let hasUnassigned = false;
    for (const student of students) {
      if (student.consorzioSchoolId) {
        byId.set(student.consorzioSchoolId, student.consorzioSchoolName ?? "Autoscuola");
      } else {
        hasUnassigned = true;
      }
    }
    const list = Array.from(byId, ([id, name]) => ({ id, name })).sort((a, b) =>
      a.name.localeCompare(b.name, "it"),
    );
    if (hasUnassigned && list.length) list.push({ id: NO_SCHOOL, name: "Senza autoscuola" });
    return list;
  }, [consortium, students]);
  const showSchoolFilter = consortium && consortiumSchools.length > 1;

  const examAddableCount = React.useMemo(
    () =>
      filterStudentsBySchool(students, examSchoolFilter).reduce(
        (n, st) => (examForm.studentIds.includes(st.id) ? n : n + 1),
        0,
      ),
    [students, examForm.studentIds, examSchoolFilter],
  );
  const examBrowseList = React.useMemo(() => {
    const q = examStudentSearch.trim().toLowerCase();
    const base = filterStudentsBySchool(students, examSchoolFilter)
      .filter((s) => !examForm.studentIds.includes(s.id))
      .filter((s) => !q || studentMatchesQuery(s, q));
    return sortStudentsByName(base, studentNameOrder)
      // Chicca: gli allievi segnati "pronti" salgono in cima al picker esame
      // (sort stabile: fra i pari resta l'ordine alfabetico scelto sopra).
      .sort((a, b) => Number(Boolean(b.examReady)) - Number(Boolean(a.examReady)));
  }, [students, examForm.studentIds, examStudentSearch, examSchoolFilter, studentNameOrder]);
  const [examPanelGroup, setExamPanelGroup] = React.useState<ExamGroup | null>(null);
  const [examPanelStudentSearch, setExamPanelStudentSearch] = React.useState("");
  const [examPanelPending, setExamPanelPending] = React.useState(false);
  const [examPanelBrowseOpen, setExamPanelBrowseOpen] = React.useState(false);
  // Le due modaline laterali sono sorelle e occupano lo stesso posto: aprirne
  // una chiude l'altra.
  const [examOutcomeOpen, setExamOutcomeOpen] = React.useState(false);
  // Modello DRAFT: orario/istruttore/allievi/note si modificano in locale e si
  // applicano con un unico "Salva modifiche" (niente auto-save a ogni tocco).
  const [examNoteDraft, setExamNoteDraft] = React.useState("");
  const [examDraftExaminers, setExamDraftExaminers] = React.useState<string[]>([]);
  // REG-640: nomi di esaminatori già usati, per i suggerimenti. Si caricano
  // all'apertura di «Nuovo esame» o del pannello esame.
  const [examinerSuggestions, setExaminerSuggestions] = React.useState<string[]>([]);
  const loadExaminerSuggestions = React.useCallback(() => {
    void listExamExaminerSuggestions().then((r) => {
      if (r.success) setExaminerSuggestions(r.data);
    });
  }, []);
  React.useEffect(() => {
    if (examDialogOpen) loadExaminerSuggestions();
  }, [examDialogOpen, loadExaminerSuggestions]);
  const [examDraftTime, setExamDraftTime] = React.useState<string | null>(null);
  const [examDraftDurationMin, setExamDraftDurationMin] = React.useState(60);
  const [examDraftInstructorId, setExamDraftInstructorId] = React.useState<string | null>(null);
  // REG-589: accompagnatori aggiuntivi, modificabili anche su un esame esistente.
  const [examDraftCoInstructorIds, setExamDraftCoInstructorIds] = React.useState<string[]>([]);
  const [examDraftStudentIds, setExamDraftStudentIds] = React.useState<string[]>([]);
  // Init i draft solo alla PRIMA apertura (non a ogni update del gruppo).
  const examPanelOpenedRef = React.useRef(false);
  React.useEffect(() => {
    if (examPanelGroup) {
      if (!examPanelOpenedRef.current) {
        const g = examPanelGroup;
        const gs = toDate(g.startsAt);
        setExamNoteDraft(g.notes ?? "");
        setExamDraftExaminers(g.examiners);
        loadExaminerSuggestions();
        setExamDraftTime(g.endsAt ? `${String(gs.getHours()).padStart(2, "0")}:${String(gs.getMinutes()).padStart(2, "0")}` : null);
        setExamDraftDurationMin(g.endsAt ? Math.max(15, Math.round((toDate(g.endsAt).getTime() - gs.getTime()) / 60000)) : 60);
        setExamDraftInstructorId(g.instructorId ?? null);
        setExamDraftCoInstructorIds(g.coInstructors.map((co) => co.id));
        setExamDraftStudentIds(g.appointments.filter((a) => !isExamPlaceholder(a)).map((a) => a.student.id));
        examPanelOpenedRef.current = true;
      }
    } else {
      examPanelOpenedRef.current = false;
      setExamPanelBrowseOpen(false);
      setExamPanelStudentSearch("");
      setExamNoteDraft("");
      setExamDraftExaminers([]);
      setExamDraftTime(null);
      setExamDraftDurationMin(60);
      setExamDraftInstructorId(null);
      setExamDraftCoInstructorIds([]);
      setExamDraftStudentIds([]);
    }
  }, [examPanelGroup, loadExaminerSuggestions]);
  const [legendOpen, setLegendOpen] = React.useState(false);
  // Criterio colore dei blocchi guida (pannello Impostazioni → Aspetto):
  // "durata" (storico) o "patente" + colori personalizzati per voce.
  // Letti una volta al mount (cache Redis).
  const [agendaColorCriterion, setAgendaColorCriterion] = React.useState<AgendaColorCriterion>(
    DEFAULT_AGENDA_COLOR_CRITERION,
  );
  const [agendaColorOverrides, setAgendaColorOverrides] = React.useState<AgendaColorOverrides>({});
  const [agendaColorExceptions, setAgendaColorExceptions] = React.useState<AgendaColorExceptions>(
    () => asAgendaColorExceptions(null),
  );
  // Contrassegno guide automatiche (REG-622): bordo sopra il colore normale.
  // false = spento (anche finché i settings non arrivano: nessun bordo che
  // lampeggia), null = acceso col nero standard, hex = colore scelto.
  const [automaticMarkerColor, setAutomaticMarkerColor] = React.useState<string | null | false>(
    false,
  );
  // REG-623: blocchi delle guide annullate non ancora sostituite (spento finché
  // i settings non arrivano, come il bordo delle automatiche).
  const [cancelledBlocksEnabled, setCancelledBlocksEnabled] = React.useState(false);
  // REG-633: nome del veicolo nei blocchi guida (spento finché i settings non
  // arrivano, come gli altri setting di resa).
  const [agendaShowVehicle, setAgendaShowVehicle] = React.useState(false);
  const showVehicleOnBlocks = agendaShowVehicle && vehiclesEnabled;
  // REG-624: la nota sul blocco annullato è dell'ufficio (titolare e segreteria).
  const [officeNotes, setOfficeNotes] = React.useState(false);
  const [dayNotes, setDayNotes] = React.useState<AgendaDayNote[]>([]);
  React.useEffect(() => {
    let active = true;
    getAutoscuolaSettings().then((res) => {
      if (active && res.success && res.data) {
        setCancelledBlocksEnabled(res.data.cancelledLessonBlocks);
        setAgendaShowVehicle(res.data.agendaShowVehicle);
        setAgendaColorCriterion(res.data.agendaColorCriterion);
        setAgendaColorOverrides(res.data.agendaColorOverrides);
        setAgendaColorExceptions(res.data.agendaColorExceptions);
        setAutomaticMarkerColor(
          res.data.automaticLessonMarker ? res.data.automaticLessonMarkerColor : false,
        );
        setAgendaInstructorOrder(res.data.agendaInstructorOrder);
      }
    });
    return () => {
      active = false;
    };
  }, []);
  // Flag allievo per il match delle eccezioni colore (directory bootstrap,
  // stesso spazio user-id degli appuntamenti come studentLicenseById).
  const studentColorFlagsById = React.useMemo(() => {
    const map = new Map<string, { moto: boolean; examReady: boolean }>();
    for (const s of students) {
      map.set(s.id, {
        moto: isMotoLicenseCategory(s.licenseCategory),
        examReady: Boolean(s.examReady),
      });
    }
    return map;
  }, [students]);
  // Stile del blocco guida normale: prima le ECCEZIONI attive (in ordine di
  // registry, la prima che matcha vince), poi il criterio base + overrides.
  // Restituisce sempre uno stile inline (coi default replica i colori storici).
  // Le guide automatiche aggiungono il bordo, qualunque colore abbiano.
  const guideBlockColorStyle = React.useCallback(
    (item: AppointmentRow, licenseTag: string | null): React.CSSProperties => {
      const marker =
        automaticMarkerColor !== false && isAutomaticLesson(item)
          ? automaticMarkerStyle(automaticMarkerColor)
          : null;
      const flags = studentColorFlagsById.get(item.student.id);
      let base: React.CSSProperties | null = null;
      for (const exc of AGENDA_COLOR_EXCEPTIONS) {
        if (!exc.criteria.includes(agendaColorCriterion)) continue;
        if (!agendaColorExceptions[exc.key]) continue;
        const hit =
          exc.key === "moto"
            ? Boolean(flags?.moto)
            : exc.key === "exam_ready"
              ? Boolean(flags?.examReady)
              : false;
        if (hit) {
          base = agendaBlockStyle(exc.entry, agendaColorOverrides.eccezioni?.[exc.key]);
          break;
        }
      }
      if (!base && agendaColorCriterion === "patente") {
        const entry = licenseColorEntryForTag(licenseTag);
        base = agendaBlockStyle(entry, resolveColorOverride(entry, agendaColorOverrides.patente));
      }
      if (!base) {
        const start = toDate(item.startsAt);
        const end = getAppointmentEnd(item);
        const entry = durationColorEntry(Math.round(diffMinutes(end, start)));
        base = agendaBlockStyle(entry, agendaColorOverrides.durata?.[entry.key]);
      }
      return marker ? { ...base, ...marker } : base;
    },
    [
      agendaColorCriterion,
      agendaColorOverrides,
      agendaColorExceptions,
      automaticMarkerColor,
      studentColorFlagsById,
    ],
  );
  // Google-Calendar-style slot menu: click on an empty agenda slot → ghost
  // block on the grid + popover with the same options as "+ Nuovo", pre-filled
  // with the clicked day/time (and instructor when the column is instructor-
  // specific). colLeft/colRight/ghostTop are viewport coords of the clicked
  // column, used to anchor the popover beside the ghost.
  const [slotMenu, setSlotMenu] = React.useState<{
    day: Date;
    ymd: string;
    time: string;
    instructorId: string | null;
    // Identità della colonna cliccata: id istruttore (vista Istruttori) o
    // "veh:<id>"/"veh:__none__" (vista Veicoli del consorzio). Serve al ghost
    // per vivere SOLO nella colonna giusta in entrambe le modalità.
    colKey: string | null;
    colLeft: number;
    colRight: number;
    ghostTop: number;
  } | null>(null);
  const [groupLessonPrefill, setGroupLessonPrefill] = React.useState<{ date: string; time: string; instructorId: string | null } | null>(null);
  // Popover di creazione (redesign 2026-07): ancora viewport della card,
  // draft della guida di gruppo (lifted dal dialog figlio per il ghost) e
  // patch slot→gruppo quando si clicca la griglia col popover gruppo aperto.
  const [popoverAnchor, setPopoverAnchor] = React.useState<{ x: number; y: number } | null>(null);
  const plusBtnRef = React.useRef<HTMLButtonElement>(null);
  const [groupDraft, setGroupDraft] = React.useState<{ date: string; time: string; durationMin: number; instructorId: string | null; kind: "standard" | "moto"; capacity: number } | null>(null);
  const [groupSlotPatch, setGroupSlotPatch] = React.useState<{ date: string; time: string; instructorId: string | null; nonce: number } | null>(null);
  const [editDraft, setEditDraft] = React.useState<{ date: string; time: string; durationMin: number; instructorId: string | null } | null>(null);
  const [editSlotPatch, setEditSlotPatch] = React.useState<{ date: string; time: string; instructorId: string | null; nonce: number } | null>(null);
  const anchorFromPlus = React.useCallback(() => {
    const rect = plusBtnRef.current?.getBoundingClientRect();
    setPopoverAnchor(rect ? { x: rect.right, y: rect.bottom + 10 } : null);
  }, []);
  // Richiesta guida del CONSORZIO (deep-link ?guideRequestId=… dalla campanella):
  // card flottante + ghost tratteggiato ambra sullo slot richiesto. Il click su
  // un altro slot della griglia SPOSTA il draft (stessa UX degli altri flussi);
  // Accetta crea la guida con l'istruttore scelto. Vedi docs/features/consorzio.md.
  const [guideRequest, setGuideRequest] = React.useState<ConsorzioGuideRequestDetail | null>(null);
  const [guideDraft, setGuideDraft] = React.useState<{
    ymd: string;
    time: string;
    instructorId: string;
    // Durata/veicolo correnti del draft: partono dalla richiesta (o dalla
    // proposta già inviata) e cambiano dal dialog "Proponi un altro orario".
    durationMinutes: number;
    vehicleId: string | null;
  } | null>(null);
  const [guideResponding, setGuideResponding] = React.useState(false);
  // Dialog "Proponi un altro orario" (azione Sposta, prototipo).
  const [proposeSlotOpen, setProposeSlotOpen] = React.useState(false);
  const [proposeSubmitting, setProposeSubmitting] = React.useState(false);
  // Snapshot del draft all'apertura del dialog: i campi editano il draft LIVE
  // (il ghost si aggiorna mentre scegli), ma se si chiude SENZA "Proponi
  // orario" si torna allo stato di prima — altrimenti si potrebbe accettare
  // uno slot che l'autoscuola non ha mai chiesto (bug QA Tiziano 07/09).
  const proposeDraftSnapshotRef = React.useRef<{
    ymd: string;
    time: string;
    instructorId: string;
    durationMinutes: number;
    vehicleId: string | null;
  } | null>(null);
  const openProposeSlot = React.useCallback(() => {
    proposeDraftSnapshotRef.current = guideDraft ? { ...guideDraft } : null;
    setProposeSlotOpen(true);
  }, [guideDraft]);
  const cancelProposeSlot = React.useCallback(() => {
    const snapshot = proposeDraftSnapshotRef.current;
    if (snapshot) {
      setGuideDraft((prev) => (prev ? { ...snapshot } : prev));
    }
    proposeDraftSnapshotRef.current = null;
    setProposeSlotOpen(false);
  }, []);
  const guideRequestLoadedRef = React.useRef<string | null>(null);
  const searchParams = useSearchParams();
  const guideRequestParam = searchParams?.get("guideRequestId") ?? null;

  React.useEffect(() => {
    if (!guideRequestParam || guideRequestLoadedRef.current === guideRequestParam) return;
    guideRequestLoadedRef.current = guideRequestParam;
    void getConsorzioGuideRequest(guideRequestParam).then((res) => {
      if (!res.success) {
        toast.error({ description: res.message });
        return;
      }
      if (res.data.status !== "pending") {
        toast.info({ description: "Questa richiesta è già stata gestita." });
        return;
      }
      // Il draft riparte dalla proposta già inviata, se c'è (dialog Sposta).
      const starts = new Date(res.data.proposedStartsAt ?? res.data.requestedStartsAt);
      setGuideRequest(res.data);
      setGuideDraft({
        ymd: formatYmd(starts),
        time: `${pad(starts.getHours())}:${pad(starts.getMinutes())}`,
        instructorId: "",
        durationMinutes: res.data.proposedDurationMinutes ?? res.data.durationMinutes,
        vehicleId: res.data.proposedStartsAt
          ? res.data.proposedVehicleId
          : res.data.vehicleId,
      });
      // Naviga alla settimana/giorno della richiesta e scrolla all'orario
      // (stesso follow della creazione guida).
      const day = normalizeDay(starts);
      if (viewMode === "week") {
        setWeekStart(weekAnchor(day, viewPrefs.weekMode));
      } else {
        setDayFocus(day);
      }
      setPopoverAnchor({
        x: Math.max(360, window.innerWidth / 2),
        y: Math.max(80, Math.min(160, window.innerHeight - 460)),
      });
      const startMin = starts.getHours() * 60 + starts.getMinutes() - DAY_START_HOUR * 60;
      calendarScrollRef.current?.scrollTo({
        top: Math.max(0, startMin * PIXELS_PER_MINUTE - 140),
        behavior: "smooth",
      });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guideRequestParam]);

  // Deep link `?date=YYYY-MM-DD` (es. «Apri in agenda» dal dettaglio Road,
  // REG-638): l'agenda si apre su quel giorno, in vista settimana o giorno.
  const dateParam = searchParams?.get("date") ?? null;
  const dateParamLoadedRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (!dateParam || dateParamLoadedRef.current === dateParam) return;
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateParam);
    if (!m) return;
    dateParamLoadedRef.current = dateParam;
    const day = normalizeDay(new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
    setWeekStart(weekAnchor(day, viewPrefs.weekMode));
    setDayFocus(day);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dateParam]);

  // Gli istruttori arrivano col bootstrap: appena disponibili, il draft senza
  // istruttore prende il primo (il ghost vive nella sua colonna).
  React.useEffect(() => {
    if (guideRequest && instructors.length > 0) {
      setGuideDraft((prev) =>
        prev && !prev.instructorId ? { ...prev, instructorId: instructors[0].id } : prev,
      );
    }
  }, [guideRequest, instructors]);

  const closeGuideRequest = React.useCallback(() => {
    setGuideRequest(null);
    setGuideDraft(null);
    setProposeSlotOpen(false);
    proposeDraftSnapshotRef.current = null;
    guideRequestLoadedRef.current = null;
    const url = new URL(window.location.href);
    url.searchParams.delete("guideRequestId");
    window.history.replaceState(null, "", url.toString());
  }, []);
  const [blockCreating, setBlockCreating] = React.useState(false);
  // Lo stesso dialog "blocco istruttore" serve due eventi: "generic" = Evento
  // bloccante (titolo libero) e "theory" = Lezione teorica (reason forzato
  // "theory_lesson", niente titolo, avviso "bloccante"). Vedi createInstructorBlock.
  const [blockKind, setBlockKind] = React.useState<"generic" | "theory">("generic");
  const [blockDeleting, setBlockDeleting] = React.useState<string | null>(null);

  // Apre il dialog blocco in modalità MODIFICA, pre-riempiendo dal blocco.
  const openBlockEdit = React.useCallback(
    (b: { id: string; instructorId: string; startsAt: string; endsAt: string; reason: string | null; description: string | null }) => {
      const start = toDate(b.startsAt);
      const end = toDate(b.endsAt);
      const durMin = Math.max(15, Math.round((end.getTime() - start.getTime()) / 60000));
      setBlockKind(b.reason === "theory_lesson" ? "theory" : "generic");
      setBlockForm({
        instructorId: b.instructorId,
        date: formatYmd(start),
        startTime: `${pad(start.getHours())}:${pad(start.getMinutes())}`,
        duration: String(durMin),
        reason: b.reason === "theory_lesson" ? "" : (b.reason ?? ""),
        description: b.description ?? "",
        recurring: false,
        recurringWeeks: 12,
      });
      setBlockEditId(b.id);
      setBlockDialogOpen(true);
    },
    [],
  );
  const [holidayModalOpen, setHolidayModalOpen] = React.useState(false);
  const [holidayModalInitialDate, setHolidayModalInitialDate] = React.useState<Date | null>(null);
  const [removeHolidayDialogOpen, setRemoveHolidayDialogOpen] = React.useState(false);
  const [removeHolidayDate, setRemoveHolidayDate] = React.useState<Date | null>(null);
  const [nowTick, setNowTick] = React.useState(() => Date.now());
  const todayNormalized = React.useMemo(() => normalizeDay(new Date(nowTick)), [nowTick]);

  // Separate exam appointments and group them; keep non-exam appointments as-is
  const { regularAppointments, examGroups } = React.useMemo(() => {
    const regular: AppointmentRow[] = [];
    const examMap = new Map<string, AppointmentRow[]>();
    // Collapse group-lesson participant rows into ONE card per groupLessonId
    // (mirrors the mobile agenda). Empty lessons arrive as a single synthetic
    // `gl-empty:` row (0 participants).
    const glMap = new Map<string, AppointmentRow[]>();
    for (const a of appointments) {
      if (a.type === "esame" && a.status !== "cancelled") {
        // Group by time AND instructor: an exam session is one accompanying
        // instructor + N students. Two exams at the same time with DIFFERENT
        // instructors must stay separate (own card on each instructor column) —
        // keying by time only merged them onto the first instructor (Macchiavello
        // bug, 2026-07-15). Exams without an instructor group under "none".
        const key = `${new Date(a.startsAt).toISOString()}|${a.endsAt ? new Date(a.endsAt).toISOString() : ""}|${a.instructor?.id ?? "none"}`;
        const list = examMap.get(key) ?? [];
        list.push(a);
        examMap.set(key, list);
      } else if (a.type === "group_lesson" && a.status !== "cancelled" && a.groupLessonId) {
        const list = glMap.get(a.groupLessonId) ?? [];
        list.push(a);
        glMap.set(a.groupLessonId, list);
      } else {
        regular.push(a);
      }
    }
    for (const [, appts] of glMap) {
      const rep = appts[0];
      const filled = appts.filter((x) => !String(x.id).startsWith("gl-empty:")).length;
      regular.push({
        ...rep,
        student: { ...rep.student, firstName: `Guida di gruppo · ${filled}/${rep.groupLessonCapacity ?? 3}`, lastName: "" },
      });
    }
    const groups: ExamGroup[] = [];
    for (const [key, appts] of examMap) {
      const first = appts[0];
      // Unione su TUTTE le righe, non solo la prima: un esame vecchio può avere
      // il collegamento solo su una parte dei posti, e basta una riga per dire
      // che il collega è coinvolto.
      const coById = new Map<string, { id: string; name: string }>();
      for (const a of appts) {
        for (const co of a.coInstructors ?? []) coById.set(co.id, co);
      }
      groups.push({
        key,
        startsAt: typeof first.startsAt === "string" ? first.startsAt : (first.startsAt as Date).toISOString(),
        endsAt: first.endsAt ? (typeof first.endsAt === "string" ? first.endsAt : (first.endsAt as Date).toISOString()) : null,
        instructorId: first.instructor?.id ?? null,
        instructor: first.instructor ?? null,
        coInstructors: Array.from(coById.values()),
        appointments: appts,
        notes: first.notes ?? null,
        examiners: first.examiners ?? [],
      });
    }
    return { regularAppointments: regular, examGroups: groups };
  }, [appointments]);

  const bootstrapRequestRef = React.useRef(0);
  // Copia stabile degli appuntamenti: serve a rimettere a posto una card
  // tolta in ottimistico se il server dice di no.
  // Card sotto il mouse: la X di "togli dall'agenda" vive FUORI dal bottone
  // della card (glielo sovrappone), quindi `group-hover` non la raggiunge.
  const [hoveredCardId, setHoveredCardId] = React.useState<string | null>(null);
  const appointmentsRef = React.useRef<AppointmentRow[]>([]);
  React.useEffect(() => {
    appointmentsRef.current = appointments;
  }, [appointments]);
  const calendarScrollRef = React.useRef<HTMLDivElement>(null);
  const hasAutoScrolled = React.useRef(false);

  const holidaySet = React.useMemo(() => {
    const set = new Map<string, string | null>();
    for (const h of holidays) {
      const d = new Date(h.date);
      set.set(formatYmd(d), h.label);
    }
    return set;
  }, [holidays]);

  // REG-632: nota del giorno per data (YYYY-MM-DD).
  const dayNoteMap = React.useMemo(
    () => new Map(dayNotes.map((n) => [n.date, n.text])),
    [dayNotes],
  );
  const [dayNoteDialogDate, setDayNoteDialogDate] = React.useState<Date | null>(null);
  const [dayNoteDialogOpen, setDayNoteDialogOpen] = React.useState(false);
  const openDayNote = React.useCallback((day: Date | null) => {
    setDayNoteDialogDate(day ? normalizeDay(day) : null);
    setDayNoteDialogOpen(true);
  }, []);
  /** Menu del tasto destro sull'intestazione della data. */
  const [dayHeaderMenu, setDayHeaderMenu] = React.useState<{ x: number; y: number; day: Date } | null>(null);
  React.useEffect(() => {
    if (!dayHeaderMenu) return;
    const close = () => setDayHeaderMenu(null);
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    window.addEventListener("keydown", onKey);
    window.addEventListener("scroll", close, true);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", close, true);
    };
  }, [dayHeaderMenu]);

  const weekEnd = React.useMemo(() => addDays(weekStart, 7), [weekStart]);
  const rangeStart = React.useMemo(
    () => (viewMode === "week" ? weekStart : dayFocus),
    [dayFocus, viewMode, weekStart],
  );
  const rangeEnd = React.useMemo(
    () => (viewMode === "week" ? weekEnd : addDays(dayFocus, 1)),
    [dayFocus, viewMode, weekEnd],
  );

  /*
   * REG-621 — l'agenda segue le bozze e le guide appena create, ma senza
   * strapparti dal punto in cui sei.
   *
   * Prima ogni "follow" navigava e scrollava comunque: in "7 giorni da oggi"
   * ri-ancorava la finestra sul giorno anche quando era già visibile, e lo
   * scroll si muoveva anche col blocco già sotto gli occhi. E i "+" partivano
   * da `dayFocus`, che in vista settimana non segue la navigazione e resta su
   * oggi: aprire un evento dal "+" su una settimana futura riportava a oggi.
   */
  const isDayVisible = (day: Date) =>
    day.getTime() >= rangeStart.getTime() && day.getTime() < rangeEnd.getTime();

  /** Porta in vista il giorno, solo se non lo è già. */
  const revealDay = (day: Date) => {
    const normalized = normalizeDay(day);
    if (isDayVisible(normalized)) return;
    if (viewMode === "week") setWeekStart(weekAnchor(normalized, viewPrefs.weekMode));
    else setDayFocus(normalized);
  };

  /** Scrolla fino all'orario, solo se il blocco non è già tutto in vista. */
  const revealTime = (startMin: number, durMin: number) => {
    const scroller = calendarScrollRef.current;
    if (!scroller) return;
    const top = startMin * PIXELS_PER_MINUTE;
    const bottom = (startMin + durMin) * PIXELS_PER_MINUTE;
    const viewTop = scroller.scrollTop + 8;
    const viewBottom = scroller.scrollTop + scroller.clientHeight - 8;
    if (top >= viewTop && bottom <= viewBottom) return;
    scroller.scrollTo({ top: Math.max(0, top - 140), behavior: "smooth" });
  };

  /**
   * Il giorno da cui parte un evento creato dal "+": quello che si sta
   * guardando. In settimana è oggi se la settimana visibile lo contiene,
   * altrimenti il suo primo giorno.
   */
  const newEventDay = () => {
    if (viewMode === "day") return dayFocus;
    const today = normalizeDay(new Date());
    return isDayVisible(today) ? today : weekStart;
  };

  const buildAgendaBootstrapUrl = React.useCallback(
    (from: Date, to: Date) => {
      const params = new URLSearchParams({
        from: from.toISOString(),
        to: to.toISOString(),
        limit: "500",
        // REG-624: le note dei blocchi annullati (la rotta le dà solo all'ufficio).
        officeNotes: "1",
      });

      return `/api/autoscuole/agenda/bootstrap?${params.toString()}`;
    },
    [],
  );

  const load = React.useCallback(async (options?: {
    silent?: boolean;
    prefetch?: boolean;
    from?: Date;
    to?: Date;
  }) => {
    const silent = options?.silent ?? false;
    const prefetch = options?.prefetch ?? false;
    const from = options?.from ?? rangeStart;
    const to = options?.to ?? rangeEnd;
    if (!prefetch) {
      if (silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
    }
    const requestId = prefetch
      ? bootstrapRequestRef.current
      : ++bootstrapRequestRef.current;

    try {
      let data: AgendaBootstrapPayload;
      if (source) {
        data = await source.fetchBootstrap(from, to);
      } else {
        const response = await fetch(buildAgendaBootstrapUrl(from, to), {
          cache: "no-store",
        });
        const parsed = (await response.json().catch(() => null)) as
          | { success?: boolean; data?: AgendaBootstrapPayload; message?: string }
          | null;
        if (!response.ok || !parsed?.success || !parsed.data) {
          throw new Error(parsed?.message ?? "Impossibile caricare l'agenda.");
        }
        data = parsed.data;
      }
      const payload = { data };

      if (!prefetch && requestId === bootstrapRequestRef.current) {
        // Empty group lessons (0 participants) arrive as synthetic `gl-empty:`
        // rows from the bootstrap action itself (shared with mobile); the
        // `regularAppointments` memo collapses them into one card per lesson.
        setAppointments(payload.data.appointments ?? []);
        setOfficeNotes(payload.data.meta?.officeNotes === true);
        setDayNotes(payload.data.dayNotes ?? []);
        setStudents(payload.data.students ?? []);
        setInstructors(payload.data.instructors ?? []);
        setVehicles(payload.data.vehicles ?? []);
        setLastVehicleByInstructor(
          Object.fromEntries(
            (payload.data.lastVehicleByInstructor ?? []).map(
              (row: { instructorId: string; vehicleId: string }) => [row.instructorId, row.vehicleId],
            ),
          ),
        );
        setVehiclesEnabled(payload.data.vehiclesEnabled !== false);
        setFollowCarRules(
          (payload.data.followCarRules as Record<string, { enabled: boolean }>) ?? {},
        );
        setGroupLessonsEnabled(payload.data.groupLessonsEnabled === true);
        setHolidays(payload.data.holidays ?? []);
        setInstructorBlocks((payload.data.instructorBlocks ?? []).map((b: Record<string, unknown>) => ({
          id: b.id as string,
          instructorId: b.instructorId as string,
          startsAt: typeof b.startsAt === "string" ? b.startsAt : (b.startsAt as Date).toISOString(),
          endsAt: typeof b.endsAt === "string" ? b.endsAt : (b.endsAt as Date).toISOString(),
          reason: (b.reason as string | null) ?? null,
          description: (b.description as string | null) ?? null,
          recurrenceGroupId: (b.recurrenceGroupId as string | null) ?? null,
        })));
      }
    } catch (error) {
      if (!prefetch) {
        toast.error({
          description:
            error instanceof Error ? error.message : "Impossibile caricare l'agenda.",
        });
      }
    } finally {
      if (!prefetch) {
        if (silent) {
          setRefreshing(false);
        } else {
          setLoading(false);
        }
      }
    }
  }, [buildAgendaBootstrapUrl, rangeEnd, rangeStart, source, toast]);

  const loadOutOfAvailability = React.useCallback(async () => {
    try {
      const res = await fetch("/api/autoscuole/appointments/out-of-availability", { cache: "no-store" });
      const payload = await res.json().catch(() => null);
      if (payload?.success && Array.isArray(payload.data)) {
        setOutOfAvailAppointments(payload.data);
      }
    } catch {
      // silent — non-blocking
    }
  }, []);

  const hasLoadedOnce = React.useRef(false);
  React.useEffect(() => {
    // First load: full skeleton. Subsequent (week navigation): silent with grid-only indicator.
    const silent = hasLoadedOnce.current;
    load({ silent, from: rangeStart, to: rangeEnd }).then(() => {
      hasLoadedOnce.current = true;
      // "Fuori disponibilità" è una lettura della company corrente: con una
      // sorgente esterna non c'entra (e sarebbe una action chiusa).
      if (!source) loadOutOfAvailability();
    });
  }, [load, loadOutOfAvailability, rangeEnd, rangeStart, source]);

  React.useEffect(() => {
    const prefetchFrom = viewMode === "week" ? rangeEnd : addDays(rangeStart, 1);
    const prefetchTo = viewMode === "week" ? addDays(rangeEnd, 7) : addDays(rangeEnd, 1);
    const handle = setTimeout(() => {
      load({ silent: true, prefetch: true, from: prefetchFrom, to: prefetchTo }).catch(
        () => undefined,
      );
    }, 250);
    return () => clearTimeout(handle);
  }, [load, rangeEnd, rangeStart, viewMode]);

  React.useEffect(() => {
    const interval = setInterval(() => {
      setNowTick(Date.now());
    }, 30_000);
    return () => clearInterval(interval);
  }, []);

  // Load company locations once (sede + custom) for the create-appointment Luogo selector
  React.useEffect(() => {
    if (source) return;
    let cancelled = false;
    (async () => {
      const res = await getAutoscuolaLocations();
      if (cancelled || !res.success || !res.data) return;
      setAgendaLocations(
        res.data.map((l) => ({
          id: l.id,
          name: l.name,
          address: l.address,
          isDefault: l.isDefault,
          isPrecise: l.isPrecise,
          licenseCategories: l.licenseCategories ?? [],
          licenseTransmissions: l.licenseTransmissions ?? {},
        })),
      );
    })();
    return () => {
      cancelled = true;
    };
  }, [source]);

  // Ogni apertura del form riparte da un luogo "non toccato a mano".
  React.useEffect(() => {
    if (createOpen) createLocationTouchedRef.current = false;
  }, [createOpen]);

  /**
   * Porta in vista "adesso": l'ora attuale e, in vista settimana, la colonna
   * di oggi. Con molti istruttori la griglia è più larga dello schermo e,
   * aprendo di giovedì, oggi restava fuori a destra (si partiva da lunedì).
   */
  const scrollToNow = React.useCallback(
    (behavior: ScrollBehavior) => {
      const scroller = calendarScrollRef.current;
      if (!scroller) return;
      const now = new Date();
      const currentMinutes = now.getHours() * 60 + now.getMinutes() - DAY_START_HOUR * 60;
      const top = Math.max(0, currentMinutes * PIXELS_PER_MINUTE - scroller.clientHeight / 3);
      let left = scroller.scrollLeft;
      const headerWrap = scroller.parentElement?.querySelector<HTMLElement>("[data-agenda-header-wrap]");
      const todayHeader = headerWrap?.querySelector<HTMLElement>(`[data-agenda-day-header="${formatYmd(now)}"]`);
      if (headerWrap && todayHeader) {
        const offset =
          todayHeader.getBoundingClientRect().left -
          headerWrap.getBoundingClientRect().left +
          headerWrap.scrollLeft;
        // 56px = gutter degli orari, sticky a sinistra.
        left = Math.max(0, offset - 56);
      }
      scroller.scrollTo({ top, left, behavior });
    },
    [PIXELS_PER_MINUTE, DAY_START_HOUR],
  );

  // Al primo caricamento: ora attuale e colonna di oggi.
  React.useEffect(() => {
    if (!loading && calendarScrollRef.current && !hasAutoScrolled.current) {
      hasAutoScrolled.current = true;
      scrollToNow("auto");
    }
  }, [loading, scrollToNow]);

  // «Oggi»: si cambia periodo, poi si scorre quando la griglia nuova è a schermo.
  const pendingNowScrollRef = React.useRef(false);
  const goToToday = () => {
    const today = normalizeDay(new Date());
    pendingNowScrollRef.current = true;
    setWeekStart(weekAnchor(today, viewPrefs.weekMode));
    setDayFocus(today);
  };
  // «Oggi»: sempre al suo posto (il layout non salta); con oggi già a schermo
  // resta attenuato e non cliccabile.
  const renderTodayButton = (className: string) => (
    <button
      type="button"
      data-testid="agenda-today"
      disabled={todayVisible}
      aria-label="Vai a oggi"
      className={cn(
        "shrink-0 items-center justify-center rounded-full bg-[#f2f2f2] px-4 text-[13px] font-medium text-foreground transition-[background-color,opacity] duration-200 ease-out enabled:cursor-pointer enabled:hover:bg-[#e8e8e8] disabled:cursor-default disabled:opacity-40",
        className,
      )}
      onClick={goToToday}
    >
      Oggi
    </button>
  );
  React.useEffect(() => {
    if (!pendingNowScrollRef.current || loading) return;
    const id = requestAnimationFrame(() => {
      pendingNowScrollRef.current = false;
      scrollToNow("smooth");
    });
    return () => cancelAnimationFrame(id);
  }, [weekStart, dayFocus, viewMode, loading, scrollToNow]);

  // Close the slot menu with Escape.
  React.useEffect(() => {
    if (!slotMenu) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setSlotMenu(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [slotMenu]);

  // Click on an empty agenda slot → open the slot menu at the pointer, with the
  // time snapped to the 30' slot that was clicked (Google Calendar behaviour).
  const openSlotMenu = React.useCallback((
    event: React.MouseEvent<HTMLDivElement>,
    day: Date,
    colId?: string | null,
  ) => {
    const target = event.target as HTMLElement;
    if (target.closest("[data-radix-popper-content-wrapper], [role='menu'], button, a")) return;
    const rect = event.currentTarget.getBoundingClientRect();
    // Vista Veicoli (consorzio): la colonna è un mezzo ("veh:<id>"), non un
    // istruttore — i form ricevono instructorId null e, dove ha senso (ghost
    // richiesta guida), il veicolo della colonna cliccata.
    const isVehicleCol = colId?.startsWith("veh:") ?? false;
    const instructorId = isVehicleCol ? null : colId ?? null;
    const colVehicleId = isVehicleCol
      ? (colId!.slice(4) === "__none__" ? null : colId!.slice(4))
      : undefined;
    // rect.top is viewport-relative, so it already accounts for the container scroll.
    const offsetY = event.clientY - rect.top;
    const minutes = Math.max(0, Math.min(totalMinutes - SLOT_MINUTES, offsetY / PIXELS_PER_MINUTE));
    const startMin = Math.floor(minutes / SLOT_MINUTES) * SLOT_MINUTES;
    const snapped = startMin + DAY_START_HOUR * 60;
    const normalized = normalizeDay(day);
    const ymd = formatYmd(normalized);
    const time = `${pad(Math.floor(snapped / 60))}:${pad(snapped % 60)}`;
    // Con un flusso di creazione aperto, il click sulla griglia RIPOSIZIONA il
    // draft (stile Google Calendar) invece di aprire il menu slot.
    if (createOpen) {
      // Cliccare una colonna Veicolo è una scelta esplicita del mezzo: vale
      // come scelta a mano, il prefill (REG-586) non deve sovrascriverla.
      if (colVehicleId) createVehicleTouchedRef.current = true;
      setForm((prev) => ({
        ...prev,
        day: ymd,
        time,
        instructorId: instructorId ?? prev.instructorId,
        ...(colVehicleId !== undefined && colVehicleId !== null ? { vehicleId: colVehicleId } : {}),
      }));
      return;
    }
    if (examDialogOpen) {
      setExamForm((prev) => ({ ...prev, date: ymd, time, timeSet: true, instructorId: instructorId ?? prev.instructorId }));
      return;
    }
    if (blockDialogOpen) {
      setBlockForm((prev) => ({ ...prev, date: ymd, startTime: time, instructorId: instructorId ?? prev.instructorId }));
      return;
    }
    if (createGroupLessonOpen) {
      setGroupSlotPatch({ date: ymd, time, instructorId, nonce: Date.now() });
      return;
    }
    if (editAppointmentTarget) {
      setEditSlotPatch({ date: ymd, time, instructorId, nonce: Date.now() });
      return;
    }
    // Con una Richiesta guida aperta, il click sulla griglia SPOSTA il ghost
    // della richiesta (giorno/orario/colonna) — azione "Sposta". In vista
    // Veicoli la colonna cliccata cambia anche il mezzo del draft.
    if (guideRequest) {
      setGuideDraft((prev) =>
        prev
          ? {
              ...prev,
              ymd,
              time,
              instructorId: instructorId ?? prev.instructorId,
              ...(colVehicleId !== undefined ? { vehicleId: colVehicleId } : {}),
            }
          : prev,
      );
      return;
    }
    setSlotMenu({
      day: normalized,
      ymd,
      time,
      instructorId,
      colKey: colId ?? null,
      colLeft: rect.left,
      colRight: rect.right,
      ghostTop: rect.top + startMin * PIXELS_PER_MINUTE,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [createOpen, examDialogOpen, blockDialogOpen, createGroupLessonOpen, editAppointmentTarget, guideRequest]);

  // Ghost block rendered inside the clicked column while the slot menu is open
  // (neutral look: white + dashed gray border, approved via desktop preview).
  const renderSlotGhost = (day: Date, colId: string | null) => {
    const active =
      slotMenu !== null &&
      slotMenu.ymd === formatYmd(day) &&
      slotMenu.colKey === colId;
    const GHOST_MINUTES = 60;
    return (
      <AnimatePresence>
        {active && slotMenu && (() => {
          const [h, m] = slotMenu.time.split(":").map(Number);
          const startMin = h * 60 + m - DAY_START_HOUR * 60;
          const durMin = Math.min(GHOST_MINUTES, totalMinutes - startMin);
          const endTotal = h * 60 + m + durMin;
          const end = `${pad(Math.floor(endTotal / 60) % 24)}:${pad(endTotal % 60)}`;
          return (
            <motion.div
              key="slot-ghost"
              initial={{ opacity: 0, scale: 0.92 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.16, ease: "easeOut" }}
              className="pointer-events-none absolute left-1 right-1 z-30 overflow-hidden rounded-lg border-[1.5px] border-dashed border-gray-400 bg-white/85 px-2 py-1.5 shadow-[0_6px_22px_rgba(16,24,40,0.14)]"
              style={{ top: startMin * PIXELS_PER_MINUTE, height: Math.max(30, durMin * PIXELS_PER_MINUTE - 2) }}
            >
              <div className="text-[11px] font-semibold tabular-nums text-foreground">{slotMenu.time} – {end}</div>
              <div className="mt-0.5 flex items-center gap-1.5 text-[10.5px] text-muted-foreground">
                <span className="size-1.5 shrink-0 rounded-full bg-gray-400" />
                Nuovo evento
              </div>
            </motion.div>
          );
        })()}
      </AnimatePresence>
    );
  };

  // Ghost della Richiesta guida del consorzio: blocco tratteggiato AMBRA
  // (stato "IN ATTESA" del prototipo) nella colonna dell'istruttore scelto.
  // Si sposta cliccando un altro slot della griglia (vedi openSlotMenu).
  /**
   * "Togli dall'agenda" sulla card: sparisce subito e torna al suo posto se il
   * server rifiuta. Nessun toast rosso — è un gesto reversibile, non un errore
   * da sventolare.
   */
  const dismissAppointment = React.useCallback(
    async (appointmentId: string) => {
      const dismiss = source?.dismissCard;
      if (!dismiss) return;
      const before = appointmentsRef.current;
      setAppointments((prev) => prev.filter((row) => row.id !== appointmentId));
      const ok = await dismiss.run(appointmentId).catch(() => false);
      if (!ok) setAppointments(before);
    },
    [source],
  );

  // ── REG-623: guide annullate non ancora sostituite ────────────────────────
  // Derivate da TUTTE le righe dell'agenda (anche quelle che `filtered`
  // scarta): un blocco esiste solo finché nessuna guida attiva dello stesso
  // istruttore copre il suo orario, quindi sparisce da solo al primo sostituto.
  const cancelledBlocks = React.useMemo(
    () => (cancelledBlocksEnabled ? findCancelledLessonBlocks(appointments) : []),
    [cancelledBlocksEnabled, appointments],
  );
  // La guida annullata per cui si sta assegnando il sostituto: finché il form
  // è aperto il suo blocco lascia il posto al ghost tratteggiato della nuova.
  const [substituteForId, setSubstituteForId] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!createOpen) setSubstituteForId(null);
  }, [createOpen]);

  const dismissCancelledBlock = React.useCallback(
    async (ids: string[]) => {
      const res = await dismissCancelledAppointmentsFromAgenda({ appointmentIds: ids });
      if (!res.success) {
        toast.error({ description: res.message ?? "Impossibile togliere il blocco." });
        return;
      }
      const dismissedAt = new Date().toISOString();
      setAppointments((prev) =>
        prev.map((row) => (ids.includes(row.id) ? { ...row, agendaDismissedAt: dismissedAt } : row)),
      );
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  /** REG-624: la nota va su tutte le guide del blocco (vedi updateCancelledLessonAgendaNote). */
  const saveCancelledBlockNote = React.useCallback(async (ids: string[], note: string) => {
    const res = await updateCancelledLessonAgendaNote({ appointmentIds: ids, note });
    if (!res.success || !res.data) {
      toast.error({ description: res.message ?? "Impossibile salvare la nota." });
      return false;
    }
    const agendaNote = res.data.agendaNote;
    setAppointments((prev) => prev.map((row) => (ids.includes(row.id) ? { ...row, agendaNote } : row)));
    return true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // «Assegna sostituto»: il form di creazione già compilato con orario,
  // durata, istruttore e veicolo della guida annullata. L'allievo resta da
  // scegliere; tutto il resto si può cambiare.
  const assignSubstitute = (item: AppointmentRow, anchor: { x: number; y: number }) => {
    const start = toDate(item.startsAt);
    const end = getAppointmentEnd(item);
    const vehicle = item.vehicle?.id ? vehicles.find((v) => v.id === item.vehicle?.id) ?? null : null;
    // Veicolo scelto "a mano": il prefill (REG-586) non lo sostituisce.
    createVehicleTouchedRef.current = !!vehicle;
    setForm((prev) => ({
      ...prev,
      studentId: "",
      type: item.type,
      types: item.types?.length ? item.types : [item.type],
      day: formatYmd(start),
      time: `${pad(start.getHours())}:${pad(start.getMinutes())}`,
      instructorId: item.instructor?.id ?? "",
      bookingMode: vehicle && isMotoLicenseCategory(vehicle.licenseCategory) ? "moto" : "auto",
      vehicleId: vehicle?.id ?? "",
      followVehicleId: "",
      extraMotoVehicleIds: [],
      motoLessonType: null,
      duration: String(Math.max(15, diffMinutes(end, start))),
      notes: "",
    }));
    setSubstituteForId(item.id);
    setPopoverAnchor(anchor);
    setCreateOpen(true);
  };

  const substituteSubtitle = (() => {
    const original = substituteForId ? appointments.find((a) => a.id === substituteForId) : null;
    if (!original) return "";
    return `Al posto della guida annullata di ${formatStudentName(original.student, studentNameOrder)}. Scegli l'allievo: il resto è già compilato e si può cambiare.`;
  })();

  const renderCancelledBlocks = (day: Date, colId: string | null, dense: boolean) => {
    if (!cancelledBlocks.length || !colId) return null;
    const dayStart = new Date(day);
    dayStart.setHours(DAY_START_HOUR, 0, 0, 0);
    const dayEnd = new Date(day);
    dayEnd.setHours(DAY_END_HOUR, 0, 0, 0);
    return cancelledBlocks
      .filter((block) => {
        const item = block.appointment as AppointmentRow;
        if (item.id === substituteForId) return false;
        const start = toDate(item.startsAt);
        if (!(start < dayEnd && getAppointmentEnd(item) > dayStart)) return false;
        return colId.startsWith("veh:")
          ? colId === `veh:${item.vehicle?.id ?? "__none__"}`
          : block.instructorId === colId;
      })
      .map((block) => {
        const item = block.appointment as AppointmentRow;
        const start = toDate(item.startsAt);
        const end = getAppointmentEnd(item);
        const clippedStart = start < dayStart ? dayStart : start;
        const clippedEnd = end > dayEnd ? dayEnd : end;
        const top = Math.max(0, diffMinutes(clippedStart, dayStart)) * PIXELS_PER_MINUTE;
        const height = Math.max(15, diffMinutes(clippedEnd, clippedStart)) * PIXELS_PER_MINUTE;
        return (
          <CancelledLessonBlock
            key={`cancelled-${item.id}`}
            item={item}
            studentName={formatStudentName(item.student, studentNameOrder)}
            studentNameShort={formatStudentNameShort(item.student, studentNameOrder)}
            typeLabel={formatEventType(item.type)}
            vehiclesEnabled={vehiclesEnabled}
            top={top}
            height={height}
            compact={height <= 40}
            dense={dense}
            note={
              item.agendaNote ||
              block.ids.map((id) => appointments.find((a) => a.id === id)?.agendaNote).find(Boolean) ||
              null
            }
            onSaveNote={officeNotes ? (note) => saveCancelledBlockNote(block.ids, note) : undefined}
            onDismiss={() => void dismissCancelledBlock(block.ids)}
            onAssignSubstitute={(anchor) => assignSubstitute(item, anchor)}
          />
        );
      });
  };

  const renderGuideRequestGhost = (day: Date, colId: string | null) => {
    if (!guideRequest || !guideDraft) return null;
    if (guideDraft.ymd !== formatYmd(day)) return null;
    if (colId?.startsWith("veh:")) {
      // Vista Veicoli: il ghost vive nella colonna del mezzo del draft
      // (indipendente dall'istruttore, che si sceglie comunque nella card).
      if (colId !== `veh:${guideDraft.vehicleId ?? "__none__"}`) return null;
    } else {
      if (!guideDraft.instructorId || guideDraft.instructorId !== colId) return null;
    }
    const [h, m] = guideDraft.time.split(":").map(Number);
    const startMin = h * 60 + m - DAY_START_HOUR * 60;
    const durMin = Math.min(guideDraft.durationMinutes, totalMinutes - startMin);
    const endTotal = h * 60 + m + durMin;
    const end = `${pad(Math.floor(endTotal / 60) % 24)}:${pad(endTotal % 60)}`;
    return (
      <div
        className="pointer-events-none absolute left-1 right-1 z-30 overflow-hidden rounded-lg border-[1.5px] border-dashed border-amber-500 bg-amber-50/90 px-2 py-1.5 shadow-[0_6px_22px_rgba(16,24,40,0.14)]"
        style={{
          top: startMin * PIXELS_PER_MINUTE,
          height: Math.max(30, durMin * PIXELS_PER_MINUTE - 2),
        }}
      >
        <div className="text-[9.5px] font-bold uppercase tracking-[0.08em] text-amber-600">
          In attesa
        </div>
        <div className="truncate text-[11px] font-semibold text-foreground">
          {guideRequest.studentName}
        </div>
        <div className="text-[10.5px] tabular-nums text-muted-foreground">
          {guideDraft.time}–{end}
        </div>
      </div>
    );
  };

  // Sposta il draft attivo su un nuovo slot (click su griglia o drag del ghost).
  // `colId` è l'identità della colonna: id istruttore o "veh:<id>" (vista Veicoli).
  const moveDraftTo = React.useCallback((ymd: string, time: string, colId: string | null, entryId?: string) => {
    const isVehicleCol = colId?.startsWith("veh:") ?? false;
    const instructorId = isVehicleCol ? null : colId;
    const colVehicleId = isVehicleCol
      ? (colId!.slice(4) === "__none__" ? null : colId!.slice(4))
      : undefined;
    if (createOpen) {
      // Cliccare una colonna Veicolo è una scelta esplicita del mezzo: vale
      // come scelta a mano, il prefill (REG-586) non deve sovrascriverla.
      if (colVehicleId) createVehicleTouchedRef.current = true;
      if (multiMode) {
        // REG-590: in multipla giorno e ora stanno sulle singole guide.
        // Trascinando un ghost arriva il suo `entryId`; cliccando una colonna
        // vuota no, e allora si muove l'ULTIMA guida — quella che si sta
        // posando. Istruttore e veicolo restano condivisi, come nel batch.
        setEntries((prev) => {
          if (!prev.length) return prev;
          const targetId = entryId ?? prev[prev.length - 1].id;
          return prev.map((e) => (e.id === targetId ? { ...e, day: ymd, time } : e));
        });
        setForm((prev) => ({
          ...prev,
          instructorId: instructorId ?? prev.instructorId,
          ...(colVehicleId !== undefined && colVehicleId !== null ? { vehicleId: colVehicleId } : {}),
        }));
      } else {
        setForm((prev) => ({
          ...prev,
          day: ymd,
          time,
          instructorId: instructorId ?? prev.instructorId,
          ...(colVehicleId !== undefined && colVehicleId !== null ? { vehicleId: colVehicleId } : {}),
        }));
      }
    } else if (examDialogOpen) {
      setExamForm((prev) => ({ ...prev, date: ymd, time, timeSet: true, instructorId: instructorId ?? prev.instructorId }));
    } else if (blockDialogOpen) {
      setBlockForm((prev) => ({ ...prev, date: ymd, startTime: time, instructorId: instructorId ?? prev.instructorId }));
    } else if (createGroupLessonOpen) {
      setGroupSlotPatch({ date: ymd, time, instructorId, nonce: Date.now() });
    } else if (editAppointmentTarget) {
      setEditSlotPatch({ date: ymd, time, instructorId, nonce: Date.now() });
    } else if (guideRequest) {
      setGuideDraft((prev) =>
        prev
          ? {
              ...prev,
              ymd,
              time,
              instructorId: instructorId ?? prev.instructorId,
              ...(colVehicleId !== undefined ? { vehicleId: colVehicleId } : {}),
            }
          : prev,
      );
    }
  }, [createOpen, multiMode, examDialogOpen, blockDialogOpen, createGroupLessonOpen, editAppointmentTarget, guideRequest]);

  // Drag del ghost: verticale = orario (scatti di 15'), orizzontale = giorno /
  // colonna istruttore (hit-test su [data-agenda-col-day]).
  const ghostDragRef = React.useRef(false);
  /**
   * REG-590 — `entryId` identifica la guida della prenotazione multipla a cui
   * appartiene il ghost trascinato. Fuori dalla multipla resta `undefined` e
   * il comportamento è quello di sempre (si muove il form).
   */
  const makeGhostPointerDown = React.useCallback((entryId?: string) => (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    const node = event.currentTarget;
    const grabOffsetY = event.clientY - node.getBoundingClientRect().top;
    ghostDragRef.current = true;
    node.style.pointerEvents = "none";
    document.body.style.cursor = "grabbing";
    let lastKey = "";
    const onMove = (ev: PointerEvent) => {
      const el = document.elementFromPoint(ev.clientX, ev.clientY);
      const col = el?.closest?.("[data-agenda-col-day]") as HTMLElement | null;
      if (!col) return;
      const ymd = col.dataset.agendaColDay as string;
      const instr = col.dataset.agendaColInstructor || null;
      const rect = col.getBoundingClientRect();
      const rawMinutes = (ev.clientY - grabOffsetY - rect.top) / PIXELS_PER_MINUTE;
      const snapped = Math.max(0, Math.min(totalMinutes - 15, Math.round(rawMinutes / 15) * 15)) + DAY_START_HOUR * 60;
      const time = `${pad(Math.floor(snapped / 60))}:${pad(snapped % 60)}`;
      const key = `${ymd}|${time}|${instr ?? ""}`;
      if (key === lastKey) return;
      lastKey = key;
      moveDraftTo(ymd, time, instr, entryId);
    };
    const onUp = () => {
      ghostDragRef.current = false;
      node.style.pointerEvents = "";
      document.body.style.cursor = "";
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }, [moveDraftTo, PIXELS_PER_MINUTE, DAY_START_HOUR, totalMinutes]);
  const onGhostPointerDown = React.useMemo(() => makeGhostPointerDown(), [makeGhostPointerDown]);

  // ── Draft ghost: anteprima live dell'evento in creazione ──
  // Derivato dal form del popover attivo; mostra in griglia il blocco che si
  // creerà, già del colore giusto (durata per le guide, viola esame, grigio
  // bloccante, verde/arancio gruppo).
  const draftGhost = React.useMemo<null | {
    ymd: string;
    startMin: number;
    durMin: number;
    instructorId: string | null;
    /** Mezzo del draft (solo creazione guida): posiziona il ghost nella vista Veicoli del consorzio. */
    vehicleId: string | null;
    title: string;
    cardClass: string;
    dotClass: string;
  }>(() => {
    const parseStart = (time: string) => {
      const [h, m] = time.split(":").map(Number);
      return h * 60 + m - DAY_START_HOUR * 60;
    };
    // REG-590: in prenotazione multipla il giorno/ora del form non vogliono
    // dire più niente — le guide stanno in `entries` e hanno i loro ghost
    // (`multiGhosts`). Qui ci si tira indietro per non lasciarne uno fantasma.
    if (createOpen && !multiMode && form.day && form.time) {
      const dur = parseInt(form.duration, 10) || 30;
      const student = students.find((s) => s.id === form.studentId);
      return {
        ymd: form.day,
        startMin: parseStart(form.time),
        durMin: dur,
        instructorId: form.instructorId || null,
        vehicleId: form.vehicleId || null,
        title: student ? formatStudentName(student, studentNameOrder) : "Nuova guida",
        ...ghostTint(dur),
      };
    }
    if (editAppointmentTarget && editDraft?.date && editDraft.time) {
      const dur = editDraft.durationMin || 30;
      const { cardClass, dotClass } = ghostTint(dur);
      const who = `${editAppointmentTarget.student?.firstName ?? ""} ${editAppointmentTarget.student?.lastName ?? ""}`.trim();
      return {
        ymd: editDraft.date,
        startMin: parseStart(editDraft.time),
        durMin: dur,
        instructorId: editDraft.instructorId,
        vehicleId: null,
        title: who || "Guida",
        cardClass,
        dotClass,
      };
    }
    if (examDialogOpen && examForm.date && examForm.timeSet && examForm.time) {
      return {
        ymd: examForm.date,
        startMin: parseStart(examForm.time),
        durMin: parseInt(examForm.duration, 10) || 60,
        instructorId: examForm.instructorId && examForm.instructorId !== "__none__" ? examForm.instructorId : null,
        vehicleId: null,
        title: examForm.studentIds.length > 1 ? `Esame · ${examForm.studentIds.length} allievi` : "Esame",
        cardClass: "bg-[#F5F0FF]/80 border-[#b39ddb]",
        dotClass: "bg-[#8b5cf6]",
      };
    }
    if (blockDialogOpen && blockForm.date && blockForm.startTime) {
      return {
        ymd: blockForm.date,
        startMin: parseStart(blockForm.startTime),
        durMin: parseInt(blockForm.duration, 10) || 60,
        instructorId: blockForm.instructorId || null,
        vehicleId: null,
        title: blockKind === "theory" ? "Lezione teorica" : (blockForm.reason.trim() || "Evento bloccante"),
        cardClass: blockKind === "theory"
          ? "bg-[#E6E9FF]/85 border-[#a5abf0]"
          : "bg-[#F3F4F8]/85 border-[#b8bcc8]",
        dotClass: blockKind === "theory" ? "bg-[#4f46e5]" : "bg-[#9ca3af]",
      };
    }
    if (createGroupLessonOpen && groupDraft?.date && groupDraft.time) {
      const moto = groupDraft.kind === "moto";
      return {
        ymd: groupDraft.date,
        startMin: parseStart(groupDraft.time),
        durMin: groupDraft.durationMin,
        instructorId: groupDraft.instructorId,
        vehicleId: null,
        title: `Guida di gruppo · ${groupDraft.capacity} posti`,
        cardClass: moto ? "bg-[#FFEDD5]/80 border-[#e8a75e]" : "bg-[#ECFDF5]/80 border-[#6fc9a3]",
        dotClass: moto ? "bg-[#f97316]" : "bg-[#10b981]",
      };
    }
    return null;
  }, [createOpen, multiMode, form.day, form.time, form.duration, form.studentId, form.instructorId, form.vehicleId, students, examDialogOpen, examForm, blockDialogOpen, blockForm, blockKind, createGroupLessonOpen, groupDraft, editAppointmentTarget, editDraft, DAY_START_HOUR, studentNameOrder]);

  /**
   * REG-590 — un blocco tratteggiato per OGNI guida della prenotazione
   * multipla: si vede la serie prima di confermare, e si può ancora
   * trascinare la singola guida in agenda (il drag porta il suo `id`).
   * Stessa forma di `draftGhost`, più l'id, così il renderer è uno solo.
   */
  const multiGhosts = React.useMemo(() => {
    if (!createOpen || !multiMode) return [];
    const student = students.find((s) => s.id === form.studentId);
    const title = student ? formatStudentName(student, studentNameOrder) : "Nuova guida";
    return entries
      .filter((e) => e.day && e.time)
      .map((e, idx) => {
        const dur = parseInt(e.duration, 10) || 30;
        const [h, m] = e.time.split(":").map(Number);
        return {
          id: e.id,
          ymd: e.day,
          startMin: h * 60 + m - DAY_START_HOUR * 60,
          durMin: dur,
          instructorId: form.instructorId || null,
          vehicleId: form.vehicleId || null,
          // Numerate: con più guide nello stesso giorno sapere QUALE si sta
          // spostando è l'unica cosa che le distingue.
          title: `${idx + 1}. ${title}`,
          ...ghostTint(dur),
          // REG-613: le date che la verifica ha bocciato si vedono in agenda,
          // cosi' si capisce DOVE sta il problema senza leggere l'elenco.
          ...(conflictStep?.entries[idx]?.conflict && conflictChoice[idx] === undefined
            ? { cardClass: "bg-[#FFF1F0]/85 border-[#C13515]", dotClass: "bg-[#C13515]" }
            : {}),
        };
      });
  }, [createOpen, multiMode, entries, form.studentId, form.instructorId, form.vehicleId, students, studentNameOrder, DAY_START_HOUR, conflictStep, conflictChoice]);

  // Annullamento pregresso dell'allievo su QUESTO orario. Se l'allievo aveva
  // annullato lui una guida che iniziava a questo istante, mostriamo un banner
  // ambra informativo nel form di prenotazione (non blocca: si può prenotare
  // lo stesso). La durata è ignorata: conta solo l'orario di inizio.
  const [studentSlotCancelled, setStudentSlotCancelled] = React.useState(false);
  React.useEffect(() => {
    if (!createOpen || !form.studentId || !form.day || !form.time) {
      setStudentSlotCancelled(false);
      return;
    }
    const start = buildLocalDateTime(form.day, form.time);
    if (Number.isNaN(start.getTime())) {
      setStudentSlotCancelled(false);
      return;
    }
    let cancelled = false;
    setStudentSlotCancelled(false);
    const params = new URLSearchParams({
      studentId: form.studentId,
      startsAt: start.toISOString(),
    });
    fetch(`/api/autoscuole/slot-cancellation-check?${params.toString()}`, {
      cache: "no-store",
    })
      .then((r) => r.json())
      .then((res) => {
        if (cancelled) return;
        setStudentSlotCancelled(Boolean(res?.success && res.data?.hadCancellation));
      })
      .catch(() => {
        if (!cancelled) setStudentSlotCancelled(false);
      });
    return () => {
      cancelled = true;
    };
  }, [createOpen, form.studentId, form.day, form.time]);

  // L'agenda segue il draft: se il giorno esce dal range visibile naviga da
  // sola, e scrolla verticalmente fino all'orario del ghost.
  React.useEffect(() => {
    // In multipla il riferimento è la PRIMA guida: seguire l'ultima toccata
    // farebbe saltare la vista a ogni ritocco di una guida lontana.
    const follow = draftGhost ?? multiGhosts[0] ?? null;
    if (!follow || ghostDragRef.current) return;
    revealDay(toDate(`${follow.ymd}T00:00:00`));
    revealTime(follow.startMin, follow.durMin);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftGhost?.ymd, draftGhost?.startMin, multiGhosts[0]?.ymd, multiGhosts[0]?.startMin]);

  /**
   * Un blocco tratteggiato in colonna. Condiviso fra il draft singolo e le
   * guide della prenotazione multipla (REG-590): stessa forma, stesso drag,
   * un solo markup da tenere allineato ai blocchi veri.
   */
  const renderGhostBlock = (
    g: {
      ymd: string;
      startMin: number;
      durMin: number;
      instructorId: string | null;
      vehicleId: string | null;
      title: string;
      cardClass: string;
      dotClass: string;
    },
    colId: string | null,
    key: string,
    onPointerDown: (event: React.PointerEvent<HTMLDivElement>) => void,
  ) => {
    let unassigned = false;
    if (colId?.startsWith("veh:")) {
      // Vista Veicoli (consorzio): il ghost segue il mezzo del draft; senza
      // mezzo scelto vive nella colonna "Senza mezzo".
      if (colId !== `veh:${g.vehicleId ?? "__none__"}`) return null;
      unassigned = g.vehicleId === null;
    } else {
      unassigned = colId !== null && g.instructorId === null;
      if (colId !== null && g.instructorId !== null && g.instructorId !== colId) return null;
    }
    const startMin = Math.max(0, g.startMin);
    const durMin = Math.min(g.durMin, totalMinutes - startMin);
    const endTotal = startMin + DAY_START_HOUR * 60 + durMin;
    const startLabel = `${pad(Math.floor((startMin + DAY_START_HOUR * 60) / 60))}:${pad((startMin + DAY_START_HOUR * 60) % 60)}`;
    const endLabel = `${pad(Math.floor(endTotal / 60) % 24)}:${pad(endTotal % 60)}`;
    const height = Math.max(26, durMin * PIXELS_PER_MINUTE - 2);
    const small = height < 40;
    return (
      <motion.div
        key={key}
        layout
        initial={{ opacity: 0, scale: 0.94 }}
        animate={{ opacity: unassigned ? 0.45 : 1, scale: 1 }}
        transition={{ duration: 0.18, ease: "easeOut" }}
        className={cn(
          "absolute left-1 right-1 z-30 cursor-grab touch-none select-none overflow-hidden rounded-lg border-[1.5px] border-dashed px-2 py-1 shadow-[0_6px_22px_rgba(16,24,40,0.16)] active:cursor-grabbing",
          g.cardClass,
        )}
        style={{ top: startMin * PIXELS_PER_MINUTE, height }}
        onPointerDown={onPointerDown}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center gap-1.5 text-[11px] font-semibold tabular-nums text-[#222222]">
          <span className={cn("size-1.5 shrink-0 rounded-full", g.dotClass)} />
          {startLabel} – {endLabel}
        </div>
        {!small && (
          <div className="mt-0.5 truncate text-[10.5px] font-medium text-[#555555]">{g.title}</div>
        )}
      </motion.div>
    );
  };

  // Ghost del draft nella colonna giusta. instructorId=null (vista classica)
  // → matcha solo il giorno; nelle viste istruttori matcha la colonna, e se
  // l'istruttore non è ancora scelto appare tratteggiato in tutte (opaco).
  const renderDraftGhost = (day: Date, colId: string | null) => {
    if (!draftGhost || draftGhost.ymd !== formatYmd(day)) return null;
    return renderGhostBlock(
      draftGhost,
      colId,
      `draft-ghost-${draftGhost.ymd}-${colId ?? "day"}`,
      onGhostPointerDown,
    );
  };

  /** REG-590 — i ghost delle guide della prenotazione multipla, uno per guida. */
  const renderMultiGhosts = (day: Date, colId: string | null) => {
    if (!multiGhosts.length) return null;
    const ymd = formatYmd(day);
    return multiGhosts
      .filter((g) => g.ymd === ymd)
      .map((g) =>
        renderGhostBlock(g, colId, `multi-ghost-${g.id}-${colId ?? "day"}`, makeGhostPointerDown(g.id)),
      );
  };

  // Fetch instructor availability for the visible range
  React.useEffect(() => {
    let cancelled = false;
    const from = viewMode === "week" ? weekStart : dayFocus;
    const to = viewMode === "week" ? addDays(weekStart, 7) : addDays(dayFocus, 1);
    getInstructorAvailabilityForAgenda({ from: formatYmd(from), to: formatYmd(to) }).then((res) => {
      if (cancelled) return;
      setInstructorAvailability(res.success && res.data ? res.data : []);
    });
    return () => { cancelled = true; };
  }, [viewMode, dayFocus, weekStart, availabilityReload]);

  // REG-717: cambio rapido del luogo di una fascia (solo agenda propria, colonne
  // per istruttore, «Disponibilità per luogo» accesa: le fasce hanno locationName).
  const canEditBandLocation = !source && !columnsByVehicle && agendaLocations.length >= 2;
  const bandMenuLocations = React.useMemo<BandMenuLocation[]>(
    () => agendaLocations.map((l) => ({ id: l.id, name: l.name, address: l.address, isPrecise: l.isPrecise })),
    [agendaLocations],
  );
  const describeBandAppointment = React.useCallback(
    (a: AppointmentRow) =>
      `${formatStudentName(a.student, studentNameOrder)} · ${formatTimeRange(toDate(a.startsAt), getAppointmentEnd(a))}`,
    [studentNameOrder],
  );
  const handleBandLocationChanged = React.useCallback(
    (change: BandLocationChange, flash: Omit<BandFlash, "at">) => {
      setAvailabilityReload((n) => n + 1);
      setBandFlash({ ...flash, at: Date.now() });
      const dayLabel = toDate(`${flash.dateKey}T12:00:00`).toLocaleDateString("it-IT", { weekday: "long", day: "numeric" });
      const weekday = toDate(`${flash.dateKey}T12:00:00`).toLocaleDateString("it-IT", { weekday: "long" });
      const scope = change.everyWeekday ? `ogni ${weekday}` : `solo ${dayLabel}`;
      const kept = change.everyWeekday && change.keptOverrides > 0
        ? change.keptOverrides === 1
          ? `1 ${weekday} con orari propri resta com'era.`
          : `${change.keptOverrides} giorni con orari propri restano com'erano.`
        : undefined;
      rawToast({
        title: `${change.fromName} → ${change.toName}, ${scope}`,
        description: kept,
        action: (
          <ToastAction
            altText="Annulla il cambio di luogo"
            className="border-0 font-semibold text-white hover:bg-white/10"
            onClick={() => {
              void undoAgendaBandLocation(change.snapshot).then((res) => {
                if (!res.success) {
                  toast.error({ description: res.message });
                  return;
                }
                setAvailabilityReload((n) => n + 1);
                setBandFlash({ ...flash, at: Date.now() });
              });
            }}
          >
            Annulla
          </ToastAction>
        ),
      });
    },
    [rawToast, toast],
  );
  const bandEditFor = (instructorId: string, instructorName: string): BandEdit | undefined =>
    canEditBandLocation
      ? {
          instructorId,
          instructorName,
          locations: bandMenuLocations,
          defaultLocationId: defaultLocationId || null,
          describe: describeBandAppointment,
          onChanged: handleBandLocationChanged,
          onError: (message) => toast.error({ description: message }),
        }
      : undefined;

  // Build instructor columns for day view
  const dayViewInstructors = React.useMemo(() => {
    if (viewMode !== "day") return [];
    const dateKey = formatYmd(dayFocus);
    const instrMap = new Map<string, { id: string; name: string; ranges: AgendaAvailabilityRange[] }>();
    for (const instr of instructors) {
      instrMap.set(instr.id, { id: instr.id, name: instr.name, ranges: [] });
    }
    for (const avail of instructorAvailability) {
      const existing = instrMap.get(avail.instructorId);
      const ranges = avail.days[dateKey] ?? [];
      if (existing) {
        existing.ranges = ranges;
      } else {
        instrMap.set(avail.instructorId, { id: avail.instructorId, name: avail.instructorName, ranges });
      }
    }
    // Filtro istruttori attivo → in vista Istruttori restano solo le loro colonne.
    const list = Array.from(instrMap.values()).filter(
      (instr) => instructorFilter.length === 0 || instructorFilter.includes(instr.id),
    );
    return sortInstructorsForAgenda(list, agendaInstructorOrder);
  }, [viewMode, instructors, instructorAvailability, dayFocus, instructorFilter, agendaInstructorOrder]);

  const filtered = React.useMemo(() => {
    return regularAppointments.filter((item) => {
      // Always hide cancelled appointments from the agenda — the cancellation
      // is recorded server-side, but the slot should free up visually.
      if ((item.status ?? "").toLowerCase() === "cancelled") return false;
      // "Rimossa dallo storico" (record_cleanup): nascosta anche quando lo stato
      // resta invariato (opzione "mantieni nelle ore" → status "completed").
      if (item.cancellationKind === "record_cleanup") return false;

      // Filtri multi-selezione (vuoto = tutto passa).
      // REG-589: filtrando per un collega, una guida condivisa deve restare.
      if (
        instructorFilter.length > 0 &&
        !instructorFilter.includes(item.instructor?.id ?? "") &&
        !(item.coInstructors ?? []).some((co) => instructorFilter.includes(co.id))
      ) {
        return false;
      }
      if (vehicleFilter.length > 0) {
        const vehicleIds = [
          item.vehicle?.id,
          item.followVehicle?.id,
          ...(item.extraMotoVehicles ?? []).map((v) => v.id),
        ].filter(Boolean) as string[];
        if (!vehicleIds.some((id) => vehicleFilter.includes(id))) return false;
      }
      if (typeFilter.length > 0) {
        const itemTypes = [item.type, ...(item.types ?? [])];
        if (!itemTypes.some((t) => typeFilter.includes(t))) return false;
      }
      if (statusFilter.length > 0 && !statusFilter.includes((item.status ?? "").toLowerCase())) {
        return false;
      }

      const term = search.trim().toLowerCase();
      if (
        term &&
        !item.student.firstName.toLowerCase().includes(term) &&
        !item.student.lastName.toLowerCase().includes(term) &&
        !item.type.toLowerCase().includes(term)
      ) {
        return false;
      }
      const start = toDate(item.startsAt);
      const end = getAppointmentEnd(item);
      return start < rangeEnd && end > rangeStart;
    });
  }, [appointments, search, rangeStart, rangeEnd, instructorFilter, vehicleFilter, typeFilter, statusFilter]);

  // Auto-avanzamento del form di creazione: quando un campo obbligatorio viene
  // compilato, scrolla al prossimo ancora vuoto (allievo → istruttore →
  // veicolo) e gli dà il focus. Le note sono facoltative e vengono saltate.
  const createStudentRef = React.useRef<HTMLDivElement>(null);
  const createInstructorRef = React.useRef<HTMLDivElement>(null);
  const createVehicleRef = React.useRef<HTMLDivElement>(null);
  /**
   * REG-586: true quando il Veicolo è stato scelto a mano. Si azzera a ogni
   * cambio di contesto (allievo, istruttore, modalità) e alla chiusura del
   * form, così il prefill riprende il comando.
   */
  const createVehicleTouchedRef = React.useRef(false);

  // REG-725: luogo compatibile con patente e cambio della guida. "" = nessuna
  // precompilazione (più luoghi compatibili, sede esclusa): si sceglie a mano,
  // con i compatibili in cima al menu.
  const resolveCreateLocation = React.useCallback(
    (next: { studentId: string; vehicleId: string }) => {
      const student = students.find((s) => s.id === next.studentId) ?? null;
      const vehicle = vehicles.find((v) => v.id === next.vehicleId) ?? null;
      return {
        ...resolvePrefilledLocation({
          locations: agendaLocations,
          studentDefaultLocationId: student?.defaultLocationId ?? null,
          studentLocationIds: student?.locationIds ?? [],
          student,
          vehicle,
        }),
        license: lessonLicense(student, vehicle),
      };
    },
    [agendaLocations, students, vehicles],
  );
  const prefillLocationId = React.useCallback(
    (next: { studentId: string; vehicleId: string }): string =>
      resolveCreateLocation(next).locationId ?? "",
    [resolveCreateLocation],
  );
  const createLocationContext = React.useMemo(
    () => resolveCreateLocation({ studentId: form.studentId, vehicleId: form.vehicleId }),
    [resolveCreateLocation, form.studentId, form.vehicleId],
  );
  // REG-725: luogo ambiguo e non ancora scelto → la guida non si salva finché
  // non lo si sceglie (il server applica la stessa regola). Gli esami no.
  const createLocationMissing =
    createLocationContext.ambiguous &&
    !form.locationId &&
    !!form.studentId &&
    (form.types[0] || form.type) !== "esame";

  // Pre-populate form.locationId with the default sede whenever the dialog opens
  // (nessun allievo ancora scelto → la sede è il fallback del resolver REG-409).
  // Con la scelta ambigua (REG-725) il campo resta vuoto apposta.
  React.useEffect(() => {
    if (createOpen && !form.locationId && defaultLocationId && !createLocationContext.ambiguous) {
      setForm((prev) => ({ ...prev, locationId: defaultLocationId }));
    }
  }, [createOpen, defaultLocationId, form.locationId, createLocationContext.ambiguous]);
  // REG-586: precompila il Veicolo quando il campo è vuoto o quando la scelta
  // corrente non è più tra quelle offerte (cambio allievo, istruttore o
  // modalità auto/moto). Non tocca mai una scelta ancora valida. Vive qui, e
  // non nei singoli handler, perché il form si apre da più strade (bottone,
  // click su uno slot, drag del ghost) e devono comportarsi tutte allo stesso
  // modo.
  React.useEffect(() => {
    if (!createOpen) {
      createVehicleTouchedRef.current = false;
      // REG-590: la multipla non sopravvive alla chiusura del popover.
      setMultiMode(false);
      setEntries([]);
      return;
    }
    if (!vehiclesEnabled) return;
    setForm((prev) => {
      const student = students.find((s) => s.id === prev.studentId) ?? null;
      const current = prev.vehicleId
        ? vehicles.find((v) => v.id === prev.vehicleId) ?? null
        : null;
      // Una scelta fatta a mano resta finché il picker la offre ancora (anche
      // se è il veicolo di un altro istruttore: l'ha voluta l'utente). Una
      // scelta messa dal prefill invece decade appena l'istruttore cambia.
      const keepCurrent =
        !!current &&
        (createVehicleTouchedRef.current
          ? vehicleOfferedInCreate(current, student, prev.bookingMode)
          : vehicleUsableInCreate(current, student, prev.bookingMode, prev.instructorId));
      if (keepCurrent) return prev;
      const nextVehicleId = resolveCreateVehicleId({
        vehicles,
        student,
        instructorId: prev.instructorId,
        bookingMode: prev.bookingMode,
        lastVehicleByInstructor,
      });
      if (nextVehicleId === prev.vehicleId) return prev;
      return {
        ...prev,
        vehicleId: nextVehicleId,
        // Il veicolo determina la patente della guida e quindi il luogo
        // (REG-409), esattamente come quando lo si sceglie a mano.
        locationId: createLocationTouchedRef.current
          ? prev.locationId
          : prefillLocationId({ studentId: prev.studentId, vehicleId: nextVehicleId }),
      };
    });
  }, [
    createOpen,
    vehiclesEnabled,
    form.studentId,
    form.instructorId,
    form.bookingMode,
    form.vehicleId,
    vehicles,
    students,
    lastVehicleByInstructor,
    prefillLocationId,
  ]);

  const advanceCreateFocus = (patch: { studentId?: string; instructorId?: string; vehicleId?: string }) => {
    const next = {
      studentId: form.studentId,
      instructorId: form.instructorId,
      vehicleId: form.vehicleId,
      ...patch,
    };
    // Il veicolo può essere riempito dal prefill (REG-586) subito dopo questo
    // giro di render: in quel caso non ha senso fermare il focus lì.
    const vehicleWillBePrefilled =
      vehiclesEnabled &&
      !next.vehicleId &&
      !!resolveCreateVehicleId({
        vehicles,
        student: students.find((s) => s.id === next.studentId) ?? null,
        instructorId: next.instructorId,
        bookingMode: form.bookingMode,
        lastVehicleByInstructor,
      });
    const target = !next.studentId
      ? createStudentRef.current
      : !next.instructorId
        ? createInstructorRef.current
        : vehiclesEnabled && !next.vehicleId && !vehicleWillBePrefilled
          ? createVehicleRef.current
          : null;
    if (!target) return;
    // Il delay lascia chiudere il popover della select appena usata (Radix
    // riporta il focus sul proprio trigger alla chiusura: dobbiamo passare dopo).
    window.setTimeout(() => {
      target.scrollIntoView({ behavior: "smooth", block: "center" });
      target.querySelector<HTMLElement>("button, input")?.focus({ preventScroll: true });
    }, 160);
  };

  /**
   * REG-590 — accendere la multipla porta dentro la guida che si stava già
   * compilando (giorno/ora/durata correnti); spegnerla svuota la lista. Stesso
   * `setMulti` del form mobile, così i due si comportano uguale.
   */
  const setMulti = (value: boolean) => {
    setMultiMode(value);
    // Cambiando modo l'esito della verifica non vale piu' niente.
    closeConflictStep();
    if (value) {
      setEntries([
        {
          id: `e-${Date.now()}`,
          day: form.day || formatYmd(dayFocus),
          time: form.time || "09:00",
          duration: form.duration,
        },
      ]);
    } else {
      setEntries([]);
    }
  };

  /**
   * REG-590 — guide del gruppo che si accavallano fra loro. Il backend le
   * rifiuta ("Due o più guide nella prenotazione si sovrappongono") ma solo al
   * salvataggio, e intanto l'utente ha riempito tutto il form. Qui si vede
   * subito: la riga si segna in rosso e il bottone non parte. Capita da sé
   * allungando la durata di una guida sopra quella dopo.
   */
  const overlappingEntryIds = React.useMemo(() => {
    const spans = entries
      .filter((e) => e.day && e.time)
      .map((e) => {
        const start = buildLocalDateTime(e.day, e.time).getTime();
        return { id: e.id, start, end: start + (parseInt(e.duration, 10) || 30) * 60 * 1000 };
      })
      .filter((sp) => !Number.isNaN(sp.start));
    const bad = new Set<string>();
    for (let i = 0; i < spans.length; i++) {
      for (let j = i + 1; j < spans.length; j++) {
        if (spans[i].start < spans[j].end && spans[i].end > spans[j].start) {
          bad.add(spans[i].id);
          bad.add(spans[j].id);
        }
      }
    }
    return bad;
  }, [entries]);

  const updateEntry = (id: string, patch: Partial<BookingEntry>) =>
    setEntries((prev) => prev.map((e) => (e.id === id ? { ...e, ...patch } : e)));

  /** Aggiunge una guida IN CODA alla precedente: stesso giorno, stessa durata,
   *  ora = fine di quella prima. È il gesto che si ripete di più. */
  const addEntry = () => {
    setEntries((prev) => {
      if (prev.length >= 20) return prev;
      const last = prev[prev.length - 1];
      if (!last) {
        return [{ id: `e-${Date.now()}`, day: form.day || formatYmd(newEventDay()), time: form.time || "09:00", duration: form.duration }];
      }
      const [h, m] = last.time.split(":").map(Number);
      const endMin = h * 60 + m + (parseInt(last.duration, 10) || 30);
      const nextTime = endMin >= 24 * 60
        ? last.time
        : `${pad(Math.floor(endMin / 60))}:${pad(endMin % 60)}`;
      return [...prev, { id: `e-${Date.now()}`, day: last.day, time: nextTime, duration: last.duration }];
    });
  };

  const handleCreate = async (opts?: { allowPast?: boolean }) => {
    const isMotoMode = vehiclesEnabled && form.bookingMode === "moto";
    const needFollowCar =
      isMotoMode && Object.values(followCarRules).some((r) => r?.enabled === true);
    if (!form.studentId || !form.day || !form.time || !form.instructorId || (vehiclesEnabled && !form.vehicleId)) {
      toast.info({ description: "Completa tutti i campi richiesti." });
      return;
    }
    // Vehicle⇄student license eligibility (moto hierarchy). BE re-validates.
    if (vehiclesEnabled && form.vehicleId) {
      const st = students.find((s) => s.id === form.studentId);
      const veh = vehicles.find((v) => v.id === form.vehicleId);
      if (st && veh && !vehicleServesLicense(veh, st)) {
        toast.info({ description: "Il veicolo selezionato non è idoneo alla patente dell'allievo." });
        return;
      }
    }
    // Explicit choice required, but "Nessuna auto al seguito" (__none__) is a
    // valid answer: the global rule suggests the follow car, it doesn't force it.
    if (needFollowCar && !form.followVehicleId) {
      toast.info({ description: "Scegli l'auto al seguito (o \"Nessuna\") per la guida moto." });
      return;
    }
    const startDate = buildLocalDateTime(form.day, form.time);
    if (Number.isNaN(startDate.getTime())) {
      toast.error({ description: "Data o orario non validi." });
      return;
    }
    // Prenotazione nel passato: non blocchiamo più a priori. Chiediamo conferma
    // esplicita e, se l'utente procede, ripassiamo con allowPast → il BE la crea.
    if (!opts?.allowPast && startDate.getTime() < Date.now()) {
      setPendingPastStart(startDate);
      setPastConfirmOpen(true);
      return;
    }
    setCreating(true);
    const endsAt = new Date(startDate.getTime() + Number(form.duration) * 60 * 1000);
    const makePayload = (f: { skip: boolean; noBuffer: boolean; credits: boolean }) => ({
      studentId: form.studentId,
      type: form.types[0] || form.type,
      types: form.types,
      startsAt: startDate.toISOString(),
      endsAt: endsAt.toISOString(),
      instructorId: form.instructorId,
      vehicleId: vehiclesEnabled ? form.vehicleId : null,
      followVehicleId:
        needFollowCar && form.followVehicleId !== "__none__" ? form.followVehicleId : null,
      extraMotoVehicleIds: isMotoMode
        ? form.extraMotoVehicleIds.filter((id) => id !== form.vehicleId)
        : [],
      // Tipo guida moto (birilli/strada): solo in modalità moto.
      motoLessonType: isMotoMode ? form.motoLessonType : null,
      locationId: form.locationId || null,
      notes: form.notes.trim() || undefined,
      ...(f.skip ? { skipWeeklyLimitCheck: true } : {}),
      ...(f.noBuffer ? { confirmNoBuffer: true } : {}),
      ...(f.credits ? { confirmLessonCredits: true } : {}),
      ...(opts?.allowPast ? { allowPast: true } : {}),
    });
    // Le conferme si accumulano (limite settimanale, pausa, crediti REG-784):
    // ogni «sì» resta nel tentativo successivo.
    const flags = { skip: false, noBuffer: false, credits: false };
    let res = await createAutoscuolaAppointment(makePayload(flags));
    for (let round = 0; round < 3 && !res.success; round += 1) {
      const code = (res as { code?: string }).code;
      if (code === "WEEKLY_LIMIT_CONFIRM") {
        setCreating(false);
        if (!window.confirm(res.message ?? "L'allievo ha raggiunto il limite settimanale. Procedere comunque?")) return;
        flags.skip = true;
      } else if (code === "LESSON_BUFFER_CONFIRM") {
        // REG-484: la guida riempie esattamente il buco, dopo non resta il
        // tempo della pausa. Domanda secca; se conferma, si procede senza.
        setCreating(false);
        if (!window.confirm(res.message ?? "Non avrai tempo per una pausa. Vuoi procedere comunque?")) return;
        flags.noBuffer = true;
      } else if (code === "LESSON_CREDITS_CONFIRM") {
        setCreating(false);
        const title = (res as { title?: string }).title ?? "L'allievo non ha crediti";
        if (!(await askLessonCredits(title, res.message ?? "La guida resterà da pagare."))) return;
        flags.credits = true;
      } else {
        break;
      }
      setCreating(true);
      res = await createAutoscuolaAppointment(makePayload(flags));
    }
    if (!res.success) {
      setCreating(false);
      toast.error({ description: res.message ?? "Impossibile creare l'appuntamento." });
      return;
    }
    setCreating(false);
    setCreateOpen(false);
    setForm({
      studentId: "",
      type: "guida",
      types: ["guida"],
      day: "",
      time: "09:00",
      instructorId: "",
      bookingMode: "auto",
      vehicleId: "",
      followVehicleId: "",
      extraMotoVehicleIds: [],
      motoLessonType: null,
      locationId: defaultLocationId,
      duration: "30",
      notes: "",
    });
    createLocationTouchedRef.current = false;
    toast.success({ description: res.message ?? "Operazione completata." });
    if (Array.isArray((res as { warnings?: string[] }).warnings) && (res as { warnings?: string[] }).warnings?.length) {
      toast.info({
        description: (res as { warnings?: string[] }).warnings?.join(" "),
      });
    }
    // L'agenda segue la guida appena creata (richiesta Macchiavello 29/07):
    // naviga alla settimana/giorno giusto e scrolla all'orario, così la nuova
    // prenotazione è subito visibile anche creando dal "+" mentre si guarda
    // un'altra settimana. Stessa logica del follow del draft ghost.
    revealDay(startDate);
    revealTime(
      startDate.getHours() * 60 + startDate.getMinutes() - DAY_START_HOUR * 60,
      parseInt(form.duration, 10) || 30,
    );
    load({ silent: true });
  };

  /**
   * REG-590 — conferma della prenotazione multipla. Stessi controlli del
   * singolo (allievo, veicolo idoneo, auto al seguito) più quelli che hanno
   * senso solo su una serie.
   *
   * Il batch lato server è TUTTO-O-NIENTE: al primo conflitto non crea nulla e
   * torna un messaggio che nomina lo slot ("Conflitto per lo slot del 05/10
   * 09:00…"). Quel messaggio si mostra com'è: dire "errore" e basta
   * costringerebbe a cercare a mano quale guida non va.
   */
  /** I campi condivisi da tutte le guide del gruppo: non cambiano mai per data. */
  const batchSharedPayload = () => {
    const isMotoMode = vehiclesEnabled && form.bookingMode === "moto";
    const needFollowCar =
      isMotoMode && Object.values(followCarRules).some((r) => r?.enabled === true);
    return {
      studentId: form.studentId,
      instructorId: form.instructorId,
      type: form.types[0] || form.type,
      types: form.types,
      vehicleId: vehiclesEnabled ? form.vehicleId : null,
      followVehicleId:
        needFollowCar && form.followVehicleId !== "__none__" ? form.followVehicleId : null,
      extraMotoVehicleIds: isMotoMode
        ? form.extraMotoVehicleIds.filter((id) => id !== form.vehicleId)
        : [],
      motoLessonType: isMotoMode ? form.motoLessonType : null,
      locationId: form.locationId || null,
      notes: form.notes.trim() || undefined,
    };
  };

  /** Chiude il form dopo una creazione riuscita e porta l'agenda sulla prima guida. */
  const finishBatchCreate = (created: number, firstStart: Date) => {
    setCreating(false);
    setCreateOpen(false);
    setConflictStep(null);
    setConflictChoice({});
    setMultiMode(false);
    setEntries([]);
    setForm({
      studentId: "",
      type: "guida",
      types: ["guida"],
      day: "",
      time: "09:00",
      instructorId: "",
      bookingMode: "auto",
      vehicleId: "",
      followVehicleId: "",
      extraMotoVehicleIds: [],
      motoLessonType: null,
      locationId: defaultLocationId,
      duration: "30",
      notes: "",
    });
    createLocationTouchedRef.current = false;
    toast.success({ description: `${created} guid${created === 1 ? "a prenotata" : "e prenotate"}.` });
    // L'agenda segue la PRIMA guida creata, come fa col singolo.
    revealDay(firstStart);
    revealTime(firstStart.getHours() * 60 + firstStart.getMinutes() - DAY_START_HOUR * 60, 30);
    load({ silent: true });
  };

  /** La creazione vera e propria, una volta che le date sono decise. */
  const submitBatch = async (
    payloadEntries: Array<{ startsAt: string; endsAt: string; followVehicleId?: string | null; notes?: string }>,
    opts: { allowPast: boolean },
  ) => {
    if (!payloadEntries.length) {
      toast.info({ description: "Non resta nessuna guida da creare." });
      return;
    }
    setCreating(true);
    const makePayload = (f: { skip: boolean; credits: boolean }) => ({
      ...batchSharedPayload(),
      entries: payloadEntries,
      ...(f.skip ? { skipWeeklyLimitCheck: true } : {}),
      ...(f.credits ? { confirmLessonCredits: true } : {}),
      ...(opts.allowPast ? { allowPast: true } : {}),
    });
    const flags = { skip: false, credits: false };
    let res = await createAutoscuolaAppointmentBatch(makePayload(flags));
    for (let round = 0; round < 2 && !res.success; round += 1) {
      const code = (res as { code?: string }).code;
      if (code === "WEEKLY_LIMIT_CONFIRM") {
        setCreating(false);
        if (!window.confirm(res.message ?? "L'allievo supererebbe il limite settimanale. Procedere comunque?")) return;
        flags.skip = true;
      } else if (code === "LESSON_CREDITS_CONFIRM") {
        // REG-784: allievo senza crediti per tutte le guide scelte.
        setCreating(false);
        const title = (res as { title?: string }).title ?? "L'allievo non ha crediti";
        if (!(await askLessonCredits(title, res.message ?? "Le guide resteranno da pagare."))) return;
        flags.credits = true;
      } else {
        break;
      }
      setCreating(true);
      res = await createAutoscuolaAppointmentBatch(makePayload(flags));
    }
    if (!res.success) {
      setCreating(false);
      toast.error({ description: res.message ?? "Impossibile creare le guide." });
      // Qualcuno puo' aver preso lo slot fra la verifica e la conferma: invece
      // di buttare via tutto, si rifa' la prova e si torna a scegliere.
      if (conflictStep) void runBatchCheck({ allowPast: opts.allowPast, silent: true });
      return;
    }
    const created = (res as { data?: { created?: number } }).data?.created ?? payloadEntries.length;
    const firstStart = payloadEntries
      .map((e) => new Date(e.startsAt))
      .sort((a, b) => a.getTime() - b.getTime())[0];
    finishBatchCreate(created, firstStart);
  };

  /** REG-625: la nota della data viaggia solo se scritta; assente = eredita la comune. */
  const entryNotes = (e: BookingEntry | undefined) => (e?.notes?.trim() ? { notes: e.notes.trim() } : {});

  /** Le date del form, in ISO, nell'ordine in cui l'utente le ha messe. */
  const batchEntriesIso = () =>
    entries.map((e) => {
      const start = buildLocalDateTime(e.day, e.time);
      const end = new Date(start.getTime() + (parseInt(e.duration, 10) || 30) * 60 * 1000);
      return { startsAt: start.toISOString(), endsAt: end.toISOString(), ...entryNotes(e) };
    });

  /**
   * Prova a vuoto: chiede al backend quali date si possono creare. Se sono
   * tutte libere crea e basta — il caso normale non deve vedere niente di
   * nuovo. Altrimenti apre il passo "Auto al seguito occupata".
   */
  const runBatchCheck = async (opts: { allowPast: boolean; silent?: boolean }) => {
    const shared = batchSharedPayload();
    const slots = batchEntriesIso();
    if (!opts.silent) setCreating(true);
    const check = await checkAutoscuolaAppointmentBatch({
      instructorId: shared.instructorId,
      vehicleId: shared.vehicleId || null,
      followVehicleId: shared.followVehicleId,
      extraMotoVehicleIds: shared.extraMotoVehicleIds,
      entries: slots,
    });
    if (!opts.silent) setCreating(false);
    if (!check.success) {
      toast.error({ description: check.message ?? "Impossibile verificare le date." });
      return;
    }
    if (!check.data.conflictCount) {
      setConflictStep(null);
      setConflictChoice({});
      await submitBatch(slots, { allowPast: opts.allowPast });
      return;
    }
    setConflictStep({
      entries: check.data.entries,
      freeCount: check.data.freeCount,
      suggestedForAll: check.data.suggestedForAll,
      allowPast: opts.allowPast,
    });
    // Una sola auto libera non e' una scelta: la mettiamo gia' noi. Con piu'
    // d'una si lascia decidere (stessa regola del veicolo precompilato).
    setConflictChoice((prev) => {
      const next = { ...prev };
      for (const entry of check.data.entries) {
        if (entry.conflict?.role !== "follow") continue;
        if (next[entry.index] !== undefined) continue;
        if (entry.freeFollowCars?.length === 1) next[entry.index] = entry.freeFollowCars[0].id;
      }
      return next;
    });
  };

  const handleCreateBatch = async (opts?: { allowPast?: boolean }) => {
    const isMotoMode = vehiclesEnabled && form.bookingMode === "moto";
    const needFollowCar =
      isMotoMode && Object.values(followCarRules).some((r) => r?.enabled === true);
    if (!form.studentId || !form.instructorId || (vehiclesEnabled && !form.vehicleId)) {
      toast.info({ description: "Completa tutti i campi richiesti." });
      return;
    }
    if (!entries.length) {
      toast.info({ description: "Aggiungi almeno una guida." });
      return;
    }
    if (entries.some((e) => !e.day || !e.time)) {
      toast.info({ description: "Completa giorno e orario di ogni guida." });
      return;
    }
    if (vehiclesEnabled && form.vehicleId) {
      const st = students.find((s) => s.id === form.studentId);
      const veh = vehicles.find((v) => v.id === form.vehicleId);
      if (st && veh && !vehicleServesLicense(veh, st)) {
        toast.info({ description: "Il veicolo selezionato non è idoneo alla patente dell'allievo." });
        return;
      }
    }
    if (needFollowCar && !form.followVehicleId) {
      toast.info({ description: "Scegli l'auto al seguito (o \"Nessuna\") per la guida moto." });
      return;
    }
    const parsed = entries.map((e) => buildLocalDateTime(e.day, e.time));
    if (parsed.some((d) => Number.isNaN(d.getTime()))) {
      toast.error({ description: "Data o orario non validi." });
      return;
    }
    // Conferma "nel passato" sulla guida PIÙ VECCHIA del gruppo: una sola
    // domanda per tutto il batch, come fa l'app.
    const earliestPast = parsed
      .filter((d) => d.getTime() < Date.now())
      .sort((a, b) => a.getTime() - b.getTime())[0];
    if (!opts?.allowPast && earliestPast) {
      setPendingPastStart(earliestPast);
      setPastConfirmOpen(true);
      return;
    }
    await runBatchCheck({ allowPast: Boolean(opts?.allowPast) });
  };

  /** Conferma dal passo conflitti: `onlyFree` crea solo le date gia' libere. */
  const handleConflictConfirm = async (onlyFree: boolean) => {
    if (!conflictStep) return;
    const payloadEntries = conflictStep.entries
      .filter((entry) => conflictChoice[entry.index] !== "remove")
      .filter((entry) => (onlyFree ? !entry.conflict : true))
      .map((entry) => {
        const choice = conflictChoice[entry.index];
        return {
          startsAt: entry.startsAt,
          endsAt: entry.endsAt,
          // `undefined` = eredita l'auto condivisa; `null` = nessuna auto.
          ...(choice !== undefined && choice !== "remove" ? { followVehicleId: choice } : {}),
          ...entryNotes(entries[entry.index]),
        };
      });
    await submitBatch(payloadEntries, { allowPast: conflictStep.allowPast });
  };

  /** Quante righe aspettano ancora una risposta, e quante guide resteranno. */
  const conflictPending = conflictStep
    ? conflictStep.entries.filter((e) => e.conflict && conflictChoice[e.index] === undefined).length
    : 0;
  const conflictKeptCount = conflictStep
    ? conflictStep.entries.filter((e) => conflictChoice[e.index] !== "remove").length
    : 0;
  /** Quante ne nascerebbero premendo adesso: il bottone dice questo, non le righe rimaste. */
  const conflictCreatableCount = conflictStep
    ? countCreatable(conflictStep.entries, conflictChoice)
    : 0;

  const closeConflictStep = () => {
    setConflictStep(null);
    setConflictChoice({});
  };

  // Accetta/Rifiuta la Richiesta guida del consorzio (card flottante).
  const handleAcceptGuideRequest = async () => {
    if (!guideRequest || !guideDraft) return;
    if (!guideDraft.instructorId) {
      toast.info({ description: "Scegli l'istruttore per la guida." });
      return;
    }
    const startDate = buildLocalDateTime(guideDraft.ymd, guideDraft.time);
    if (Number.isNaN(startDate.getTime())) {
      toast.error({ description: "Slot non valido." });
      return;
    }
    setGuideResponding(true);
    const res = await acceptConsorzioGuideRequest({
      requestId: guideRequest.id,
      instructorId: guideDraft.instructorId,
      startsAt: startDate.toISOString(),
      durationMinutes: guideDraft.durationMinutes,
      vehicleId: guideDraft.vehicleId,
    });
    setGuideResponding(false);
    if (!res.success) {
      toast.error({ description: res.message });
      return;
    }
    toast.success({ description: "Richiesta accettata: guida creata in agenda." });
    closeGuideRequest();
    load({ silent: true });
  };

  const handleRejectGuideRequest = async () => {
    if (!guideRequest) return;
    setGuideResponding(true);
    const res = await rejectConsorzioGuideRequest(guideRequest.id);
    setGuideResponding(false);
    if (!res.success) {
      toast.error({ description: res.message });
      return;
    }
    toast.success({ description: "Richiesta rifiutata." });
    closeGuideRequest();
  };

  // "Proponi orario" (dialog Sposta): invia la controproposta all'autoscuola.
  // La richiesta resta pending — il ghost segue lo slot proposto e la card
  // resta aperta (l'ok definitivo della scuola arriva con la fase affiliate).
  const handleProposeSlot = async () => {
    if (!guideRequest || !guideDraft) return;
    const startDate = buildLocalDateTime(guideDraft.ymd, guideDraft.time);
    if (Number.isNaN(startDate.getTime())) {
      toast.error({ description: "Slot non valido." });
      return;
    }
    setProposeSubmitting(true);
    const res = await proposeConsorzioGuideRequestSlot({
      requestId: guideRequest.id,
      startsAt: startDate.toISOString(),
      durationMinutes: guideDraft.durationMinutes,
      vehicleId: guideDraft.vehicleId,
    });
    setProposeSubmitting(false);
    if (!res.success) {
      toast.error({ description: res.message });
      return;
    }
    // Proposta inviata: lo slot del draft ORA è legittimo, niente ripristino.
    proposeDraftSnapshotRef.current = null;
    setProposeSlotOpen(false);
    toast.success({
      description: "Proposta inviata all'autoscuola: riceverai la conferma.",
    });
  };

  // Dialogo unico "Annulla guida" (future) / "Rimuovi dallo storico" (passate).
  const [cancelDialogTarget, setCancelDialogTarget] = React.useState<CancelDialogTarget | null>(null);
  const [cancelDialogBusy, setCancelDialogBusy] = React.useState(false);

  const isFutureActiveItem = (item: AppointmentRow) => {
    const status = (item.status ?? "").toLowerCase();
    return ["scheduled", "confirmed"].includes(status) && toDate(item.startsAt).getTime() > Date.now();
  };

  const openCancelDialog = (item: AppointmentRow) => {
    const start = toDate(item.startsAt);
    const status = (item.status ?? "").toLowerCase();
    const isFutureActive =
      ["scheduled", "confirmed"].includes(status) && start.getTime() > Date.now();
    setCancelDialogTarget({
      appointmentId: item.id,
      studentName: item.student?.firstName ?? null,
      startsAt: start,
      endsAt: item.endsAt ? toDate(item.endsAt) : null,
      isPast: !isFutureActive,
      creditApplied: !!item.creditApplied,
      paymentRequired: !!item.paymentRequired,
      penaltyCutoffAt: item.penaltyCutoffAt ? toDate(item.penaltyCutoffAt) : null,
      countsInHours: ["completed", "checked_in", "no_show"].includes(status),
    });
  };

  const handleAnnulConfirm = async (opts?: { lateOutcome?: LateOutcome; fault?: CancelFault }) => {
    if (!cancelDialogTarget || cancelDialogBusy) return;
    setCancelDialogBusy(true);
    const res = await annulAutoscuolaAppointment({
      appointmentId: cancelDialogTarget.appointmentId,
      lateOutcome: opts?.lateOutcome,
      fault: opts?.fault,
    });
    setCancelDialogBusy(false);
    if (!res.success) {
      toast.error({ description: res.message ?? "Impossibile annullare la guida." });
      return;
    }
    setCancelDialogTarget(null);
    toast.success({ description: res.message ?? "Guida annullata." });
    await load({ silent: true });
  };

  const handleRemoveConfirm = async (opts: { keepInHours: boolean; refundCredit: boolean }) => {
    if (!cancelDialogTarget || cancelDialogBusy) return;
    setCancelDialogBusy(true);
    const res = await hardCleanupAutoscuolaAppointment({
      appointmentId: cancelDialogTarget.appointmentId,
      keepInHours: opts.keepInHours,
      refundCredit: opts.refundCredit,
    });
    setCancelDialogBusy(false);
    if (!res.success) {
      toast.error({ description: res.message ?? "Impossibile rimuovere la guida." });
      return;
    }
    setCancelDialogTarget(null);
    toast.success({ description: res.message ?? "Guida rimossa dallo storico." });
    await load({ silent: true });
  };

  const handleStatusUpdate = async (appointmentId: string, status: "scheduled" | "confirmed" | "proposal" | "checked_in" | "no_show" | "completed" | "cancelled") => {
    setPendingEventActionId(appointmentId);
    const res = await updateAutoscuolaAppointmentStatus({ appointmentId, status });
    if (!res.success) {
      toast.error({
        description: res.message ?? "Impossibile aggiornare lo stato.",
      });
      setPendingEventActionId(null);
      return;
    }
    await load({ silent: true });
    setPendingEventActionId(null);
  };

  const handleOpenEdit = (item: AppointmentRow) => {
    // Chiude il menu EVENTO del blocco (Radix, non si chiude da solo aprendo
    // un popover non-modale) prima di mostrare la card di modifica.
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    setEditAppointmentTarget({
      id: item.id,
      startsAt: item.startsAt,
      endsAt: item.endsAt ?? null,
      status: item.status,
      type: item.type ?? null,
      types: item.types ?? null,
      rating: item.rating ?? null,
      evaluations: item.evaluations ?? [],
      notes: item.notes ?? null,
      student: {
        firstName: item.student.firstName,
        lastName: item.student.lastName,
        licenseCategory: item.student.licenseCategory ?? null,
        transmission: item.student.transmission ?? null,
      },
      instructor: item.instructor
        ? { id: item.instructor.id, name: item.instructor.name }
        : null,
      vehicle: item.vehicle
        ? { id: item.vehicle.id, name: item.vehicle.name }
        : null,
      followVehicle: item.followVehicle
        ? { id: item.followVehicle.id, name: item.followVehicle.name }
        : null,
      extraMotoVehicles: (item.extraMotoVehicles ?? []).map((v) => ({
        id: v.id,
        name: v.name,
      })),
      location: item.location
        ? { id: item.location.id, name: item.location.name }
        : null,
      motoLessonType: item.motoLessonType ?? null,
    });
  };

  const applyFilter = React.useCallback((kind: FilterKind, value: string[]) => {
    if (kind === "instructor") {
      setInstructorFilter(value);
      return;
    }
    if (kind === "vehicle") {
      setVehicleFilter(value);
      return;
    }
    if (kind === "type") {
      setTypeFilter(value);
      return;
    }
    setStatusFilter(value);
  }, []);
  // Stable instructor → tint mapping (used in both week and day views).
  // Owner-picked hex (instructor.color) wins; otherwise the legacy positional
  // palette by alphabetical index — ALFABETICO di proposito: l'ordine custom
  // delle colonne (REG-449) sposta le colonne, non deve ricolorare nessuno. Custom colors resolve to inline styles,
  // legacy ones to Tailwind classes — consumers apply both.
  const instructorColorMap = React.useMemo(() => {
    const map = new Map<string, InstructorTint>();
    const sorted = [...instructors].sort((a, b) => a.name.localeCompare(b.name));
    sorted.forEach((instr, idx) => {
      if (instr.color) {
        const tint = instructorTintStyles(instr.color);
        map.set(instr.id, { avatarStyle: tint.avatar, bandStyle: tint.band });
      } else {
        const legacy = INSTRUCTOR_COLORS[idx % INSTRUCTOR_COLORS.length];
        map.set(instr.id, { avatarClass: legacy.avatar, bandClass: legacy.bg });
      }
    });
    return map;
  }, [instructors]);
  // Fallback for ids missing from `instructors` (e.g. availability-only rows).
  const tintFor = React.useCallback(
    (instructorId: string, idx: number): InstructorTint =>
      instructorColorMap.get(instructorId) ?? {
        avatarClass: INSTRUCTOR_COLORS[idx % INSTRUCTOR_COLORS.length].avatar,
        bandClass: INSTRUCTOR_COLORS[idx % INSTRUCTOR_COLORS.length].bg,
      },
    [instructorColorMap],
  );

  // Student license path shown on agenda blocks ("B", "AM", "B autom.", …).
  // Appointment rows carry only name/email, so resolve via the bootstrap
  // students directory (same User-id space).
  const studentLicenseById = React.useMemo(() => {
    const map = new Map<string, string>();
    for (const s of students) {
      if (!s.licenseCategory) continue;
      map.set(s.id, licenseBlockTag(s.licenseCategory, s.transmission));
    }
    return map;
  }, [students]);
  // REG-458 — chi ha piu' di un percorso alle spalle porta lo storico con se'
  // (il backend lo manda solo in quel caso). Senza, la patente di una guida era
  // quella CORRENTE dell'allievo: aprire la A dopo la B ricolorava di moto tutte
  // le guide in auto gia' fatte, all'indietro.
  const licenseHistoryById = React.useMemo(() => {
    const map = new Map<string, NonNullable<StudentOption["licenseHistory"]>>();
    for (const s of students) {
      if (s.licenseHistory?.length) map.set(s.id, s.licenseHistory);
    }
    return map;
  }, [students]);

  // Group lessons aggregate several students — no single license to show.
  const licenseTagFor = React.useCallback(
    (item: AppointmentRow): string | null => {
      if (item.type === "group_lesson") return null;
      const history = licenseHistoryById.get(item.student.id);
      if (history) {
        const path = pathForDate(history, item.startsAt);
        if (path?.licenseCategory) {
          return licenseBlockTag(path.licenseCategory, path.transmission);
        }
      }
      return studentLicenseById.get(item.student.id) ?? null;
    },
    [licenseHistoryById, studentLicenseById],
  );

  // Allievi che non hanno mai aperto l'app (account creato dal titolare, mai
  // usato) + loro telefono — risolti via la directory bootstrap (stesso spazio
  // user-id degli appuntamenti), come studentLicenseById. Guidano il badge
  // megafono sui blocchi individuali.
  const neverAccessedById = React.useMemo(() => {
    const set = new Set<string>();
    for (const s of students) if (s.neverAccessed) set.add(s.id);
    return set;
  }, [students]);
  const phoneById = React.useMemo(() => {
    const map = new Map<string, string>();
    for (const s of students) if (s.phone) map.set(s.id, s.phone);
    return map;
  }, [students]);
  const schoolByStudentId = React.useMemo(() => {
    const map = new Map<string, { id: string | null; name: string }>();
    if (!consortium) return map;
    for (const s of students) {
      if (s.consorzioSchoolName) {
        map.set(s.id, { id: s.consorzioSchoolId ?? null, name: s.consorzioSchoolName });
      }
    }
    return map;
  }, [consortium, students]);
  const locale = useLocale();
  const schoolHrefFor = React.useCallback(
    (studentId: string): string | null => {
      if (!showSchoolFilter) return null;
      const school = schoolByStudentId.get(studentId);
      return school?.id ? `/${locale}/user/autoscuole/scuole/${school.id}` : null;
    },
    [locale, schoolByStudentId, showSchoolFilter],
  );
  // Il badge va solo sulle guide individuali (le guide di gruppo hanno più
  // allievi → niente singolo destinatario da avvisare).
  const neverAccessedFor = React.useCallback(
    (item: AppointmentRow): boolean =>
      item.type !== "group_lesson" && neverAccessedById.has(item.student.id),
    [neverAccessedById],
  );

  const allWeekDays = Array.from({ length: 7 }, (_, index) => addDays(weekStart, index));
  const visibleWeekDays = allWeekDays.filter((d) => viewPrefs.days.includes(d.getDay()));
  const days = visibleWeekDays.length ? visibleWeekDays : allWeekDays;
  const visibleDays = viewMode === "week" ? days : [dayFocus];
  // Periodo intero, non solo i giorni mostrati: con la domenica nascosta,
  // di domenica «Oggi» non comparirebbe per riportare alla stessa settimana.
  const todayVisible = (viewMode === "week" ? allWeekDays : [dayFocus]).some(
    (d) => d.getTime() === todayNormalized.getTime(),
  );
  // In fullscreen sopra la griglia resta solo la toolbar (niente header app né
  // titolo), quindi recuperiamo lo spazio verticale liberato.
  const agendaGridHeight = isAgendaFullscreen ? "calc(100vh - 132px)" : "calc(100vh - 240px)";
  // REG-764: con le righe basse l'ora corrente (rossa, sotto la sua linea) finiva
  // sopra l'etichetta dell'ora successiva: quando si toccano, l'ora piena cede.
  const hourUnderNowLabel = (hour: number, nowShown: boolean) => {
    if (!nowShown) return false;
    const n = new Date(nowTick);
    const nowMins = n.getHours() * 60 + n.getMinutes() - DAY_START_HOUR * 60;
    if (nowMins < 0 || nowMins > totalMinutes) return false;
    const gap = ((hour - DAY_START_HOUR) * 60 - nowMins) * PIXELS_PER_MINUTE;
    return gap > -6 && gap < 15;
  };
  const hourMarks = Array.from(
    { length: DAY_END_HOUR - DAY_START_HOUR + 1 },
    (_, index) => DAY_START_HOUR + index,
  );
  const appointmentsByDay = visibleDays.map((day) => {
    const dayStart = new Date(day);
    dayStart.setHours(DAY_START_HOUR, 0, 0, 0);
    const dayEnd = new Date(day);
    dayEnd.setHours(DAY_END_HOUR, 0, 0, 0);
    return filtered
      .filter((appointment) => {
        const start = toDate(appointment.startsAt);
        const end = getAppointmentEnd(appointment);
        return start < dayEnd && end > dayStart;
      })
      .sort((a, b) => toDate(a.startsAt).getTime() - toDate(b.startsAt).getTime());
  });

  // Colonne della vista GIORNO: istruttori (default) o veicoli del consorzio
  // (id "veh:<id>", nessuna banda disponibilità). "Senza mezzo" solo se serve.
  const dayViewCols = (() => {
    if (!columnsByVehicle || viewMode !== "day") return dayViewInstructors;
    const base = (vehicleFilter.length > 0
      ? vehicles.filter((v) => vehicleFilter.includes(v.id))
      : vehicles
    ).map((v) => ({
      id: `veh:${v.id}`,
      name: v.name,
      ranges: [] as Array<{ startMinutes: number; endMinutes: number }>,
    }));
    const unassignedNeeded =
      (appointmentsByDay[0] ?? []).some((a) => !a.vehicle?.id) ||
      (draftGhost !== null && draftGhost.vehicleId === null) ||
      multiGhosts.some((g) => g.vehicleId === null) ||
      (guideRequest !== null && guideDraft !== null && guideDraft.vehicleId === null);
    return unassignedNeeded
      ? [...base, { id: "veh:__none__", name: "Senza mezzo", ranges: [] as Array<{ startMinutes: number; endMinutes: number }> }]
      : base;
  })();

  // ── Dati per l'anteprima di stampa ──────────────────────────────────────────
  // "Fotografia" della vista corrente: stesso intervallo di date, stessi filtri
  // e stessa modalità (settimana → colonne per giorno; giorno → colonne per
  // istruttore). Calcolata solo quando l'anteprima è aperta.
  const agendaPrintData: AgendaPrintData | null = React.useMemo(() => {
    if (!printOpen) return null;

    const startHour = viewPrefs.startHour;
    const endHour = viewPrefs.endHour;
    const dayStartMin = startHour * 60;
    const dayEndMin = endHour * 60;

    // Hex per gli istruttori: colore scelto dal titolare oppure palette
    // posizionale (stessi hue dei tint legaci in agenda).
    const sortedInstructors = [...instructors].sort((a, b) => a.name.localeCompare(b.name));
    const instructorHex = (id?: string | null): string => {
      if (!id) return "#64748B";
      const instr = instructors.find((i) => i.id === id);
      if (instr?.color) return instr.color;
      const idx = sortedInstructors.findIndex((i) => i.id === id);
      return LEGACY_INSTRUCTOR_HEX[(idx < 0 ? 0 : idx) % LEGACY_INSTRUCTOR_HEX.length];
    };

    // Minuti dall'inizio giornata, ritagliati alla fascia oraria visibile.
    const clampSpan = (start: Date, end: Date): { startMin: number; endMin: number } | null => {
      if (Number.isNaN(start.getTime())) return null;
      const s = start.getHours() * 60 + start.getMinutes();
      let e = end.getHours() * 60 + end.getMinutes();
      if (Number.isNaN(end.getTime()) || e <= s) e = s + 30;
      const cs = Math.max(s, dayStartMin);
      const ce = Math.min(e, dayEndMin);
      if (ce <= cs) return null;
      return { startMin: cs, endMin: ce };
    };

    const toBlock = (item: AppointmentRow): AgendaPrintBlock | null => {
      const start = toDate(item.startsAt);
      const end = getAppointmentEnd(item);
      const span = clampSpan(start, end);
      if (!span) return null;
      const isGroup =
        item.type === "group_lesson" ||
        String(item.student.firstName).startsWith("Guida di gruppo");
      const colorHex = isGroup
        ? item.groupLessonKind === "moto" ? "#F97316" : "#14B8A6"
        : instructorHex(item.instructor?.id);
      const title = isGroup
        ? item.student.firstName
        : formatStudentName(item.student, studentNameOrder);
      const subtitle = isGroup
        ? item.groupLessonKind === "moto" ? "Gruppo moto" : "Gruppo"
        : [formatEventType(item.type), item.instructor?.name].filter(Boolean).join(" · ");
      return {
        id: item.id,
        startMin: span.startMin,
        endMin: span.endMin,
        timeLabel: formatTimeRange(start, end),
        title,
        subtitle,
        colorHex,
      };
    };

    const examToBlock = (eg: ExamGroup): AgendaPrintBlock | null => {
      const start = toDate(eg.startsAt);
      const end = eg.endsAt ? toDate(eg.endsAt) : new Date(start.getTime() + 60 * 60000);
      const span = clampSpan(start, end);
      if (!span) return null;
      const studentsInExam = eg.appointments.filter((a) => !isExamPlaceholder(a));
      const title =
        studentsInExam.length === 0
          ? "Esame"
          : studentsInExam.length === 1
            ? `${studentsInExam[0].student.firstName} ${studentsInExam[0].student.lastName}`.trim()
            : `Esame · ${studentsInExam.length} allievi`;
      const subtitle = ["Esame", eg.instructor?.name].filter(Boolean).join(" · ");
      return {
        id: `exam-${eg.key}`,
        startMin: span.startMin,
        endMin: span.endMin,
        timeLabel: formatTimeRange(start, end),
        title,
        subtitle,
        colorHex: "#8B5CF6",
      };
    };

    // Gli esami rispettano gli stessi filtri istruttore/tipo della vista.
    const visibleExams = examGroups.filter((eg) => {
      if (
        instructorFilter.length > 0 &&
        !instructorFilter.includes(eg.instructorId ?? "") &&
        !eg.coInstructors.some((co) => instructorFilter.includes(co.id))
      ) return false;
      if (typeFilter.length > 0 && !typeFilter.includes("esame")) return false;
      const start = toDate(eg.startsAt);
      return start >= rangeStart && start < rangeEnd;
    });

    // Giorni visibili ricalcolati da valori primitivi (evita di dipendere
    // dall'array `visibleDays` ricreato a ogni render).
    const printDays =
      viewMode === "week"
        ? (() => {
            const all = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
            const vis = all.filter((d) => viewPrefs.days.includes(d.getDay()));
            return vis.length ? vis : all;
          })()
        : [dayFocus];

    let columns: AgendaPrintColumn[] = [];
    if (viewMode === "week") {
      columns = printDays.map((day) => {
        const key = formatYmd(day);
        const blocks: AgendaPrintBlock[] = [];
        for (const item of filtered) {
          if (formatYmd(toDate(item.startsAt)) !== key) continue;
          const b = toBlock(item);
          if (b) blocks.push(b);
        }
        for (const eg of visibleExams) {
          if (formatYmd(toDate(eg.startsAt)) !== key) continue;
          const b = examToBlock(eg);
          if (b) blocks.push(b);
        }
        return {
          key,
          label: day.toLocaleDateString("it-IT", { weekday: "short", day: "2-digit", month: "short" }),
          highlight: day.getTime() === todayNormalized.getTime(),
          note: dayNoteMap.get(key),
          blocks,
        };
      });
    } else {
      const key = formatYmd(dayFocus);
      const cols = dayViewInstructors.map((instr) => ({ id: instr.id, name: instr.name, blocks: [] as AgendaPrintBlock[] }));
      const byId = new Map(cols.map((c) => [c.id, c]));
      const extra: AgendaPrintBlock[] = [];
      for (const item of filtered) {
        if (formatYmd(toDate(item.startsAt)) !== key) continue;
        const b = toBlock(item);
        if (!b) continue;
        const c = item.instructor?.id ? byId.get(item.instructor.id) : undefined;
        (c ? c.blocks : extra).push(b);
      }
      for (const eg of visibleExams) {
        if (formatYmd(toDate(eg.startsAt)) !== key) continue;
        const b = examToBlock(eg);
        if (!b) continue;
        const c = eg.instructorId ? byId.get(eg.instructorId) : undefined;
        (c ? c.blocks : extra).push(b);
      }
      columns = cols.map((c) => ({ key: c.id, label: c.name, blocks: c.blocks }));
      if (extra.length > 0) columns.push({ key: "__extra", label: "Senza istruttore", blocks: extra });
    }

    const totalCount = columns.reduce((sum, c) => sum + c.blocks.length, 0);

    // Etichette leggibili per il riepilogo filtri della stampa.
    const labelLookup: Record<FilterKind, Map<string, string>> = {
      instructor: new Map(instructors.map((i) => [i.id, i.name])),
      vehicle: new Map(vehicles.map((v) => [v.id, v.name])),
      type: new Map(LESSON_TYPE_OPTIONS.map((o) => [o.value, o.label])),
      status: new Map(AGENDA_STATUS_OPTIONS.map((o) => [o.value, o.label])),
    };
    const optionLabels = (kind: FilterKind, ids: string[]) =>
      ids.map((id) => labelLookup[kind].get(id) ?? id);
    const filtersSummary: string[] = [];
    if (instructorFilter.length > 0) filtersSummary.push(`Istruttore: ${optionLabels("instructor", instructorFilter).join(", ")}`);
    if (vehiclesEnabled && vehicleFilter.length > 0) filtersSummary.push(`Veicolo: ${optionLabels("vehicle", vehicleFilter).join(", ")}`);
    if (typeFilter.length > 0) filtersSummary.push(`Tipo: ${optionLabels("type", typeFilter).join(", ")}`);
    if (statusFilter.length > 0) filtersSummary.push(`Stato: ${optionLabels("status", statusFilter).join(", ")}`);
    if (search.trim()) filtersSummary.push(`Ricerca: "${search.trim()}"`);

    const rangeLabel =
      viewMode === "week"
        ? `${formatRangeLabel(weekStart)} ${addDays(weekStart, 6).getFullYear()}`
        : dayFocus.toLocaleDateString("it-IT", { weekday: "long", day: "2-digit", month: "long", year: "numeric" });

    const orientation: "portrait" | "landscape" =
      viewMode === "week" ? "landscape" : dayViewInstructors.length > 4 ? "landscape" : "portrait";

    const generatedAt = new Date(nowTick).toLocaleString("it-IT", {
      day: "2-digit", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit",
    });

    return {
      rangeLabel,
      dayNote: viewMode === "day" ? dayNoteMap.get(formatYmd(dayFocus)) : undefined,
      viewModeLabel: viewMode === "week" ? "Vista settimana" : "Vista giorno",
      filtersSummary,
      generatedAt,
      startHour,
      endHour,
      orientation,
      columns,
      totalCount,
    };
  }, [printOpen, viewMode, viewPrefs.startHour, viewPrefs.endHour, viewPrefs.days, filtered, examGroups, instructors, vehicles, instructorFilter, vehicleFilter, typeFilter, statusFilter, search, dayFocus, weekStart, dayViewInstructors, rangeStart, rangeEnd, todayNormalized, vehiclesEnabled, nowTick, studentNameOrder, dayNoteMap]);

  // REG-620 — stampa "Solo esami": un periodo scelto nel dialog, indipendente
  // dalla vista. Proposto = i giorni che si stanno guardando.
  const examPrintSource = React.useMemo<ExamPrintSource>(() => {
    const parseYmd = (ds: string) => {
      const [y, m, d] = ds.split("-").map(Number);
      return new Date(y, m - 1, d);
    };
    return {
      defaultFrom: formatYmd(rangeStart),
      defaultTo: formatYmd(addDays(rangeEnd, -1)),
      load: async (fromYmd, toYmd) => {
        const from = parseYmd(fromYmd);
        const to = addDays(parseYmd(toYmd), 1);
        let data: AgendaBootstrapPayload;
        if (source) {
          data = await source.fetchBootstrap(from, to);
        } else {
          const params = new URLSearchParams({
            from: from.toISOString(),
            to: to.toISOString(),
            type: "esame",
            limit: "600",
          });
          const response = await fetch(`/api/autoscuole/agenda/bootstrap?${params.toString()}`, {
            cache: "no-store",
          });
          const parsed = (await response.json().catch(() => null)) as
            | { success?: boolean; data?: AgendaBootstrapPayload; message?: string }
            | null;
          if (!response.ok || !parsed?.success || !parsed.data) {
            throw new Error(parsed?.message ?? "Impossibile caricare gli esami.");
          }
          data = parsed.data;
        }
        const licenseByStudentId = new Map(studentLicenseById);
        for (const st of data.students ?? []) {
          if (!st.licenseCategory) continue;
          licenseByStudentId.set(st.id, licenseBlockTag(st.licenseCategory, st.transmission));
        }
        return buildExamPrintDays(data.appointments ?? [], {
          licenseByStudentId,
          nameOrder: studentNameOrder,
        });
      },
    };
  }, [rangeStart, rangeEnd, source, studentLicenseById, studentNameOrder]);

  return (
    <PageWrapper
      title="Agenda"
      subTitle="Agenda guide ed esami."
      hideHero
    >
      <div
        className={cn(
          "space-y-5",
          isAgendaFullscreen ? "fixed inset-0 z-40 overflow-y-auto bg-white px-6 py-4" : "relative w-full",
        )}
        data-testid="autoscuole-agenda-page"
      >
        <div className={cn("mx-auto space-y-5", isAgendaFullscreen ? "max-w-none" : "max-w-7xl")}>
          {!isAgendaFullscreen && (
            <PageHeader
              title="Agenda"
              subtitle={(() => {
                const activeCount = filtered.filter((a) => a.status !== "cancelled").length;
                const todayCount = filtered.filter((a) => {
                  if (a.status === "cancelled") return false;
                  const start = toDate(a.startsAt);
                  return start >= todayNormalized && start < addDays(todayNormalized, 1);
                }).length;
                const periodo = viewMode === "week" ? "questa settimana" : "in giornata";
                return viewMode === "week"
                  ? [`${todayCount} guide oggi`, `${activeCount} ${periodo}`]
                  : [`${activeCount} guide ${periodo}`];
              })()}
            />
          )}
          {tabs}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-3 md:flex-nowrap md:gap-3">
          {/* Date nav */}
          <div className="flex w-full min-w-0 items-center gap-1 md:w-auto">
            <button type="button"
              className="flex size-10 shrink-0 cursor-pointer md:size-[30px] items-center justify-center rounded-full text-[#555] transition-colors hover:bg-[#f2f2f2]"
              onClick={() => viewMode === "week" ? setWeekStart((prev) => addDays(prev, -7)) : setDayFocus((prev) => addDays(prev, -1))}>
              <ChevronLeft className="size-4" />
            </button>
            <span className="min-w-0 flex-1 select-none truncate text-center text-[15px] font-semibold text-foreground md:min-w-[130px] md:flex-none">
              {viewMode === "week"
                ? formatRangeLabel(weekStart)
                : dayFocus.toLocaleDateString("it-IT", { weekday: "short", day: "2-digit", month: "short" })}
            </span>
            <button type="button"
              className="flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#555] transition-colors hover:bg-[#f2f2f2] md:size-[30px]"
              onClick={() => viewMode === "week" ? setWeekStart((prev) => addDays(prev, 7)) : setDayFocus((prev) => addDays(prev, 1))}>
              <ChevronRight className="size-4" />
            </button>
            {/* Su telefono la riga degli strumenti è già piena: «Oggi» chiude
                la riga della data, alto come le frecce. */}
            {renderTodayButton("flex h-10 md:hidden")}
            {/* REG-632: in vista giorno la nota sta accanto alla data. */}
            {viewMode === "day" && dayNoteMap.has(formatYmd(dayFocus)) && (
              <DayNoteChip
                size="lg"
                text={dayNoteMap.get(formatYmd(dayFocus))!}
                onClick={officeNotes ? () => openDayNote(dayFocus) : undefined}
              />
            )}
          </div>

          {/* Scope consorzio (REG-429 Fase 8) — prima del periodo, come nel proto */}
          {consorzioScope && (
            <SegmentedPill
              value={consorzioScope.value}
              onChange={consorzioScope.onChange}
              options={[
                { value: "consorzio", label: "Consorzio" },
                { value: "autoscuola", label: "Autoscuola" },
              ]}
            />
          )}

          {/* Period toggle */}
          <SegmentedPill
            value={viewMode}
            onChange={(v) => setViewMode(v)}
            options={[
              { value: "week", label: "Settimana" },
              { value: "day", label: "Giorno" },
            ]}
          />
          {/* Da tablet in su «Oggi» sta dopo Settimana/Giorno, alto come il segmentato. */}
          {renderTodayButton("hidden md:flex ml-1 py-[11.5px]")}

          <div className="min-w-2 flex-1" />

          {/* Strumenti secondari (legenda, visualizzazione, zoom, schermo
              intero, stampa): solo da tablet in su (design-system §8b). */}
          <div className="hidden md:contents">
          {/* Legenda (icona info, proto) */}
          {source?.toolbarLocked ? (
            <LockedToolbarTip tip="legenda">
              <Info className="size-4" strokeWidth={1.6} />
            </LockedToolbarTip>
          ) : (
            <button
              type="button"
              title="Legenda"
              onClick={() => setLegendOpen(true)}
              className="flex size-[34px] shrink-0 cursor-pointer items-center justify-center rounded-full text-[#888888] transition-colors hover:bg-[#f0f0f0] hover:text-[#222222]"
            >
              <Info className="size-4" strokeWidth={1.6} />
            </button>
          )}

          {/* Visualizzazione (giorni + fascia oraria) — Popover non-modale, così il
              popover del TimePicker annidato scrolla (niente scroll-lock da Dialog). */}
          {source?.toolbarLocked ? (
            <LockedToolbarTip tip="viz">
              <LayoutGrid className="size-4" strokeWidth={1.6} />
            </LockedToolbarTip>
          ) : (
            <PopoverPrimitive.Root open={viewPrefsOpen} onOpenChange={setViewPrefsOpen} modal={false}>
              <PopoverPrimitive.Trigger asChild>
                <button
                  type="button"
                  title="Visualizzazione"
                  className="relative flex size-[34px] shrink-0 cursor-pointer items-center justify-center rounded-full text-[#888888] transition-colors hover:bg-[#f0f0f0] hover:text-[#222222]"
                >
                  <LayoutGrid className="size-4" strokeWidth={1.6} />
                  {(viewPrefs.days.length < 7 || viewPrefs.startHour !== 0 || viewPrefs.endHour !== 24 || viewPrefs.weekMode !== "classic" || columnsByVehicle) && (
                    <span className="absolute right-1 top-1 size-[7px] rounded-full bg-[#111111]" />
                  )}
                </button>
              </PopoverPrimitive.Trigger>
              <PopoverPrimitive.Portal>
                <PopoverPrimitive.Content
                  align="end"
                  sideOffset={8}
                  collisionPadding={8}
                  className="z-[60] w-[320px] rounded-xl border border-[#ebebeb] bg-white p-4 shadow-dropdown outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95"
                >
                  <div className="space-y-4">
                    <div className="text-[15px] font-semibold text-foreground">Visualizzazione</div>
                    {/* Visualizza per: Istruttori / Veicoli — SOLO consorzio
                        (prototipo: "Le colonne dell'agenda diventano i mezzi del
                        consorzio"). Stesso pattern pill della sezione Settimana. */}
                    {consortium && (
                      <div className="space-y-2">
                        <div className="text-[12.5px] font-semibold text-foreground">Visualizza per</div>
                        <div className="flex gap-1 rounded-full bg-white p-[3px] shadow-clay-sink">
                          {([
                            { key: "instructor", label: "Istruttori" },
                            { key: "vehicle", label: "Veicoli" },
                          ] as const).map((opt) => {
                            const on = viewPrefs.columnsBy === opt.key;
                            return (
                              <button
                                key={opt.key}
                                type="button"
                                onClick={() => setViewPrefs((p) => ({ ...p, columnsBy: opt.key }))}
                                className={cn(
                                  "h-7 flex-1 cursor-pointer rounded-full px-2 text-[12px] font-semibold transition-colors duration-200 ease-out",
                                  on ? "bg-[#1e1e1e] text-white shadow-clay-ink-sm" : "text-[#6a6a6a] hover:bg-[#f2f2f2]",
                                )}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                        <p className="text-[11.5px] text-muted-foreground">
                          {viewPrefs.columnsBy === "vehicle"
                            ? "Le colonne dell'agenda diventano i mezzi del consorzio."
                            : "Le colonne dell'agenda diventano gli istruttori del consorzio."}
                        </p>
                      </div>
                    )}
                    <div className="space-y-2">
                      <div className="text-[12.5px] font-semibold text-foreground">Settimana</div>
                      <div className="flex gap-1 rounded-full bg-white p-[3px] shadow-clay-sink">
                        {([
                          { key: "classic", label: "Classica (lun–dom)" },
                          { key: "rolling", label: "7 giorni da oggi" },
                        ] as const).map((opt) => {
                          const on = viewPrefs.weekMode === opt.key;
                          return (
                            <button
                              key={opt.key}
                              type="button"
                              onClick={() => {
                                setViewPrefs((p) => ({ ...p, weekMode: opt.key }));
                                setWeekStart(weekAnchor(new Date(), opt.key));
                              }}
                              className={cn(
                                "h-7 flex-1 cursor-pointer rounded-full px-2 text-[12px] font-semibold transition-colors duration-200 ease-out",
                                on ? "bg-[#1e1e1e] text-white shadow-clay-ink-sm" : "text-[#6a6a6a] hover:bg-[#f2f2f2]",
                              )}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                      <p className="text-[11.5px] text-muted-foreground">
                        &quot;7 giorni da oggi&quot; parte dal giorno corrente invece che da lunedì.
                      </p>
                    </div>
                    <div className="space-y-2">
                      <div className="text-[12.5px] font-semibold text-foreground">Giorni visibili</div>
                      <div className="flex flex-wrap gap-1.5">
                        {WEEKDAY_CHIPS.map(({ dow, label }) => {
                          const on = viewPrefs.days.includes(dow);
                          return (
                            <button
                              key={dow}
                              type="button"
                              onClick={() =>
                                setViewPrefs((p) => {
                                  const next = p.days.includes(dow)
                                    ? p.days.filter((d) => d !== dow)
                                    : [...p.days, dow];
                                  return next.length ? { ...p, days: next } : p;
                                })
                              }
                              className={cn(
                                "h-8 min-w-[44px] cursor-pointer rounded-full px-2.5 text-[12.5px] font-semibold transition-colors",
                                on ? "bg-[#111111] text-white" : "bg-[#f2f2f2] text-[#888888] hover:bg-[#eaeaea]",
                              )}
                            >
                              {label}
                            </button>
                          );
                        })}
                      </div>
                      <p className="text-[11.5px] text-muted-foreground">Nascondi i giorni in cui l&apos;autoscuola è chiusa.</p>
                    </div>
                    <div className="space-y-2">
                      <div className="text-[12.5px] font-semibold text-foreground">Orario visibile</div>
                      <div className="flex items-center gap-2">
                        <span className="text-[13px] text-muted-foreground">Dalle</span>
                        <TimePickerInput
                          value={hourToTime(viewPrefs.startHour)}
                          minuteStep={60}
                          minTime="00:00"
                          maxTime={hourToTime(viewPrefs.endHour - 1)}
                          onChange={(v) => setViewPrefs((p) => ({ ...p, startHour: timeToHour(v) }))}
                        />
                        <span className="text-[13px] text-muted-foreground">alle</span>
                        <TimePickerInput
                          value={hourToTime(viewPrefs.endHour)}
                          minuteStep={60}
                          minTime={hourToTime(viewPrefs.startHour + 1)}
                          maxTime="24:00"
                          onChange={(v) => setViewPrefs((p) => ({ ...p, endHour: timeToHour(v) }))}
                        />
                      </div>
                    </div>
                    <div className="flex items-center justify-end border-t border-[#f0f0f0] pt-3">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="text-[13px] font-semibold"
                        onClick={() => {
                          setViewPrefs(DEFAULT_VIEW_PREFS);
                          setWeekStart(weekAnchor(new Date(), DEFAULT_VIEW_PREFS.weekMode));
                        }}
                      >
                        Ripristina
                      </Button>
                    </div>
                  </div>
                </PopoverPrimitive.Content>
              </PopoverPrimitive.Portal>
            </PopoverPrimitive.Root>
          )}

          {/* Zoom verticale: altezza righe orarie, persistito (vista normale + fullscreen) */}
          {source?.toolbarLocked ? (
            <LockedToolbarTip tip="zoom" className="gap-1 rounded-full border border-[#eeeeee] px-2">
              <ZoomOut className="size-4" strokeWidth={1.7} />
              <span className="select-none text-[12px] font-semibold tabular-nums">100%</span>
              <ZoomIn className="size-4" strokeWidth={1.7} />
            </LockedToolbarTip>
          ) : (
          <div className="flex h-[34px] shrink-0 items-center gap-0.5 rounded-full border border-[#eeeeee] px-1">
            <button
              type="button"
              title="Riduci altezza righe (agenda più compatta)"
              onClick={() => setAgendaZoom((z) => z - AGENDA_ZOOM_STEP)}
              disabled={agendaZoom <= AGENDA_ZOOM_MIN}
              className="flex size-7 cursor-pointer items-center justify-center rounded-full text-[#555] transition-colors hover:bg-[#f2f2f2] disabled:cursor-default disabled:opacity-40"
            >
              <ZoomOut className="size-4" strokeWidth={1.7} />
            </button>
            <span className="min-w-[40px] select-none text-center text-[12px] font-semibold tabular-nums text-[#555]">
              {Math.round(agendaZoom * 100)}%
            </span>
            <button
              type="button"
              title="Aumenta altezza righe"
              onClick={() => setAgendaZoom((z) => z + AGENDA_ZOOM_STEP)}
              disabled={agendaZoom >= AGENDA_ZOOM_MAX}
              className="flex size-7 cursor-pointer items-center justify-center rounded-full text-[#555] transition-colors hover:bg-[#f2f2f2] disabled:cursor-default disabled:opacity-40"
            >
              <ZoomIn className="size-4" strokeWidth={1.7} />
            </button>
          </div>
          )}

          {/* Schermo intero */}
          {source?.toolbarLocked ? (
            <LockedToolbarTip tip="full">
              <Maximize2 className="size-4" strokeWidth={1.6} />
            </LockedToolbarTip>
          ) : (
            <button
              type="button"
              title={isAgendaFullscreen ? "Esci da schermo intero" : "Schermo intero"}
              onClick={toggleAgendaFullscreen}
              className="flex size-[34px] shrink-0 cursor-pointer items-center justify-center rounded-full text-[#888888] transition-colors hover:bg-[#f0f0f0] hover:text-[#222222]"
            >
              {isAgendaFullscreen ? <Minimize2 className="size-4" strokeWidth={1.6} /> : <Maximize2 className="size-4" strokeWidth={1.6} />}
            </button>
          )}

          {/* Stampa agenda — anteprima PDF della vista corrente */}
          {source?.toolbarLocked ? (
            <LockedToolbarTip tip="stampa">
              <Printer className="size-4" strokeWidth={1.6} />
            </LockedToolbarTip>
          ) : (
            <button
              type="button"
              title="Stampa agenda"
              onClick={() => setPrintOpen(true)}
              className="flex size-[34px] shrink-0 cursor-pointer items-center justify-center rounded-full text-[#888888] transition-colors hover:bg-[#f0f0f0] hover:text-[#222222]"
            >
              <Printer className="size-4" strokeWidth={1.6} />
            </button>
          )}

          </div>

          {/* Filtri (menu unico, proto) */}
          {source?.toolbarLocked ? (
            <LockedToolbarTip tip="filtri" className="gap-1.5 px-2">
              <SlidersHorizontal className="size-4" strokeWidth={1.7} />
              <span className="select-none text-[13px] font-medium">Filtri</span>
            </LockedToolbarTip>
          ) : (
            <ToolbarFilters
              groups={[
                {
                  kind: "instructor",
                  label: "Istruttore",
                  title: "Filtra per istruttore",
                  options: instructors.map((item) => ({ value: item.id, label: item.name })),
                  value: instructorFilter,
                },
                ...(vehiclesEnabled
                  ? [
                      {
                        kind: "vehicle",
                        label: "Veicolo",
                        title: "Filtra per veicolo",
                        options: vehicles.map((item) => ({ value: item.id, label: item.name })),
                        value: vehicleFilter,
                      },
                    ]
                  : []),
                {
                  kind: "type",
                  label: "Tipo",
                  title: "Filtra per tipo",
                  options: LESSON_TYPE_OPTIONS.map((option) => ({
                    value: option.value,
                    label: option.label,
                  })),
                  value: typeFilter,
                },
                {
                  kind: "status",
                  label: "Stato",
                  title: "Filtra per stato",
                  options: AGENDA_STATUS_OPTIONS,
                  value: statusFilter,
                },
              ]}
              onApply={(kind, value) => applyFilter(kind as FilterKind, value)}
              onClearAll={() => {
                setInstructorFilter([]);
                setVehicleFilter([]);
                setTypeFilter([]);
                setStatusFilter([]);
              }}
            />
          )}

          {/* Cerca (espandibile, proto) */}
          {source?.toolbarLocked ? (
            <LockedToolbarTip tip="cerca">
              <Search className="size-4" strokeWidth={1.7} />
            </LockedToolbarTip>
          ) : (
            <ExpandingSearch
              open={searchOpen}
              onOpenChange={setSearchOpen}
              value={search}
              onChange={setSearch}
              placeholder="Cerca in agenda…"
            />
          )}

          {/* CTA */}
          <div>
            <DropdownMenu open={plusMenuOpen} onOpenChange={setPlusMenuOpen}>
              <DropdownMenuTrigger asChild>
                {/* REG-776: la CTA dell'agenda è un Button come le altre (capsula nera con volume). */}
                <Button
                  type="button"
                  size="bare"
                  ref={plusBtnRef}
                  title="Inserisci a mano"
                  aria-label="Inserisci a mano"
                  className="size-[38px]"
                >
                  <Plus className="size-[18px]" strokeWidth={2.2} />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52 rounded-[12px] shadow-dropdown">
                {source?.menu ? (
                  <>
                    {source.menu.items.map((entry) =>
                      entry.tip ? (
                        <LockedPlusItem
                          key={entry.key}
                          tip={entry.tip}
                          icon={entry.icon}
                          label={entry.label}
                          locked={false}
                          onSelect={() => {
                            setPlusMenuOpen(false);
                            entry.onSelect();
                          }}
                        />
                      ) : (
                      <button
                        key={entry.key}
                        type="button"
                        className="flex w-full items-center gap-2.5 rounded-[8px] px-3.5 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-[#f7f7f7] cursor-pointer"
                        onClick={() => {
                          setPlusMenuOpen(false);
                          entry.onSelect();
                        }}
                      >
                        {entry.icon}
                        {entry.label}
                      </button>
                      ),
                    )}
                    {source.menu.locked?.length ? (
                      <>
                        {source.menu.items.length ? (
                          <div className="my-1.5 h-px bg-[#f0f0f0]" />
                        ) : null}
                        {source.menu.locked.map((entry) => (
                          <React.Fragment key={entry.key}>
                            {entry.separatorBefore ? (
                              <div className="my-1.5 h-px bg-[#f0f0f0]" />
                            ) : null}
                            {/* Ogni voce bloccata ha il suo cartello: vedi LockedPlusTip. */}
                            <LockedPlusItem
                              tip={entry.key as PlusTipKey}
                              icon={entry.icon}
                              label={entry.label}
                            />
                          </React.Fragment>
                        ))}
                      </>
                    ) : null}
                  </>
                ) : (
                <>
                <button
                  type="button"
                  className="flex w-full items-center gap-2.5 rounded-[8px] px-3.5 py-2.5 text-sm font-medium text-foreground hover:bg-[#f7f7f7] transition-colors cursor-pointer"
                  onClick={() => { setPlusMenuOpen(false); anchorFromPlus(); setForm((prev) => ({ ...prev, day: prev.day || formatYmd(newEventDay()) })); setCreateOpen(true); }}
                >
                  {/* L'appuntamento ha la sua icona (il veicolo), non il "+"
                      generico del bottone che apre questo menu. */}
                  <Car className="size-4 text-foreground" strokeWidth={1.7} />
                  Appuntamento
                </button>
                <button
                  type="button"
                  className="flex w-full items-center gap-2.5 rounded-[8px] px-3.5 py-2.5 text-sm font-medium text-foreground hover:bg-[#f7f7f7] transition-colors cursor-pointer"
                  onClick={() => { setPlusMenuOpen(false); anchorFromPlus(); setExamForm({ date: formatYmd(newEventDay()), time: "09:00", duration: "60", timeSet: true, instructorId: "", coInstructorIds: [], studentIds: [], note: "", examiners: [] }); setExamStudentSearch(""); setExamDialogOpen(true); }}
                >
                  <GraduationCap className="size-4 text-foreground" strokeWidth={1.7} />
                  Esame
                </button>
                <button
                  type="button"
                  className="flex w-full items-center gap-2.5 rounded-[8px] px-3.5 py-2.5 text-sm font-medium text-foreground hover:bg-[#f7f7f7] transition-colors cursor-pointer"
                  onClick={() => { setPlusMenuOpen(false); anchorFromPlus(); setBlockKind("generic"); setBlockForm({ instructorId: instructors[0]?.id ?? "", date: formatYmd(newEventDay()), startTime: "09:00", duration: "60", reason: "", description: "", recurring: false, recurringWeeks: 12 }); setBlockEditId(null); setBlockDialogOpen(true); }}
                >
                  <Ban className="size-4 text-foreground" strokeWidth={1.7} />
                  Evento bloccante
                </button>
                <button
                  type="button"
                  className="flex w-full items-center gap-2.5 rounded-[8px] px-3.5 py-2.5 text-sm font-medium text-foreground hover:bg-[#f7f7f7] transition-colors cursor-pointer"
                  onClick={() => { setPlusMenuOpen(false); anchorFromPlus(); setBlockKind("theory"); setBlockForm({ instructorId: instructors[0]?.id ?? "", date: formatYmd(newEventDay()), startTime: "09:00", duration: "120", reason: "", description: "", recurring: false, recurringWeeks: 12 }); setBlockEditId(null); setBlockDialogOpen(true); }}
                >
                  <BookOpen className="size-4 text-foreground" strokeWidth={1.7} />
                  Lezione teorica
                </button>
                {groupLessonsEnabled && (
                  <button
                    type="button"
                    className="flex w-full items-center gap-2.5 rounded-[8px] px-3.5 py-2.5 text-sm font-medium text-foreground hover:bg-[#f7f7f7] transition-colors cursor-pointer"
                    onClick={() => { setPlusMenuOpen(false); anchorFromPlus(); setCreateGroupLessonOpen(true); }}
                  >
                    <Users className="size-4 text-foreground" strokeWidth={1.7} />
                    Guida di gruppo
                  </button>
                )}
                <div className="my-1 border-t border-[#f0f0f0]" />
                {officeNotes && (
                  <button
                    type="button"
                    data-testid="plus-menu-day-note"
                    className="flex w-full items-center gap-2.5 rounded-[8px] px-3.5 py-2.5 text-sm font-medium text-foreground hover:bg-[#f5f5f5] transition-colors cursor-pointer"
                    onClick={() => { setPlusMenuOpen(false); openDayNote(viewMode === "day" ? dayFocus : null); }}
                  >
                    <NotebookPen className="size-4 text-[#5c554c]" strokeWidth={1.7} />
                    Nota del giorno
                  </button>
                )}
                {viewMode === "day" && holidaySet.has(formatYmd(dayFocus)) ? (
                  <button
                    type="button"
                    className="flex w-full items-center gap-2.5 rounded-[8px] px-3.5 py-2.5 text-sm font-medium text-[#c13515] hover:bg-red-50 transition-colors cursor-pointer"
                    onClick={() => { setPlusMenuOpen(false); setRemoveHolidayDate(dayFocus); setRemoveHolidayDialogOpen(true); }}
                  >
                    <Ban className="size-4" strokeWidth={1.7} />
                    Rimuovi festivo
                  </button>
                ) : (
                  <button
                    type="button"
                    className="flex w-full items-center gap-2.5 rounded-[8px] px-3.5 py-2.5 text-sm font-medium text-[#d97706] hover:bg-[#fffbeb] transition-colors cursor-pointer"
                    onClick={() => { setPlusMenuOpen(false); setHolidayModalInitialDate(viewMode === "day" ? dayFocus : null); setHolidayModalOpen(true); }}
                  >
                    <Ban className="size-4" strokeWidth={1.7} />
                    Segna festivo
                  </button>
                )}
                </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {outOfAvailAppointments.length > 0 && (
          <div className="flex items-center justify-between gap-3 rounded-[12px] bg-[#f7f8fa] px-4 py-3">
            <div className="flex min-w-0 items-center gap-3">
              <AlertTriangle className="size-[18px] shrink-0 text-[#d97706]" strokeWidth={1.8} />
              <div className="min-w-0">
                <p className="text-[13px] font-semibold text-foreground">
                  {outOfAvailAppointments.length} guid{outOfAvailAppointments.length === 1 ? "a" : "e"} fuori
                  disponibilità
                </p>
                <p className="text-[12px] font-medium leading-snug text-[#929292]">
                  Prenotate fuori dagli orari di disponibilità dell&apos;istruttore.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOutOfAvailSheetOpen(true)}
              className="flex shrink-0 cursor-pointer select-none items-center justify-center rounded-full bg-[#111111] px-4 py-2 text-[13px] font-semibold text-white transition-colors hover:bg-[#2b2b2b]"
            >
              Gestisci
            </button>
          </div>
        )}

        <OutOfAvailabilitySheet
          open={outOfAvailSheetOpen}
          onOpenChange={setOutOfAvailSheetOpen}
          appointments={outOfAvailAppointments}
          onActionComplete={() => {
            loadOutOfAvailability();
            load({ silent: true });
          }}
        />

        <EditAppointmentDialog
          open={editAppointmentTarget !== null}
          onOpenChange={(open) => {
            if (!open) { setEditAppointmentTarget(null); setEditDraft(null); setEditSlotPatch(null); }
          }}
          appointment={editAppointmentTarget}
          anchor={null}
          onDraftChange={setEditDraft}
          slotPatch={editSlotPatch}
          instructors={instructors}
          vehicles={vehicles.map((v) => ({
            id: v.id,
            name: v.name,
            licenseCategory: v.licenseCategory,
            transmission: v.transmission,
            assignedInstructorId: v.assignedInstructorId,
            poolInstructorIds: v.poolInstructorIds,
          }))}
          vehiclesEnabled={vehiclesEnabled}
          followCarRules={followCarRules}
          locations={agendaLocations}
          onSuccess={() => {
            load({ silent: true });
          }}
        />
        <GroupLessonManageDialog
          open={manageGroupLessonId !== null}
          onOpenChange={(open) => { if (!open) setManageGroupLessonId(null); }}
          groupLessonId={manageGroupLessonId}
          instructors={instructors.map((i) => ({ id: i.id, name: i.name }))}
          vehicles={vehicles.map((v) => ({ id: v.id, name: v.name }))}
          vehiclesEnabled={vehiclesEnabled}
          onChanged={() => { load({ silent: true }); }}
        />
        <CancelAppointmentDialog
          target={cancelDialogTarget}
          busy={cancelDialogBusy}
          onClose={() => { if (!cancelDialogBusy) setCancelDialogTarget(null); }}
          onAnnul={(opts) => void handleAnnulConfirm(opts)}
          onRemove={(opts) => void handleRemoveConfirm(opts)}
        />
        <GroupLessonCreateDialog
          open={createGroupLessonOpen}
          onOpenChange={(open) => { setCreateGroupLessonOpen(open); if (!open) { setGroupLessonPrefill(null); setGroupDraft(null); setGroupSlotPatch(null); } }}
          anchor={popoverAnchor}
          onDraftChange={setGroupDraft}
          slotPatch={groupSlotPatch}
          instructors={instructors.map((i) => ({ id: i.id, name: i.name }))}
          vehiclesEnabled={vehiclesEnabled}
          followCarRules={followCarRules}
          locations={agendaLocations}
          defaultDate={groupLessonPrefill?.date ?? formatYmd(newEventDay())}
          defaultTime={groupLessonPrefill?.time ?? null}
          defaultInstructorId={groupLessonPrefill?.instructorId ?? null}
          onCreated={() => { load({ silent: true }); }}
        />

        <AgendaPrintDialog
          open={printOpen}
          data={agendaPrintData}
          exams={examPrintSource}
          onClose={() => setPrintOpen(false)}
        />

        {/* Slot menu — click on an empty agenda slot (Google Calendar style) */}
        {slotMenu && typeof document !== "undefined" && createPortal(
          (() => {
            const MENU_WIDTH = 248;
            const MENU_HEIGHT = groupLessonsEnabled ? 236 : 200;
            // Anchor beside the clicked column, aligned with the ghost block;
            // flip to the left side when there is no room on the right.
            let left = slotMenu.colRight + 10;
            if (left + MENU_WIDTH > window.innerWidth - 8) left = slotMenu.colLeft - MENU_WIDTH - 10;
            left = Math.max(8, left);
            const top = Math.max(8, Math.min(slotMenu.ghostTop - 4, window.innerHeight - MENU_HEIGHT - 8));
            const instructorName = slotMenu.instructorId
              ? instructors.find((i) => i.id === slotMenu.instructorId)?.name ?? null
              : null;
            const closeAnd = (fn: () => void) => {
              // Anchor al CENTRO della colonna del ghost: CreateEventPopover la
              // riconosce (data-agenda-col-day) e si affianca sul lato più libero.
              setPopoverAnchor({ x: (slotMenu.colLeft + slotMenu.colRight) / 2, y: Math.max(80, Math.min(slotMenu.ghostTop - 8, window.innerHeight - 420)) });
              setSlotMenu(null);
              fn();
            };
            const options: Array<{ key: string; label: string; icon: React.ReactNode; onSelect: () => void }> =
              source?.menu
              ? source.menu.items.map((entry) => ({
                  key: entry.key,
                  label: entry.label,
                  icon: entry.icon,
                  onSelect: () =>
                    closeAnd(() =>
                      entry.onSelect({
                        ymd: slotMenu.ymd,
                        time: slotMenu.time,
                        instructorId: slotMenu.instructorId ?? null,
                      }),
                    ),
                }))
              : [
              {
                key: "appointment",
                label: "Appuntamento",
                icon: <Car className="size-4 text-foreground" strokeWidth={1.7} />,
                onSelect: () => closeAnd(() => {
                  setForm((prev) => ({ ...prev, day: slotMenu.ymd, time: slotMenu.time, instructorId: slotMenu.instructorId ?? prev.instructorId }));
                  setCreateOpen(true);
                }),
              },
              {
                key: "exam",
                label: "Esame",
                icon: <GraduationCap className="size-4 text-foreground" strokeWidth={1.7} />,
                onSelect: () => closeAnd(() => {
                  setExamForm({ date: slotMenu.ymd, time: slotMenu.time, duration: "60", timeSet: true, instructorId: slotMenu.instructorId ?? "", coInstructorIds: [], studentIds: [], note: "", examiners: [] });
                  setExamStudentSearch("");
                  setExamDialogOpen(true);
                }),
              },
              {
                key: "block",
                label: "Evento bloccante",
                icon: <Ban className="size-4 text-foreground" strokeWidth={1.7} />,
                onSelect: () => closeAnd(() => {
                  setBlockKind("generic");
                  setBlockForm({ instructorId: slotMenu.instructorId ?? instructors[0]?.id ?? "", date: slotMenu.ymd, startTime: slotMenu.time, duration: "60", reason: "", description: "", recurring: false, recurringWeeks: 12 });
                  setBlockEditId(null);
                  setBlockDialogOpen(true);
                }),
              },
              {
                key: "theory",
                label: "Lezione teorica",
                icon: <BookOpen className="size-4 text-foreground" strokeWidth={1.7} />,
                onSelect: () => closeAnd(() => {
                  setBlockKind("theory");
                  setBlockForm({ instructorId: slotMenu.instructorId ?? instructors[0]?.id ?? "", date: slotMenu.ymd, startTime: slotMenu.time, duration: "120", reason: "", description: "", recurring: false, recurringWeeks: 12 });
                  setBlockEditId(null);
                  setBlockDialogOpen(true);
                }),
              },
              ...(groupLessonsEnabled ? [{
                key: "group",
                label: "Guida di gruppo",
                icon: <Users className="size-4 text-foreground" strokeWidth={1.7} />,
                onSelect: () => closeAnd(() => {
                  setGroupLessonPrefill({ date: slotMenu.ymd, time: slotMenu.time, instructorId: slotMenu.instructorId });
                  setCreateGroupLessonOpen(true);
                }),
              }] : []),
            ];
            return (
              <div
                className="fixed inset-0 z-[60]"
                onClick={() => setSlotMenu(null)}
                onContextMenu={(e) => { e.preventDefault(); setSlotMenu(null); }}
                onWheel={() => setSlotMenu(null)}
              >
                <motion.div
                  initial={{ opacity: 0, scale: 0.96, y: -4 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  transition={{ duration: 0.12, ease: "easeOut" }}
                  className="absolute rounded-[12px] border border-border bg-white p-1.5 shadow-dropdown"
                  style={{ left, top, width: MENU_WIDTH }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="mb-1 border-b border-border/60 px-2.5 pb-2 pt-1.5">
                    <div className="text-xs font-semibold capitalize text-foreground">
                      {slotMenu.day.toLocaleDateString("it-IT", { weekday: "long", day: "2-digit", month: "long" })}
                    </div>
                    <div className="mt-0.5 text-[11px] text-muted-foreground">
                      Ore {slotMenu.time}{instructorName ? ` · ${instructorName}` : ""}
                    </div>
                  </div>
                  {options.map((option) => (
                    <button
                      key={option.key}
                      type="button"
                      className="flex w-full cursor-pointer items-center gap-2.5 rounded-[8px] px-3 py-2 text-xs font-medium text-foreground transition-colors hover:bg-gray-50"
                      onClick={option.onSelect}
                    >
                      {option.icon}
                      {option.label}
                    </button>
                  ))}
                  {source?.menu?.locked?.length ? (
                    <>
                      <div className="my-1 h-px bg-[#f0f0f0]" />
                      {source.menu.locked.map((entry) => (
                        <React.Fragment key={entry.key}>
                          {entry.separatorBefore ? (
                            <div className="my-1 h-px bg-[#f0f0f0]" />
                          ) : null}
                          <LockedPlusItem
                            tip={entry.key as PlusTipKey}
                            icon={entry.icon}
                            label={entry.label}
                            compact
                          />
                        </React.Fragment>
                      ))}
                    </>
                  ) : null}
                </motion.div>
              </div>
            );
          })(),
          document.body,
        )}
        </div>

        {loading ? (
          <AgendaGridSkeleton columns={viewMode === "week" ? 7 : 4} />
        ) : (<FadeIn>
        <div className={source?.overlay ? "relative" : undefined}>
        <div className={source?.overlay?.blur ? "pointer-events-none select-none blur-[3px]" : undefined}>

        {/* ── WEEKLY VIEW (istruttori, o veicoli per il consorzio) ── */}
        {viewMode === "week" && (() => {
          // Le righe di disponibilità arrivano dal server in ordine alfabetico:
          // qui passano per l'ordine custom dell'autoscuola (REG-449).
          const weekInstructorsAll = [
            ...(instructorAvailability.length > 0
              ? instructorAvailability
              : instructors.map((i) => ({ instructorId: i.id, instructorName: i.name, days: {} as Record<string, Array<{ startMinutes: number; endMinutes: number }>> }))),
          ].sort(columnOrderComparator);
          // Filtro istruttori attivo → solo le colonne selezionate.
          const weekInstructorCols = instructorFilter.length > 0
            ? weekInstructorsAll.filter((i) => instructorFilter.includes(i.instructorId))
            : weekInstructorsAll;
          // Vista Veicoli (consorzio): stesse strutture-colonna degli istruttori
          // ma con id "veh:<id>" (i ghost/click/drag distinguono dal prefisso) e
          // nessuna banda di disponibilità (days vuoto). La colonna "Senza mezzo"
          // compare solo se serve (blocchi senza veicolo, draft/richiesta senza
          // mezzo assegnato) — nel prototipo non esiste, qui evita blocchi persi.
          const weekVehicleColsBase = (vehicleFilter.length > 0
            ? vehicles.filter((v) => vehicleFilter.includes(v.id))
            : vehicles
          ).map((v) => ({
            instructorId: `veh:${v.id}`,
            instructorName: v.name,
            days: {} as Record<string, Array<{ startMinutes: number; endMinutes: number }>>,
          }));
          const unassignedNeeded =
            columnsByVehicle &&
            (appointmentsByDay.some((list) => list.some((a) => !a.vehicle?.id)) ||
              (draftGhost !== null && draftGhost.vehicleId === null) ||
              multiGhosts.some((g) => g.vehicleId === null) ||
              (guideRequest !== null && guideDraft !== null && guideDraft.vehicleId === null));
          const weekVehicleCols = unassignedNeeded
            ? [
                ...weekVehicleColsBase,
                {
                  instructorId: "veh:__none__",
                  instructorName: "Senza mezzo",
                  days: {} as Record<string, Array<{ startMinutes: number; endMinutes: number }>>,
                },
              ]
            : weekVehicleColsBase;
          const weekInstructors = columnsByVehicle ? weekVehicleCols : weekInstructorCols;
          const instrCount = Math.max(1, weekInstructors.length);
          // REG-632: riga in più sotto la data (nota del giorno o nome del
          // festivo) solo nelle settimane che ne hanno bisogno.
          const weekHasDayNotes = days.some((d) => dayNoteMap.has(formatYmd(d)) || holidaySet.get(formatYmd(d)));
          const totalCols = instrCount * days.length; // sotto-colonne per i giorni visibili

          return (
          <div className={cn("relative transition-opacity duration-200", refreshing && "opacity-60")} style={{ height: agendaGridHeight, minHeight: 400 }}>
            <div className={cn("flex flex-col overflow-hidden bg-white", agendaFrameClass)} style={{ height: "100%", ...agendaFrameStyle }}>
              {/* Fixed header — scrolls horizontally in sync with body */}
              <div className="overflow-hidden border-b border-border shrink-0" data-agenda-header-wrap>
                <div className="min-w-max bg-white" style={{ display: "grid", gridTemplateColumns: fsCols(totalCols) ?? `56px repeat(${totalCols}, minmax(80px, 1fr))` }}>
                {/* Day header row spanning instructor columns */}
                {/* Angolo in alto a sinistra: sticky left così resta ancorato sopra il time gutter durante lo scroll orizzontale */}
                <div className="sticky left-0 z-40 bg-white row-span-2" />
                {days.map((day) => {
                  const isDayToday = day.getTime() === todayNormalized.getTime();
                  const dayHolidayLabel = holidaySet.get(formatYmd(day));
                  const isDayHoliday = dayHolidayLabel !== undefined;
                  const isWeekendDay = day.getDay() === 0 || day.getDay() === 6;
                  const dayNoteText = dayNoteMap.get(formatYmd(day));
                  return (
                    <div
                      key={`day-${day.toISOString()}`}
                      data-agenda-day-header={formatYmd(day)}
                      className={cn(
                        "relative flex cursor-pointer flex-col items-center gap-px border-l border-[#eeeeee] transition-colors hover:bg-[#f7f7f7]",
                        // Con la riga in più tutte le colonne partono dall'alto:
                        // giorno e data restano allineati fra colonne.
                        weekHasDayNotes ? "h-[70px] justify-start pt-[7px]" : "h-[52px] justify-center",
                        isDayHoliday ? "bg-[#fffcf0]" : isWeekendDay ? "bg-[#fafafa]" : "bg-white",
                      )}
                      style={{ gridColumn: `span ${instrCount}` }}
                      onClick={() => { setDayFocus(normalizeDay(day)); setViewMode("day"); }}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        setDayHeaderMenu({ x: e.clientX, y: e.clientY, day: normalizeDay(day) });
                      }}
                    >
                      <span className={cn("text-[10px] font-semibold uppercase tracking-[0.5px]", isDayHoliday ? "text-amber-500" : "text-[#aaaaaa]")}>
                        {day.toLocaleDateString("it-IT", { weekday: "short" })}
                      </span>
                      {/* REG-631: il mese su ogni colonna («lun 16 nov»): il
                          numero comanda, il mese lo segue più leggero. */}
                      <span
                        data-testid="agenda-day-date"
                        className={cn(
                          "flex h-[26px] items-baseline justify-center gap-[3px] rounded-full px-2 leading-[26px]",
                          isDayToday ? "bg-[#222222] text-white" : isDayHoliday ? "text-amber-600" : isWeekendDay ? "text-[#999999]" : "text-foreground",
                        )}
                      >
                        <span className="text-[13px] font-bold tabular-nums">{day.getDate()}</span>
                        <span
                          className={cn(
                            "text-[11px] font-medium",
                            isDayToday ? "text-white/70" : isDayHoliday ? "text-amber-500" : "text-[#9a9a9a]",
                          )}
                        >
                          {day.toLocaleDateString("it-IT", { month: "short" })}
                        </span>
                      </span>
                      {dayNoteText ? (
                        <DayNoteChip
                          text={dayNoteText}
                          onClick={officeNotes ? () => openDayNote(day) : undefined}
                        />
                      ) : isDayHoliday && weekHasDayNotes ? (
                        // Nome del festivo nella stessa riga della nota, ma in
                        // ambra maiuscolo: mai sovrapposto al giorno.
                        <span title={dayHolidayLabel || "Festivo"} className="mt-[5px] block max-w-[calc(100%-10px)] truncate text-[9px] font-semibold uppercase leading-none tracking-[0.4px] text-amber-500">
                          {dayHolidayLabel || "festivo"}
                        </span>
                      ) : isDayHoliday ? (
                        <span className="absolute right-1.5 top-1 text-[9px] font-semibold uppercase tracking-[0.3px] text-amber-500">festivo</span>
                      ) : null}
                    </div>
                  );
                })}
                {/* Sub-headers within each day: istruttori (avatar) o veicoli
                    (chip camion, dal prototipo consorzio) */}
                {days.map((day) =>
                  weekInstructors.map((instr, idx) => {
                    const tint = tintFor(instr.instructorId, idx);
                    const initials = instr.instructorName.split(" ").map((w) => w[0]).join("").toUpperCase().slice(0, 2);
                    return (
                      <div key={`${day.toISOString()}-${instr.instructorId}`} className={cn("flex min-w-0 flex-col items-center gap-0.5 py-1.5 border-l", idx === 0 ? "border-[#dddddd]" : "border-[#f0f0f0]")}>
                        {columnsByVehicle ? (
                          <div className="flex size-5 items-center justify-center rounded-full bg-[#f0f0f0]">
                            <Truck className="size-3 text-[#6a6a6a]" strokeWidth={1.8} />
                          </div>
                        ) : (
                          <UserPhotoCircle instructorId={instr.instructorId} size={20}>
                            <div className={cn("flex size-5 items-center justify-center rounded-full text-[8px] font-bold", tint.avatarClass)} style={tint.avatarStyle}>{initials}</div>
                          </UserPhotoCircle>
                        )}
                        {/* w-0 + min-w-full: l'etichetta NON contribuisce alla larghezza
                            intrinseca della traccia — l'header è una griglia separata dal
                            corpo (sincronizzata solo nello scroll) e i nomi veicolo lunghi
                            la disallineavano dalle colonne reali (bug QA Tiziano 07/09). */}
                        <div className="w-0 min-w-full px-0.5">
                          <span className="block truncate text-center text-[9px] font-medium text-muted-foreground">
                            {columnsByVehicle ? instr.instructorName : instr.instructorName.split(" ")[0]}
                          </span>
                        </div>
                      </div>
                    );
                  })
                )}
                </div>
              </div>

              {/* Exam banners row — sticky between header and body */}
              {examGroups.length > 0 && (
                <div className="overflow-hidden border-b border-violet-100 shrink-0" data-agenda-exam-wrap>
                  <div className="min-w-max" style={{ display: "grid", gridTemplateColumns: fsCols(totalCols) ?? `56px repeat(${totalCols}, minmax(80px, 1fr))` }}>
                    {/* Cella gutter esami: sticky left, allineata al time gutter del corpo */}
                    <div className="sticky left-0 z-40 bg-white" />
                    {days.map((day, dayIdx) => {
                      const dateKey = formatYmd(day);
                      const dayExams = examGroups.filter((eg) => formatYmd(toDate(eg.startsAt)) === dateKey);
                      return (
                        <div
                          key={`exam-banner-${dateKey}`}
                          className="border-l border-border/40"
                          style={{ gridColumn: `${2 + dayIdx * instrCount} / span ${instrCount}` }}
                        >
                          {dayExams.length > 0 ? (
                            /* w-0 + min-w-full: le pastiglie NON contribuiscono alla
                               larghezza intrinseca delle tracce. Questa banda è una
                               griglia SEPARATA da quella del corpo (condividono solo il
                               template e lo scroll): un giorno con più esami chiedeva —
                               via max-content di un flex-wrap, che è la somma delle
                               pastiglie su UNA riga — colonne più larghe qui che là, e la
                               banda del mercoledì finiva sopra il giovedì (segnalazione
                               Solferino, 03/10/2026: banda 3279px contro 1736px del
                               corpo). Stesso rimedio delle etichette istruttore
                               nell'header, e flex-col perché impilate lo erano già. */
                            <div className="w-0 min-w-full">
                            <div className="flex flex-col gap-0.5 px-1 py-0.5">
                              {dayExams.map((eg) => {
                                const egStart = toDate(eg.startsAt);
                                const examHasTime = Boolean(eg.endsAt);
                                const egEnd = eg.endsAt ? toDate(eg.endsAt) : new Date(egStart.getTime() + 3600000);
                                return (
                                  <button
                                    key={`exam-hdr-${eg.key}`}
                                    type="button"
                                    onClick={() => { setExamPanelGroup(eg); setExamPanelStudentSearch(""); }}
                                    className="flex w-full min-w-0 items-center justify-center gap-1.5 rounded-lg border border-violet-200 bg-violet-50 px-2 py-1 text-[9px] font-semibold text-violet-700 hover:bg-violet-100 transition-colors cursor-pointer"
                                  >
                                    <GraduationCap className="size-3 shrink-0" />
                                    <span className="truncate">Esame {examHasTime ? formatTimeRange(egStart, egEnd) : "· orario da definire"}</span>
                                    <span className="shrink-0 text-violet-500">{(() => { const n = eg.appointments.filter((a) => !isExamPlaceholder(a)).length; return n === 0 ? "· vuoto" : `· ${n} all.`; })()}</span>
                                  </button>
                                );
                              })}
                            </div>
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Scrollable body — syncs horizontal scroll with header + exam row */}
              <div className="overflow-auto flex-1" ref={calendarScrollRef} onScroll={(e) => {
                const parent = e.currentTarget.parentElement;
                const headerWrap = parent?.querySelector<HTMLElement>("[data-agenda-header-wrap]");
                const examWrap = parent?.querySelector<HTMLElement>("[data-agenda-exam-wrap]");
                if (headerWrap) headerWrap.scrollLeft = e.currentTarget.scrollLeft;
                if (examWrap) examWrap.scrollLeft = e.currentTarget.scrollLeft;
              }}>

              {/* Calendar body */}
              <div className="min-w-max" style={{ display: "grid", gridTemplateColumns: fsCols(totalCols) ?? `56px repeat(${totalCols}, minmax(80px, 1fr))` }}>
                {/* Time gutter — sticky left (sticky basta come containing block per gli hour-mark assoluti; niente `relative` che sovrascriverebbe lo sticky) */}
                <div className="sticky left-0 z-40 border-r border-[#eeeeee] bg-[#fafafa]" style={{ height: calendarHeight }}>
                  {hourMarks.map((hour) => (
                    <div key={hour} className="absolute left-0 right-0 flex items-start" style={{ top: (hour - DAY_START_HOUR) * 60 * PIXELS_PER_MINUTE }}>
                      <span className={cn("w-full pr-2 text-right text-[11px] font-semibold leading-none text-[#525252]", hourUnderNowLabel(hour, true) && "invisible")}>{`${pad(hour)}:00`}</span>
                    </div>
                  ))}
                  {/* Now label */}
                  {(() => {
                    const now = new Date(nowTick);
                    const mins = now.getHours() * 60 + now.getMinutes() - DAY_START_HOUR * 60;
                    if (mins < 0 || mins > totalMinutes) return null;
                    return (
                      <div className="absolute left-0 right-0 z-20 flex items-center" style={{ top: mins * PIXELS_PER_MINUTE }}>
                        <span className="w-full pr-1 text-right text-[10px] font-semibold tabular-nums text-red-500">{`${pad(now.getHours())}:${pad(now.getMinutes())}`}</span>
                      </div>
                    );
                  })()}
                </div>

                {/* Day × Instructor columns */}
                {days.map((day, dayIndex) => {
                  const dayStart = new Date(day);
                  dayStart.setHours(DAY_START_HOUR, 0, 0, 0);
                  const dayEnd = new Date(day);
                  dayEnd.setHours(DAY_END_HOUR, 0, 0, 0);
                  const dateKey = formatYmd(day);
                  const isDayToday = day.getTime() === todayNormalized.getTime();
                  const now = new Date(nowTick);
                  const nowMinutes = now.getHours() * 60 + now.getMinutes() - DAY_START_HOUR * 60;
                  const showNowLine = isDayToday && nowMinutes >= 0 && nowMinutes <= totalMinutes;
                  const dayAppts = appointmentsByDay[dayIndex] ?? [];
                  const isColumnHoliday = holidaySet.has(dateKey);

                  return weekInstructors.map((instr, instrIdx) => {
                    const tint = tintFor(instr.instructorId, instrIdx);
                    const ranges = instr.days[dateKey] ?? [];
                    // Vista Veicoli: i blocchi cadono nella colonna del LORO
                    // mezzo (senza mezzo → colonna "Senza mezzo", se presente).
                    const instrAppts = dayAppts.filter((a) =>
                      columnsByVehicle
                        ? `veh:${a.vehicle?.id ?? "__none__"}` === instr.instructorId
                        : appointmentBelongsToInstructor(a, instr.instructorId),
                    );

                    return (
                      <div
                        key={`${day.toISOString()}-${instr.instructorId}`}
                        className={cn("relative cursor-pointer border-l", isColumnHoliday && instrIdx === 0 ? "overflow-visible" : "overflow-hidden", instrIdx === 0 ? "border-gray-400" : "border-border/30", isColumnHoliday ? "bg-[#fffbf3]" : isDayToday ? "bg-yellow-50/20" : "")}
                        style={{ height: calendarHeight }}
                        data-agenda-col-day={dateKey}
                        data-agenda-col-instructor={instr.instructorId}
                        onClick={(event) => openSlotMenu(event, day, instr.instructorId)}
                      >
                        {renderSlotGhost(day, instr.instructorId)}
                        {renderGuideRequestGhost(day, instr.instructorId)}
                        {renderCancelledBlocks(day, instr.instructorId, true)}
                        {renderDraftGhost(day, instr.instructorId)}
                        {renderMultiGhosts(day, instr.instructorId)}
                        {isColumnHoliday && instrIdx === 0 && (
                          <div className="pointer-events-none sticky top-3 z-20 flex justify-center">
                            <button
                              type="button"
                              title="Rimuovi festivo"
                              className="group pointer-events-auto flex size-8 cursor-pointer items-center justify-center rounded-full bg-white shadow-[0_2px_8px_rgba(0,0,0,0.08)] ring-1 ring-amber-200/70 transition-colors hover:ring-amber-300"
                              onClick={(e) => {
                                e.stopPropagation();
                                setRemoveHolidayDate(normalizeDay(day));
                                setRemoveHolidayDialogOpen(true);
                              }}
                            >
                              <span className="text-[18px] leading-none group-hover:hidden" aria-hidden>🌴</span>
                              <X className="hidden size-[18px] text-amber-600 group-hover:block" strokeWidth={2.2} />
                            </button>
                          </div>
                        )}
                        {/* Availability bands — offset e clip alla finestra oraria visibile
                            (startMinutes è da mezzanotte, la griglia parte da DAY_START_HOUR). */}
                        {ranges.map((range, ri) => {
                          const s = Math.max(range.startMinutes, DAY_START_HOUR * 60);
                          const e = Math.min(range.endMinutes, DAY_END_HOUR * 60);
                          if (e <= s) return null;
                          return (
                            <div key={ri} className={cn("absolute left-0 right-0", tint.bandClass)} style={{ ...tint.bandStyle, top: (s - DAY_START_HOUR * 60) * PIXELS_PER_MINUTE, height: (e - s) * PIXELS_PER_MINUTE }} />
                          );
                        })}
                        <AvailabilityBandLabels ranges={ranges} appointments={instrAppts} day={day} pixelsPerMinute={PIXELS_PER_MINUTE} startHour={DAY_START_HOUR} endHour={DAY_END_HOUR} size="week" edit={bandEditFor(instr.instructorId, instr.instructorName)} flash={bandFlash} />
                        {/* Hour grid lines */}
                        {hourMarks.map((hour) => (
                          <div key={hour} className="absolute left-0 right-0 h-px bg-border/30" style={{ top: (hour - DAY_START_HOUR) * 60 * PIXELS_PER_MINUTE }} />
                        ))}
                        {/* Now line */}
                        {showNowLine && (
                          <div className="pointer-events-none absolute left-0 right-0 z-20 flex items-center" style={{ top: nowMinutes * PIXELS_PER_MINUTE }}>
                                                        <span className="h-px flex-1 bg-red-500/70" />
                          </div>
                        )}
                        {/* Appointments */}
                        {instrAppts.map((item) => {
                          const start = toDate(item.startsAt);
                          const end = getAppointmentEnd(item);
                          const clippedStart = start < dayStart ? dayStart : start;
                          const clippedEnd = end > dayEnd ? dayEnd : end;
                          const offsetMin = Math.max(0, diffMinutes(clippedStart, dayStart));
                          const durMin = Math.max(15, diffMinutes(clippedEnd, clippedStart));
                          const top = offsetMin * PIXELS_PER_MINUTE;
                          const height = durMin * PIXELS_PER_MINUTE;
                          const statusMeta = getStatusMeta(item.status, item, new Date(nowTick));
                          const isExamInstr = item.type === "esame";
                          const isGroupLessonInstr = item.type === "group_lesson";
                          // REG-585: colleghi con cui la guida è condivisa, visti da
                          // questa colonna. Qui lo spazio è poco: solo l'icona, i nomi
                          // nel tooltip e nel popover.
                          const sharedWithInstr = sharedWithNames(item, instr.instructorId);
                          const isCompact = height <= 40;
                          const isTinyInstr = height < AGENDA_TINY_BLOCK_PX;
                          const licenseTag = licenseTagFor(item);
                          const vehicleLabelInstr = showVehicleOnBlocks ? agendaVehicleLabel(item) : null;
                          // Moto lesson type: individual lessons carry it on the
                          // appointment; group-moto lessons carry it on the container
                          // (groupLessonMotoType). Same badge for both.
                          const effMotoTypeInstr = isGroupLessonInstr ? (item.groupLessonMotoType ?? null) : (item.motoLessonType ?? null);
                          const motoTypeLabelInstr = motoLessonTypeLabel(effMotoTypeInstr);
                          const MotoTypeIconInstr = effMotoTypeInstr === "birilli" ? TrafficCone : Route;
                          const noteTextInstr = item.notes?.trim() ?? "";
                          const hasNotesInstr = noteTextInstr.length > 0;
                          // Righe di nota che entrano nello spazio residuo del blocco
                          // (multi-riga fino a riempire; "…" solo su ciò che non ci sta).
                          const headerPxInstr = 14 + 11 + (!isCompact && licenseTag ? 12 : 0) + (!isCompact && vehicleLabelInstr ? 11 : 0) + (motoTypeLabelInstr ? 20 : 0) + 6;
                          // REG-764: se non entra nemmeno una riga la nota non si mostra (resta
                          // al passaggio del mouse): prima schiacciava la riga dell'orario.
                          const noteFillLinesInstr = hasNotesInstr ? Math.max(0, Math.floor((height - headerPxInstr) / 10)) : 0;
                          const isPendingAction = pendingEventActionId === item.id;
                          const glTintInstr = groupLessonTint(item);
                          // Guide normali: colore da criterio (durata/patente) + overrides
                          // del titolare; annullate/assenti restano grigie.
                          const statusLcInstr = item.status.toLowerCase();
                          const instrColorStyle =
                            !isExamInstr &&
                            !isGroupLessonInstr &&
                            !usesStatusTint(statusLcInstr)
                              ? guideBlockColorStyle(item, licenseTag)
                              : null;
                          const instrCardClass = isExamInstr
                            ? "bg-[#F5F0FF] [--agenda-card-shadow:rgba(139,92,246,0.22)]"
                            : isGroupLessonInstr
                              ? glTintInstr.card
                              : instrColorStyle
                                ? ""
                                : statusMeta.className;
                          return (
                            <React.Fragment key={item.id}>
                            <PopoverPrimitive.Root open={hasNotesInstr && hoveredNoteId === item.id} modal={false}>
                            <DropdownMenu modal={false} {...(source?.readOnly ? { open: false } : {})}>
                              <DropdownMenuTrigger asChild>
                                <PopoverPrimitive.Anchor asChild>
                                <button
                                  type="button"
                                  className={cn("agenda-card group absolute left-0.5 right-0.5 z-10 flex flex-col justify-start rounded-[8px] text-[9px] leading-tight text-left hover:z-30", isPendingAction ? "pointer-events-none opacity-75" : "", instrCardClass)}
                                  style={{ top, height, ...(instrColorStyle ?? {}) }}
                                  title={`${isExamInstr ? "🎓 ESAME · " : ""}${formatStudentName(item.student, studentNameOrder)} · ${formatEventType(item.type)} · ${formatTimeRange(start, end)}${vehicleLabelInstr ? ` · ${vehicleLabelInstr}` : ""}${sharedWithInstr.length ? ` · condivisa con ${sharedWithInstr.join(", ")}` : ""}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    source?.onCardClick?.(item.id);
                                  }}
                                  onMouseEnter={() => {
                                    setHoveredCardId(item.id);
                                    if (hasNotesInstr) setHoveredNoteId(item.id);
                                  }}
                                  onMouseLeave={() => {
                                    setHoveredCardId((c) => (c === item.id ? null : c));
                                    if (hasNotesInstr) setHoveredNoteId((c) => (c === item.id ? null : c));
                                  }}
                                >
                                  <div className={cn("flex h-full flex-col overflow-hidden rounded-[8px] p-1", isCompact ? "p-0.5" : "", isTinyInstr ? "justify-center py-0 [&>*:not([data-agenda-name])]:hidden" : "")}>
                                    {consortiumStatusLabel(item.status, statusMeta) ? (
                                      <div className="truncate text-[8px] font-bold uppercase tracking-[0.06em] opacity-80">
                                        {consortiumStatusLabel(item.status, statusMeta)}
                                      </div>
                                    ) : null}
                                    <div data-agenda-name className={cn("flex min-w-0 shrink-0 items-center gap-0.5 font-bold text-[10px]", isExamInstr ? "text-violet-800" : isGroupLessonInstr ? glTintInstr.name : "")}>
                                      {sharedWithInstr.length ? <Link2 className="size-2.5 shrink-0" strokeWidth={2.6} aria-hidden /> : null}
                                      <span className="truncate">{isExamInstr ? "🎓 " : ""}{isGroupLessonInstr ? item.student.firstName : formatStudentNameShort(item.student, studentNameOrder)}</span>
                                    </div>
                                    <div className={cn("shrink-0 text-[8px] truncate", isExamInstr ? "text-violet-600" : isGroupLessonInstr ? glTintInstr.time : "text-muted-foreground")}>{isExamInstr ? "Esame · " : isGroupLessonInstr ? `${glTintInstr.label} · ` : ""}{isRoadLesson(item) ? "Road · " : ""}{formatTimeRange(start, end)}{isCompact && licenseTag ? ` · ${licenseTag}` : ""}{isCompact && vehicleLabelInstr ? ` · ${vehicleLabelInstr}` : ""}</div>
                                    {!isCompact && licenseTag ? (
                                      <div className={cn("text-[9px] font-semibold truncate", isExamInstr ? "text-violet-700" : "text-foreground/70")}>Patente {licenseTag}</div>
                                    ) : null}
                                    {!isCompact && vehicleLabelInstr ? (
                                      <div className={cn("truncate text-[8.5px] font-medium", isExamInstr ? "text-violet-700/80" : "text-foreground/60")} data-agenda-vehicle>{vehicleLabelInstr}</div>
                                    ) : null}
                                    {motoTypeLabelInstr ? (
                                      <span className="mt-0.5 inline-flex max-w-full items-center gap-0.5 rounded-full bg-white/70 px-1.5 py-[1px] text-[8px] font-bold uppercase tracking-wide text-[#333333]">
                                        <MotoTypeIconInstr className="size-2.5 shrink-0" strokeWidth={2.4} aria-hidden />
                                        <span className="truncate">{motoTypeLabelInstr}</span>
                                      </span>
                                    ) : null}
                                    {hasNotesInstr && noteFillLinesInstr > 0 ? (
                                      <div className="mt-0.5 whitespace-pre-wrap break-words text-[8px] font-medium leading-snug text-foreground/60 line-clamp-[var(--nl)]" style={{ ["--nl"]: noteFillLinesInstr } as React.CSSProperties}>{noteTextInstr}</div>
                                    ) : null}
                                  </div>
                                </button>
                                </PopoverPrimitive.Anchor>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="start" side="right" sideOffset={8} className="w-72 overflow-visible border-0 bg-transparent p-0 shadow-none"><DraggableEventPanel>
                                <div className="space-y-2">
                                  <div className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">Evento</div>
                                  <div className="rounded-xl border border-border bg-white p-3">
                                    <div className="text-sm font-semibold text-foreground">{formatStudentName(item.student, studentNameOrder)}</div>
                                    <div className="mt-1 text-xs text-muted-foreground">{formatEventType(item.type)} · {formatTimeRange(start, end)}</div>
                                    <div className="text-xs text-muted-foreground">{start.toLocaleDateString("it-IT", { weekday: "long", day: "2-digit", month: "long" })}</div>
                                    <div className="mt-2 space-y-1 text-xs text-muted-foreground">
                                      <div>{instructorLine(item).label}: <span className="font-medium text-foreground/85">{instructorLine(item).value}</span></div>
                                      <StudentContactLines
                                        phone={phoneById.get(item.student.id)}
                                        schoolName={showSchoolFilter ? schoolByStudentId.get(item.student.id)?.name : null}
                                        schoolHref={schoolHrefFor(item.student.id)}
                                      />
                                      <VehicleDetailLines item={item} vehiclesEnabled={vehiclesEnabled} />
                                      <div>Luogo: <span className="font-medium text-foreground/85">{item.location?.name ?? "Sede dell'autoscuola"}</span></div>
                                      {motoTypeLabelInstr ? <div>Guida moto: <span className="font-medium text-foreground/85">{motoTypeLabelInstr}</span></div> : null}
                                      {item.notes?.trim() ? <div>Note: <span className="whitespace-pre-wrap font-medium text-foreground/85">{item.notes}</span></div> : null}
                                    </div>
                                    <div className="mt-2 flex items-center gap-2">
                                      {isGroupLessonInstr ? (
                                        <Badge variant="secondary" className={glTintInstr.detailBadge}>{glTintInstr.label === "Gruppo moto" ? "Guida di gruppo moto" : "Guida di gruppo"}</Badge>
                                      ) : (
                                        <Badge variant="secondary">{statusMeta.label}</Badge>
                                      )}
                                      {!isGroupLessonInstr && !canUpdateStatus(item) ? <span className="text-[11px] text-muted-foreground">Slot passato o chiuso</span> : null}
                                    </div>
                                  </div>
                                </div>
                                {!isGroupLessonInstr && (
                                  <div className="mt-3 grid grid-cols-2 gap-2">
                                    {!isProposalStatus(item) && <Button type="button" variant="outline" size="sm" disabled={!canUpdateStatus(item) || isPendingAction} onClick={() => handleStatusUpdate(item.id, "checked_in")}>Presente</Button>}
                                    {!isProposalStatus(item) && <Button type="button" variant="outline" size="sm" disabled={!canUpdateStatus(item) || isPendingAction} onClick={() => handleStatusUpdate(item.id, "no_show")}>Assente</Button>}
                                    <Button type="button" variant="outline" size="sm" disabled={!canCompleteStatus(item) || isPendingAction} onClick={() => handleStatusUpdate(item.id, "completed")}>Completa</Button>
                                  </div>
                                )}
                                {canRescheduleAppointment(item) && !isGroupLessonInstr ? <Button type="button" variant="outline" size="sm" className="mt-2 w-full" disabled={isPendingAction} onClick={() => handleOpenEdit(item)}>Modifica</Button> : null}
                              {isGroupLessonInstr ? (
                                <Button type="button" size="sm" className="mt-1 w-full" disabled={isPendingAction} onClick={() => item.groupLessonId && setManageGroupLessonId(item.groupLessonId)}>Gestisci guida di gruppo</Button>
                              ) : (
                                <Button type="button" variant="ghost" size="sm" className="mt-2 w-full text-rose-700 hover:bg-rose-50 hover:text-rose-700" disabled={isPendingAction} onClick={() => openCancelDialog(item)}>{isFutureActiveItem(item) ? "Annulla guida" : "Rimuovi dallo storico"}</Button>
                              )}
                              </DraggableEventPanel></DropdownMenuContent>
                            </DropdownMenu>
                            {hasNotesInstr ? (
                              <PopoverPrimitive.Portal>
                                <PopoverPrimitive.Content
                                  side="top"
                                  align="start"
                                  sideOffset={6}
                                  collisionPadding={10}
                                  onOpenAutoFocus={(e) => e.preventDefault()}
                                  className="pointer-events-none z-[70] w-[260px] max-w-[80vw] rounded-lg bg-[#1f2430] px-3 py-2 text-[11.5px] font-medium leading-snug text-white shadow-[0_12px_34px_rgba(0,0,0,0.32)] outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95"
                                >
                                  <span className="block whitespace-pre-wrap break-words">{noteTextInstr}</span>
                                </PopoverPrimitive.Content>
                              </PopoverPrimitive.Portal>
                            ) : null}
                            </PopoverPrimitive.Root>
                            {source?.dismissCard?.can(item.id) ? (
                              <button
                                type="button"
                                title={source.dismissCard.title ?? "Togli dall'agenda"}
                                aria-label={source.dismissCard.title ?? "Togli dall'agenda"}
                                onClick={(event) => {
                                  event.stopPropagation();
                                  void dismissAppointment(item.id);
                                }}
                                onMouseEnter={() => setHoveredCardId(item.id)}
                                className={cn(
                                  "absolute z-40 size-[18px] items-center justify-center rounded-full bg-white/90 text-[#6a6a6a] shadow-[0_2px_8px_rgba(0,0,0,0.18)] transition-colors hover:bg-white hover:text-foreground",
                                  hoveredCardId === item.id ? "flex" : "hidden",
                                )}
                                style={{ top: Math.max(0, top + 3), right: 5 }}
                              >
                                <X className="size-3" strokeWidth={2.4} />
                              </button>
                            ) : null}
                            {neverAccessedFor(item) ? (
                              <div className="absolute z-30" style={{ top: Math.max(0, top - 4), right: 2 }}>
                                <NeverAccessedNudge
                                  studentFirstName={item.student.firstName}
                                  phone={phoneById.get(item.student.id) ?? null}
                                  startsAt={item.startsAt}
                                  size={16}
                                />
                              </div>
                            ) : null}
                            </React.Fragment>
                          );
                        })}
                        {/* Exam blocks for this instructor on this day */}
                        {examGroups
                          .filter((eg) => examGroupBelongsToInstructor(eg, instr.instructorId) && formatYmd(toDate(eg.startsAt)) === dateKey)
                          .map((eg) => {
                            const egStart = toDate(eg.startsAt);
                            const examHasTime = Boolean(eg.endsAt);
                            if (!examHasTime) {
                              return (
                                <button
                                  key={`exam-instr-${eg.key}`}
                                  type="button"
                                  className="agenda-card absolute left-0.5 right-0.5 z-20 flex flex-col justify-start overflow-hidden rounded-[8px] bg-[#F5F0FF] [--agenda-card-shadow:rgba(139,92,246,0.22)] text-[9px] leading-tight text-left cursor-pointer hover:bg-[#EDE4FF] transition-colors"
                                  style={{ top: 0 }}
                                  onClick={(e) => { e.stopPropagation(); setExamPanelGroup(eg); setExamPanelStudentSearch(""); }}
                                >
                                  <div className="px-1 py-0.5 flex items-center gap-0.5">
                                    <GraduationCap className="size-2.5 shrink-0 text-violet-600" />
                                    <span className="font-bold text-[9px] text-violet-700">Esame</span>
                                  </div>
                                </button>
                              );
                            }
                            const egEnd = toDate(eg.endsAt!);
                            const clippedStart = egStart < dayStart ? dayStart : egStart;
                            const clippedEnd = egEnd > dayEnd ? dayEnd : egEnd;
                            const offsetMin = Math.max(0, diffMinutes(clippedStart, dayStart));
                            const durMin = Math.max(15, diffMinutes(clippedEnd, clippedStart));
                            const top = offsetMin * PIXELS_PER_MINUTE;
                            const height = durMin * PIXELS_PER_MINUTE;
                            return (
                              <button
                                key={`exam-instr-${eg.key}`}
                                type="button"
                                className="agenda-card absolute left-0.5 right-0.5 z-10 flex flex-col justify-start overflow-hidden rounded-[8px] bg-[#F5F0FF] [--agenda-card-shadow:rgba(139,92,246,0.22)] text-[9px] leading-tight text-left cursor-pointer hover:bg-[#EDE4FF] transition-colors"
                                style={{ top, height }}
                                onClick={(e) => { e.stopPropagation(); setExamPanelGroup(eg); setExamPanelStudentSearch(""); }}
                              >
                                <div className="p-1">
                                  <div className="font-bold text-[10px] text-violet-700 flex items-center gap-0.5">
                                    <GraduationCap className="size-2.5 shrink-0" /> Esame
                                  </div>
                                  <div className="text-[8px] text-violet-500 truncate">{formatTimeRange(egStart, egEnd)}</div>
                                  {/* REG-589: lo stesso esame sta anche nella colonna del collega.
                                      Qui la colonna e' stretta: icona + nomi, senza "con". */}
                                  {(() => {
                                    if (!eg.coInstructors.length) return null;
                                    const withNames = [
                                      ...(eg.instructor ? [eg.instructor] : []),
                                      ...eg.coInstructors,
                                    ]
                                      .filter((i) => i.id !== instr.instructorId)
                                      .map((i) => i.name)
                                      .filter((n): n is string => Boolean(n));
                                    if (!withNames.length) return null;
                                    return (
                                      <div className="flex items-center gap-0.5 truncate text-[8px] font-semibold text-violet-600">
                                        <Link2 className="size-2 shrink-0" strokeWidth={2.6} aria-hidden />
                                        <span className="truncate">{formatSharedWith(withNames)}</span>
                                      </div>
                                    );
                                  })()}
                                  <div className="mt-0.5 flex flex-col gap-px">
                                    {(() => {
                                      const real = eg.appointments.filter((a) => !isExamPlaceholder(a));
                                      if (real.length === 0) {
                                        return <div className="truncate text-[9px] font-medium italic leading-tight text-violet-500/80">Nessun allievo</div>;
                                      }
                                      return real.map((a) => {
                                        const lic = studentLicenseById.get(a.student.id);
                                        return (
                                          <div key={a.id} className="truncate text-[9px] font-semibold leading-tight text-violet-900/85">
                                            {formatStudentName(a.student, studentNameOrder)}
                                            {lic ? <span className="font-medium text-violet-500"> · {lic}</span> : null}
                                          </div>
                                        );
                                      });
                                    })()}
                                  </div>
                                </div>
                              </button>
                            );
                          })}
                        {/* Instructor blocks for this instructor on this day */}
                        {instructorBlocks
                          .filter((b) => b.instructorId === instr.instructorId && (() => {
                            // Interseca la finestra visibile — NON "inizia dentro": un blocco
                            // che parte prima dell'ora di inizio vista (es. Ferie 00:00-24:00
                            // con griglia dalle 07:00, preferenza per-browser) deve comunque
                            // comparire clampato (caso Robatto 03/08: ferie "sparite" su un PC).
                            const bStart = toDate(b.startsAt);
                            const bEnd = toDate(b.endsAt);
                            return bStart < dayEnd && bEnd > dayStart;
                          })())
                          .map((b) => {
                            const bStart = toDate(b.startsAt);
                            const bEnd = toDate(b.endsAt);
                            const blockStyle = blockTint(b.reason);
                            const clippedStart = bStart < dayStart ? dayStart : bStart;
                            const clippedEnd = bEnd > dayEnd ? dayEnd : bEnd;
                            const offsetMin = Math.max(0, diffMinutes(clippedStart, dayStart));
                            const durMin = Math.max(15, diffMinutes(clippedEnd, clippedStart));
                            const top = offsetMin * PIXELS_PER_MINUTE;
                            const height = durMin * PIXELS_PER_MINUTE;
                            return (
                              <DropdownMenu key={`block-${b.id}`}>
                                <DropdownMenuTrigger asChild>
                                  <button
                                    type="button"
                                    className={cn("agenda-card absolute left-0.5 right-0.5 z-[8] flex flex-col justify-start overflow-hidden rounded-[8px] text-[9px] leading-tight text-left transition-colors", blockStyle.card)}
                                    style={{ top, height }}
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <div className="p-1">
                                      <div className={cn("font-semibold truncate text-[10px]", blockStyle.text)}>{formatBlockReason(b.reason)}</div>
                                      <div className="text-[8px] truncate text-slate-400">{formatTimeRange(bStart, bEnd)}</div>
                                    </div>
                                  </button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="start" side="right" sideOffset={8} className="w-56 rounded-lg border border-border bg-white p-3 shadow-dropdown">
                                  <div className="space-y-2">
                                    <div className={cn("text-xs font-semibold", blockStyle.text)}>{formatBlockReason(b.reason)}</div>
                                    <div className="text-xs text-muted-foreground">{instr.instructorName}</div>
                                    <div className="text-xs text-muted-foreground">{formatTimeRange(bStart, bEnd)}</div>
                                    {b.description && (
                                      <div className="whitespace-pre-wrap rounded-md bg-[#f7f7f8] px-2 py-1.5 text-xs text-foreground/80">{b.description}</div>
                                    )}
                                  </div>
                                  <DropdownMenuItem className="mt-2 cursor-pointer text-sm font-medium" onSelect={() => openBlockEdit(b)}>Modifica</DropdownMenuItem>
                                  <DropdownMenuItem className="mt-1 cursor-pointer text-sm font-medium text-red-600 focus:bg-red-50 focus:text-red-700" disabled={blockDeleting === b.id}
                                    onSelect={() => {
                                      if (b.recurrenceGroupId) {
                                        setBlockDeleteConfirm({ id: b.id, recurrenceGroupId: b.recurrenceGroupId });
                                        return;
                                      }
                                      setBlockDeleting(b.id);
                                      void (async () => {
                                        const res = await deleteInstructorBlock(b.id);
                                        setBlockDeleting(null);
                                        if (!res.success) { toast.error({ description: res.message ?? "Errore." }); return; }
                                        setInstructorBlocks((prev) => prev.filter((x) => x.id !== b.id));
                                        toast.success({ description: "Evento eliminato." });
                                      })();
                                    }}
                                  >Elimina evento</DropdownMenuItem>
                                </DropdownMenuContent>
                              </DropdownMenu>
                            );
                          })}
                      </div>
                    );
                  });
                })}
              </div>
              </div>
            </div>
          </div>
          );
        })()}

        {/* ── INSTRUCTOR DAY VIEW ── */}
        {viewMode === "day" && (
        <div className={cn("relative transition-opacity duration-200", refreshing && "opacity-60")} style={{ height: agendaGridHeight, minHeight: 400 }}>
          {/* Holiday banner */}
          {holidaySet.has(formatYmd(dayFocus)) && (
            <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-amber-200/70 bg-[#fffbf3] px-4 py-2.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-amber-700">
                <span className="text-[15px] leading-none" aria-hidden>🌴</span>
                Giorno festivo{holidaySet.get(formatYmd(dayFocus)) ? ` · ${holidaySet.get(formatYmd(dayFocus))}` : ""}
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-amber-700 hover:bg-amber-100 hover:text-amber-800"
                onClick={() => {
                  setRemoveHolidayDate(dayFocus);
                  setRemoveHolidayDialogOpen(true);
                }}
              >
                Rimuovi festivo
              </Button>
            </div>
          )}
          {/* Riga esami del giorno (con o senza orario). La vista giorno prima
              non renderizzava gli examGroups da nessuna parte → gli esami erano
              invisibili. Come nella vista settimana, li mostriamo come banner
              che aprono il pannello di gestione esame. */}
          {(() => {
            const dayExams = examGroups.filter(
              (eg) => formatYmd(toDate(eg.startsAt)) === formatYmd(dayFocus),
            );
            if (dayExams.length === 0) return null;
            return (
              <div className="mb-2 flex flex-wrap items-center gap-1.5 rounded-xl border border-violet-100 bg-[#faf8ff] px-3 py-2">
                <span className="mr-0.5 flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-violet-400">
                  <GraduationCap className="size-3.5" /> Esami
                </span>
                {dayExams.map((eg) => {
                  const egStart = toDate(eg.startsAt);
                  const examHasTime = Boolean(eg.endsAt);
                  const egEnd = eg.endsAt
                    ? toDate(eg.endsAt)
                    : new Date(egStart.getTime() + 3600000);
                  const n = eg.appointments.filter(
                    (a) => !isExamPlaceholder(a),
                  ).length;
                  return (
                    <button
                      key={`exam-day-${eg.key}`}
                      type="button"
                      onClick={() => {
                        setExamPanelGroup(eg);
                        setExamPanelStudentSearch("");
                      }}
                      className="flex items-center gap-1.5 rounded-lg border border-violet-200 bg-violet-50 px-2.5 py-1 text-[11px] font-semibold text-violet-700 transition-colors hover:bg-violet-100 cursor-pointer"
                    >
                      <span>
                        {examHasTime
                          ? formatTimeRange(egStart, egEnd)
                          : "orario da definire"}
                      </span>
                      <span className="text-violet-500">
                        {n === 0 ? "· vuoto" : `· ${n} all.`}
                      </span>
                    </button>
                  );
                })}
              </div>
            );
          })()}
          <div
            ref={calendarScrollRef}
            className={cn("bg-white", isAgendaFullscreen || isNarrowViewport ? "overflow-auto" : "overflow-y-auto", agendaFrameClass)}
            style={{ height: "100%", ...agendaFrameStyle }}
          >
          {/* Sticky instructor headers */}
          {(
            <div
              className="sticky top-0 z-30 grid border-b border-border bg-white/95 backdrop-blur-sm text-xs text-muted-foreground"
              style={{ gridTemplateColumns: fsCols(Math.max(1, dayViewCols.length)) ?? `56px repeat(${Math.max(1, dayViewCols.length)}, 1fr)` }}
            >
              {/* Angolo sticky left, allineato al time gutter */}
              <div className="sticky left-0 bg-white" />
              {dayViewCols.length > 0 ? dayViewCols.map((instr, idx) => {
                const tint = tintFor(instr.id, idx);
                const initials = instr.name
                  .split(" ")
                  .map((w) => w[0])
                  .join("")
                  .toUpperCase()
                  .slice(0, 2);
                return (
                  <div
                    key={instr.id}
                    className="flex h-16 min-w-0 flex-col items-center justify-center gap-1 border-l border-[#eeeeee]"
                  >
                    {columnsByVehicle ? (
                      <div className="flex size-8 items-center justify-center rounded-full bg-[#f0f0f0]">
                        <Truck className="size-4 text-[#6a6a6a]" strokeWidth={1.8} />
                      </div>
                    ) : (
                      <UserPhotoCircle instructorId={instr.id} size={32}>
                        <div className={cn("flex size-8 items-center justify-center rounded-full text-[11px] font-bold", tint.avatarClass)} style={tint.avatarStyle}>
                          {initials}
                        </div>
                      </UserPhotoCircle>
                    )}
                    {/* w-0 + min-w-full: vedi commento gemello nella vista settimana
                        (i nomi veicolo lunghi non devono allargare la traccia). */}
                    <div className="w-0 min-w-full px-1">
                      <span className="block truncate text-center text-[12px] font-medium text-[#444444]">{instr.name}</span>
                    </div>
                  </div>
                );
              }) : (
                <div className="py-2.5 text-center text-xs text-muted-foreground border-l border-border/50">
                  {columnsByVehicle ? "Nessun mezzo" : "Nessun istruttore"}
                </div>
              )}
            </div>
          )}

          {/* Calendar body: time gutter + columns */}
          <div
            className="grid"
            style={{
              gridTemplateColumns: fsCols(Math.max(1, dayViewCols.length)) ?? `56px repeat(${Math.max(1, dayViewCols.length)}, 1fr)`,
            }}
          >
            {/* Time gutter — sticky left (resta ancorato anche con scroll orizzontale in fullscreen; sticky fa da containing block per gli hour-mark assoluti) */}
            <div className="sticky left-0 z-20 border-r border-[#eeeeee] bg-[#fafafa]" style={{ height: calendarHeight }}>
              {hourMarks.map((hour) => (
                <div
                  key={hour}
                  className="absolute left-0 right-0 flex items-start"
                  style={{ top: (hour - DAY_START_HOUR) * 60 * PIXELS_PER_MINUTE }}
                >
                  <span className={cn("w-full pr-2 text-right text-[11px] font-semibold leading-none text-[#525252]", hourUnderNowLabel(hour, visibleDays.some((d) => d.getTime() === todayNormalized.getTime())) && "invisible")}>
                    {`${pad(hour)}:00`}
                  </span>
                </div>
              ))}
              {/* Current time label in gutter */}
              {(() => {
                const now = new Date(nowTick);
                const mins = now.getHours() * 60 + now.getMinutes() - DAY_START_HOUR * 60;
                const todayInView = visibleDays.some(
                  (d) => d.getTime() === todayNormalized.getTime(),
                );
                if (!todayInView || mins < 0 || mins > totalMinutes) return null;
                return (
                  <div
                    className="absolute left-0 right-0 z-20 flex items-center"
                    style={{ top: mins * PIXELS_PER_MINUTE }}
                  >
                    <span className="w-full pr-1 text-right text-[10px] font-semibold tabular-nums text-red-500">
                      {`${pad(now.getHours())}:${pad(now.getMinutes())}`}
                    </span>
                  </div>
                );
              })()}
            </div>





            {/* Day view: Instructor columns */}
            {viewMode === "day" && (() => {
              const day = dayFocus;
              const dayStart = new Date(day);
              dayStart.setHours(DAY_START_HOUR, 0, 0, 0);
              const dayEnd = new Date(day);
              dayEnd.setHours(DAY_END_HOUR, 0, 0, 0);
              const isDayToday = day.getTime() === todayNormalized.getTime();
              const now = new Date(nowTick);
              const nowMinutes = now.getHours() * 60 + now.getMinutes() - DAY_START_HOUR * 60;
              const showNowLine = isDayToday && nowMinutes >= 0 && nowMinutes <= totalMinutes;
              const allDayAppointments = appointmentsByDay[0] ?? [];

              return dayViewCols.map((instr, instrIdx) => {
                const tint = tintFor(instr.id, instrIdx);
                // Colonna per istruttore, o per mezzo nella vista Veicoli.
                const instrAppointments = allDayAppointments.filter((a) =>
                  columnsByVehicle
                    ? `veh:${a.vehicle?.id ?? "__none__"}` === instr.id
                    : appointmentBelongsToInstructor(a, instr.id),
                );

                return (
                  <div
                    key={instr.id}
                    className="relative cursor-pointer border-l border-[#eeeeee] bg-white"
                    style={{ height: calendarHeight }}
                    data-agenda-col-day={formatYmd(day)}
                    data-agenda-col-instructor={instr.id}
                    onClick={(event) => openSlotMenu(event, day, instr.id)}
                  >
                    {renderSlotGhost(day, instr.id)}
                    {renderGuideRequestGhost(day, instr.id)}
                    {renderCancelledBlocks(day, instr.id, false)}
                    {renderDraftGhost(day, instr.id)}
                    {renderMultiGhosts(day, instr.id)}
                    {/* Availability bands — offset e clip alla finestra oraria visibile
                        (startMinutes è da mezzanotte, la griglia parte da DAY_START_HOUR). */}
                    {instr.ranges.map((range, ri) => {
                      const s = Math.max(range.startMinutes, DAY_START_HOUR * 60);
                      const e = Math.min(range.endMinutes, DAY_END_HOUR * 60);
                      if (e <= s) return null;
                      const top = (s - DAY_START_HOUR * 60) * PIXELS_PER_MINUTE;
                      const height = (e - s) * PIXELS_PER_MINUTE;
                      return (
                        <div
                          key={ri}
                          className={cn("absolute left-0 right-0", tint.bandClass)}
                          style={{ ...tint.bandStyle, top, height }}
                        />
                      );
                    })}
                    <AvailabilityBandLabels ranges={instr.ranges} appointments={instrAppointments} day={day} pixelsPerMinute={PIXELS_PER_MINUTE} startHour={DAY_START_HOUR} endHour={DAY_END_HOUR} size="day" edit={bandEditFor(instr.id, instr.name)} flash={bandFlash} />
                    {/* Hour grid lines */}
                    {hourMarks.map((hour) => (
                      <div
                        key={hour}
                        className="absolute left-0 right-0 h-px bg-[#f5f5f5]"
                        style={{ top: (hour - DAY_START_HOUR) * 60 * PIXELS_PER_MINUTE }}
                      />
                    ))}
                    {/* Red "now" line */}
                    {showNowLine && (
                      <div
                        className="pointer-events-none absolute left-0 right-0 z-20 flex items-center"
                        style={{ top: nowMinutes * PIXELS_PER_MINUTE }}
                      >
                                                <span className="h-[1.5px] flex-1 bg-red-500" />
                      </div>
                    )}
                    {/* Appointments for this instructor */}
                    {instrAppointments.map((item) => {
                      const start = toDate(item.startsAt);
                      const end = getAppointmentEnd(item);
                      const clippedStart = start < dayStart ? dayStart : start;
                      const clippedEnd = end > dayEnd ? dayEnd : end;
                      const offsetMinutes = Math.max(0, diffMinutes(clippedStart, dayStart));
                      const durationMinutes = Math.max(15, diffMinutes(clippedEnd, clippedStart));
                      const top = offsetMinutes * PIXELS_PER_MINUTE;
                      const height = durationMinutes * PIXELS_PER_MINUTE;
                      const statusMeta = getStatusMeta(item.status, item, new Date(nowTick));
                      const isExamDay = item.type === "esame";
                      const isGroupLessonDay = item.type === "group_lesson";
                      const isCompact = height <= 56;
                      const isTinyDay = height < AGENDA_TINY_BLOCK_PX;
                      const licenseTag = licenseTagFor(item);
                      // In vista "colonne per Veicolo" il mezzo è già l'intestazione.
                      const vehicleLabelDay = showVehicleOnBlocks && !columnsByVehicle ? agendaVehicleLabel(item) : null;
                      const effMotoTypeDay = isGroupLessonDay ? (item.groupLessonMotoType ?? null) : (item.motoLessonType ?? null);
                      const motoTypeLabelDay = motoLessonTypeLabel(effMotoTypeDay);
                      const MotoTypeIconDay = effMotoTypeDay === "birilli" ? TrafficCone : Route;
                      const noteTextDay = item.notes?.trim() ?? "";
                      const hasNotesDay = noteTextDay.length > 0;
                      // Righe di nota che entrano nello spazio residuo del blocco
                      // (multi-riga fino a riempire; "…" solo su ciò che non ci sta).
                      // REG-585: i colleghi con cui questa guida è condivisa, visti
                      // da questa colonna (vuoto se non è condivisa). Va calcolato
                      // prima del conto delle righe: la riga "con ..." mangia spazio alle note.
                      const sharedWithDay = sharedWithNames(item, columnsByVehicle ? null : instr.id);
                      // REG-765: nel blocco si mostra solo ciò che ci sta, a righe
                      // intere. Il nome c'è sempre; poi, in quest'ordine e finché
                      // entrano: orario, patente/veicolo, colleghi, tipo moto, nota.
                      // La prima che non entra chiude la fila (mai righe a metà). Le
                      // altezze sono quelle delle righe qui sotto (leading-tight).
                      const padYDay = isTinyDay ? 0 : height < 44 ? 6 : isCompact ? 12 : 16;
                      const gapDay = isCompact ? 2 : 4;
                      const availDay = height - padYDay + 0.5;
                      let usedDay = isCompact ? 12.5 : 13.75;
                      let rowsOpenDay = true;
                      const takeRowDay = (wanted: boolean, rowPx: number) => {
                        if (!wanted || !rowsOpenDay) return false;
                        if (usedDay + gapDay + rowPx > availDay) {
                          rowsOpenDay = false;
                          return false;
                        }
                        usedDay += gapDay + rowPx;
                        return true;
                      };
                      const showTimeDay = takeRowDay(true, 13.75);
                      const wantsLicenseRowDay = !isCompact && Boolean(licenseTag || vehicleLabelDay);
                      const showLicenseRowDay = takeRowDay(wantsLicenseRowDay, 12.5);
                      const showSharedDay = takeRowDay(sharedWithDay.length > 0, 12.5);
                      const showMotoDay = takeRowDay(Boolean(motoTypeLabelDay), 16);
                      const noteFillLinesDay =
                        hasNotesDay && rowsOpenDay ? Math.max(0, Math.floor((availDay - usedDay - gapDay) / 13.75)) : 0;
                      // Patente e veicolo senza riga propria stanno su quella dell'orario.
                      const licenseInlineDay = !showLicenseRowDay;
                      const isPendingAction = pendingEventActionId === item.id;
                      const glTintDay = groupLessonTint(item);
                      // Guide normali: colore da criterio (durata/patente) + overrides
                      // del titolare; annullate/assenti restano grigie.
                      const statusLcDay = item.status.toLowerCase();
                      const dayColorStyle =
                        !isExamDay &&
                        !isGroupLessonDay &&
                        !usesStatusTint(statusLcDay)
                          ? guideBlockColorStyle(item, licenseTag)
                          : null;
                      const dayCardClass = isExamDay
                        ? "bg-[#F5F0FF] [--agenda-card-shadow:rgba(139,92,246,0.22)]"
                        : isGroupLessonDay
                          ? glTintDay.card
                          : dayColorStyle
                            ? ""
                            : statusMeta.className;

                      return (
                        <React.Fragment key={item.id}>
                        <PopoverPrimitive.Root open={hasNotesDay && hoveredNoteId === item.id} modal={false}>
                        <DropdownMenu modal={false} {...(source?.readOnly ? { open: false } : {})}>
                          <DropdownMenuTrigger asChild>
                            <PopoverPrimitive.Anchor asChild>
                            <button
                              type="button"
                              className={cn(
                                "agenda-card group absolute left-1 right-1 z-10 box-border flex flex-col rounded-[10px] text-left text-[11px] transition-[box-shadow,transform] duration-200 ease-out hover:-translate-y-0.5 hover:z-30",
                                isTinyDay ? "px-1.5 py-0" : height < 44 ? "px-1.5 py-[3px]" : isCompact ? "p-1.5" : "p-2",
                                isPendingAction ? "pointer-events-none opacity-75" : "",
                                dayCardClass,
                              )}
                              style={{ top, height, ...(dayColorStyle ?? {}) }}
                              title={vehicleLabelDay ? `${formatStudentName(item.student, studentNameOrder)} · ${formatTimeRange(start, end)} · ${vehicleLabelDay}` : undefined}
                              onClick={(event) => {
                                event.stopPropagation();
                                source?.onCardClick?.(item.id);
                              }}
                              onMouseEnter={() => {
                                setHoveredCardId(item.id);
                                if (hasNotesDay) setHoveredNoteId(item.id);
                              }}
                              onMouseLeave={() => {
                                setHoveredCardId((c) => (c === item.id ? null : c));
                                if (hasNotesDay) setHoveredNoteId((c) => (c === item.id ? null : c));
                              }}
                            >
                              <div className={cn("flex h-full flex-col overflow-hidden", isCompact ? "gap-0.5" : "gap-1", !showTimeDay ? "justify-center" : "")}>
                              {isPendingAction ? (
                                <>
                                  <div className="flex items-center justify-between gap-2">
                                    <div className="h-3 w-24 animate-pulse rounded-full bg-gray-100" />
                                    <div className="h-3 w-14 animate-pulse rounded-full bg-gray-100" />
                                  </div>
                                  <div className="h-3 w-20 animate-pulse rounded-full bg-gray-200" />
                                </>
                              ) : (
                                <>
                                  {/* REG-765: niente badge di stato nel blocco, il nome prende
                                      tutta la riga. Esame e gruppo restano detti sulla riga
                                      dell'orario, come nella vista settimana. */}
                                  <div className={cn("min-w-0 shrink-0 truncate whitespace-nowrap font-semibold leading-tight", isExamDay ? "text-violet-800" : isGroupLessonDay ? glTintDay.name : "text-foreground", isCompact ? "text-[10px]" : "text-[11px]")}>
                                    {isExamDay && !isCompact ? "🎓 " : ""}{formatStudentName(item.student, studentNameOrder)}
                                  </div>
                                  {showTimeDay ? (
                                  <div className={cn("shrink-0 truncate whitespace-nowrap text-[11px] leading-tight", isExamDay ? "text-violet-600" : isGroupLessonDay ? glTintDay.time : "text-muted-foreground")}>
                                    {isExamDay ? "Esame · " : isGroupLessonDay ? `${glTintDay.label} · ` : ""}
                                    {isRoadLesson(item) ? "Road · " : ""}
                                    {formatTimeRange(start, end)}
                                    {!isCompact ? ` · ${Math.round(diffMinutes(end, start))}m` : ""}
                                    {!isExamDay && !isGroupLessonDay ? ` · ${item.type}` : ""}
                                    {licenseInlineDay && licenseTag ? ` · ${licenseTag}` : ""}
                                    {licenseInlineDay && vehicleLabelDay ? ` · ${vehicleLabelDay}` : ""}
                                  </div>
                                  ) : null}
                                  {/* Il blocco da un'ora non ha posto per una riga in più:
                                      il veicolo sta sulla riga della patente. */}
                                  {showLicenseRowDay ? (
                                    <div className={cn("shrink-0 truncate whitespace-nowrap text-[10px] leading-tight", isExamDay ? "text-violet-700" : "text-foreground/70")}>
                                      {licenseTag ? <span className="font-semibold">Patente {licenseTag}</span> : null}
                                      {licenseTag && vehicleLabelDay ? <span className="opacity-60"> · </span> : null}
                                      {vehicleLabelDay ? (
                                        <span className={cn("font-medium", isExamDay ? "text-violet-700/80" : "text-foreground/60")} data-agenda-vehicle>
                                          {vehicleLabelDay}
                                        </span>
                                      ) : null}
                                    </div>
                                  ) : null}
                                  {/* REG-585: lo stesso blocco sta anche nella colonna dei colleghi. */}
                                  {showSharedDay ? (
                                    <div className="flex min-w-0 shrink-0 items-center gap-1 text-[10px] font-medium leading-tight text-foreground/70">
                                      <Link2 className="size-3 shrink-0" strokeWidth={2.2} aria-hidden />
                                      <span className="truncate">
                                        {isCompact ? formatSharedWith(sharedWithDay) : `con ${formatSharedWith(sharedWithDay)}`}
                                      </span>
                                    </div>
                                  ) : null}
                                  {showMotoDay ? (
                                    <span className="mt-0.5 inline-flex h-[14px] max-w-full shrink-0 items-center gap-1 self-start rounded-full bg-white/70 px-1.5 text-[9px] font-bold uppercase leading-none tracking-wide text-[#333333]">
                                      <MotoTypeIconDay className="size-3 shrink-0" strokeWidth={2.4} aria-hidden />
                                      <span className="truncate">{motoTypeLabelDay}</span>
                                    </span>
                                  ) : null}
                                  {hasNotesDay && noteFillLinesDay > 0 ? (
                                    <div className="shrink-0 whitespace-pre-wrap break-words text-[10px] font-medium leading-snug text-foreground/65 line-clamp-[var(--nl)]" style={{ ["--nl"]: noteFillLinesDay } as React.CSSProperties}>{noteTextDay}</div>
                                  ) : null}
                                </>
                              )}
                              </div>
                            </button>
                            </PopoverPrimitive.Anchor>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent
                            align="start"
                            side="right"
                            sideOffset={12}
                            className="w-72 overflow-visible border-0 bg-transparent p-0 shadow-none"
                          ><DraggableEventPanel>
                            <div className="space-y-2">
                              <div className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">Evento</div>
                              <div className="rounded-xl border border-border bg-white p-3">
                                <div className="text-sm font-semibold text-foreground">{formatStudentName(item.student, studentNameOrder)}</div>
                                <div className="mt-1 text-xs text-muted-foreground">{formatEventType(item.type)} · {formatTimeRange(start, end)}</div>
                                <div className="text-xs text-muted-foreground">{start.toLocaleDateString("it-IT", { weekday: "long", day: "2-digit", month: "long" })}</div>
                                <div className="mt-2 space-y-1 text-xs text-muted-foreground">
                                  <div>{instructorLine(item).label}: <span className="font-medium text-foreground/85">{instructorLine(item).value}</span></div>
                                  <StudentContactLines
                                    phone={phoneById.get(item.student.id)}
                                    schoolName={showSchoolFilter ? schoolByStudentId.get(item.student.id)?.name : null}
                                    schoolHref={schoolHrefFor(item.student.id)}
                                  />
                                  <VehicleDetailLines item={item} vehiclesEnabled={vehiclesEnabled} />
                                  <div>Luogo: <span className="font-medium text-foreground/85">{item.location?.name ?? "Sede dell'autoscuola"}</span></div>
                                  {motoTypeLabelDay ? <div>Guida moto: <span className="font-medium text-foreground/85">{motoTypeLabelDay}</span></div> : null}
                                  {item.notes?.trim() ? <div>Note: <span className="whitespace-pre-wrap font-medium text-foreground/85">{item.notes}</span></div> : null}
                                </div>
                                <div className="mt-2 flex items-center gap-2">
                                  {isGroupLessonDay ? (
                                    <Badge variant="secondary" className={glTintDay.detailBadge}>{glTintDay.label === "Gruppo moto" ? "Guida di gruppo moto" : "Guida di gruppo"}</Badge>
                                  ) : (
                                    <Badge variant="secondary">{statusMeta.label}</Badge>
                                  )}
                                  {!isGroupLessonDay && !canUpdateStatus(item) ? <span className="text-[11px] text-muted-foreground">Slot passato o chiuso</span> : null}
                                </div>
                              </div>
                            </div>
                            {!isGroupLessonDay && (
                              <div className="mt-3 grid grid-cols-2 gap-2">
                                {!isProposalStatus(item) && <Button type="button" variant="outline" size="sm" disabled={!canUpdateStatus(item) || isPendingAction} onClick={() => handleStatusUpdate(item.id, "checked_in")}>Presente</Button>}
                                {!isProposalStatus(item) && <Button type="button" variant="outline" size="sm" disabled={!canUpdateStatus(item) || isPendingAction} onClick={() => handleStatusUpdate(item.id, "no_show")}>Assente</Button>}
                                <Button type="button" variant="outline" size="sm" disabled={!canCompleteStatus(item) || isPendingAction} onClick={() => handleStatusUpdate(item.id, "completed")}>Completa</Button>
                              </div>
                            )}
                            {canRescheduleAppointment(item) && !isGroupLessonDay ? <Button type="button" variant="outline" size="sm" className="mt-2 w-full" disabled={isPendingAction} onClick={() => handleOpenEdit(item)}>Modifica</Button> : null}
                              {isGroupLessonDay ? (
                                <Button type="button" size="sm" className="mt-1 w-full" disabled={isPendingAction} onClick={() => item.groupLessonId && setManageGroupLessonId(item.groupLessonId)}>Gestisci guida di gruppo</Button>
                              ) : (
                                <Button type="button" variant="ghost" size="sm" className="mt-2 w-full text-rose-700 hover:bg-rose-50 hover:text-rose-700" disabled={isPendingAction} onClick={() => openCancelDialog(item)}>{isFutureActiveItem(item) ? "Annulla guida" : "Rimuovi dallo storico"}</Button>
                              )}
                          </DraggableEventPanel></DropdownMenuContent>
                        </DropdownMenu>
                        {hasNotesDay ? (
                          <PopoverPrimitive.Portal>
                            <PopoverPrimitive.Content
                              side="top"
                              align="start"
                              sideOffset={6}
                              collisionPadding={10}
                              onOpenAutoFocus={(e) => e.preventDefault()}
                              className="pointer-events-none z-[70] w-[300px] max-w-[80vw] rounded-lg bg-[#1f2430] px-3.5 py-2.5 text-[12px] font-medium leading-snug text-white shadow-[0_14px_38px_rgba(0,0,0,0.34)] outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95"
                            >
                              <span className="block whitespace-pre-wrap break-words">{noteTextDay}</span>
                            </PopoverPrimitive.Content>
                          </PopoverPrimitive.Portal>
                        ) : null}
                        </PopoverPrimitive.Root>
                        {source?.dismissCard?.can(item.id) ? (
                          <button
                            type="button"
                            title={source.dismissCard.title ?? "Togli dall'agenda"}
                            aria-label={source.dismissCard.title ?? "Togli dall'agenda"}
                            onClick={(event) => {
                              event.stopPropagation();
                              void dismissAppointment(item.id);
                            }}
                            onMouseEnter={() => setHoveredCardId(item.id)}
                            className={cn(
                              "absolute z-40 size-[20px] items-center justify-center rounded-full bg-white/90 text-[#6a6a6a] shadow-[0_2px_8px_rgba(0,0,0,0.18)] transition-colors hover:bg-white hover:text-foreground",
                              hoveredCardId === item.id ? "flex" : "hidden",
                            )}
                            style={{ top: Math.max(0, top + 4), right: 8 }}
                          >
                            <X className="size-3.5" strokeWidth={2.4} />
                          </button>
                        ) : null}
                        {neverAccessedFor(item) ? (
                          <div className="absolute z-30" style={{ top: Math.max(0, top - 5), right: 3 }}>
                            <NeverAccessedNudge
                              studentFirstName={item.student.firstName}
                              phone={phoneById.get(item.student.id) ?? null}
                              startsAt={item.startsAt}
                              size={18}
                            />
                          </div>
                        ) : null}
                        </React.Fragment>
                      );
                    })}
                    {/* Exam blocks (con orario) for this instructor on this day.
                        Gli esami senza orario restano nella riga banner in alto. */}
                    {examGroups
                      .filter(
                        (eg) =>
                          examGroupBelongsToInstructor(eg, instr.id) &&
                          Boolean(eg.endsAt) &&
                          formatYmd(toDate(eg.startsAt)) === formatYmd(day),
                      )
                      .map((eg) => {
                        const egStart = toDate(eg.startsAt);
                        const egEnd = toDate(eg.endsAt!);
                        const clippedStart = egStart < dayStart ? dayStart : egStart;
                        const clippedEnd = egEnd > dayEnd ? dayEnd : egEnd;
                        const offsetMin = Math.max(0, diffMinutes(clippedStart, dayStart));
                        const durMin = Math.max(15, diffMinutes(clippedEnd, clippedStart));
                        const top = offsetMin * PIXELS_PER_MINUTE;
                        const height = durMin * PIXELS_PER_MINUTE;
                        return (
                          <button
                            key={`exam-day-grid-${eg.key}`}
                            type="button"
                            className="agenda-card absolute left-1 right-1 z-10 flex flex-col justify-start overflow-hidden rounded-[10px] bg-[#F5F0FF] text-left text-[11px] leading-tight [--agenda-card-shadow:rgba(139,92,246,0.22)] transition-colors hover:bg-[#EDE4FF] cursor-pointer"
                            style={{ top, height }}
                            onClick={(e) => {
                              e.stopPropagation();
                              setExamPanelGroup(eg);
                              setExamPanelStudentSearch("");
                            }}
                          >
                            <div className={height < 36 ? "px-2 py-0.5" : "p-2"}>
                              <div className="flex items-center gap-1 text-[11px] font-bold text-violet-700">
                                <GraduationCap className="size-3 shrink-0" /> Esame
                              </div>
                              <div className="truncate text-[10px] text-violet-500">
                                {formatTimeRange(egStart, egEnd)}
                              </div>
                              {/* REG-589: lo stesso esame sta anche nella colonna del collega. */}
                              {(() => {
                                const withNames = [
                                  ...(eg.instructor ? [eg.instructor] : []),
                                  ...eg.coInstructors,
                                ]
                                  .filter((i) => i.id !== instr.id)
                                  .map((i) => i.name)
                                  .filter((n): n is string => Boolean(n));
                                if (!eg.coInstructors.length || !withNames.length) return null;
                                return (
                                  <div className="flex items-center gap-1 truncate text-[10px] font-medium text-violet-600">
                                    <Link2 className="size-2.5 shrink-0" strokeWidth={2.4} aria-hidden />
                                    <span className="truncate">con {formatSharedWith(withNames)}</span>
                                  </div>
                                );
                              })()}
                              <div className="mt-0.5 flex flex-col gap-px">
                                {(() => {
                                  const real = eg.appointments.filter(
                                    (a) => !isExamPlaceholder(a),
                                  );
                                  if (real.length === 0) {
                                    return (
                                      <div className="truncate text-[10px] font-medium italic leading-tight text-violet-500/80">
                                        Nessun allievo
                                      </div>
                                    );
                                  }
                                  return real.map((a) => {
                                    const lic = studentLicenseById.get(a.student.id);
                                    return (
                                      <div
                                        key={a.id}
                                        className="truncate text-[10px] font-semibold leading-tight text-violet-900/85"
                                      >
                                        {formatStudentName(a.student, studentNameOrder)}
                                        {lic ? (
                                          <span className="font-medium text-violet-500"> · {lic}</span>
                                        ) : null}
                                      </div>
                                    );
                                  });
                                })()}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    {/* Instructor blocks for this instructor on this day */}
                    {instructorBlocks
                      .filter((b) => b.instructorId === instr.id && (() => {
                        // Interseca la finestra visibile (vedi commento gemello nella vista
                        // settimana): mai scartare un blocco che parte prima dell'ora di inizio.
                        const bStart = toDate(b.startsAt);
                        const bEnd = toDate(b.endsAt);
                        return bStart < dayEnd && bEnd > dayStart;
                      })())
                      .map((b) => {
                        const bStart = toDate(b.startsAt);
                        const bEnd = toDate(b.endsAt);
                        const clippedStart = bStart < dayStart ? dayStart : bStart;
                        const clippedEnd = bEnd > dayEnd ? dayEnd : bEnd;
                        const offsetMin = Math.max(0, diffMinutes(clippedStart, dayStart));
                        const durMin = Math.max(15, diffMinutes(clippedEnd, clippedStart));
                        const top = offsetMin * PIXELS_PER_MINUTE;
                        const height = durMin * PIXELS_PER_MINUTE;
                        return (
                          <DropdownMenu key={`block-${b.id}`}>
                            <DropdownMenuTrigger asChild>
                              <button
                                type="button"
                                className={cn(
                                  "agenda-card absolute left-1 right-1 z-[8] flex flex-col overflow-hidden rounded-[10px] text-left text-[11px] leading-tight transition",
                                  // REG-765: il blocco basso (la pausa di 15 minuti dopo una
                                  // guida) restava un riquadro vuoto: il margine spingeva
                                  // fuori il testo. Sotto i 44 px una riga sola, centrata.
                                  height < 44 ? "justify-center px-2 py-0" : "justify-start p-2",
                                  b.reason === "lesson_buffer" ? blockTint(b.reason).card : "bg-[#F3F4F8] hover:bg-[#E7E9F1]",
                                )}
                                style={{ top, height }}
                                onClick={(e) => e.stopPropagation()}
                              >
                                {height < 44 ? (
                                  height >= 14 ? (
                                    <span className="truncate text-[10px] text-slate-500">
                                      <span className="font-semibold text-slate-700">{formatBlockReason(b.reason)}</span>
                                      {` · ${formatTimeRange(bStart, bEnd)}`}
                                    </span>
                                  ) : null
                                ) : (
                                  <>
                                    <span className="truncate font-semibold text-slate-700">{formatBlockReason(b.reason)}</span>
                                    <span className="block truncate text-[10px] text-slate-500">{formatTimeRange(bStart, bEnd)}</span>
                                  </>
                                )}
                              </button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="start" side="right" sideOffset={12} className="w-56 rounded-lg border border-border bg-white p-3 shadow-dropdown">
                              <div className="space-y-2">
                                <div className="text-xs font-semibold text-foreground">{formatBlockReason(b.reason)}</div>
                                <div className="text-xs text-muted-foreground">{instr.name}</div>
                                <div className="text-xs text-muted-foreground">{formatTimeRange(bStart, bEnd)}</div>
                                {b.description && (
                                  <div className="whitespace-pre-wrap rounded-md bg-[#f7f7f8] px-2 py-1.5 text-xs text-foreground/80">{b.description}</div>
                                )}
                              </div>
                              <DropdownMenuItem className="mt-2 cursor-pointer text-sm font-medium" onSelect={() => openBlockEdit(b)}>Modifica</DropdownMenuItem>
                              <DropdownMenuItem className="mt-1 cursor-pointer text-sm font-medium text-red-600 focus:bg-red-50 focus:text-red-700" disabled={blockDeleting === b.id}
                                onSelect={() => {
                                  if (b.recurrenceGroupId) {
                                    setBlockDeleteConfirm({ id: b.id, recurrenceGroupId: b.recurrenceGroupId });
                                    return;
                                  }
                                  setBlockDeleting(b.id);
                                  void (async () => {
                                    const res = await deleteInstructorBlock(b.id);
                                    setBlockDeleting(null);
                                    if (!res.success) { toast.error({ description: res.message ?? "Errore." }); return; }
                                    setInstructorBlocks((prev) => prev.filter((x) => x.id !== b.id));
                                    toast.success({ description: "Evento eliminato." });
                                  })();
                                }}
                              >Elimina evento</DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        );
                      })}
                  </div>
                );
              });
            })()}
          </div>
        </div>
        </div>
        )}
        </div>
        {source?.overlay ? (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-start justify-center px-4 pt-16">
            <div className="pointer-events-auto">{source.overlay.node}</div>
          </div>
        ) : null}
        </div>
        </FadeIn>)}
      </div>

      <CreateEventPopover
        open={createOpen}
        onClose={() => { if (!creating) { setCreateOpen(false); closeConflictStep(); } }}
        title={conflictStep ? "Auto al seguito occupata" : substituteForId ? "Assegna sostituto" : "Nuovo appuntamento"}
        subtitle={
          conflictStep
            ? "Cambia solo la macchina: le date restano quelle che hai scelto"
            : substituteForId
              ? substituteSubtitle
              : multiMode
              ? "I blocchi tratteggiati in agenda si aggiornano mentre compili"
              : "Il blocco tratteggiato in agenda si aggiorna mentre compili"
        }
        onBack={conflictStep && !creating ? closeConflictStep : undefined}
        anchor={popoverAnchor}
        footer={
          conflictStep ? (
            <>
              <Button type="button" variant="ghost" disabled={creating} onClick={closeConflictStep}>
                Indietro
              </Button>
              <div className="flex items-center gap-2.5">
                {/* Senza nemmeno una data libera la scorciatoia non ha senso:
                    "Crea solo le 0 libere" e' un pulsante che non fa niente. */}
                {conflictStep.freeCount > 0 ? (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={creating}
                    onClick={() => handleConflictConfirm(true)}
                  >
                    {`Crea solo le ${conflictStep.freeCount} liber${conflictStep.freeCount === 1 ? "a" : "e"}`}
                  </Button>
                ) : null}
                <Button
                  type="button"
                  loading={creating}
                  disabled={conflictPending > 0 || conflictKeptCount === 0}
                  onClick={() => handleConflictConfirm(false)}
                >
                  {`Crea ${conflictCreatableCount} guid${conflictCreatableCount === 1 ? "a" : "e"}`}
                </Button>
              </div>
            </>
          ) : (
          <>
            <Button type="button" variant="ghost" disabled={creating} onClick={() => setCreateOpen(false)}>
              Annulla
            </Button>
            <Button
              type="button"
              loading={creating}
              disabled={
                !form.studentId ||
                !form.instructorId ||
                (vehiclesEnabled && !form.vehicleId) ||
                createLocationMissing ||
                (multiMode
                  ? !entries.length || entries.some((e) => !e.day || !e.time) || overlappingEntryIds.size > 0
                  : !form.day || !form.time)
              }
              onClick={() => (multiMode ? handleCreateBatch() : handleCreate())}
            >
              {multiMode ? `Crea ${entries.length} guid${entries.length === 1 ? "a" : "e"}` : "Crea guida"}
            </Button>
          </>
          )
        }
      >
        {conflictStep ? (
          <FollowCarConflictPane
            step={conflictStep}
            choice={conflictChoice}
            onChoose={(index, value) =>
              setConflictChoice((prev) => {
                const next = { ...prev };
                if (value === undefined) delete next[index];
                else next[index] = value;
                return next;
              })
            }
            onApplyToAll={() => {
              const car = conflictStep.suggestedForAll;
              if (!car) return;
              setConflictChoice((prev) => {
                const next = { ...prev };
                for (const entry of conflictStep.entries) {
                  if (entry.conflict?.role !== "follow") continue;
                  if (next[entry.index] !== undefined) continue;
                  next[entry.index] = car.id;
                }
                return next;
              });
            }}
          />
        ) : (
        <div className="space-y-4">
          {/* REG-590 — prenotazione multipla: stesso gesto dell'app. Acceso,
              Giorno/Orario/Durata lasciano il posto alla lista delle guide;
              tutto il resto del form resta condiviso fra tutte. */}
          <div
            className="flex cursor-pointer items-center justify-between gap-3 rounded-[14px] bg-[#f7f7f7] px-3.5 py-2.5"
            onClick={() => setMulti(!multiMode)}
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <Layers className={cn("size-4 shrink-0", multiMode ? "text-[#222222]" : "text-[#929292]")} />
              <span className="flex min-w-0 flex-col">
                <span className="text-[13px] font-medium text-[#555555]">Prenotazione multipla</span>
                <span className="truncate text-[10.5px] font-medium text-[#929292]">Più guide in una volta sola</span>
              </span>
            </span>
            <InlineToggle checked={multiMode} size="sm" />
          </div>

          {!multiMode && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <p className="mb-1.5 text-xs font-semibold text-[#555555]">Giorno</p>
                  <DatePickerInput value={form.day} onChange={(value) => setForm((prev) => ({ ...prev, day: value }))} />
                </div>
                <div>
                  <p className="mb-1.5 text-xs font-semibold text-[#555555]">Orario</p>
                  <TimePickerInput freeInput value={form.time} onChange={(value) => setForm((prev) => ({ ...prev, time: value }))} />
                </div>
              </div>
              {/* REG-757: lo stesso campo degli esami — fino a 4 ore, o fine libera. */}
              <DurationField
                startTime={form.time || "09:00"}
                durationMin={parseInt(form.duration, 10) || 30}
                onDurationChange={(m) => setForm((prev) => ({ ...prev, duration: String(m) }))}
                labelClassName="text-xs text-[#555555]"
              />
            </>
          )}

          {multiMode && (
            <div className="space-y-2">
              <div className="flex items-baseline justify-between">
                <p className="text-xs font-semibold text-[#555555]">
                  Guide · {entries.length}
                </p>
                <span className="text-[10.5px] font-medium text-[#929292]">
                  {entries.length >= 20 ? "Massimo raggiunto" : "Max 20"}
                </span>
              </div>
              {entries.map((entry, idx) => (
                <div
                  key={entry.id}
                  data-testid="multi-entry"
                  className={cn(
                    "rounded-[14px] border bg-white p-2.5 transition-colors",
                    overlappingEntryIds.has(entry.id) ? "border-[#C13515] bg-[#FFF8F7]" : "border-[#dddddd]",
                  )}
                >
                  <div className="flex items-center gap-2">
                    <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-[#222222] text-[10px] font-semibold tabular-nums text-white">
                      {idx + 1}
                    </span>
                    <div className="grid min-w-0 flex-1 grid-cols-2 gap-2">
                      <DatePickerInput value={entry.day} onChange={(value) => updateEntry(entry.id, { day: value })} />
                      <TimePickerInput freeInput value={entry.time} onChange={(value) => updateEntry(entry.id, { time: value })} />
                    </div>
                    {entries.length > 1 ? (
                      <button
                        type="button"
                        aria-label={`Rimuovi la guida ${idx + 1}`}
                        onClick={() => setEntries((prev) => prev.filter((e) => e.id !== entry.id))}
                        className="flex size-7 cursor-pointer items-center justify-center rounded-full text-[#929292] transition-colors hover:bg-[#FFF1F0] hover:text-[#C13515]"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    ) : null}
                  </div>
                  <div className="mt-2 pl-7">
                    <DurationField
                      size="sm"
                      label={null}
                      startTime={entry.time || "09:00"}
                      durationMin={parseInt(entry.duration, 10) || 30}
                      onDurationChange={(m) => updateEntry(entry.id, { duration: String(m) })}
                    />
                  </div>
                  <div className="relative mt-2 pl-7">
                    <NotebookPen
                      className={cn(
                        "pointer-events-none absolute left-[38px] top-1/2 size-3.5 -translate-y-1/2",
                        entry.notes?.trim() ? "text-[#222222]" : "text-[#b0b0b0]",
                      )}
                      strokeWidth={2.2}
                      aria-hidden
                    />
                    <input
                      type="text"
                      data-testid="multi-entry-note"
                      aria-label={`Nota della guida ${idx + 1}`}
                      value={entry.notes ?? ""}
                      maxLength={2000}
                      disabled={creating}
                      onChange={(e) => updateEntry(entry.id, { notes: e.target.value })}
                      placeholder={form.notes.trim() ? `Nota comune: ${form.notes.trim()}` : "Nota per questa guida"}
                      className={cn(
                        "h-8 w-full rounded-full border pl-7 pr-2.5 text-[12px] text-[#222222] outline-none transition-[border-color,background-color,box-shadow] placeholder:truncate placeholder:text-[#a8a8a8] focus:border-[#222222] focus:bg-white focus:shadow-[0_0_0_3px_rgba(0,0,0,0.06)]",
                        entry.notes?.trim() ? "border-[#cfcfcf] bg-white font-medium" : "border-transparent bg-[#f5f5f5] hover:bg-[#efefef]",
                      )}
                    />
                  </div>
                </div>
              ))}
              {overlappingEntryIds.size > 0 ? (
                <p className="flex items-center gap-1.5 px-0.5 text-[11px] font-medium text-[#C13515]">
                  <AlertTriangle className="size-3.5 shrink-0" />
                  Due o più guide si sovrappongono: correggi orario o durata.
                </p>
              ) : null}
              {entries.length < 20 ? (
                <button
                  type="button"
                  onClick={addEntry}
                  className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-full border border-dashed border-[#dddddd] px-3 py-2 text-[12px] font-semibold text-[#555555] transition-colors hover:border-[#929292] hover:text-[#222222]"
                >
                  <Plus className="size-3.5" />
                  Aggiungi guida
                </button>
              ) : null}
            </div>
          )}
          {vehiclesEnabled && (
            <div>
              <p className="mb-1.5 text-xs font-semibold text-[#555555]">Modalità</p>
              <div className="grid grid-cols-2 gap-2">
                {([
                  { value: "auto", label: "Auto", hint: "1 veicolo", icon: Car },
                  { value: "moto", label: "Moto", hint: "+ auto al seguito", icon: Bike },
                ] as const).map((opt) => {
                  const active = form.bookingMode === opt.value;
                  const Icon = opt.icon;
                  return (
                    <button key={opt.value} type="button"
                      onClick={() => {
                      createVehicleTouchedRef.current = false;
                      setForm((prev) => ({ ...prev, bookingMode: opt.value, studentId: "", vehicleId: "", followVehicleId: "", extraMotoVehicleIds: [], motoLessonType: null }));
                    }}
                      className={cn(SELECTABLE_CARD, "flex items-center gap-2 px-3 py-2", active ? SELECTABLE_CARD_ON : SELECTABLE_CARD_OFF)}>
                      <Icon className={cn("size-4 shrink-0", active ? "text-[#222222]" : "text-[#929292]")} />
                      <span className="flex min-w-0 items-baseline gap-1.5">
                        <span className="text-sm font-semibold text-[#222222]">{opt.label}</span>
                        <span className="truncate text-[10px] font-medium text-[#929292]">{opt.hint}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          {vehiclesEnabled && form.bookingMode === "moto" && (
            <div>
              <p className="mb-1.5 text-xs font-semibold text-[#555555]">Tipo guida moto</p>
              <div className="grid grid-cols-2 gap-2">
                {MOTO_LESSON_TYPES.map((value) => {
                  const active = form.motoLessonType === value;
                  const Icon = value === "birilli" ? TrafficCone : Route;
                  return (
                    <button key={value} type="button"
                      onClick={() => setForm((prev) => ({ ...prev, motoLessonType: active ? null : value }))}
                      className={cn(SELECTABLE_CARD, "flex items-center gap-2 px-3 py-2", active ? SELECTABLE_CARD_ON : SELECTABLE_CARD_OFF)}>
                      <Icon className={cn("size-4 shrink-0", active ? "text-[#222222]" : "text-[#929292]")} />
                      <span className="flex min-w-0 flex-col">
                        <span className="text-sm font-semibold text-[#222222]">{MOTO_LESSON_TYPE_LABELS[value]}</span>
                        <span className="truncate text-[10px] font-medium text-[#929292]">{MOTO_LESSON_TYPE_HINTS[value]}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          {/* Il "Tipo guida" generico (attività) è ridondante per le moto, che
              usano "Tipo guida moto" (birilli/strada) → nascosto in modalità moto. */}
          {!(vehiclesEnabled && form.bookingMode === "moto") && (
          <div>
            <p className="mb-1.5 text-xs font-semibold text-[#555555]">Tipo guida</p>
            <div className="flex flex-wrap gap-1.5">
              {LESSON_TYPE_OPTIONS.map((option) => {
                const active = form.types.includes(option.value);
                return (
                  <button key={option.value} type="button"
                    onClick={() =>
                      setForm((prev) => {
                        const next = active ? prev.types.filter((t) => t !== option.value) : [...prev.types, option.value];
                        const types = next.length ? next : [option.value];
                        return { ...prev, types, type: types[0] };
                      })
                    }
                    className={cn("cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors", active ? "border-[#222222] bg-[#222222] text-white" : "border-[#dddddd] bg-white text-[#555555] hover:border-[#929292]")}>
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>
          )}
          {showSchoolFilter && (
            <SchoolFilterSelect
              schools={consortiumSchools}
              value={createSchoolFilter}
              onChange={(value) => {
                setCreateSchoolFilter(value);
                // L'allievo già scelto potrebbe non essere più in lista.
                setForm((prev) => {
                  if (!prev.studentId) return prev;
                  const current = students.find((s) => s.id === prev.studentId);
                  const stillVisible =
                    !value ||
                    (value === NO_SCHOOL
                      ? !current?.consorzioSchoolId
                      : current?.consorzioSchoolId === value);
                  return stillVisible ? prev : { ...prev, studentId: "" };
                });
              }}
            />
          )}
          <div ref={createStudentRef}>
            <p className="mb-1.5 text-xs font-semibold text-[#555555]">Allievo</p>
            <StudentSearchSelect
              nameOrder={studentNameOrder}
              students={filterStudentsBySchool(
                vehiclesEnabled
                  ? students.filter((s) =>
                      !s.licenseCategory
                        ? true
                        : form.bookingMode === "moto"
                          ? isMotoLicenseCategory(s.licenseCategory)
                          : !isMotoLicenseCategory(s.licenseCategory),
                    )
                  : students,
                createSchoolFilter,
              )}
              instructors={instructors}
              value={form.studentId}
              onChange={(id) => {
                // Preseleziona l'istruttore dell'allievo: quello assegnato, o
                // in mancanza l'ultimo con cui ha guidato. La scelta dell'allievo
                // VINCE su un istruttore già impostato (es. colonna cliccata);
                // solo se l'allievo non ne suggerisce nessuno resta il corrente.
                const student = students.find((s) => s.id === id);
                const preferredInstructorId = [student?.assignedInstructorId, student?.lastInstructorId]
                  .find((candidate) => candidate && instructors.some((i) => i.id === candidate)) ?? "";
                // Luogo (REG-392 + REG-409): il cambio allievo è un cambio di
                // contesto completo → ricalcolo sempre, azzerando il flag
                // "toccato a mano". Il veicolo viene resettato qui, quindi la
                // patente della guida è quella del percorso dell'allievo.
                createLocationTouchedRef.current = false;
                // REG-623 «Assegna sostituto»: istruttore e veicolo sono quelli
                // della guida annullata (è il suo orario che si riempie). Il
                // veicolo resta se va bene per la patente dell'allievo.
                const substituteVehicle =
                  substituteForId && form.vehicleId && student
                    ? vehicles.find((v) => v.id === form.vehicleId) ?? null
                    : null;
                const keptVehicleId =
                  substituteVehicle && vehicleServesLicense(substituteVehicle, student!) ? substituteVehicle.id : "";
                createVehicleTouchedRef.current = !!keptVehicleId;
                const nextInstructorId = substituteForId
                  ? form.instructorId
                  : preferredInstructorId || form.instructorId;
                const nextLocationId = prefillLocationId({ studentId: id, vehicleId: keptVehicleId });
                setForm((prev) => ({
                  ...prev,
                  studentId: id,
                  instructorId: substituteForId ? prev.instructorId : preferredInstructorId || prev.instructorId,
                  locationId: id ? nextLocationId : prev.locationId,
                  vehicleId: keptVehicleId,
                  followVehicleId: "",
                  extraMotoVehicleIds: [],
                }));
                if (id) {
                  advanceCreateFocus({
                    studentId: id,
                    instructorId: nextInstructorId,
                    vehicleId: keptVehicleId,
                  });
                }
              }}
            />
          </div>
          {studentSlotCancelled && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-md bg-orange-50 px-3 py-2 text-xs text-orange-700"
            >
              <AlertTriangle className="size-3.5 shrink-0" strokeWidth={2} aria-hidden />
              <span>Questo allievo aveva annullato una guida in questo orario.</span>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div ref={createInstructorRef}>
              <p className="mb-1.5 text-xs font-semibold text-[#555555]">Istruttore</p>
              <Select
                value={form.instructorId}
                onValueChange={(value) => {
                  createVehicleTouchedRef.current = false;
                  setForm((prev) => ({ ...prev, instructorId: value }));
                  advanceCreateFocus({ instructorId: value });
                }}
              >
                <SelectTrigger aria-label="Istruttore"><SelectValue placeholder="Istruttore" /></SelectTrigger>
                <SelectContent>
                  {instructors.map((instructor) => (
                    <SelectItem key={instructor.id} value={instructor.id}>{instructor.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {vehiclesEnabled && (
              <div ref={createVehicleRef}>
                <p className="mb-1.5 text-xs font-semibold text-[#555555]">{form.bookingMode === "moto" ? "Moto" : "Veicolo"}</p>
                <Select
                  value={form.vehicleId}
                  onValueChange={(value) => {
                    // Scelta a mano: il prefill (REG-586) non la tocca più
                    // finché non cambia il contesto (allievo/istruttore/modalità).
                    createVehicleTouchedRef.current = true;
                    // Il veicolo determina la patente della guida (REG-409):
                    // ricalcolo il luogo, ma solo se non è già stato scelto a
                    // mano per questo allievo.
                    setForm((prev) => ({
                      ...prev,
                      vehicleId: value,
                      locationId: createLocationTouchedRef.current
                        ? prev.locationId
                        : prefillLocationId({ studentId: prev.studentId, vehicleId: value }),
                    }));
                    advanceCreateFocus({ vehicleId: value });
                  }}
                >
                  <SelectTrigger aria-label={form.bookingMode === "moto" ? "Moto" : "Veicolo"}>
                    <SelectValue placeholder={form.bookingMode === "moto" ? "Moto" : "Veicolo"} />
                  </SelectTrigger>
                  <SelectContent>
                    {vehicles
                      .filter((vehicle) =>
                        vehicleOfferedInCreate(
                          vehicle,
                          students.find((s) => s.id === form.studentId) ?? null,
                          form.bookingMode,
                        ),
                      )
                      .map((vehicle) => {
                        const assignedTo = vehicle.assignedInstructorId
                          ? instructors.find((i) => i.id === vehicle.assignedInstructorId)?.name
                          : null;
                        const licenseLabel = vehicle.licenseCategory
                          ? `${vehicle.licenseCategory} · ${TRANSMISSION_LABELS[vehicle.transmission as Transmission] ?? vehicle.transmission}`
                          : null;
                        return (
                          <SelectItem key={vehicle.id} value={vehicle.id}>
                            {vehicle.name}
                            {licenseLabel ? <span className="text-muted-foreground"> · {licenseLabel}</span> : null}
                            {assignedTo ? <span className="text-muted-foreground"> · {assignedTo}</span> : null}
                          </SelectItem>
                        );
                      })}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
          {(() => {
            const need = vehiclesEnabled && form.bookingMode === "moto" && Object.values(followCarRules).some((r) => r?.enabled === true);
            if (!need) return null;
            const carOptions = vehicles.filter((v) => v.licenseCategory === "B" && v.id !== form.vehicleId);
            return (
              <div>
                <p className="mb-1.5 text-xs font-semibold text-[#555555]">Auto al seguito</p>
                <Select value={form.followVehicleId} onValueChange={(value) => setForm((prev) => ({ ...prev, followVehicleId: value }))}>
                  <SelectTrigger aria-label="Auto al seguito">
                    <SelectValue placeholder="Auto al seguito" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">Nessuna auto al seguito</SelectItem>
                    {carOptions.map((vehicle) => (
                      <SelectItem key={vehicle.id} value={vehicle.id}>
                        {vehicle.name}
                        {vehicle.transmission ? (
                          <span className="text-muted-foreground"> · {TRANSMISSION_LABELS[vehicle.transmission as Transmission] ?? vehicle.transmission}</span>
                        ) : null}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            );
          })()}
          {(() => {
            if (!vehiclesEnabled || form.bookingMode !== "moto") return null;
            const extraStudent = students.find((s) => s.id === form.studentId);
            const motoOptions = vehicles.filter(
              (v) => isMotoLicenseCategory(v.licenseCategory) && v.id !== form.vehicleId && (extraStudent ? vehicleServesLicense(v, extraStudent) : true),
            );
            if (!motoOptions.length) return null;
            const toggleExtra = (id: string) =>
              setForm((prev) => ({
                ...prev,
                extraMotoVehicleIds: prev.extraMotoVehicleIds.includes(id)
                  ? prev.extraMotoVehicleIds.filter((x) => x !== id)
                  : [...prev.extraMotoVehicleIds, id],
              }));
            return (
              <div>
                <p className="mb-1.5 text-xs font-semibold text-[#555555]">Moto aggiuntive</p>
                <div className="flex flex-wrap gap-1.5">
                  {motoOptions.map((vehicle) => {
                    const active = form.extraMotoVehicleIds.includes(vehicle.id);
                    return (
                      <button key={vehicle.id} type="button" onClick={() => toggleExtra(vehicle.id)}
                        className={cn("cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors", active ? "border-[#222222] bg-[#222222] text-white" : "border-[#dddddd] bg-white text-[#555555] hover:border-[#929292]")}>
                        {vehicle.name}
                        {vehicle.licenseCategory ? <span className={active ? "text-white/70" : "text-[#929292]"}> · {vehicle.licenseCategory}</span> : null}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })()}
          {agendaLocations.length > 0 && (
            <div>
              <p className="mb-1.5 text-xs font-semibold text-[#555555]">Luogo</p>
              <Select
                value={form.locationId}
                onValueChange={(value) => {
                  createLocationTouchedRef.current = true;
                  setForm((prev) => ({ ...prev, locationId: value }));
                }}
              >
                <SelectTrigger data-testid="create-location-trigger">
                  <SelectValue
                    placeholder={createLocationContext.ambiguous ? "Scegli il luogo" : "Sede dell'autoscuola"}
                  />
                </SelectTrigger>
                <SelectContent>
                  {(() => {
                    const item = (loc: AgendaLocationOption) => (
                      <SelectItem key={loc.id} value={loc.id}>
                        {loc.name}
                        {loc.isDefault ? " · Sede" : loc.isPrecise ? " · Preciso" : " · Generico"}
                      </SelectItem>
                    );
                    // REG-725: quando patente e cambio restringono la scelta, i
                    // luoghi che li fanno vanno in cima, gli altri sotto.
                    const ctx = createLocationContext;
                    const compatible = new Set(ctx.compatibleIds);
                    const top = agendaLocations.filter((l) => compatible.has(l.id));
                    const rest = agendaLocations.filter((l) => !compatible.has(l.id));
                    if (!ctx.filtered || !ctx.license || !top.length || !rest.length) {
                      return agendaLocations.map(item);
                    }
                    const gear =
                      ctx.license.transmission === "automatic"
                        ? " automatico"
                        : ctx.license.transmission === "manual"
                          ? " manuale"
                          : "";
                    return (
                      <>
                        <SelectGroup>
                          <SelectLabel className="text-[11.5px] font-medium text-[#a3a3a3]">
                            Fanno {ctx.license.category}
                            {gear}
                          </SelectLabel>
                          {top.map(item)}
                        </SelectGroup>
                        <SelectSeparator />
                        <SelectGroup>
                          <SelectLabel className="text-[11.5px] font-medium text-[#a3a3a3]">
                            Altri luoghi
                          </SelectLabel>
                          {rest.map(item)}
                        </SelectGroup>
                      </>
                    );
                  })()}
                </SelectContent>
              </Select>
              {createLocationMissing ? (
                <p className="mt-1.5 text-xs font-medium text-[#6a6a6a]" data-testid="create-location-required">
                  Scegli il luogo: più luoghi fanno{" "}
                  {createLocationContext.license?.category ?? "questa patente"}
                  {createLocationContext.license?.transmission === "automatic"
                    ? " automatico"
                    : createLocationContext.license?.transmission === "manual"
                      ? " manuale"
                      : ""}
                  .
                </p>
              ) : null}
            </div>
          )}
          <div>
            <p className="mb-1.5 text-xs font-semibold text-[#555555]">
              {multiMode ? "Nota comune" : "Note"}
              {multiMode ? (
                <span className="ml-1.5 font-medium text-[#929292]">· vale per le guide senza una nota propria</span>
              ) : null}
            </p>
            <Textarea
              value={form.notes}
              onChange={(e) => setForm((prev) => ({ ...prev, notes: e.target.value }))}
              placeholder="Note opzionali sulla guida"
              rows={2}
              disabled={creating}
              className="resize-none text-sm"
            />
          </div>
        </div>
        )}
      </CreateEventPopover>

      {/* ── Richiesta guida del consorzio (card 1:1 dal prototipo) ── */}
      <GuideRequestCard
        open={guideRequest !== null}
        onClose={() => { if (!guideResponding && !proposeSlotOpen) closeGuideRequest(); }}
        anchor={popoverAnchor}
        rows={(() => {
          if (!guideRequest || !guideDraft) return [];
          const startDate = buildLocalDateTime(guideDraft.ymd, guideDraft.time);
          const endDate = new Date(startDate.getTime() + guideDraft.durationMinutes * 60000);
          const when = `${startDate.toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "short" })}, ${guideDraft.time}–${pad(endDate.getHours())}:${pad(endDate.getMinutes())}`;
          const draftVehicleName = guideDraft.vehicleId
            ? vehicles.find((v) => v.id === guideDraft.vehicleId)?.name ??
              guideRequest.vehicleName ??
              "—"
            : "Da assegnare";
          return [
            ["Quando", when.charAt(0).toUpperCase() + when.slice(1)],
            ["Autoscuola", guideRequest.schoolName],
            ["Veicolo", draftVehicleName],
            ["Allievo", guideRequest.studentName],
          ] as Array<[string, string]>;
        })()}
        instructors={instructors.map((instructor) => ({ id: instructor.id, name: instructor.name }))}
        instructorId={guideDraft?.instructorId ?? ""}
        onInstructorChange={(value) =>
          setGuideDraft((prev) => (prev ? { ...prev, instructorId: value } : prev))
        }
        note={guideRequest?.note}
        responding={guideResponding}
        onAccept={() => void handleAcceptGuideRequest()}
        onReject={() => void handleRejectGuideRequest()}
        onMoveHint={openProposeSlot}
      />

      {/* ── Dialog "Proponi un altro orario" (azione Sposta, prototipo):
          modifica il draft (il ghost in agenda si aggiorna live) e invia la
          controproposta all'autoscuola. ── */}
      <ProposeSlotDialog
        open={proposeSlotOpen && guideRequest !== null && guideDraft !== null}
        onClose={() => { if (!proposeSubmitting) cancelProposeSlot(); }}
        ymd={guideDraft?.ymd ?? ""}
        time={guideDraft?.time ?? "09:00"}
        durationMinutes={guideDraft?.durationMinutes ?? 60}
        vehicleId={guideDraft?.vehicleId ?? null}
        vehicles={vehicles.map((v) => ({ id: v.id, name: v.name }))}
        onChange={(patch) =>
          setGuideDraft((prev) => (prev ? { ...prev, ...patch } : prev))
        }
        submitting={proposeSubmitting}
        onSubmit={() => void handleProposeSlot()}
      />

      {/* ── Recurring Block Delete Confirmation ── */}
      <Dialog open={blockDeleteConfirm !== null} onOpenChange={(open) => { if (!open) setBlockDeleteConfirm(null); }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Elimina evento ricorrente</DialogTitle>
          </DialogHeader>
          <p className="text-xs text-muted-foreground">
            Questo evento fa parte di una ricorrenza. Cosa vuoi eliminare?
          </p>
          <div className="flex flex-col gap-2 pt-2">
            <Button
              variant="outline"
              size="sm"
              disabled={blockDeleting !== null}
              onClick={async () => {
                if (!blockDeleteConfirm) return;
                setBlockDeleting(blockDeleteConfirm.id);
                const res = await deleteInstructorBlock(blockDeleteConfirm.id);
                setBlockDeleting(null);
                if (!res.success) { toast.error({ description: res.message ?? "Errore." }); return; }
                setInstructorBlocks((prev) => prev.filter((x) => x.id !== blockDeleteConfirm.id));
                setBlockDeleteConfirm(null);
                toast.success({ description: "Singolo evento eliminato." });
              }}
            >
              Solo questo evento
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="text-red-600 border-red-200 hover:bg-red-50 hover:text-red-700"
              disabled={blockDeleting !== null}
              onClick={async () => {
                if (!blockDeleteConfirm?.recurrenceGroupId) return;
                setBlockDeleting(blockDeleteConfirm.id);
                const res = await deleteInstructorBlockRecurrence(blockDeleteConfirm.recurrenceGroupId);
                setBlockDeleting(null);
                if (!res.success) { toast.error({ description: res.message ?? "Errore." }); return; }
                setInstructorBlocks((prev) => prev.filter((x) => x.recurrenceGroupId !== blockDeleteConfirm.recurrenceGroupId));
                setBlockDeleteConfirm(null);
                toast.success({ description: `${(res.data as { deleted: number }).deleted} eventi futuri eliminati.` });
              }}
            >
              Elimina tutta la ricorrenza futura
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setBlockDeleteConfirm(null)} disabled={blockDeleting !== null}>
              Annulla
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* ── Legend Dialog ── */}
      <Dialog open={legendOpen} onOpenChange={setLegendOpen}>
        <DialogContent className="sm:max-w-[420px] p-0">
          <div className="flex items-center gap-3 border-b border-border px-6 pt-5 pb-4">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gray-100">
              <Info className="h-4 w-4 text-gray-600" />
            </div>
            <DialogTitle className="text-sm font-semibold">Legenda colori agenda</DialogTitle>
          </div>
          <div className="px-6 py-5 space-y-5">
            {/* Guide normali: voci del criterio attivo, coi colori personalizzati */}
            <div>
              <p className="mb-2.5 text-[11px] font-semibold uppercase tracking-widest text-muted-foreground/70">
                {agendaColorCriterion === "patente" ? "Guide normali — per patente" : "Guide normali — per durata"}
              </p>
              <div className="space-y-1.5">
                {(agendaColorCriterion === "patente"
                  ? licenseLegendEntries(agendaColorOverrides.patente)
                  : DURATION_COLOR_ENTRIES.map((entry) => ({
                      entry,
                      label: entry.label,
                      overrideHex: agendaColorOverrides.durata?.[entry.key] ?? null,
                    }))
                ).map(({ entry, label, overrideHex }) => (
                  <div key={entry.key} className="flex items-center gap-3">
                    <div
                      className="agenda-card h-5 w-8 rounded-md"
                      style={agendaBlockStyle(entry, overrideHex)}
                    />
                    <span className="text-xs text-foreground">{label}</span>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-[11px] leading-snug text-muted-foreground/70">
                Criterio e colori si cambiano in Impostazioni → Aspetto.
              </p>
            </div>
            {/* Eccezioni attive del criterio corrente: vincono sul criterio */}
            {AGENDA_COLOR_EXCEPTIONS.some(
              (exc) => exc.criteria.includes(agendaColorCriterion) && agendaColorExceptions[exc.key],
            ) && (
              <div>
                <p className="mb-2.5 text-[11px] font-semibold uppercase tracking-widest text-muted-foreground/70">Eccezioni</p>
                <div className="space-y-1.5">
                  {AGENDA_COLOR_EXCEPTIONS.filter(
                    (exc) => exc.criteria.includes(agendaColorCriterion) && agendaColorExceptions[exc.key],
                  ).map((exc) => (
                    <div key={exc.key} className="flex items-center gap-3">
                      <div
                        className="agenda-card h-5 w-8 rounded-md"
                        style={agendaBlockStyle(exc.entry, agendaColorOverrides.eccezioni?.[exc.key])}
                      />
                      <span className="text-xs text-foreground">{exc.entry.label}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {automaticMarkerColor !== false && (
              <div className="flex items-center gap-3">
                <div
                  className="agenda-card h-5 w-8 rounded-md"
                  style={{
                    ...agendaBlockStyle(DURATION_COLOR_ENTRIES[2], agendaColorOverrides.durata?.d60),
                    ...automaticMarkerStyle(automaticMarkerColor),
                  }}
                />
                <span className="text-xs text-foreground">Bordo: guida con mezzo automatico</span>
              </div>
            )}
            <div>
              <p className="mb-2.5 text-[11px] font-semibold uppercase tracking-widest text-muted-foreground/70">Per tipo &amp; stato</p>
              <div className="space-y-1.5">
                {[
                  { label: "Esame", className: "bg-[#F5F0FF] shadow-[0_3px_8px_rgba(139,92,246,0.35)]" },
                  { label: "Guida di gruppo", className: "bg-[#ECFDF5] shadow-[0_3px_8px_rgba(16,185,129,0.35)]" },
                  { label: "Gruppo moto", className: "bg-[#FFEDD5] shadow-[0_3px_8px_rgba(249,115,22,0.35)]" },
                  { label: "Evento bloccante", className: "bg-[#F3F4F8]" },
                  { label: "Annullata / Assente", className: "bg-[#F3F4F8]" },
                ].map((item) => (
                  <div key={item.label} className="flex items-center gap-3">
                    <div className={cn("h-5 w-8 rounded-md", item.className)} />
                    <span className="text-xs text-foreground">{item.label}</span>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-[11px] leading-snug text-muted-foreground/70">
                Lo stato della guida (programmata, presente, completata…) è indicato dal badge sul blocco: il colore di sfondo racconta durata o tipo.
              </p>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* ── Exam Detail Panel ── */}
      <Dialog open={examPanelGroup !== null} onOpenChange={(open) => { if (!open) setExamPanelGroup(null); }} modal={false}>
        <DialogContent
          className="max-w-[480px] gap-0 overflow-visible rounded-[20px] p-0"
          onInteractOutside={(e) => e.preventDefault()}
        >
          {examPanelGroup && (() => {
            const eg = examPanelGroup;
            const egStart = toDate(eg.startsAt);
            const examHasTime = Boolean(eg.endsAt);
            const egEnd = eg.endsAt ? toDate(eg.endsAt) : new Date(egStart.getTime() + 60 * 60 * 1000);
            const studentById = new Map(students.map((s) => [s.id, s] as const));
            const draftStudents = examDraftStudentIds
              .map((id) => studentById.get(id))
              .filter((s): s is (typeof students)[number] => Boolean(s));
            const examAddable = filterStudentsBySchool(students, examPanelSchoolFilter).filter(
              (s) => !examDraftStudentIds.includes(s.id),
            );
            const examQuery = examPanelStudentSearch.trim().toLowerCase();
            const examBrowse = sortStudentsByName(
              examAddable.filter((s) => !examQuery || studentMatchesQuery(s, examQuery)),
              studentNameOrder,
            )
              // Come nel picker di creazione: i "pronti" salgono in cima anche qui.
              .sort((a, b) => Number(Boolean(b.examReady)) - Number(Boolean(a.examReady)));
            // Esito esame: vive sulla RIGA dell'appuntamento, quindi la fonte è
            // eg.appointments (una riga per iscritto), non la lista studenti.
            const examOutcomeByStudent = new Map(
              eg.appointments
                .filter((a) => !isExamPlaceholder(a))
                .map((a) => [a.student.id, asExamOutcome(a.examOutcome)] as const),
            );
            const examOutcomeRows: ExamOutcomeRow[] = eg.appointments
              .filter((a) => !isExamPlaceholder(a) && canRecordExamOutcome({
                type: a.type,
                status: a.status,
                studentId: a.student.id,
                startsAt: a.startsAt,
              }))
              .map((a) => ({
                appointmentId: a.id,
                studentId: a.student.id,
                name: formatStudentName(a.student, studentNameOrder),
                subtitle: a.student.licenseCategory
                  ? licensePathPhrase(a.student.licenseCategory, a.student.transmission)
                  : null,
                initials: examStudentInitials(a.student, studentNameOrder),
                examReady: Boolean(a.student.examReady),
                outcome: asExamOutcome(a.examOutcome),
              }));
            const examOutcomeMissing = examOutcomeRows.filter((r) => !r.outcome).length;
            const examLicenseNumbers = Object.fromEntries(
              examOutcomeRows.map((r) => [r.studentId, studentById.get(r.studentId)?.licenseNumber ?? null]),
            );
            // Diff draft vs salvato → abilita il bottone unico "Salva modifiche".
            const origTime = examHasTime ? `${String(egStart.getHours()).padStart(2, "0")}:${String(egStart.getMinutes()).padStart(2, "0")}` : null;
            const origInstructorId = eg.instructorId ?? null;
            const origStudentIds = eg.appointments.filter((a) => !isExamPlaceholder(a)).map((a) => a.student.id);
            const placeholderApptIds = eg.appointments.filter((a) => isExamPlaceholder(a)).map((a) => a.id);
            const sortIds = (a: string[]) => [...a].sort().join(",");
            const origDurationMin = examHasTime ? Math.max(15, Math.round((egEnd.getTime() - egStart.getTime()) / 60000)) : 60;
            const timeChanged = examDraftTime !== origTime;
            // La durata conta solo quando c'è un orario (con "da definire" non ha senso).
            const durationChanged = examDraftTime !== null && examDraftDurationMin !== origDurationMin;
            const timingChanged = timeChanged || durationChanged;
            const instrChanged = examDraftInstructorId !== origInstructorId;
            const origCoIds = eg.coInstructors.map((co) => co.id);
            const coChanged = sortIds(examDraftCoInstructorIds) !== sortIds(origCoIds);
            const noteChanged = examNoteDraft.trim() !== (eg.notes ?? "").trim();
            const examinersChanged = normalizeExaminers(examDraftExaminers).join("\n") !== eg.examiners.join("\n");
            const studentsChanged = sortIds(examDraftStudentIds) !== sortIds(origStudentIds);
            const examDirty = timingChanged || instrChanged || coChanged || noteChanged || examinersChanged || studentsChanged;
            // endsAt = start + durata scelta. Preservare la durata è ciò che tiene
            // insieme il gruppo esame (chiave = start|end|istruttore): un allievo
            // aggiunto o un cambio orario mantengono lo stesso [start,end].
            const buildExamStart = () => {
              const base = new Date(egStart);
              if (examDraftTime) {
                const [h, m] = examDraftTime.split(":").map(Number);
                base.setHours(h, m, 0, 0);
                return { startsAt: base.toISOString(), endsAt: new Date(base.getTime() + examDraftDurationMin * 60000).toISOString() as string | undefined };
              }
              base.setHours(0, 0, 0, 0);
              return { startsAt: base.toISOString(), endsAt: undefined as string | undefined };
            };
            const saveExam = async () => {
              // Zero students is allowed: the exam keeps a single studentless
              // placeholder row (created/kept server-side) so the slot survives.
              setExamPanelPending(true);
              try {
                const studentToAppt = new Map(eg.appointments.map((a) => [a.student.id, a.id] as const));
                const removed = origStudentIds.filter((id) => !examDraftStudentIds.includes(id));
                const added = examDraftStudentIds.filter((id) => !origStudentIds.includes(id));
                const { startsAt, endsAt } = buildExamStart();
                for (const sid of removed) {
                  const apptId = studentToAppt.get(sid);
                  if (!apptId) continue;
                  const r = await removeExamStudent(apptId);
                  if (!r.success) { toast.error({ description: r.message ?? "Errore." }); setExamPanelPending(false); return; }
                }
                // Move any empty placeholder to the target slot BEFORE adding, so the
                // first added student converts it (matched by slot) rather than
                // spawning a ghost row at the old time.
                if (placeholderApptIds.length && (timingChanged || instrChanged || coChanged)) {
                  if (timingChanged) {
                    const r = await updateExamTime({ appointmentIds: placeholderApptIds, startsAt, endsAt });
                    if (!r.success) { toast.error({ description: r.message ?? "Errore." }); setExamPanelPending(false); return; }
                  }
                  if (instrChanged || coChanged) {
                    const r = await updateExamInstructor({ appointmentIds: placeholderApptIds, instructorId: examDraftInstructorId, coInstructorIds: examDraftCoInstructorIds });
                    if (!r.success) { toast.error({ description: r.message ?? "Errore." }); setExamPanelPending(false); return; }
                  }
                }
                for (const sid of added) {
                  const r = await addExamStudent({ studentId: sid, startsAt, endsAt, instructorId: examDraftInstructorId, coInstructorIds: examDraftCoInstructorIds, notes: examNoteDraft.trim() || undefined, examiners: normalizeExaminers(examDraftExaminers) });
                  if (!r.success) { toast.error({ description: r.message ?? "Errore." }); setExamPanelPending(false); return; }
                }
                const keptApptIds = origStudentIds
                  .filter((id) => examDraftStudentIds.includes(id))
                  .map((id) => studentToAppt.get(id))
                  .filter((x): x is string => Boolean(x));
                // When no student was added, the exam is still empty → apply
                // metadata to the surviving placeholder row(s).
                const metaApptIds = added.length === 0 ? [...keptApptIds, ...placeholderApptIds] : keptApptIds;
                if (metaApptIds.length) {
                  if (timingChanged) {
                    const r = await updateExamTime({ appointmentIds: metaApptIds, startsAt, endsAt });
                    if (!r.success) { toast.error({ description: r.message ?? "Errore." }); setExamPanelPending(false); return; }
                  }
                  if (instrChanged || coChanged) {
                    const r = await updateExamInstructor({ appointmentIds: metaApptIds, instructorId: examDraftInstructorId, coInstructorIds: examDraftCoInstructorIds });
                    if (!r.success) { toast.error({ description: r.message ?? "Errore." }); setExamPanelPending(false); return; }
                  }
                  if (noteChanged || examinersChanged) {
                    const r = await updateExamDetails({
                      appointmentIds: metaApptIds,
                      ...(noteChanged ? { notes: examNoteDraft.trim() || null } : {}),
                      ...(examinersChanged ? { examiners: normalizeExaminers(examDraftExaminers) } : {}),
                    });
                    if (!r.success) { toast.error({ description: r.message ?? "Errore." }); setExamPanelPending(false); return; }
                  }
                }
                setExamPanelPending(false);
                setExamPanelGroup(null);
                load({ silent: true });
                toast.success({ description: "Esame aggiornato." });
              } catch {
                setExamPanelPending(false);
                toast.error({ description: "Errore durante il salvataggio." });
              }
            };
            return (
              <>
                <div className="flex max-h-[88vh] flex-col rounded-[20px]">
                <div className="min-h-0 flex-1 overflow-y-auto p-7 pb-4">
                {/* Header */}
                <div className="flex items-center gap-2.5 pr-10">
                  <DialogTitle className="text-[19px] font-bold tracking-[-0.2px] text-foreground">Esame</DialogTitle>
                </div>
                <DialogDescription className="mt-1 text-[13px] font-medium leading-normal text-[#929292]">
                  {egStart.toLocaleDateString("it-IT", { weekday: "long", day: "2-digit", month: "long" })}
                  {examHasTime ? ` · ${formatTimeRange(egStart, egEnd)}` : " · Orario da definire"}
                  {` · ${draftStudents.length} ${draftStudents.length === 1 ? "allievo" : "allievi"}`}
                </DialogDescription>

                <div className="mt-5 space-y-5">
                  {/* Orario — TimePicker (onClear = orario da definire) */}
                  <div>
                    <div className="mb-1.5 text-[13px] font-semibold text-[#6a6a6a]">Orario</div>
                    <TimePickerInput
                      freeInput
                      value={examDraftTime}
                      placeholder="Orario da definire"
                      minuteStep={15}
                      className="w-full justify-between py-[11px]"
                      onChange={(t) => setExamDraftTime(t)}
                      onClear={examDraftTime ? () => setExamDraftTime(null) : undefined}
                    />
                  </div>

                  {/* Durata / fine — solo se l'esame ha un orario */}
                  {examDraftTime ? (
                    <DurationField
                      startTime={examDraftTime}
                      durationMin={examDraftDurationMin}
                      onDurationChange={setExamDraftDurationMin}
                    />
                  ) : null}

                  {/* Istruttore */}
                  <div>
                    <div className="mb-1.5 text-[13px] font-semibold text-[#6a6a6a]">Istruttore accompagnatore</div>
                    <div className="flex items-center gap-2">
                      <Select
                        value={examDraftInstructorId ?? "__none__"}
                        onValueChange={(v) => setExamDraftInstructorId(v === "__none__" ? null : v)}
                      >
                        <SelectTrigger className="h-auto w-full rounded-[14px] border-0 bg-white px-3.5 py-[11px] shadow-clay-sink focus-visible:shadow-clay-focus data-[state=open]:shadow-clay-focus" disabled={examPanelPending}>
                          <SelectValue placeholder="Nessuno" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__none__">Nessuno</SelectItem>
                          {instructors.map((i) => <SelectItem key={i.id} value={i.id}>{i.name}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </div>
                    {/* REG-589: mancava del tutto in modifica — i colleghi si
                        potevano mettere solo alla creazione dell'esame. */}
                    <div className="mt-2.5">
                      <CoInstructorPicker
                        instructors={instructors}
                        mainInstructorId={examDraftInstructorId}
                        value={examDraftCoInstructorIds}
                        onChange={setExamDraftCoInstructorIds}
                        disabled={examPanelPending}
                        label="Altri accompagnatori"
                      />
                    </div>
                  </div>

                  {/* REG-640: esaminatori esterni, prima degli allievi */}
                  <div>
                    <div className="mb-1.5 text-[13px] font-semibold text-[#6a6a6a]">Esaminatori</div>
                    <ExaminersField
                      value={examDraftExaminers}
                      onChange={setExamDraftExaminers}
                      suggestions={examinerSuggestions}
                      disabled={examPanelPending}
                    />
                  </div>

                  {/* Allievi iscritti */}
                  <div>
                    <div className="mb-3 mt-6 flex items-baseline justify-between gap-3">
                      <span className="text-[15px] font-semibold text-foreground">Allievi iscritti</span>
                      <span className="text-[12.5px] font-medium text-[#929292]">
                        {draftStudents.length} {draftStudents.length === 1 ? "iscritto" : "iscritti"}
                      </span>
                    </div>
                    <div className="rounded-[12px] border-[1.5px] border-[#ededed]">
                      {draftStudents.map((s, idx) => (
                        <div key={s.id} className={cn("flex items-center justify-between gap-2 px-4 py-3", idx > 0 && "border-t border-[#f0f0f0]")}>
                          <span className="flex min-w-0 items-center gap-3">
                            <UserPhotoCircle userId={s.id} size={36} className={s.examReady ? "ring-2 ring-[#1a7f50]" : undefined}>
                              <span
                                className={cn(
                                  "flex size-9 shrink-0 select-none items-center justify-center rounded-full bg-[#f2f2f2] text-[12px] font-bold text-[#555555]",
                                  s.examReady && "ring-2 ring-[#1a7f50]",
                                )}
                              >
                                {examStudentInitials(s, studentNameOrder)}
                              </span>
                            </UserPhotoCircle>
                            <span className="flex min-w-0 flex-col">
                              <span className="flex min-w-0 items-center gap-1.5">
                                <span className="truncate text-sm font-semibold text-foreground">{formatStudentName(s, studentNameOrder)}</span>
                                {s.examReady && (
                                  <span
                                    title={examReadyTitle(s.examReadyAt)}
                                    className="shrink-0 rounded-full border border-[#c5e8d4] bg-[#f0faf4] px-2 py-[1px] text-[10px] font-semibold text-[#1a7f50]"
                                  >
                                    Pronto
                                  </span>
                                )}
                              </span>
                              {s.licenseCategory ? (
                                <span className="truncate text-[12px] font-medium text-[#929292]">
                                  {licensePathPhrase(s.licenseCategory, s.transmission)}
                                </span>
                              ) : null}
                            </span>
                          </span>
                          <span className="flex shrink-0 items-center gap-2">
                          <ExamOutcomePill outcome={examOutcomeByStudent.get(s.id)} />
                          <button
                            type="button"
                            title="Rimuovi dall'esame"
                            disabled={examPanelPending || draftStudents.length <= 1}
                            onClick={() => setExamDraftStudentIds((prev) => prev.filter((id) => id !== s.id))}
                            className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#c13515] transition-colors hover:bg-[#fdf3f1] disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            <Trash2 className="size-4" strokeWidth={1.8} />
                          </button>
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Aggiungi allievi — trigger del pannello laterale */}
                  <div>
                    <div className="mb-2 mt-6 text-[15px] font-semibold text-foreground">Aggiungi allievi</div>
                    <button
                      type="button"
                      onClick={() => setExamPanelBrowseOpen((v) => !v)}
                      disabled={examAddable.length === 0}
                      className={cn(
                        "inline-flex cursor-pointer select-none items-center gap-2 rounded-full border-[1.5px] px-[22px] py-[11px] text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50",
                        examPanelBrowseOpen
                          ? "border-[#222222] bg-[#f7f7f7] text-foreground"
                          : "border-[#dddddd] text-foreground hover:border-[#222222] hover:bg-[#f7f7f7]",
                      )}
                    >
                      <Plus className="size-4" strokeWidth={2} />
                      {examAddable.length > 0 ? `Sfoglia allievi · ${examAddable.length}` : "Tutti gli allievi aggiunti"}
                    </button>
                    {/* Registra esito: CTA primario finché c'è da fare, bottone
                        qualunque quando non c'è più. Un'interfaccia che grida
                        sempre non grida mai. */}
                    {examOutcomeRows.length > 0 && (
                      examOutcomeMissing > 0 ? (
                        <button
                          type="button"
                          onClick={() => { setExamPanelBrowseOpen(false); setExamOutcomeOpen((v) => !v); }}
                          className="ml-2 inline-flex cursor-pointer select-none items-center gap-[9px] rounded-full bg-[#222222] px-5 py-3 text-sm font-semibold text-white shadow-cta transition-colors hover:bg-black"
                        >
                          <Check className="size-4" strokeWidth={2.2} />
                          Registra esito
                          <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-[#facc15] px-[7px] py-px text-[12px] font-extrabold text-[#3d3000]">
                            {examOutcomeMissing}
                          </span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => { setExamPanelBrowseOpen(false); setExamOutcomeOpen((v) => !v); }}
                          className="ml-2 inline-flex cursor-pointer select-none items-center gap-2 rounded-full border-[1.5px] border-[#dddddd] px-[22px] py-[11px] text-sm font-semibold text-[#6a6a6a] transition-colors hover:border-[#222222] hover:bg-[#f7f7f7]"
                        >
                          <Check className="size-4 text-[#1a7f50]" strokeWidth={2.2} />
                          Esiti registrati
                        </button>
                      )
                    )}
                  </div>

                  {/* Note — editabili */}
                  <div>
                    <div className="mb-1.5 text-[13px] font-semibold text-[#6a6a6a]">Note</div>
                    <textarea
                      value={examNoteDraft}
                      onChange={(e) => setExamNoteDraft(e.target.value)}
                      rows={3}
                      maxLength={2000}
                      disabled={examPanelPending}
                      placeholder="Es: Esame pratico patente B, sede Motorizzazione…"
                      className="w-full resize-y rounded-[14px] border-0 bg-white px-3.5 py-2.5 text-sm font-medium text-foreground shadow-clay-sink outline-none transition-shadow duration-200 placeholder:text-[#c1c1c1] focus:shadow-clay-focus disabled:opacity-60"
                    />
                  </div>
                </div>
                </div>

                {/* Footer pinnato: "Salva" sempre raggiungibile anche col dialog lungo */}
                <div className="shrink-0 space-y-2 rounded-b-[20px] border-t border-[#f0f0f0] bg-white px-7 py-4">
                    <Button
                      type="button"
                      size="bare"
                      disabled={!examDirty && !examPanelPending}
                      loading={examPanelPending}
                      onClick={saveExam}
                      className="flex w-full py-3 text-sm"
                    >
                      Salva modifiche
                    </Button>
                    <button
                      type="button"
                      disabled={examPanelPending}
                      onClick={async () => {
                        setExamPanelPending(true);
                        const res = await cancelExamEvent(eg.appointments.map((a) => a.id));
                        setExamPanelPending(false);
                        if (!res.success) { toast.error({ description: res.message ?? "Errore." }); return; }
                        setExamPanelGroup(null);
                        load({ silent: true });
                        toast.success({ description: "Esame annullato." });
                      }}
                      className="flex w-full cursor-pointer items-center justify-center rounded-full py-3 text-sm font-semibold text-[#c13515] transition-colors hover:bg-[#fdf3f1] disabled:opacity-60"
                    >
                      Annulla esame
                    </button>
                </div>
                </div>

                {/* Pannello laterale "Aggiungi allievi": card gemella a destra */}
                <AnimatePresence>
                  {examPanelBrowseOpen && (
                    <motion.div
                      key="exam-add-panel"
                      initial={{ opacity: 0, x: -14 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: -10 }}
                      transition={{ duration: 0.18, ease: "easeOut" }}
                      className="absolute left-[calc(100%+14px)] top-0 flex max-h-[88vh] w-[340px] flex-col rounded-[20px] border border-border bg-white p-6 shadow-card-primary"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[17px] font-bold tracking-[-0.2px] text-foreground">Aggiungi allievi</span>
                        <button
                          type="button"
                          aria-label="Chiudi elenco"
                          onClick={() => setExamPanelBrowseOpen(false)}
                          className="flex size-8 cursor-pointer items-center justify-center rounded-full bg-[#f7f7f7] transition-colors hover:bg-[#e9e9e9]"
                        >
                          <X className="size-3.5 text-foreground" strokeWidth={2} />
                        </button>
                      </div>
                      <p className="mt-0.5 text-[12.5px] font-medium text-[#929292]">
                        {draftStudents.length} iscritti · {examAddable.length} da aggiungere
                      </p>
                      {showSchoolFilter && (
                        <div className="mt-3">
                          <SchoolFilterSelect
                            schools={consortiumSchools}
                            value={examPanelSchoolFilter}
                            onChange={setExamPanelSchoolFilter}
                          />
                        </div>
                      )}
                      <div className="mt-3 flex items-center gap-2.5 rounded-[14px] bg-white px-3.5 shadow-clay-sink transition-shadow duration-200 focus-within:shadow-clay-focus">
                        <Search className="size-4 shrink-0 text-[#a8a8a8]" strokeWidth={1.8} />
                        <input
                          value={examPanelStudentSearch}
                          onChange={(e) => setExamPanelStudentSearch(e.target.value)}
                          placeholder="Cerca un allievo"
                          autoFocus
                          className="min-w-0 flex-1 bg-transparent py-[9px] text-sm font-medium text-foreground outline-none placeholder:text-[#c1c1c1]"
                        />
                      </div>
                      <div className="mt-2.5 min-h-0 flex-1 overflow-y-auto rounded-[12px] border-[1.5px] border-[#ededed]">
                        {examBrowse.length === 0 ? (
                          <p className="px-4 py-3.5 text-[12.5px] font-medium text-[#929292]">
                            {examPanelStudentSearch.trim()
                              ? `Nessun allievo trovato per «${examPanelStudentSearch.trim()}».`
                              : "Tutti gli allievi sono già iscritti."}
                          </p>
                        ) : (
                          examBrowse.map((s, idx) => (
                            <div key={s.id} className={cn("flex items-center justify-between gap-3 px-3.5 py-2.5", idx > 0 && "border-t border-[#f0f0f0]")}>
                              <span className="flex min-w-0 items-center gap-2.5">
                                <UserPhotoCircle userId={s.id} size={32} className={s.examReady ? "ring-2 ring-[#1a7f50]" : undefined}>
                                  <span
                                    className={cn(
                                      "flex size-8 shrink-0 select-none items-center justify-center rounded-full bg-[#f2f2f2] text-[11px] font-bold text-[#555555]",
                                      s.examReady && "ring-2 ring-[#1a7f50]",
                                    )}
                                  >
                                    {examStudentInitials(s, studentNameOrder)}
                                  </span>
                                </UserPhotoCircle>
                                <span className="flex min-w-0 flex-col">
                                  <span className="flex min-w-0 items-center gap-1.5">
                                    <span className="truncate text-sm font-medium text-foreground">{formatStudentName(s, studentNameOrder)}</span>
                                    {s.examReady && (
                                      <span
                                        title={examReadyTitle(s.examReadyAt)}
                                        className="shrink-0 rounded-full border border-[#c5e8d4] bg-[#f0faf4] px-2 py-[1px] text-[10px] font-semibold text-[#1a7f50]"
                                      >
                                        Pronto
                                      </span>
                                    )}
                                  </span>
                                  {s.licenseCategory ? (
                                    <span className="truncate text-[11.5px] font-medium text-[#929292]">
                                      {licensePathPhrase(s.licenseCategory, s.transmission)}
                                    </span>
                                  ) : null}
                                </span>
                              </span>
                              <button
                                type="button"
                                disabled={examPanelPending}
                                onClick={() => setExamDraftStudentIds((prev) => (prev.includes(s.id) ? prev : [...prev, s.id]))}
                                className="flex min-w-[88px] shrink-0 cursor-pointer select-none items-center justify-center gap-1 rounded-full border-[1.5px] border-[#dddddd] px-3 py-1.5 text-[13px] font-semibold text-foreground transition-colors hover:border-[#222222] hover:bg-[#f7f7f7] disabled:opacity-50"
                              >
                                <Plus className="size-3.5" strokeWidth={2} /> Aggiungi
                              </button>
                            </div>
                          ))
                        )}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Modalina "Registra esito": stessa forma e stesso posto di
                    "Aggiungi allievi" — due operazioni sorelle sull'esame. */}
                <ExamOutcomePanel
                  open={examOutcomeOpen}
                  onClose={() => setExamOutcomeOpen(false)}
                  rows={examOutcomeRows}
                  licenseNumberByStudent={examLicenseNumbers}
                  onRegistered={() => load({ silent: true })}
                  className="absolute left-[calc(100%+14px)] top-0"
                />
              </>
            );
          })()}
        </DialogContent>
      </Dialog>

      {/* ── Exam Creation Dialog ── */}
      <CreateEventPopover
        open={examDialogOpen}
        onClose={() => { if (!examCreating) setExamDialogOpen(false); }}
        title="Nuovo esame"
        subtitle="Pianifica un esame per uno o più allievi"
        anchor={popoverAnchor}
        sidePanel={
          examBrowseOpen ? (
            <div className="flex max-h-[80vh] w-[320px] flex-col rounded-[20px] border border-[#dddddd] bg-white p-5 shadow-[0_24px_64px_rgba(0,0,0,0.18)]">
              <div className="flex items-center justify-between">
                <span className="text-[17px] font-bold tracking-[-0.2px] text-[#222222]">Aggiungi allievi</span>
                <button
                  type="button"
                  aria-label="Chiudi elenco"
                  onClick={() => setExamBrowseOpen(false)}
                  className="flex size-8 cursor-pointer items-center justify-center rounded-full bg-[#f7f7f7] transition-colors hover:bg-[#e9e9e9]"
                >
                  <X className="size-3.5 text-[#222222]" strokeWidth={2} />
                </button>
              </div>
              <p className="mt-0.5 text-[12.5px] font-medium text-[#929292]">
                {examForm.studentIds.length} selezionati · {examAddableCount} da aggiungere
              </p>
              {showSchoolFilter && (
                <div className="mt-3">
                  <SchoolFilterSelect
                    schools={consortiumSchools}
                    value={examSchoolFilter}
                    onChange={setExamSchoolFilter}
                  />
                </div>
              )}
              <div className="mt-3 flex items-center gap-2.5 rounded-[14px] bg-white px-3.5 shadow-clay-sink transition-shadow duration-200 focus-within:shadow-clay-focus">
                <Search className="size-4 shrink-0 text-[#a8a8a8]" strokeWidth={1.8} />
                <input
                  value={examStudentSearch}
                  onChange={(e) => setExamStudentSearch(e.target.value)}
                  placeholder="Cerca un allievo"
                  autoFocus
                  className="min-w-0 flex-1 bg-transparent py-[9px] text-sm font-medium text-[#222222] outline-none placeholder:text-[#c1c1c1]"
                />
              </div>
              <div className="mt-2.5 min-h-0 flex-1 overflow-y-auto rounded-[12px] border-[1.5px] border-[#ededed]">
                {examBrowseList.length === 0 ? (
                  <p className="px-4 py-3.5 text-[12.5px] font-medium text-[#929292]">
                    {examStudentSearch.trim()
                      ? `Nessun allievo trovato per «${examStudentSearch.trim()}».`
                      : "Tutti gli allievi sono già stati aggiunti."}
                  </p>
                ) : (
                  examBrowseList.map((st, idx) => (
                    <div
                      key={st.id}
                      className={cn("flex items-center justify-between gap-3 px-3.5 py-2.5", idx > 0 && "border-t border-[#f0f0f0]")}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <UserPhotoCircle userId={st.id} size={32} className={st.examReady ? "ring-2 ring-[#1a7f50]" : undefined}>
                          <span
                            className={cn(
                              "flex size-8 shrink-0 select-none items-center justify-center rounded-full bg-[#f2f2f2] text-[11px] font-bold text-[#555555]",
                              st.examReady && "ring-2 ring-[#1a7f50]",
                            )}
                          >
                            {examStudentInitials(st, studentNameOrder)}
                          </span>
                        </UserPhotoCircle>
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="flex min-w-0 items-center gap-1.5">
                            <span className="truncate text-sm font-medium text-[#222222]">{formatStudentName(st, studentNameOrder)}</span>
                            {st.examReady && (
                              <span
                                title={examReadyTitle(st.examReadyAt)}
                                className="shrink-0 rounded-full border border-[#c5e8d4] bg-[#f0faf4] px-2 py-[1px] text-[10px] font-semibold text-[#1a7f50]"
                              >
                                Pronto
                              </span>
                            )}
                          </span>
                          {st.licenseCategory ? (
                            <span className="truncate text-[11.5px] font-medium text-[#929292]">
                              {licensePathPhrase(st.licenseCategory, st.transmission)}
                            </span>
                          ) : null}
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setExamForm((f) => ({ ...f, studentIds: [...f.studentIds, st.id] }))}
                        className="flex min-w-[88px] shrink-0 cursor-pointer select-none items-center justify-center gap-1 rounded-full border-[1.5px] border-[#dddddd] px-3 py-1.5 text-[13px] font-semibold text-[#222222] transition-colors hover:border-[#222222] hover:bg-[#f7f7f7]"
                      >
                        <Plus className="size-3.5" strokeWidth={2} /> Aggiungi
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : null
        }
        footer={
          <>
            <p className="text-[11px] font-medium text-[#929292]">
              {examForm.studentIds.length === 0
                ? "Nessun allievo — potrai aggiungerli in seguito"
                : `${examForm.studentIds.length} alliev${examForm.studentIds.length === 1 ? "o" : "i"} selezionat${examForm.studentIds.length === 1 ? "o" : "i"}`}
            </p>
            <Button
              type="button"
              size="bare"
              disabled={!examForm.date}
              loading={examCreating}
              className="flex gap-2 px-5 py-2.5 text-sm"
              onClick={async () => {
                setExamCreating(true);
                const instrId = examForm.instructorId && examForm.instructorId !== "__none__" ? examForm.instructorId : null;
                let startsAtIso: string;
                let endsAtIso: string | undefined;
                if (examForm.timeSet) {
                  const durationMs = parseInt(examForm.duration, 10) * 60 * 1000;
                  const startsAt = new Date(`${examForm.date}T${examForm.time}:00`);
                  const endsAt = new Date(startsAt.getTime() + durationMs);
                  startsAtIso = startsAt.toISOString();
                  endsAtIso = endsAt.toISOString();
                } else {
                  startsAtIso = new Date(`${examForm.date}T00:00:00`).toISOString();
                  endsAtIso = undefined;
                }
                const res = await createExamEvent({
                  studentIds: examForm.studentIds,
                  startsAt: startsAtIso,
                  endsAt: endsAtIso,
                  instructorId: instrId,
                  coInstructorIds: examForm.coInstructorIds,
                  notes: examForm.note.trim() || undefined,
                  examiners: normalizeExaminers(examForm.examiners),
                });
                setExamCreating(false);
                if (res.success) {
                  const count = (res.data as { count: number }).count;
                  toast.success({ description: count === 0 ? "Esame creato — aggiungi gli allievi quando vuoi." : `Esame creato per ${count} alliev${count === 1 ? "o" : "i"}.` });
                  setExamDialogOpen(false);
                  load({ silent: true });
                } else {
                  toast.error({ description: res.message ?? "Impossibile creare l'esame." });
                }
              }}
            >
              Crea esame
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <p className="mb-1.5 text-xs font-semibold text-[#555555]">Giorno</p>
              <DatePickerInput value={examForm.date} onChange={(v) => setExamForm((f) => ({ ...f, date: v }))} />
            </div>
            {examForm.timeSet && (
              <div>
                <p className="mb-1.5 text-xs font-semibold text-[#555555]">Orario</p>
                <TimePickerInput freeInput value={examForm.time} onChange={(v) => setExamForm((f) => ({ ...f, time: v }))} />
              </div>
            )}
          </div>
          <div
            className="flex cursor-pointer items-center justify-between rounded-[14px] bg-[#f7f7f7] px-3.5 py-2.5"
            onClick={() => setExamForm((f) => ({ ...f, timeSet: !f.timeSet }))}
          >
            <span className="text-[13px] font-medium text-[#555555]">{examForm.timeSet ? "Orario specificato" : "Orario da definire"}</span>
            <InlineToggle checked={examForm.timeSet} size="sm" />
          </div>
          {examForm.timeSet && (
            <DurationField
              startTime={examForm.time}
              durationMin={parseInt(examForm.duration, 10) || 60}
              onDurationChange={(m) => setExamForm((f) => ({ ...f, duration: String(m) }))}
            />
          )}
          <div>
            <p className="mb-1.5 text-xs font-semibold text-[#555555]">Istruttore accompagnatore</p>
            <Select value={examForm.instructorId} onValueChange={(v) => setExamForm((f) => ({ ...f, instructorId: v }))}>
              <SelectTrigger><SelectValue placeholder="Nessuno (facoltativo)" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">Nessuno</SelectItem>
                {instructors.map((i) => <SelectItem key={i.id} value={i.id}>{i.name}</SelectItem>)}
              </SelectContent>
            </Select>
            <div className="mt-2.5">
              <CoInstructorPicker
                instructors={instructors}
                mainInstructorId={
                  examForm.instructorId && examForm.instructorId !== "__none__"
                    ? examForm.instructorId
                    : null
                }
                value={examForm.coInstructorIds}
                onChange={(next) => setExamForm((f) => ({ ...f, coInstructorIds: next }))}
                label="Altri accompagnatori"
              />
            </div>
          </div>
          {/* REG-640: esaminatori esterni, prima degli allievi */}
          <div>
            <p className="mb-1.5 text-xs font-semibold text-[#555555]">Esaminatori</p>
            <ExaminersField
              value={examForm.examiners}
              onChange={(next) => setExamForm((f) => ({ ...f, examiners: next }))}
              suggestions={examinerSuggestions}
            />
          </div>
          <div>
            <p className="mb-1.5 text-xs font-semibold text-[#555555]">
              Allievi
              {examForm.studentIds.length > 0 && (
                <span className="ml-2 inline-flex items-center justify-center rounded-full bg-[#f2f2f2] px-2 py-0.5 text-[10px] font-bold text-[#222222]">
                  {examForm.studentIds.length}
                </span>
              )}
            </p>
            {examForm.studentIds.length > 0 && (
              <div className="mb-2.5 flex flex-wrap gap-1.5">
                {examForm.studentIds.map((id) => {
                  const s = students.find((st) => st.id === id);
                  if (!s) return null;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setExamForm((f) => ({ ...f, studentIds: f.studentIds.filter((x) => x !== id) }))}
                      className="flex cursor-pointer items-center gap-1.5 rounded-full border border-[#222222] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#222222] transition-colors hover:bg-[#f7f7f7]"
                    >
                      {formatStudentName(s, studentNameOrder)}
                      {s.licenseCategory ? (
                        <span className="font-medium text-[#929292]">· {licenseCategoryShort(s.licenseCategory)}{s.transmission === "automatic" && !isQualification(s.licenseCategory) ? " aut." : ""}</span>
                      ) : null}
                      <span className="text-[#929292]">&times;</span>
                    </button>
                  );
                })}
              </div>
            )}
            <button
              type="button"
              onClick={() => setExamBrowseOpen((v) => !v)}
              disabled={examAddableCount === 0}
              className={cn(
                "inline-flex cursor-pointer select-none items-center gap-2 self-start rounded-full border-[1.5px] px-[18px] py-[9px] text-[13px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50",
                examBrowseOpen
                  ? "border-[#222222] bg-[#f7f7f7] text-[#222222]"
                  : "border-[#dddddd] text-[#222222] hover:border-[#222222] hover:bg-[#f7f7f7]",
              )}
            >
              <Plus className="size-4" strokeWidth={2} />
              {examAddableCount > 0 ? `Sfoglia allievi · ${examAddableCount}` : "Tutti gli allievi aggiunti"}
            </button>
          </div>
          <div>
            <p className="mb-1.5 text-xs font-semibold text-[#555555]">Note</p>
            <Input
              value={examForm.note}
              onChange={(e) => setExamForm((f) => ({ ...f, note: e.target.value }))}
              placeholder="Es: Esame pratico patente B, sede Motorizzazione..."
            />
          </div>
        </div>
      </CreateEventPopover>

      {/* ── Instructor Block Creation Dialog ── */}
      <CreateEventPopover
        open={blockDialogOpen}
        onClose={() => { if (!blockCreating) { setBlockDialogOpen(false); setBlockEditId(null); } }}
        title={
          blockEditId
            ? (blockKind === "theory" ? "Modifica lezione teorica" : "Modifica evento bloccante")
            : (blockKind === "theory" ? "Nuova lezione teorica" : "Nuovo evento bloccante")
        }
        subtitle={blockKind === "theory" ? "Blocca la fascia oraria dell'istruttore" : "Blocca l'agenda dell'istruttore per un impegno"}
        anchor={popoverAnchor}
        footer={
          <>
            <Button type="button" variant="ghost" disabled={blockCreating} onClick={() => { setBlockDialogOpen(false); setBlockEditId(null); }}>
              Annulla
            </Button>
            <Button
              type="button"
              size="bare"
              disabled={!blockForm.instructorId || !blockForm.date}
              loading={blockCreating}
              className="flex gap-2 px-5 py-2.5 text-sm"
              onClick={async () => {
                setBlockCreating(true);
                const blockStart = new Date(`${blockForm.date}T${blockForm.startTime}:00`);
                const startsAt = blockStart.toISOString();
                const endsAt = new Date(blockStart.getTime() + parseInt(blockForm.duration, 10) * 60 * 1000).toISOString();
                const isTheory = blockKind === "theory";
                const description = blockForm.description.trim() || null;

                // ── MODIFICA (blocco singolo, niente ricorrenza) ──
                if (blockEditId) {
                  const res = await updateInstructorBlock({
                    blockId: blockEditId,
                    startsAt,
                    endsAt,
                    // teorica: reason resta il sentinel; generico: aggiorna il titolo.
                    reason: isTheory ? undefined : blockForm.reason.trim(),
                    description,
                  });
                  setBlockCreating(false);
                  if (!res.success) {
                    toast.error({ description: res.message ?? "Errore salvataggio." });
                    return;
                  }
                  setBlockDialogOpen(false);
                  setBlockEditId(null);
                  load({ silent: true });
                  toast.success({ description: isTheory ? "Lezione teorica aggiornata." : "Evento aggiornato." });
                  return;
                }

                // ── CREAZIONE ──
                const res = await createInstructorBlock({
                  instructorId: blockForm.instructorId,
                  startsAt,
                  endsAt,
                  reason: isTheory ? "theory_lesson" : (blockForm.reason.trim() || undefined),
                  description: description ?? undefined,
                  recurring: blockForm.recurring,
                  recurringWeeks: blockForm.recurring ? blockForm.recurringWeeks : undefined,
                });
                setBlockCreating(false);
                if (!res.success) {
                  toast.error({ description: res.message ?? (isTheory ? "Errore creazione lezione." : "Errore creazione evento.") });
                  return;
                }
                setBlockDialogOpen(false);
                load({ silent: true });
                const count = (res as { count?: number }).count ?? 1;
                toast.success({
                  description: isTheory
                    ? (count > 1 ? `${count} lezioni teoriche create.` : "Lezione teorica creata.")
                    : (count > 1 ? `${count} eventi ricorrenti creati.` : "Evento creato."),
                });
              }}
            >
              {blockEditId ? "Salva modifiche" : blockKind === "theory" ? "Crea lezione" : "Crea evento"}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <p className="mb-1.5 text-xs font-semibold text-[#555555]">Istruttore</p>
            <Select value={blockForm.instructorId} onValueChange={(v) => setBlockForm((f) => ({ ...f, instructorId: v }))}>
              <SelectTrigger><SelectValue placeholder="Seleziona istruttore" /></SelectTrigger>
              <SelectContent>
                {instructors.map((i) => (
                  <SelectItem key={i.id} value={i.id}>{i.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <p className="mb-1.5 text-xs font-semibold text-[#555555]">Data</p>
              <DatePickerInput value={blockForm.date} onChange={(v) => setBlockForm((f) => ({ ...f, date: v }))} />
            </div>
            <div>
              <p className="mb-1.5 text-xs font-semibold text-[#555555]">Ora inizio</p>
              <TimePickerInput freeInput value={blockForm.startTime} onChange={(v) => setBlockForm((f) => ({ ...f, startTime: v }))} />
            </div>
          </div>
          <DurationField
            startTime={blockForm.startTime}
            durationMin={parseInt(blockForm.duration, 10) || 60}
            onDurationChange={(m) => setBlockForm((f) => ({ ...f, duration: String(m) }))}
            chips={[15, 30, 45, 60, 90, 120]}
          />
          {blockKind === "theory" ? (
            <div className="flex items-start gap-2.5 rounded-[10px] bg-[#E6E9FF] px-3.5 py-3">
              <Lock className="mt-0.5 size-4 shrink-0 text-[#4f46e5]" strokeWidth={2} />
              <p className="text-[12.5px] font-medium leading-snug text-[#3730a3]">
                In questa fascia l&apos;istruttore risulta occupato: gli allievi non vedranno slot prenotabili e non sarà possibile inserire guide, esami o guide di gruppo sovrapposte.
              </p>
            </div>
          ) : (
            <div>
              <p className="mb-1.5 text-xs font-semibold text-[#555555]">Titolo (opzionale)</p>
              <Input value={blockForm.reason} onChange={(e) => setBlockForm((f) => ({ ...f, reason: e.target.value }))} placeholder="Es: Riunione, Visita medica, Ferie..." />
            </div>
          )}
          <div>
            <p className="mb-1.5 text-xs font-semibold text-[#555555]">Descrizione (opzionale)</p>
            <Textarea
              value={blockForm.description}
              onChange={(e) => setBlockForm((f) => ({ ...f, description: e.target.value }))}
              placeholder={blockKind === "theory" ? "Es: argomento della lezione, aula, materiale…" : "Note aggiuntive…"}
              rows={2}
              maxLength={500}
              className="resize-none"
            />
          </div>
          {/* La ricorrenza vale solo in creazione: in modifica si edita il singolo blocco. */}
          {!blockEditId && (
            <div className="space-y-2">
              <div
                className="flex cursor-pointer items-center justify-between rounded-[14px] bg-[#f7f7f7] px-3.5 py-2.5"
                onClick={() => setBlockForm((f) => ({ ...f, recurring: !f.recurring }))}
              >
                <span className="text-[13px] font-medium text-[#555555]">Evento ricorrente</span>
                <InlineToggle checked={blockForm.recurring} size="sm" />
              </div>
              {blockForm.recurring && (
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground">Ripeti per</span>
                  <Input
                    type="number"
                    min={2}
                    max={52}
                    value={blockForm.recurringWeeks}
                    onChange={(e) => setBlockForm((f) => ({ ...f, recurringWeeks: Math.max(2, Math.min(52, Number(e.target.value) || 2)) }))}
                    className="h-8 w-16 text-xs"
                  />
                  <span className="text-xs text-muted-foreground">settimane</span>
                </div>
              )}
            </div>
          )}
        </div>
      </CreateEventPopover>

      {/* ── Holiday Creation Modal (single day + range) ── */}
      <DayNoteDialog
        open={dayNoteDialogOpen}
        onClose={() => setDayNoteDialogOpen(false)}
        initialDate={dayNoteDialogDate}
        notes={dayNoteMap}
        onSaved={(date, text) => {
          setDayNotes((prev) => {
            const rest = prev.filter((n) => n.date !== date);
            return text ? [...rest, { date, text }] : rest;
          });
        }}
      />
      {dayHeaderMenu && typeof document !== "undefined" && createPortal(
        <div className="fixed inset-0 z-[90]" onMouseDown={() => setDayHeaderMenu(null)} onContextMenu={(e) => { e.preventDefault(); setDayHeaderMenu(null); }}>
          <div
            role="menu"
            data-testid="day-header-menu"
            className="absolute min-w-[200px] rounded-[12px] border border-[#ebebeb] bg-white p-1 shadow-[0_8px_28px_rgba(0,0,0,0.12)]"
            style={{
              left: Math.min(dayHeaderMenu.x, window.innerWidth - 216),
              top: Math.min(dayHeaderMenu.y, window.innerHeight - 140),
            }}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="px-3 pb-1 pt-1.5 text-[11px] font-semibold text-[#9a9a9a] first-letter:uppercase">
              {dayHeaderMenu.day.toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" })}
            </div>
            {officeNotes && (
              <button
                type="button"
                role="menuitem"
                data-testid="day-header-menu-note"
                className="flex w-full cursor-pointer items-center gap-2.5 rounded-[8px] px-3 py-2 text-[13px] font-medium text-foreground transition-colors hover:bg-[#f5f5f5]"
                onClick={() => { const d = dayHeaderMenu.day; setDayHeaderMenu(null); openDayNote(d); }}
              >
                <NotebookPen className="size-4 text-[#5c554c]" strokeWidth={1.7} />
                {dayNoteMap.has(formatYmd(dayHeaderMenu.day)) ? "Modifica nota del giorno" : "Nota del giorno"}
              </button>
            )}
            {holidaySet.has(formatYmd(dayHeaderMenu.day)) ? (
              <button
                type="button"
                role="menuitem"
                className="flex w-full cursor-pointer items-center gap-2.5 rounded-[8px] px-3 py-2 text-[13px] font-medium text-[#c13515] transition-colors hover:bg-red-50"
                onClick={() => { const d = dayHeaderMenu.day; setDayHeaderMenu(null); setRemoveHolidayDate(d); setRemoveHolidayDialogOpen(true); }}
              >
                <Ban className="size-4" strokeWidth={1.7} />
                Rimuovi festivo
              </button>
            ) : (
              <button
                type="button"
                role="menuitem"
                className="flex w-full cursor-pointer items-center gap-2.5 rounded-[8px] px-3 py-2 text-[13px] font-medium text-[#d97706] transition-colors hover:bg-[#fffbeb]"
                onClick={() => { const d = dayHeaderMenu.day; setDayHeaderMenu(null); setHolidayModalInitialDate(d); setHolidayModalOpen(true); }}
              >
                <Ban className="size-4" strokeWidth={1.7} />
                Segna festivo
              </button>
            )}
          </div>
        </div>,
        document.body,
      )}
      <HolidayModal
        open={holidayModalOpen}
        onClose={() => setHolidayModalOpen(false)}
        initialDate={holidayModalInitialDate}
        existingHolidays={holidaySet}
        onDone={() => load({ silent: true })}
      />

      {/* ── Holiday Removal AlertDialog ── */}
      <AlertDialog open={removeHolidayDialogOpen} onOpenChange={setRemoveHolidayDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Rimuovere il giorno festivo?</AlertDialogTitle>
            <AlertDialogDescription>
              La disponibilità normale verrà ripristinata per il{" "}
              {removeHolidayDate?.toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" })}.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annulla</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-600 hover:bg-red-700"
              onClick={async () => {
                if (!removeHolidayDate) return;
                try {
                  const res = await fetch("/api/autoscuole/holidays", {
                    method: "DELETE",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ date: formatYmd(removeHolidayDate) }),
                  });
                  const data = await res.json();
                  if (data.success) {
                    toast.success({ description: "Giorno festivo rimosso." });
                    load({ silent: true });
                  } else {
                    toast.error({ description: data.message ?? "Errore." });
                  }
                } catch { toast.error({ description: "Errore di rete." }); }
              }}
            >
              Rimuovi
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {lessonCreditsDialog}

      {/* ── Conferma prenotazione nel passato ── */}
      <AlertDialog open={pastConfirmOpen} onOpenChange={setPastConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <div className="mb-1 flex size-11 items-center justify-center rounded-[14px] border border-[#f3e2c0] bg-[#fff8ec]">
              <History className="size-[22px] text-[#e8a020]" strokeWidth={2} />
            </div>
            <AlertDialogTitle>Stai prenotando nel passato</AlertDialogTitle>
            <AlertDialogDescription>
              L&apos;orario selezionato è già trascorso. Vuoi prenotare la guida comunque?
            </AlertDialogDescription>
          </AlertDialogHeader>
          {pendingPastStart ? (
            <div className="flex items-center gap-2 rounded-xl border border-[#f3e2c0] bg-[#fff8ec] px-3 py-2 text-sm font-semibold text-[#8a6416]">
              <History className="size-4 shrink-0 text-[#e8a020]" strokeWidth={2} />
              <span className="capitalize">
                {pendingPastStart.toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" })}
                {" · "}
                {pendingPastStart.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })}
              </span>
            </div>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel>Annulla</AlertDialogCancel>
            <AlertDialogAction
              className="bg-[#111111] hover:bg-[#000000]"
              onClick={() => {
                setPastConfirmOpen(false);
                // REG-590: riprende il flusso da cui è partita la domanda.
                void (multiMode ? handleCreateBatch({ allowPast: true }) : handleCreate({ allowPast: true }));
              }}
            >
              Prenota comunque
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

    </PageWrapper>
  );
}

function startOfWeek(date: Date) {
  const copy = new Date(date);
  const day = (copy.getDay() + 6) % 7;
  copy.setDate(copy.getDate() - day);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

function addDays(date: Date, amount: number) {
  const copy = new Date(date);
  copy.setDate(copy.getDate() + amount);
  return copy;
}

function formatRangeLabel(weekStart: Date) {
  const end = addDays(weekStart, 6);
  return `${weekStart.toLocaleDateString("it-IT", {
    day: "2-digit",
    month: "short",
  })} - ${end.toLocaleDateString("it-IT", {
    day: "2-digit",
    month: "short",
  })}`;
}

function pad(value: number) {
  return value.toString().padStart(2, "0");
}

function toDate(value: string | Date | null | undefined) {
  if (!value) return new Date("");
  return value instanceof Date ? value : new Date(value);
}

function diffMinutes(a: Date, b: Date) {
  return (a.getTime() - b.getTime()) / 60000;
}

/**
 * REG-705 — nome del luogo dentro le fasce di disponibilità, solo con
 * «Disponibilità per luogo» attiva (il server manda `locationName` solo allora:
 * a funzione spenta non si disegna niente). Testo grigio in testa alla fascia,
 * «Tutti i luoghi» più chiaro; se una guida copre l'inizio scende nel primo
 * tratto libero. Tra due fasce attaccate una linea sottile segna il confine.
 * Sta sopra fascia e righe orarie (z-[1]) e sotto le guide (z-10).
 */
type BandFlash = { instructorId: string; dateKey: string; startMinutes: number; endMinutes: number; at: number };

/** REG-717: cosa serve alla scritta per aprire il menu del cambio di luogo. */
type BandEdit = {
  instructorId: string;
  instructorName: string;
  locations: BandMenuLocation[];
  defaultLocationId: string | null;
  describe: (appointment: AppointmentRow) => string;
  onChanged: (change: BandLocationChange, flash: Omit<BandFlash, "at">) => void;
  onError: (message: string) => void;
};

function AvailabilityBandLabels({
  ranges,
  appointments,
  day,
  pixelsPerMinute,
  startHour,
  endHour,
  size,
  edit,
  flash,
}: {
  ranges: AgendaAvailabilityRange[];
  appointments: AppointmentRow[];
  day: Date;
  pixelsPerMinute: number;
  /** Finestra oraria visibile (preferenze di vista), come le fasce. */
  startHour: number;
  endHour: number;
  size: "day" | "week";
  /** REG-717: con `edit` la scritta apre il menu per cambiare il luogo. */
  edit?: BandEdit;
  flash?: BandFlash | null;
}) {
  if (!ranges.some((r) => r.locationName !== undefined)) return null;
  const midnight = new Date(day);
  midnight.setHours(0, 0, 0, 0);
  const occupied = appointments.map((a) => ({
    startMinutes: diffMinutes(toDate(a.startsAt), midnight),
    endMinutes: diffMinutes(getAppointmentEnd(a), midnight),
  }));
  const visibleStart = startHour * 60;
  const visibleEnd = endHour * 60;
  const dateKey = formatYmd(day);
  const menuAppointments = edit
    ? appointments.map((a) => ({
        id: a.id,
        startMinutes: diffMinutes(toDate(a.startsAt), midnight),
        endMinutes: diffMinutes(getAppointmentEnd(a), midnight),
        locationId: a.location?.id ?? null,
        label: edit.describe(a),
      }))
    : [];
  return (
    <>
      {ranges.map((range, ri) => {
        const s = Math.max(range.startMinutes, visibleStart);
        const e = Math.min(range.endMinutes, visibleEnd);
        if (e <= s || range.locationName === undefined) return null;
        const label = bandLocationLabel(range.locationName);
        const touchesPrevious = ranges.some((o, oi) => oi !== ri && o.endMinutes === range.startMinutes);
        const at = bandLabelStartMinutes({ startMinutes: s, endMinutes: e }, occupied, pixelsPerMinute);
        return (
          <React.Fragment key={`loc-${ri}`}>
            {touchesPrevious && (
              <div
                className="pointer-events-none absolute left-0 right-0 z-[1] h-px bg-black/10"
                style={{ top: (s - visibleStart) * pixelsPerMinute }}
              />
            )}
            {edit && flash && flash.instructorId === edit.instructorId && flash.dateKey === dateKey &&
              flash.startMinutes === range.startMinutes && flash.endMinutes === range.endMinutes && (
                <motion.div
                  key={flash.at}
                  className="pointer-events-none absolute left-0 right-0 z-[1] bg-[#111111]/10"
                  style={{ top: (s - visibleStart) * pixelsPerMinute, height: (e - s) * pixelsPerMinute }}
                  initial={{ opacity: 1 }}
                  animate={{ opacity: 0 }}
                  transition={{ duration: 0.9, ease: "easeOut" }}
                />
              )}
            {at !== null && edit ? (
              <BandLocationMenu
                label={label}
                size={size}
                top={(at - visibleStart) * pixelsPerMinute + 4}
                instructorId={edit.instructorId}
                instructorName={edit.instructorName}
                day={day}
                band={{
                  startMinutes: range.startMinutes,
                  endMinutes: range.endMinutes,
                  locationId: range.locationId ?? null,
                  inWeekly: range.inWeekly === true,
                }}
                locations={edit.locations}
                defaultLocationId={edit.defaultLocationId}
                appointments={menuAppointments}
                onChanged={(change) =>
                  edit.onChanged(change, {
                    instructorId: edit.instructorId,
                    dateKey,
                    startMinutes: range.startMinutes,
                    endMinutes: range.endMinutes,
                  })
                }
                onError={edit.onError}
              />
            ) : at !== null && (
              <div
                className={cn(
                  "pointer-events-none absolute z-[1] truncate font-medium leading-[14px] animate-in fade-in-0 duration-200",
                  size === "day" ? "left-2 right-1.5 text-[10.5px]" : "left-1.5 right-1 text-[10px]",
                  range.locationName ? "text-[#111111]/[0.58]" : "text-[#111111]/[0.38]",
                )}
                style={{ top: (at - visibleStart) * pixelsPerMinute + 4 }}
                title={label}
                data-agenda-band-location
              >
                {label}
              </div>
            )}
          </React.Fragment>
        );
      })}
    </>
  );
}

function getAppointmentEnd(appointment: AppointmentRow) {
  const start = toDate(appointment.startsAt);
  const end = appointment.endsAt ? toDate(appointment.endsAt) : null;
  if (end && !Number.isNaN(end.getTime())) return end;
  return new Date(start.getTime() + SLOT_MINUTES * 60 * 1000);
}

function normalizeDay(date: Date) {
  const copy = new Date(date);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

const MAX_VISIBLE_LANES = 2;

type LaneInfo = { lane: number; totalLanes: number; clusterId: number };
type OverflowGroup = {
  clusterId: number;
  /** Earliest start among ALL items in the cluster (minutes from day start) */
  topMinutes: number;
  /** Span of the cluster (minutes) */
  spanMinutes: number;
  /** Number of events beyond the visible lanes */
  overflowCount: number;
  /** All events in this cluster (for popover) */
  allItems: AppointmentRow[];
};
type LaneResult = {
  laneMap: Map<string, LaneInfo>;
  overflowGroups: OverflowGroup[];
};

/**
 * Compute horizontal "lanes" for overlapping appointments within a single day.
 * When a cluster has more than MAX_VISIBLE_LANES events, the extras are collapsed
 * into an overflow badge.
 */
function computeLanes(appointments: AppointmentRow[]): LaneResult {
  const laneMap = new Map<string, LaneInfo>();
  const overflowGroups: OverflowGroup[] = [];
  if (!appointments.length) return { laneMap, overflowGroups };

  const sorted = [...appointments].sort((a, b) => {
    const diff = toDate(a.startsAt).getTime() - toDate(b.startsAt).getTime();
    if (diff !== 0) return diff;
    return (
      (getAppointmentEnd(b).getTime() - toDate(b.startsAt).getTime()) -
      (getAppointmentEnd(a).getTime() - toDate(a.startsAt).getTime())
    );
  });

  // 1. Build clusters — groups of mutually-overlapping events
  const clusters: AppointmentRow[][] = [];
  let currentCluster: AppointmentRow[] = [];
  let clusterEnd = 0;

  for (const appt of sorted) {
    const start = toDate(appt.startsAt).getTime();
    const end = getAppointmentEnd(appt).getTime();

    if (currentCluster.length === 0 || start < clusterEnd) {
      currentCluster.push(appt);
      clusterEnd = Math.max(clusterEnd, end);
    } else {
      clusters.push(currentCluster);
      currentCluster = [appt];
      clusterEnd = end;
    }
  }
  if (currentCluster.length) clusters.push(currentCluster);

  // 2. Within each cluster, greedily assign lanes
  for (let ci = 0; ci < clusters.length; ci++) {
    const cluster = clusters[ci];
    const lanes: number[] = [];

    for (const appt of cluster) {
      const start = toDate(appt.startsAt).getTime();
      const end = getAppointmentEnd(appt).getTime();

      let assignedLane = -1;
      for (let i = 0; i < lanes.length; i++) {
        if (lanes[i] <= start) {
          assignedLane = i;
          lanes[i] = end;
          break;
        }
      }
      if (assignedLane === -1) {
        assignedLane = lanes.length;
        lanes.push(end);
      }

      laneMap.set(appt.id, { lane: assignedLane, totalLanes: 0, clusterId: ci });
    }

    const totalLanes = lanes.length;
    for (const appt of cluster) {
      laneMap.get(appt.id)!.totalLanes = totalLanes;
    }

    // 3. If cluster overflows, record the overflow group
    if (totalLanes > MAX_VISIBLE_LANES) {
      const starts = cluster.map((a) => toDate(a.startsAt).getTime());
      const ends = cluster.map((a) => getAppointmentEnd(a).getTime());
      const earliest = Math.min(...starts);
      const latest = Math.max(...ends);
      overflowGroups.push({
        clusterId: ci,
        topMinutes: (earliest - normalizeDay(new Date(earliest)).getTime()) / 60000,
        spanMinutes: (latest - earliest) / 60000,
        overflowCount: cluster.filter((a) => laneMap.get(a.id)!.lane >= MAX_VISIBLE_LANES).length,
        allItems: cluster,
      });
    }
  }

  return { laneMap, overflowGroups };
}

function isProposalStatus(appointment: AppointmentRow) {
  return (appointment.status ?? "").toLowerCase() === "proposal";
}

function canUpdateStatus(appointment: AppointmentRow) {
  const normalized = (appointment.status ?? "").toLowerCase();
  // Presente/Assente restano disponibili anche sulle guide PASSATE e per
  // correggere un esito già dato (no_show / completed): il titolare sistema i
  // record a posteriori — es. annullare un'assenza messa per sbaglio. Nessun
  // limite temporale. Solo 'cancelled' resta escluso (si ripristina con
  // l'azione di annullamento dedicata).
  return normalized !== "cancelled";
}

function canCompleteStatus(appointment: AppointmentRow) {
  const endTime = getAppointmentEnd(appointment);
  const isPast = endTime.getTime() < Date.now();
  return !isPast && (appointment.status ?? "").toLowerCase() === "checked_in";
}

function canRescheduleAppointment(appointment: AppointmentRow) {
  // Gates the "Modifica" button. Past and completed guides ARE editable (the
  // titolare fixes records after the fact: vehicle, type, notes, time); only
  // cancelled ones are frozen. Field-level limits (e.g. no instructor change
  // on concluded guides) live in EditAppointmentDialog + server actions.
  const status = (appointment.status ?? "").toLowerCase();
  return status !== "cancelled";
}

function formatTime(date: Date) {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function formatTimeRange(start: Date, end: Date) {
  return `${formatTime(start)}-${formatTime(end)}`;
}

function formatYmd(date: Date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Etichetta leggibile per il motivo di un blocco istruttore (evita di
 * mostrare valori grezzi tipo "sick_leave"/"ferie" in agenda). */
function formatBlockReason(reason: string | null | undefined) {
  switch ((reason ?? "").trim()) {
    case "sick_leave":
      return "Malattia";
    case "ferie":
      return "Ferie";
    case "theory_lesson":
      return "Lezione teorica";
    case "lesson_buffer":
      return "Pausa";
    case "":
      return "Blocco";
    default:
      return reason as string;
  }
}

/** Tinta del blocco istruttore per tipo — palette condivisa con il mobile:
 * malattia = arancio, ferie = teal, lezione teorica = indaco a righe
 * (evento fortemente bloccante), generico = grigio. */
function blockTint(reason: string | null | undefined): { card: string; text: string } {
  switch ((reason ?? "").trim()) {
    case "sick_leave":
      return { card: "bg-[#FFF1E9] [--agenda-card-shadow:rgba(194,65,12,0.18)] hover:bg-[#FFE3D3]", text: "text-[#C2410C]" };
    case "ferie":
      return { card: "bg-[#DDF3F0] [--agenda-card-shadow:rgba(15,118,110,0.18)] hover:bg-[#C9ECE7]", text: "text-[#0F766E]" };
    case "lesson_buffer":
      // Pausa fra due guide (REG-484): grigio tenue a righine — c'è, occupa,
      // ma non deve gridare come una malattia o una lezione teorica: ombra
      // (REG-468) più tenue delle altre tinte, stessa famiglia grigia.
      return {
        card: "bg-[#F5F5F7] bg-[image:repeating-linear-gradient(135deg,rgba(110,117,150,0.10)_0,rgba(110,117,150,0.10)_2px,transparent_2px,transparent_9px)] [--agenda-card-shadow:rgba(110,117,150,0.14)] hover:bg-[#ECEEF3]",
        text: "text-[#6E7596]",
      };
    case "theory_lesson":
      // Indaco + righe diagonali = "occupato / non prenotabile" a colpo d'occhio.
      // Colore (background-color) + hatch (background-image) impilati in un'unica classe.
      return {
        card: "bg-[#E6E9FF] bg-[image:repeating-linear-gradient(135deg,rgba(79,70,229,0.13)_0,rgba(79,70,229,0.13)_2px,transparent_2px,transparent_9px)] [--agenda-card-shadow:rgba(79,70,229,0.18)] hover:bg-[#DCE0FF]",
        text: "text-[#3730a3]",
      };
    default:
      return { card: "bg-[#F3F4F8] hover:bg-[#E7E9F1]", text: "text-slate-600" };
  }
}

function buildLocalDateTime(day: string, time: string) {
  if (!day || !time) return new Date("");
  const [hoursRaw, minutesRaw] = time.split(":").map(Number);
  if (Number.isNaN(hoursRaw) || Number.isNaN(minutesRaw)) return new Date("");
  const date = new Date(day);
  date.setHours(hoursRaw, minutesRaw, 0, 0);
  return date;
}

// Sistema colori unificato web+mobile (Reglo-Colori-Blocchi-Guida, decisioni
// 2026-06-29): guide normali per DURATA (freddo→caldo), esami/gruppi per tipo,
// annullata/assente muted. Stile: NIENTE bordo, sfondo vivo, ombra in tinta
// (opacity .22). Il ≤30 min è blu (il teal è riservato alle guide di gruppo).
// Lo stato vive sul badge.
// Guide a CAMBIO AUTOMATICO (REG-622): stesso colore delle altre, le distingue
// il bordo (vedi guideBlockColorStyle). Automatica se il veicolo usato è
// automatico o, in mancanza, se l'allievo segue il percorso automatico.
function isAutomaticLesson(appointment: AppointmentRow): boolean {
  return (
    appointment.vehicle?.transmission === "automatic" ||
    appointment.student?.transmission === "automatic"
  );
}

function getScheduledDurationClass(appointment: AppointmentRow): string {
  const start = toDate(appointment.startsAt);
  const end = getAppointmentEnd(appointment);
  const dur = Math.round(diffMinutes(end, start));
  if (dur <= 30) return "bg-[#E3EEFF] [--agenda-card-shadow:rgba(59,130,246,0.22)]";
  if (dur <= 45) return "bg-[#EAF7CE] [--agenda-card-shadow:rgba(132,204,22,0.22)]";
  if (dur <= 60) return "bg-[#FCEFC7] [--agenda-card-shadow:rgba(245,158,11,0.22)]";
  if (dur <= 90) return "bg-[#F9DDF3] [--agenda-card-shadow:rgba(217,70,239,0.22)]";
  return "bg-[#FBD9DD] [--agenda-card-shadow:rgba(244,63,94,0.22)]";
}

/**
 * Stati la cui tinta viene dallo STATO, non dalla durata: annullata, assente e
 * le richieste al consorzio (REG-429). Per tutto il resto vince il colore per
 * durata/patente scelto dal titolare.
 */
/**
 * Le richieste al consorzio portano lo stato scritto sulla card, come nel
 * prototipo. Lo slot occupato no: lì il nome È già "Occupato", e ripeterlo
 * sopra farebbe leggere la stessa parola due volte.
 */
const consortiumStatusLabel = (status: string, meta: { shortLabel: string }) => {
  const s = status.toLowerCase();
  return s.startsWith("consortium_") && s !== "consortium_busy" ? meta.shortLabel : null;
};

const usesStatusTint = (status: string) => {
  const s = status.toLowerCase();
  return (
    s === "no_show" ||
    s === "cancelled" ||
    s.startsWith("consortium_")
  );
};

function getStatusMeta(
  status: string,
  appointment?: AppointmentRow,
  now: Date = new Date(),
) {
  const normalized = status.toLowerCase();
  const durationClass = appointment ? getScheduledDurationClass(appointment) : "border-yellow-200/70 bg-yellow-50/80";

  if (normalized === "checked_in") {
    if (appointment) {
      const start = toDate(appointment.startsAt);
      const end = getAppointmentEnd(appointment);
      if (now >= start && now < end) {
        return { label: "In corso", shortLabel: "In corso", className: durationClass };
      }
      if (now < start) {
        return { label: "Confermata", shortLabel: "Confermata", className: durationClass };
      }
    }
    return { label: "Presente", shortLabel: "Presente", className: durationClass };
  }
  if (normalized === "confirmed" || normalized === "scheduled") {
    return { label: "Programmata", shortLabel: "Programmata", className: durationClass };
  }
  if (normalized === "completed") {
    // Lo stato vive sul badge, non sullo sfondo: la completata tiene il
    // colore della durata (sistema unificato 2026-06-29).
    return { label: "Completa", shortLabel: "Completata", className: durationClass };
  }
  if (normalized === "no_show") {
    return { label: "Assente", shortLabel: "Assente", className: "bg-[#F3F4F8] text-[#8A90A6]" };
  }
  if (normalized.includes("proposal")) {
    return { label: "Proposta", shortLabel: "Proposta", className: durationClass };
  }
  // Richieste di guida al consorzio (REG-429): stessi blocchi dell'agenda, con
  // la tinta che già si usa per una richiesta in attesa (il ghost ambra
  // tratteggiato) e per ciò che non si farà (grigio barrato).
  if (normalized === "consortium_pending") {
    return {
      label: "In attesa",
      shortLabel: "In attesa",
      className:
        "border-[1.5px] border-dashed border-amber-500 bg-amber-50/90 text-amber-900 [--agenda-card-shadow:rgba(245,158,11,0.22)]",
    };
  }
  if (normalized === "consortium_rejected") {
    return {
      label: "Rifiutata",
      shortLabel: "Rifiutata",
      className: "bg-[#FDEAEA] text-[#B3261E] [--agenda-card-shadow:rgba(179,38,30,0.18)]",
    };
  }
  if (normalized === "consortium_cancelled") {
    return {
      label: "Annullata",
      shortLabel: "Annullata",
      className: "bg-[#F3F4F8] text-[#8A90A6] opacity-70 line-through",
    };
  }
  /** Slot già occupato dal consorzio: c'è, ma non si sa da chi (né si deve). */
  if (normalized === "consortium_busy") {
    return {
      label: "Occupato",
      shortLabel: "Occupato",
      className:
        "bg-[#F5F5F7] bg-[image:repeating-linear-gradient(135deg,rgba(110,117,150,0.10)_0,rgba(110,117,150,0.10)_2px,transparent_2px,transparent_9px)] text-[#6E7596] [--agenda-card-shadow:rgba(110,117,150,0.14)]",
    };
  }
  if (normalized === "pending_review") {
    return { label: "Da confermare", shortLabel: "Da confermare", className: durationClass };
  }
  if (normalized === "cancelled") {
    return { label: "Annullata", shortLabel: "Annullata", className: "bg-[#F3F4F8] text-[#8A90A6] opacity-70 line-through" };
  }
  return { label: "Programmata", shortLabel: "Programmata", className: durationClass };
}

/** Rende trascinabile il pannello dettaglio EVENTO dentro i menu Radix. */
function DraggableEventPanel({ children }: { children: React.ReactNode }) {
  return (
    <motion.div
      drag
      dragMomentum={false}
      dragElastic={0}
      className="cursor-grab rounded-lg border border-border bg-white p-3 shadow-dropdown active:cursor-grabbing"
    >
      {children}
    </motion.div>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between text-xs">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium text-foreground">{value}</span>
    </div>
  );
}

/**
 * Intestazione colonna giorno del redesign Airbnb: DOW 10px uppercase +
 * numero in cerchio 34px (oggi = pieno scuro), festivo con sole ambra.
 */
// Blocchi-guida finti per colonna (minuti dall'inizio della finestra visibile):
// pattern deterministico che ricalca la densità reale dell'agenda.
const SKELETON_GRID_BLOCKS: Array<Array<{ start: number; duration: number }>> = [
  [{ start: 75, duration: 60 }, { start: 250, duration: 90 }],
  [{ start: 30, duration: 90 }, { start: 210, duration: 60 }, { start: 350, duration: 60 }],
  [{ start: 130, duration: 60 }, { start: 290, duration: 120 }],
  [{ start: 55, duration: 60 }, { start: 190, duration: 90 }, { start: 390, duration: 60 }],
  [{ start: 105, duration: 90 }, { start: 320, duration: 60 }],
  [{ start: 45, duration: 60 }, { start: 240, duration: 60 }],
  [{ start: 160, duration: 90 }, { start: 370, duration: 60 }],
];

/**
 * Skeleton locale della griglia agenda: header giorni + gutter orario +
 * colonne con blocchi-guida shimmer. Mostrato SOLO al primissimo caricamento
 * (i refetch tengono la griglia reale montata, solo attenuata).
 */
function AgendaGridSkeleton({ columns }: { columns: number }) {
  const hourRows = Array.from({ length: 10 }, (_, i) => i);
  const gridTemplateColumns = `56px repeat(${columns}, 1fr)`;
  return (
    <div
      className="overflow-hidden rounded-2xl border border-border bg-white shadow-card"
      style={{ height: "calc(100vh - 240px)", minHeight: 400 }}
    >
      {/* Day headers */}
      <div className="grid border-b border-[#eeeeee]" style={{ gridTemplateColumns }}>
        <div className="border-r border-[#eeeeee] bg-[#fafafa]" />
        {Array.from({ length: columns }).map((_, index) => (
          <div key={index} className="flex flex-col items-center gap-1.5 border-l border-[#eeeeee] py-2">
            <Skeleton className="h-2 w-7 rounded-full" />
            <Skeleton className="size-[34px] rounded-full" />
          </div>
        ))}
      </div>
      {/* Body: time gutter + columns */}
      <div className="relative grid h-full" style={{ gridTemplateColumns }}>
        <div className="relative border-r border-[#eeeeee] bg-[#fafafa]">
          {hourRows.map((row) => (
            <div
              key={row}
              className="absolute left-0 right-0 flex justify-end pr-2"
              style={{ top: row * 60 * PIXELS_PER_MINUTE + 4 }}
            >
              <Skeleton className="h-2.5 w-8 rounded-full" />
            </div>
          ))}
        </div>
        {Array.from({ length: columns }).map((_, colIndex) => (
          <div key={colIndex} className="relative border-l border-[#eeeeee] bg-white">
            {hourRows.map((row) => (
              <div
                key={row}
                className="absolute left-0 right-0 h-px bg-[#f5f5f5]"
                style={{ top: row * 60 * PIXELS_PER_MINUTE }}
              />
            ))}
            {SKELETON_GRID_BLOCKS[colIndex % SKELETON_GRID_BLOCKS.length].map((block, blockIndex) => (
              <Skeleton
                key={blockIndex}
                className="absolute left-[3px] right-[3px] rounded-[10px]"
                style={{
                  top: block.start * PIXELS_PER_MINUTE,
                  height: block.duration * PIXELS_PER_MINUTE - 2,
                }}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function AgendaDayHeader({
  day,
  isToday,
  isHoliday,
}: {
  day: Date;
  isToday: boolean;
  isHoliday: boolean;
}) {
  const dow = day.getDay();
  const isWeekend = dow === 0 || dow === 6;
  return (
    <div
      className={cn(
        "relative flex h-16 flex-col items-center justify-center gap-0.5 border-l border-[#eeeeee]",
        isHoliday ? "bg-[#fffcf0]" : isWeekend ? "bg-[#fafafa]" : "bg-white",
      )}
    >
      <div
        className={cn(
          "text-[10px] font-semibold uppercase tracking-[0.5px]",
          isHoliday ? "text-amber-500" : "text-[#aaaaaa]",
        )}
      >
        {day.toLocaleDateString("it-IT", { weekday: "short" })}
      </div>
      <div
        className={cn(
          "flex size-[34px] items-center justify-center rounded-full text-[17px] font-bold",
          isToday
            ? "bg-[#222222] text-white"
            : isHoliday
              ? "text-amber-600"
              : isWeekend
                ? "text-[#999999]"
                : "text-foreground",
        )}
      >
        {day.getDate()}
      </div>
      {isHoliday ? (
        <span className="absolute right-2 top-1.5 text-[9px] font-semibold uppercase tracking-[0.3px] text-amber-500">
          festivo
        </span>
      ) : null}
    </div>
  );
}


/**
 * REG-632: etichetta della nota del giorno. Carta calda e testo scuro: si
 * riconosce subito e non si confonde col festivo (ambra, maiuscolo).
 */
function DayNoteChip({
  text,
  onClick,
  size = "sm",
}: {
  text: string;
  onClick?: () => void;
  size?: "sm" | "lg";
}) {
  const Tag = onClick ? "button" : "span";
  return (
    <Tag
      {...(onClick ? { type: "button" as const } : {})}
      data-testid="agenda-day-note"
      title={text}
      onClick={
        onClick
          ? (e: React.MouseEvent) => {
              e.stopPropagation();
              onClick();
            }
          : undefined
      }
      className={cn(
        "inline-flex min-w-0 items-center rounded-[6px] bg-[#f3f1ec] font-medium text-[#4a443c] ring-1 ring-inset ring-[#e6e0d4]",
        size === "sm"
          ? "mt-[3px] max-w-[calc(100%-10px)] gap-1 px-1.5 py-[3px] text-[10px] leading-none"
          : "ml-1 max-w-[220px] gap-1.5 rounded-full px-2.5 py-[5px] text-[12px]",
        onClick && "cursor-pointer transition-colors hover:bg-[#ece8df]",
      )}
    >
      <NotebookPen className={cn("shrink-0 text-[#8a8073]", size === "sm" ? "size-2.5" : "size-3.5")} strokeWidth={1.9} />
      <span className="truncate">{text}</span>
    </Tag>
  );
}
