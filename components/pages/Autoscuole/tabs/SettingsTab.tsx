"use client";

import { PolicyPane } from "@/components/pages/Autoscuole/settings-v2/PolicyPane";
import { RemindersPane } from "@/components/pages/Autoscuole/settings-v2/RemindersPane";
import React from "react";
import { AnimatePresence, motion } from "motion/react";
import { Bell, ChevronDown, ClipboardList, MapPin } from "lucide-react";

import { LocationsSection } from "@/components/pages/Autoscuole/locations/LocationsSection";
import { Toggle } from "@/components/ui/v2/toggle";
import { cn } from "@/lib/utils";
import { type ChannelKey } from "@/components/pages/Autoscuole/settings/ChannelToggles";
import type { MessageChannelKey } from "@/lib/autoscuole/message-channels";

// ── Types ─────────────────────────────────────────────────────────────────────

type ChannelValue = "push" | "whatsapp" | "email";
type LessonTypeValue = "manovre" | "urbano" | "extraurbano" | "notturna" | "autostrada" | "parcheggio" | "altro";
type LessonConstraintState = { enabled: boolean; daysOfWeek: number[]; startMinutes: number; endMinutes: number };
type LessonConstraintMap = Record<LessonTypeValue, LessonConstraintState>;

// ── Constants ─────────────────────────────────────────────────────────────────

const CHANNEL_OPTIONS = [
  { value: "push", label: "Notifica" },
  { value: "whatsapp", label: "WhatsApp" },
  { value: "email", label: "Email" },
] as const;
const LESSON_TYPE_OPTIONS = [
  { value: "manovre", label: "Manovre" },
  { value: "urbano", label: "Urbano" },
  { value: "extraurbano", label: "Extraurbano" },
  { value: "notturna", label: "Notturna" },
  { value: "autostrada", label: "Autostrada" },
  { value: "parcheggio", label: "Parcheggio" },
  { value: "altro", label: "Altro" },
] as const;
const WEEKDAY_OPTIONS = [
  { value: 1, label: "Lun" },
  { value: 2, label: "Mar" },
  { value: 3, label: "Mer" },
  { value: 4, label: "Gio" },
  { value: 5, label: "Ven" },
  { value: 6, label: "Sab" },
  { value: 0, label: "Dom" },
] as const;
const START_TIME_OPTIONS = Array.from({ length: 48 }, (_, index) => index * 30);
const END_TIME_OPTIONS = Array.from({ length: 48 }, (_, index) => (index + 1) * 30);

const DEFAULT_LESSON_CONSTRAINT: LessonConstraintState = {
  enabled: false,
  daysOfWeek: [1, 2, 3, 4, 5],
  startMinutes: 9 * 60,
  endMinutes: 18 * 60,
};

// ── Helpers ───────────────────────────────────────────────────────────────────

function pad(value: number) {
  return value.toString().padStart(2, "0");
}

function formatMinutes(totalMinutes: number) {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${pad(hours)}:${pad(minutes)}`;
}

// ── Props ─────────────────────────────────────────────────────────────────────

/** Chiavi delle sezioni renderizzabili in modalità standalone (overlay Impostazioni) */
export type SettingsSectionKey = "reminders" | "policy" | "locations";

export type SettingsTabProps = {
  expandedSection: string | null;
  toggleSection: (key: string) => void;
  /**
   * Se valorizzata, renderizza SOLO quella sezione senza chrome accordion
   * (usata dall'overlay "Impostazioni dell'account" del redesign).
   */
  section?: SettingsSectionKey;
  /** Account consorzio: cambia la lista patenti del picker "Sede e luoghi". */
  consortium?: boolean;
  // Reminders (pane auto-save: ogni modifica persiste subito il campo toccato)
  studentReminderMinutes: string;
  studentReminderMorningEnabled: boolean;
  studentReminderMorningTime: string;
  studentReminderDayBeforeEnabled: boolean;
  studentReminderDayBeforeTime: string;
  studentReminderTwoDaysBeforeEnabled: boolean;
  studentReminderTwoDaysBeforeTime: string;
  /** REG-758: avviso «guida fissata» all'allievo. */
  studentCreationNoticeEnabled: boolean;
  /** REG-767: testo del «Messaggio di benvenuto» (già risolto). */
  studentWelcomeWhatsappTemplate: string;
  saveStudentWelcomeWhatsappTemplate: (next: string | null) => Promise<boolean>;
  instructorReminderMinutes: string;
  instructorReminderEnabled: boolean;
  slotFillChannels: ChannelValue[];
  studentReminderChannels: ChannelValue[];
  instructorReminderChannels: ChannelValue[];
  /** WhatsApp è collegato davvero? Se no, l'icona non è accendibile (REG-500). */
  whatsappAvailable?: boolean;
  /** REG-767: i canali accesi di ogni comunicazione (vuoto = spenta). */
  messageChannels: Partial<Record<MessageChannelKey, string[]>>;
  /** REG-767: dove WhatsApp ha un modello Meta approvato. */
  whatsappReadyByMessage: Partial<Record<MessageChannelKey, boolean>>;
  updateMessageChannels: (key: MessageChannelKey, next: ChannelKey[]) => Promise<void>;
  updateReminderSettings: (patch: {
    studentReminderMinutes?: number;
    instructorReminderMinutes?: number;
    instructorReminderEnabled?: boolean;
    studentReminderMorningEnabled?: boolean;
    studentReminderMorningTime?: string;
    studentReminderDayBeforeEnabled?: boolean;
    studentReminderDayBeforeTime?: string;
    studentReminderTwoDaysBeforeEnabled?: boolean;
    studentReminderTwoDaysBeforeTime?: string;
    studentCreationNoticeEnabled?: boolean;
    slotFillChannels?: ChannelValue[];
    studentReminderChannels?: ChannelValue[];
    instructorReminderChannels?: ChannelValue[];
  }) => Promise<void>;
  // Notifica slot vuoti (card del proto nel pane reminders; spostata da
  // "Prenotazioni e allievi > App allievi" il 2026-07-12)
  emptySlotNotificationEnabled: boolean;
  setEmptySlotNotificationEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  emptySlotNotificationTimes: string[];
  setEmptySlotNotificationTimes: React.Dispatch<React.SetStateAction<string[]>>;
  // Policy
  lessonPolicyEnabled: boolean;
  setLessonPolicyEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  lessonRequiredTypesEnabled: boolean;
  setLessonRequiredTypesEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  lessonRequiredTypes: LessonTypeValue[];
  toggleRequiredType: (t: LessonTypeValue) => void;
  lessonConstraints: LessonConstraintMap;
  toggleConstraintEnabled: (t: LessonTypeValue) => void;
  toggleConstraintDay: (t: LessonTypeValue, d: number) => void;
  updateConstraintWindow: (t: LessonTypeValue, field: "startMinutes" | "endMinutes", v: string) => void;
  saveLessonType: (t: LessonTypeValue, required: boolean, constraint: LessonConstraintState) => Promise<boolean>;
};

// ── Sub-components (local) ────────────────────────────────────────────────────

function AccordionSection({
  icon: Icon,
  title,
  description,
  expanded,
  onToggle,
  isFirst,
  isLast,
  standalone,
  children,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
  expanded: boolean;
  onToggle: () => void;
  isFirst?: boolean;
  isLast?: boolean;
  /** Rende solo il contenuto, senza header cliccabile né bordi (overlay Impostazioni) */
  standalone?: boolean;
  children: React.ReactNode;
}) {
  if (standalone) {
    return (
      <div>
        {description && (
          <p className="mb-2 max-w-[560px] text-sm font-normal leading-[1.45] text-[#6a6a6a]">{description}</p>
        )}
        {children}
      </div>
    );
  }
  return (
    <div className={cn(!isFirst && "border-t border-border")}>
      <div
        role="button"
        tabIndex={0}
        onClick={onToggle}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onToggle(); } }}
        className={cn(
          "flex w-full cursor-pointer items-center justify-between gap-3 px-5 py-4 transition-colors hover:bg-gray-50/50",
          isFirst && "rounded-t-2xl",
          isLast && !expanded && "rounded-b-2xl",
        )}
      >
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#f0f0f0]">
            <Icon className="h-4 w-4 text-navy-900" />
          </span>
          <div>
            <h3 className="text-sm font-semibold text-foreground">{title}</h3>
            <p className="text-xs text-muted-foreground">{description}</p>
          </div>
        </div>
        <ChevronDown
          className={cn(
            "size-4 shrink-0 text-muted-foreground transition-transform duration-200",
            expanded && "rotate-180",
          )}
        />
      </div>
      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            key="content"
            initial={{ height: 0, opacity: 0, overflow: "hidden" }}
            animate={{ height: "auto", opacity: 1, overflow: "visible", transitionEnd: { overflow: "visible" } }}
            exit={{ height: 0, opacity: 0, overflow: "hidden" }}
            transition={{ duration: 0.25, ease: [0.25, 0.1, 0.25, 1] }}
          >
            <div className={cn("px-5 pb-5", isLast && "rounded-b-2xl")}>
              {children}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function PolicySwitch({
  checked,
  onChange,
  label,
  description,
}: {
  checked: boolean;
  onChange: () => void;
  label: string;
  description?: string;
}) {
  return (
    <div className="flex w-full items-center justify-between gap-6 py-6 text-left">
      <div>
        <div className="text-base font-normal text-[#222222]">{label}</div>
        {description && (
          <div className="mt-1 text-sm font-normal leading-[1.45] text-[#6a6a6a]">{description}</div>
        )}
      </div>
      <Toggle checked={checked} onChange={onChange} />
    </div>
  );
}


// ── Main component ────────────────────────────────────────────────────────────

function SettingsTab({
  expandedSection,
  toggleSection,
  studentReminderMinutes,
  studentReminderMorningEnabled,
  studentReminderMorningTime,
  studentReminderDayBeforeEnabled,
  studentReminderDayBeforeTime,
  studentReminderTwoDaysBeforeEnabled,
  studentReminderTwoDaysBeforeTime,
  studentCreationNoticeEnabled,
  studentWelcomeWhatsappTemplate,
  saveStudentWelcomeWhatsappTemplate,
  instructorReminderMinutes,
  instructorReminderEnabled,
  studentReminderChannels,
  whatsappAvailable = false,
  messageChannels,
  whatsappReadyByMessage,
  updateMessageChannels,
  updateReminderSettings,
  emptySlotNotificationEnabled,
  setEmptySlotNotificationEnabled,
  emptySlotNotificationTimes,
  setEmptySlotNotificationTimes,
  lessonPolicyEnabled,
  setLessonPolicyEnabled,
  saveLessonType,
  lessonRequiredTypesEnabled,
  setLessonRequiredTypesEnabled,
  lessonRequiredTypes,
  toggleRequiredType,
  lessonConstraints,
  toggleConstraintEnabled,
  toggleConstraintDay,
  updateConstraintWindow,
  section,
  consortium = false,
}: SettingsTabProps) {
  const standalone = Boolean(section);
  const show = (key: SettingsSectionKey) => !section || section === key;
  return (
    <>
      {/* Accordion settings card (chrome solo in modalità tab legacy) */}
      <div className={standalone ? undefined : "rounded-2xl border border-border bg-white shadow-card"}>
        {/* ── Promemoria e notifiche (layout proto, auto-save) ── */}
        {show("reminders") && (
        <AccordionSection
          icon={Bell}
          title="Promemoria e notifiche"
          description={standalone ? "" : "Quando e su quali canali inviare promemoria a allievi e istruttori."}
          expanded={expandedSection === "reminders"}
          onToggle={() => toggleSection("reminders")}
          isFirst
          standalone={standalone}
        >
          <RemindersPane
            consortium={consortium}
            studentReminderMinutes={studentReminderMinutes}
            studentReminderMorningTime={studentReminderMorningTime}
            studentReminderDayBeforeTime={studentReminderDayBeforeTime}
            studentReminderTwoDaysBeforeTime={studentReminderTwoDaysBeforeTime}
            studentWelcomeWhatsappTemplate={studentWelcomeWhatsappTemplate}
            saveStudentWelcomeWhatsappTemplate={saveStudentWelcomeWhatsappTemplate}
            instructorReminderMinutes={instructorReminderMinutes}
            whatsappAvailable={whatsappAvailable}
            messageChannels={messageChannels}
            whatsappReadyByMessage={whatsappReadyByMessage}
            updateMessageChannels={updateMessageChannels}
            updateReminderSettings={updateReminderSettings}
            emptySlotNotificationEnabled={emptySlotNotificationEnabled}
            setEmptySlotNotificationEnabled={setEmptySlotNotificationEnabled}
            emptySlotNotificationTimes={emptySlotNotificationTimes}
            setEmptySlotNotificationTimes={setEmptySlotNotificationTimes}
          />
        </AccordionSection>
        )}

        {/* ── Policy tipi guida ── */}
        {show("policy") && (
        <AccordionSection
          icon={ClipboardList}
          title="Policy tipi guida"
          description=""
          expanded={expandedSection === "policy"}
          onToggle={() => toggleSection("policy")}
          standalone={standalone}
        >
          <PolicyPane
            policyEnabled={lessonPolicyEnabled}
            setPolicyEnabled={(next) => setLessonPolicyEnabled(next)}
            requiredTypesEnabled={lessonRequiredTypesEnabled}
            setRequiredTypesEnabled={(next) => setLessonRequiredTypesEnabled(next)}
            requiredTypes={lessonRequiredTypes}
            constraints={lessonConstraints}
            saveType={saveLessonType}
          />
        </AccordionSection>
        )}

        {/* ── Sede e luoghi ── */}
        {show("locations") && (
        <AccordionSection
          icon={MapPin}
          title="Sede e luoghi"
          // Sottotitolo dentro LocationsSection: nell'onboarding non deve vedersi
          description=""
          expanded={expandedSection === "locations"}
          onToggle={() => toggleSection("locations")}
          standalone={standalone}
        >
          <LocationsSection consortium={consortium} />
        </AccordionSection>
        )}
      </div>

    </>
  );
}

export default SettingsTab;
