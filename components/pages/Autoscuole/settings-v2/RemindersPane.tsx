"use client";

import * as React from "react";

import { Btn, Check } from "@/components/agenda-v3/kit";
import { ComunicatoDialog } from "@/components/Layout/ComunicatoDialog";
import { RowLink, SectionHead } from "@/components/pages/Autoscuole/instructors-v2/shared";
import { RecentDeliveries } from "@/components/pages/Autoscuole/settings/RecentDeliveries";
import type { ChannelKey } from "@/components/pages/Autoscuole/settings/ChannelToggles";
import { useSettingsSubTab } from "@/components/pages/Autoscuole/settings/settings-url";
import { useWhatsAppWelcomeContext } from "@/components/pages/Autoscuole/StudentWhatsAppButton";
import {
  FADE,
  PanelTitle,
  SettingRow,
  SettingsSidePanel,
  Stepper,
  TIME_FIELD,
} from "@/components/pages/Autoscuole/settings-v2/atoms";
import { Toggle } from "@/components/ui/v2/toggle";
import { SuccessOverlay } from "@/components/ui/success-overlay";
import { TimePickerInput } from "@/components/ui/time-picker";
import { UnderlineTabs } from "@/components/ui/underline-tabs";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { triggerEmptySlotNotification } from "@/lib/actions/autoscuole-settings.actions";
import type { MessageChannelKey } from "@/lib/autoscuole/message-channels";
import {
  DEFAULT_WELCOME_TEMPLATE,
  WELCOME_PLACEHOLDERS,
  WELCOME_SECTION_ANCHOR,
  WELCOME_TEMPLATE_MAX_LENGTH,
  insertToken,
  licenseCategoryWithArticle,
  renderWelcomeMessage,
} from "@/lib/autoscuole/whatsapp-welcome";
import { cn } from "@/lib/utils";

/**
 * Promemoria e notifiche v2 (piano 004 fase 9, tavole 08–13).
 *
 * Quattro schede (Allievi | Istruttori | Messaggi | Ultimi invii) sotto lo
 * stesso selettore sempre montato. Ogni messaggio è una riga col suo sommario
 * («60 minuti prima · app», «Spento») e «Modifica», che apre il pannello con
 * interruttore, quando e canali, salvati insieme con un solo «Salva».
 * Semantica invariata (REG-767): un messaggio parte su tutti e soli i canali
 * scelti; spento = nessun canale.
 */

type ChannelValue = "push" | "whatsapp" | "email";

/** Valori accettati dal backend per «Prima della guida», in ordine. */
const REMINDER_OPTIONS = [15, 20, 30, 60, 120] as const;
/** Mezz'ore accettate dal backend per gli invii di «Posti liberi per domani». */
const NOTIFICATION_TIME_OPTIONS = Array.from({ length: 29 }, (_, i) => {
  const m = 8 * 60 + i * 30;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
});

/** Le schede. La chiave «mano» resta quella di prima: link e `?sub=mano` già in giro. */
type ReminderTabKey = "allievi" | "istruttori" | "mano" | "log";
const REMINDER_TABS = (
  [
    { key: "allievi", label: "Allievi" },
    { key: "istruttori", label: "Istruttori" },
    { key: "mano", label: "Messaggi" },
    { key: "log", label: "Ultimi invii" },
  ] as const
).map((tab) => ({ ...tab, testId: `reminders-tab-${tab.key}` }));
const REMINDER_TAB_KEYS = REMINDER_TABS.map((tab) => tab.key);

type WhenKind = "student-minutes" | "instructor-minutes" | "morning" | "day-before" | "two-days-before";
type Message = {
  key: MessageChannelKey;
  title: string;
  /** Sottotitolo corto del pannello. */
  panelSub: string;
  /** Coda del sommario della riga («quando succede»). */
  note?: string;
  reminder?: boolean;
  when?: WhenKind;
};

const STUDENT_REMINDERS: Message[] = [
  { key: "appointment_reminder_student", title: "Prima della guida", panelSub: "Il promemoria all'allievo prima di ogni guida.", reminder: true, when: "student-minutes" },
  { key: "morning_reminder_student", title: "La mattina della guida", panelSub: "Il promemoria all'allievo la mattina della guida.", reminder: true, when: "morning" },
  { key: "day_before_reminder_student", title: "Il giorno prima", panelSub: "Il promemoria all'allievo il giorno prima della guida.", reminder: true, when: "day-before" },
  { key: "two_days_before_reminder_student", title: "Due giorni prima", panelSub: "Il promemoria all'allievo due giorni prima della guida.", reminder: true, when: "two-days-before" },
];
const STUDENT_NOTICES: Message[] = [
  { key: "appointment_created", title: "Guida fissata", panelSub: "Più guide fissate di fila arrivano in un messaggio solo." },
  { key: "appointment_cancelled", title: "Guida annullata", panelSub: "L'avviso all'allievo quando una sua guida viene annullata." },
  { key: "appointment_rescheduled", title: "Guida spostata", panelSub: "Anche negli scambi di guida tra due allievi.", note: "anche negli scambi tra allievi" },
  { key: "appointment_location_changed", title: "Cambio di luogo", panelSub: "L'avviso all'allievo quando cambia il luogo della guida." },
  { key: "exam_scheduled", title: "Esame fissato", panelSub: "L'avviso all'allievo quando gli viene fissato un esame, di teoria o di guida." },
];
const INSTRUCTOR_MESSAGES: Message[] = [
  { key: "appointment_reminder_instructor", title: "Prima della guida", panelSub: "Il promemoria all'istruttore prima di ogni sua guida.", reminder: true, when: "instructor-minutes" },
  { key: "student_booked", title: "Nuova prenotazione", panelSub: "Quando un suo allievo prenota una guida dall'app.", note: "quando un suo allievo prenota dall'app" },
  { key: "appointment_rescheduled_instructor", title: "Guida spostata", panelSub: "Quando la segreteria sposta una sua guida.", note: "quando la segreteria sposta una sua guida" },
  { key: "appointment_cancelled_instructor", title: "Guida annullata", panelSub: "Quando un allievo si ritira da una sua guida di gruppo.", note: "quando un allievo lascia una sua guida di gruppo" },
  { key: "weekly_absence", title: "Assenza settimanale", panelSub: "Quando un suo allievo dichiara che salta una settimana.", note: "quando un suo allievo salta una settimana" },
];
const ALL_MESSAGES = [...STUDENT_REMINDERS, ...STUDENT_NOTICES, ...INSTRUCTOR_MESSAGES];

const CHANNEL_ORDER: ChannelKey[] = ["push", "whatsapp", "email"];
const CHANNEL_WORD: Record<ChannelKey, string> = { push: "app", whatsapp: "WhatsApp", email: "email" };
const capitalize = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

/** «app», «app ed email», «app, WhatsApp ed email». */
function channelsText(channels: readonly ChannelKey[]) {
  const words = CHANNEL_ORDER.filter((c) => channels.includes(c)).map((c) => CHANNEL_WORD[c]);
  if (words.length <= 1) return words[0] ?? "";
  const last = words[words.length - 1];
  const and = /^[eE]/.test(last) ? "ed" : "e";
  return `${words.slice(0, -1).join(", ")} ${and} ${last}`;
}

const sameChannels = (a: readonly ChannelKey[], b: readonly ChannelKey[]) =>
  a.length === b.length && a.every((c) => b.includes(c));

export type RemindersPaneProps = {
  consortium?: boolean;
  studentReminderMinutes: string;
  studentReminderMorningTime: string;
  studentReminderDayBeforeTime: string;
  studentReminderTwoDaysBeforeTime: string;
  studentWelcomeWhatsappTemplate: string;
  saveStudentWelcomeWhatsappTemplate: (next: string | null) => Promise<boolean>;
  instructorReminderMinutes: string;
  whatsappAvailable?: boolean;
  messageChannels: Partial<Record<MessageChannelKey, string[]>>;
  whatsappReadyByMessage: Partial<Record<MessageChannelKey, boolean>>;
  updateMessageChannels: (key: MessageChannelKey, next: ChannelKey[]) => Promise<void>;
  updateReminderSettings: (patch: {
    studentReminderMinutes?: number;
    instructorReminderMinutes?: number;
    studentReminderMorningTime?: string;
    studentReminderDayBeforeTime?: string;
    studentReminderTwoDaysBeforeTime?: string;
    studentReminderChannels?: ChannelValue[];
  }) => Promise<void>;
  emptySlotNotificationEnabled: boolean;
  setEmptySlotNotificationEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  emptySlotNotificationTimes: string[];
  setEmptySlotNotificationTimes: React.Dispatch<React.SetStateAction<string[]>>;
};

type Draft = { active: boolean; channels: ChannelKey[]; minutes: number; time: string };

export function RemindersPane({
  consortium = false,
  studentReminderMinutes,
  studentReminderMorningTime,
  studentReminderDayBeforeTime,
  studentReminderTwoDaysBeforeTime,
  studentWelcomeWhatsappTemplate,
  saveStudentWelcomeWhatsappTemplate,
  instructorReminderMinutes,
  whatsappAvailable = false,
  messageChannels,
  whatsappReadyByMessage,
  updateMessageChannels,
  updateReminderSettings,
  emptySlotNotificationEnabled,
  setEmptySlotNotificationEnabled,
  emptySlotNotificationTimes,
  setEmptySlotNotificationTimes,
}: RemindersPaneProps) {
  const [tab, setTab] = useSettingsSubTab(REMINDER_TAB_KEYS, "allievi");
  // «Modifica messaggio» (scheda allievo) arriva con l'ancora del benvenuto.
  React.useEffect(() => {
    if (window.location.hash === `#${WELCOME_SECTION_ANCHOR}`) setTab("mano");
  }, [setTab]);

  const channelsOf = (key: MessageChannelKey): ChannelKey[] =>
    (messageChannels[key] ?? []).filter(
      (c): c is ChannelKey => c === "push" || c === "whatsapp" || c === "email",
    );
  // WhatsApp si propone solo dove il server lo accetta (numero collegato e modello approvato).
  const whatsappOn = (key: MessageChannelKey) => whatsappAvailable && Boolean(whatsappReadyByMessage[key]);
  const allowedOf = (key: MessageChannelKey) =>
    CHANNEL_ORDER.filter((c) => c !== "whatsapp" || whatsappOn(key));

  const whenValue = (kind: WhenKind | undefined) => {
    if (kind === "student-minutes") return { minutes: Number(studentReminderMinutes) || 60, time: "" };
    if (kind === "instructor-minutes") return { minutes: Number(instructorReminderMinutes) || 60, time: "" };
    if (kind === "morning") return { minutes: 0, time: studentReminderMorningTime };
    if (kind === "day-before") return { minutes: 0, time: studentReminderDayBeforeTime };
    if (kind === "two-days-before") return { minutes: 0, time: studentReminderTwoDaysBeforeTime };
    return { minutes: 0, time: "" };
  };
  const whenText = (kind: WhenKind | undefined) => {
    const w = whenValue(kind);
    if (kind === "student-minutes" || kind === "instructor-minutes") return `${w.minutes} minuti prima`;
    return w.time;
  };

  const summary = (m: Message) => {
    const channels = channelsOf(m.key);
    const head = !channels.length
      ? "Spento"
      : m.when
        ? `${whenText(m.when)} · ${channelsText(channels)}`
        : capitalize(channelsText(channels));
    return m.note ? `${head} · ${m.note}` : head;
  };

  // ── Pannello di un messaggio ──
  const [openKey, setOpenKey] = React.useState<MessageChannelKey | null>(null);
  const [shownKey, setShownKey] = React.useState<MessageChannelKey>("appointment_reminder_student");
  const [draft, setDraft] = React.useState<Draft>({ active: true, channels: ["push"], minutes: 60, time: "" });
  const [saving, setSaving] = React.useState(false);
  const shown = ALL_MESSAGES.find((m) => m.key === shownKey) ?? ALL_MESSAGES[0];

  const edit = (m: Message) => {
    const channels = channelsOf(m.key);
    setShownKey(m.key);
    setDraft({ active: channels.length > 0, channels, ...whenValue(m.when) });
    setOpenKey(m.key);
  };

  const current = channelsOf(shown.key);
  const currentWhen = whenValue(shown.when);
  const nextChannels = draft.active ? draft.channels.filter((c) => allowedOf(shown.key).includes(c)) : [];
  const whenChanged =
    draft.active &&
    (shown.when === "student-minutes" || shown.when === "instructor-minutes"
      ? draft.minutes !== currentWhen.minutes
      : shown.when
        ? draft.time !== currentWhen.time
        : false);
  const noChannel = draft.active && nextChannels.length === 0;
  const dirty = !sameChannels(nextChannels, current) || whenChanged;

  const save = async () => {
    if (!openKey || noChannel) return;
    setSaving(true);
    if (whenChanged) {
      if (shown.when === "student-minutes") await updateReminderSettings({ studentReminderMinutes: draft.minutes });
      if (shown.when === "instructor-minutes") await updateReminderSettings({ instructorReminderMinutes: draft.minutes });
      if (shown.when === "morning") await updateReminderSettings({ studentReminderMorningTime: draft.time });
      if (shown.when === "day-before") await updateReminderSettings({ studentReminderDayBeforeTime: draft.time });
      if (shown.when === "two-days-before") await updateReminderSettings({ studentReminderTwoDaysBeforeTime: draft.time });
    }
    if (!sameChannels(nextChannels, current)) await updateMessageChannels(shown.key, nextChannels);
    setSaving(false);
    setOpenKey(null);
  };

  const toggleChannel = (c: ChannelKey, on: boolean) =>
    setDraft((d) => ({
      ...d,
      channels: CHANNEL_ORDER.filter((k) => (k === c ? on : d.channels.includes(k))),
    }));

  const row = (m: Message) => (
    <SettingRow
      key={m.key}
      testId={`reminder-row-${m.key}`}
      title={m.title}
      sub={summary(m)}
      right={<RowLink onClick={() => edit(m)}>Modifica</RowLink>}
    />
  );

  // ── Messaggio di benvenuto ──
  const [welcomeOpen, setWelcomeOpen] = React.useState(false);
  const [comunicatoOpen, setComunicatoOpen] = React.useState(false);

  return (
    <div data-testid="reminders-pane">
      <UnderlineTabs
        size="lg"
        className="mb-8 -mx-6 px-6 sm:mx-0 sm:px-0"
        items={REMINDER_TABS}
        value={tab}
        onChange={setTab}
        ariaLabel="Promemoria e notifiche"
      />

      {/* ══ ALLIEVI ══ */}
      <div data-testid="reminders-allievi" className={cn(FADE, tab !== "allievi" && "hidden")}>
        <section className="mt-6">
          <SectionHead title="Promemoria" />
          {STUDENT_REMINDERS.map(row)}
        </section>
        <section className="mt-12">
          <SectionHead title="Avvisi sulle guide" />
          {STUDENT_NOTICES.map(row)}
        </section>
        <section className="mt-12">
          <SectionHead title="Solo nell'app" />
          <EmptySlotRow
            enabled={emptySlotNotificationEnabled}
            setEnabled={setEmptySlotNotificationEnabled}
            times={emptySlotNotificationTimes}
            setTimes={setEmptySlotNotificationTimes}
          />
        </section>
      </div>

      {/* ══ ISTRUTTORI ══ */}
      <div data-testid="reminders-istruttori" className={cn(FADE, "mt-2", tab !== "istruttori" && "hidden")}>
        {INSTRUCTOR_MESSAGES.map(row)}
      </div>

      {/* ══ MESSAGGI ══ */}
      <div className={cn(FADE, "mt-2", tab !== "mano" && "hidden")}>
        <WelcomeRow
          value={studentWelcomeWhatsappTemplate}
          consortium={consortium}
          open={welcomeOpen}
          setOpen={setWelcomeOpen}
          onSave={saveStudentWelcomeWhatsappTemplate}
        />
        <SettingRow
          title="Comunicato"
          right={
            <span data-testid="comunicato-shortcut">
              <RowLink onClick={() => setComunicatoOpen(true)}>Scrivi</RowLink>
            </span>
          }
        />
        <ComunicatoDialog open={comunicatoOpen} onOpenChange={setComunicatoOpen} />
      </div>

      {/* ══ ULTIMI INVII ══ (montata subito: i dati arrivano prima del tocco) */}
      <div className={cn(FADE, "mt-2", tab !== "log" && "hidden")}>
        <RecentDeliveries />
      </div>

      <SettingsSidePanel
        open={openKey !== null}
        onClose={() => setOpenKey(null)}
        contentKey={`reminder-${shownKey}`}
        footer={
          <Btn variant="primary" size="lg" block loading={saving} disabled={!dirty || noChannel} onClick={() => void save()}>
            Salva
          </Btn>
        }
      >
        <div data-testid="reminder-panel">
          <PanelTitle title={shown.title} sub={shown.panelSub} />
          <div className="mt-2">
            <SettingRow
              title={shown.reminder ? "Promemoria attivo" : "Avviso attivo"}
              right={
                <Toggle
                  checked={draft.active}
                  onChange={() =>
                    setDraft((d) =>
                      d.active
                        ? { ...d, active: false }
                        : { ...d, active: true, channels: d.channels.length ? d.channels : ["push"] },
                    )
                  }
                />
              }
            />
          </div>
          {draft.active ? (
            <div className={FADE}>
              {shown.when ? (
                <>
                  <div className="mb-2.5 mt-6 text-[14px] font-semibold text-[#222222]">Quando</div>
                  {shown.when === "student-minutes" || shown.when === "instructor-minutes" ? (
                    <Stepper
                      value={draft.minutes}
                      options={REMINDER_OPTIONS}
                      onChange={(minutes) => setDraft((d) => ({ ...d, minutes }))}
                      label={(v) => `${v} minuti prima`}
                      ariaLabel={shown.when === "student-minutes" ? "Promemoria allievo" : "Promemoria istruttore"}
                      width={132}
                    />
                  ) : (
                    <TimePickerInput
                      value={draft.time}
                      onChange={(time) => setDraft((d) => ({ ...d, time }))}
                      {...(shown.when === "morning" ? { minTime: "05:00", maxTime: "12:00" } : {})}
                      className={TIME_FIELD}
                    />
                  )}
                </>
              ) : null}
              <div className="mb-1 mt-8 text-[14px] font-semibold text-[#222222]">Dove arriva</div>
              <div data-testid={`channels-${shown.key}`}>
                <Check leading checked={draft.channels.includes("push")} onChange={(v) => toggleChannel("push", v)}>
                  <span className="block text-[16px] text-[#222222]">App Reglo</span>
                  <span className="mt-0.5 block text-[14px] text-[#6a6a6a]">Notifica sul telefono.</span>
                </Check>
                {whatsappOn(shown.key) ? (
                  <Check leading checked={draft.channels.includes("whatsapp")} onChange={(v) => toggleChannel("whatsapp", v)}>
                    <span className="block text-[16px] text-[#222222]">WhatsApp</span>
                  </Check>
                ) : null}
                <Check leading checked={draft.channels.includes("email")} onChange={(v) => toggleChannel("email", v)}>
                  <span className="block text-[16px] text-[#222222]">Email</span>
                </Check>
              </div>
              <p className="mt-3 text-[14px] leading-5 text-[#6a6a6a]">
                {noChannel ? "Scegli almeno un canale, o spegni il messaggio." : "Arriva su tutti i canali scelti."}
              </p>
            </div>
          ) : null}
        </div>
      </SettingsSidePanel>
    </div>
  );
}

// ═══ POSTI LIBERI PER DOMANI ═══════════════════════════════════════════════════

/** Interruttore a salvataggio immediato; acceso, sotto gli orari e l'invio di oggi. */
function EmptySlotRow({
  enabled,
  setEnabled,
  times,
  setTimes,
}: {
  enabled: boolean;
  setEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  times: string[];
  setTimes: React.Dispatch<React.SetStateAction<string[]>>;
}) {
  const toast = useFeedbackToast();
  const [sending, setSending] = React.useState(false);
  const [sentOverlay, setSentOverlay] = React.useState(false);

  const sendNow = async () => {
    setSending(true);
    try {
      const res = await triggerEmptySlotNotification();
      if (res.success && res.data) setSentOverlay(true);
      else toast.error({ description: res.message ?? "Impossibile inviare la notifica." });
    } catch {
      toast.error({ description: "Impossibile inviare la notifica." });
    } finally {
      setSending(false);
    }
  };

  const addTime = () =>
    setTimes((prev) => {
      // Primo orario libero dopo l'ultimo scelto (poi da capo).
      const last = prev[prev.length - 1];
      const free = [...NOTIFICATION_TIME_OPTIONS.filter((t) => t > last), ...NOTIFICATION_TIME_OPTIONS].find(
        (t) => !prev.includes(t),
      );
      return free ? [...prev, free].sort() : prev;
    });

  return (
    <SettingRow
      testId="empty-slot-row"
      title="Posti liberi per domani"
      right={<Toggle checked={enabled} onChange={() => setEnabled((prev) => !prev)} />}
    >
      <SuccessOverlay
        open={sentOverlay}
        onClose={() => setSentOverlay(false)}
        image="/images/settings/notifica-inviata.png"
        title="Notifica inviata!"
        subtitle="Gli allievi idonei riceveranno la notifica a breve."
        blend
      />
      {enabled ? (
        <div className={cn(FADE, "mt-5")}>
          <div className="text-[14px] font-semibold text-[#222222]">Orari di invio</div>
          {/* Il backend accetta solo mezz'ore 08:00–22:00. */}
          <div data-testid="empty-slot-times" className="mt-3 flex flex-wrap items-center gap-2">
            {times.map((time) => (
              <TimePickerInput
                key={time}
                value={time}
                minTime="08:00"
                maxTime="22:00"
                minuteStep={30}
                className={TIME_FIELD}
                onClear={times.length > 1 ? () => setTimes((prev) => prev.filter((t) => t !== time)) : undefined}
                clearLabel="Togli"
                onChange={(next) =>
                  setTimes((prev) => {
                    if (prev.includes(next)) {
                      toast.error({ description: `Le ${next} sono già tra gli orari di invio.` });
                      return prev;
                    }
                    return prev.map((t) => (t === time ? next : t)).sort();
                  })
                }
              />
            ))}
            {times.length < NOTIFICATION_TIME_OPTIONS.length ? (
              <RowLink onClick={addTime} className="ml-2">
                Aggiungi
              </RowLink>
            ) : null}
          </div>
          <div className="mt-5" data-testid="empty-slot-send-now">
            <RowLink busy={sending} onClick={() => void sendNow()}>
              Invia ora per domani
            </RowLink>
          </div>
        </div>
      ) : null}
    </SettingRow>
  );
}

// ═══ MESSAGGIO DI BENVENUTO ════════════════════════════════════════════════════

/** Anteprima del benvenuto con un allievo d'esempio (Giulia, patente B). */
function useWelcomePreview(consortium: boolean) {
  const context = useWhatsAppWelcomeContext();
  return (template: string) => {
    const companyName = context && context.allowed ? context.companyName : "";
    return renderWelcomeMessage(template.trim() ? template : DEFAULT_WELCOME_TEMPLATE, {
      nome: "Giulia",
      cognome: "Rossi",
      staff: (context && context.allowed && context.staffName) || "Marco",
      autoscuola: companyName || "la tua autoscuola",
      categoria: licenseCategoryWithArticle(consortium ? "CQC" : "B"),
      scuola: consortium ? "Autoscuola Centrale" : null,
    });
  };
}

const BUBBLE = "whitespace-pre-wrap rounded-[var(--radius)] bg-[#f7f7f7] px-4 py-3.5 text-[15px] leading-[22px] text-[#222222]";

function WelcomeRow({
  value,
  consortium,
  open,
  setOpen,
  onSave,
}: {
  value: string;
  consortium: boolean;
  open: boolean;
  setOpen: (v: boolean) => void;
  /** `null` = torna al testo predefinito. Vero se il salvataggio è andato. */
  onSave: (next: string | null) => Promise<boolean>;
}) {
  const preview = useWelcomePreview(consortium);
  const [draft, setDraft] = React.useState(value);
  const [saving, setSaving] = React.useState(false);
  const fieldRef = React.useRef<HTMLTextAreaElement>(null);
  const selection = React.useRef<{ start: number; end: number } | null>(null);

  const openPanel = () => {
    setDraft(value);
    selection.current = null;
    setOpen(true);
  };

  // Il campo cresce col testo, niente barra di scorrimento interna.
  React.useLayoutEffect(() => {
    const el = fieldRef.current;
    if (!el || el.offsetParent === null) return;
    el.style.height = "auto";
    el.style.height = `${Math.max(132, el.scrollHeight + 2)}px`;
  }, [draft, open]);

  const insert = (token: string) => {
    const el = fieldRef.current;
    const focused = el != null && document.activeElement === el;
    const start = focused ? el.selectionStart : (selection.current?.start ?? draft.length);
    const end = focused ? el.selectionEnd : (selection.current?.end ?? draft.length);
    const { text: next, caret } = insertToken(draft, start, end, token);
    if (next.length > WELCOME_TEMPLATE_MAX_LENGTH) return;
    setDraft(next);
    selection.current = { start: caret, end: caret };
    requestAnimationFrame(() => {
      const field = fieldRef.current;
      if (!field) return;
      if (document.activeElement !== field) field.focus({ preventScroll: true });
      field.setSelectionRange(caret, caret);
    });
  };

  const save = async () => {
    setSaving(true);
    const ok = await onSave(draft.trim() ? draft : null);
    setSaving(false);
    if (ok) setOpen(false);
  };

  const placeholders = WELCOME_PLACEHOLDERS.filter((p) => consortium || !p.consortiumOnly);
  const effective = draft.trim() ? draft : DEFAULT_WELCOME_TEMPLATE;
  const dirty = effective !== (value.trim() ? value : DEFAULT_WELCOME_TEMPLATE);

  return (
    <div id={WELCOME_SECTION_ANCHOR}>
      <SettingRow
        testId="whatsapp-welcome-section"
        title="Messaggio di benvenuto"
        sub="Si apre in WhatsApp dal tasto nella scheda dell'allievo."
        right={<RowLink onClick={openPanel}>Modifica</RowLink>}
      >
        <p data-testid="whatsapp-welcome-preview" className={cn(BUBBLE, "mt-3 max-w-[560px]")}>
          {preview(value)}
        </p>
      </SettingRow>

      <SettingsSidePanel
        open={open}
        onClose={() => setOpen(false)}
        contentKey="welcome"
        footer={
          <Btn variant="primary" size="lg" block loading={saving} disabled={!dirty} onClick={() => void save()}>
            Salva
          </Btn>
        }
      >
        <div>
          <PanelTitle title="Messaggio di benvenuto" />
          <textarea
            ref={fieldRef}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onSelect={(e) => {
              const el = e.currentTarget;
              selection.current = { start: el.selectionStart, end: el.selectionEnd };
            }}
            maxLength={WELCOME_TEMPLATE_MAX_LENGTH}
            placeholder={DEFAULT_WELCOME_TEMPLATE}
            aria-label="Messaggio di benvenuto"
            className="mt-6 block min-h-[132px] w-full resize-none overflow-hidden rounded-[var(--radius)] border border-[#b0b0b0] bg-white p-3.5 text-[16px] leading-6 text-[#222222] outline-none transition-[border-color,box-shadow] duration-200 placeholder:text-[#929292] hover:border-[#222222] focus:border-[#222222] focus:shadow-[inset_0_0_0_1px_#222222]"
          />
          <div data-testid="whatsapp-welcome-insert" className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[14px]">
            <span className="text-[#6a6a6a]">Inserisci</span>
            {placeholders.map((p) => (
              <button
                key={p.token}
                type="button"
                data-token={p.token}
                title={p.token === "{autoscuola}" && consortium ? "Nome del consorzio" : p.label}
                // Il campo non perde il fuoco: cursore intatto.
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => insert(p.token)}
                className="inline-flex h-8 cursor-pointer items-center rounded-[10px] bg-[#f2f2f2] px-3 text-[14px] font-semibold text-[#222222] transition-[background-color,transform] duration-150 hover:bg-[#e8e8e8] active:scale-[0.97]"
              >
                {p.token === "{autoscuola}" && consortium ? "Consorzio" : p.short}
              </button>
            ))}
          </div>
          {/* Dal testo salvato, non dalla bozza: scrivendo il modulo non si sposta. */}
          {(value.trim() ? value : DEFAULT_WELCOME_TEMPLATE) !== DEFAULT_WELCOME_TEMPLATE ? (
            <div className="mt-3">
              <RowLink onClick={() => setDraft(DEFAULT_WELCOME_TEMPLATE)}>Torna al testo predefinito</RowLink>
            </div>
          ) : null}
          <div className="mb-2.5 mt-8 text-[14px] font-semibold text-[#222222]">Come arriva</div>
          <p className={BUBBLE}>{preview(draft)}</p>
        </div>
      </SettingsSidePanel>
    </div>
  );
}
