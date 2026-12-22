"use client";

import React from "react";
import Image from "next/image";

import {
  getAutoscuolaSettings,
  updateAutoscuolaSettings,
} from "@/lib/actions/autoscuole-settings.actions";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { InlineToggle } from "@/components/ui/inline-toggle";
import { SkBar } from "@/components/ui/skeleton-v2";
import { TimePickerInput } from "@/components/ui/time-picker";
import { Btn, Sheet, styles as kit } from "@/components/agenda-v3/kit";
import { RowLink, SectionHead, compressDays, labelToMm, mmToLabel } from "@/components/pages/Autoscuole/instructors-v2/shared";
import {
  FADE,
  PanelTitle,
  SettingRow,
  SettingsSidePanel,
  TIME_FIELD,
  Tiles,
} from "@/components/pages/Autoscuole/settings-v2/atoms";
import { FloatingField } from "@/components/pages/Autoscuole/settings-v2/AddButton";
import { VoiceLineTutorialModal } from "./dialogs/VoiceLineTutorialModal";
import { VoiceInactiveState } from "./VoiceInactiveState";

// ─── Types ───────────────────────────────────────────────────────────────────

type VoiceProvisioningStatus = "not_started" | "provisioning" | "ready" | "error";
type VoiceAllowedAction = "faq" | "lesson_info" | "booking";
type PanelKind = "handoff" | "hours" | "greeting" | "transfer" | "instructions";

/** Sotto-insieme voice dei settings, comune a get e update. */
type VoiceSettingsData = {
  voiceAssistantEnabled?: boolean | null;
  voiceBookingEnabled?: boolean | null;
  voiceLegalGreetingEnabled?: boolean | null;
  voiceRecordingEnabled?: boolean | null;
  voiceTranscriptionEnabled?: boolean | null;
  voiceHandoffPhone?: string | null;
  voiceHandoffDuringCallEnabled?: boolean | null;
  voiceHandoffDuringCallInstructions?: string | null;
  voiceOfficeHours?: { daysOfWeek: number[]; startMinutes: number; endMinutes: number } | null;
  voiceInstructions?: string | null;
  voiceCustomGreeting?: string | null;
  voiceAllowedActions?: string[] | null;
};

// ─── Constants ────────────────────────────────────────────────────────────────

const DAYS = [1, 2, 3, 4, 5, 6, 0];
const DAY_LABEL: Record<number, string> = { 1: "Lun", 2: "Mar", 3: "Mer", 4: "Gio", 5: "Ven", 6: "Sab", 0: "Dom" };
const VALID_ACTIONS: VoiceAllowedAction[] = ["faq", "lesson_info", "booking"];
const GREETING_MAX = 500;
const RULES_MAX = 1000;
const INSTRUCTIONS_MAX = 1500;

const normalizeDays = (days: number[]) =>
  Array.from(new Set(days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))).sort(
    (a, b) => a - b,
  );

/** «Lun–ven», «Lun · mer · ven». */
const daysText = (days: number[]) => {
  const s = compressDays(days);
  return s ? s.charAt(0) + s.slice(1).toLowerCase() : "";
};

const TEXTAREA =
  "block w-full resize-none rounded-[var(--radius)] border border-[#b0b0b0] bg-white px-3.5 py-3 text-[16px] leading-6 text-[#222222] outline-none transition-colors duration-150 placeholder:text-[#929292] focus:border-[#222222] focus:shadow-[inset_0_0_0_1px_#222222]";

/** Testo lungo nella riga: al massimo due righe. */
const Clamp = ({ children }: { children: React.ReactNode }) => (
  <span className="line-clamp-2 max-w-[560px]">{children}</span>
);

function TextArea({
  value,
  onChange,
  max,
  rows,
  placeholder,
  label,
  testId,
}: {
  value: string;
  onChange: (v: string) => void;
  max: number;
  rows: number;
  placeholder: string;
  label: string;
  testId?: string;
}) {
  return (
    <div>
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        maxLength={max}
        rows={rows}
        placeholder={placeholder}
        aria-label={label}
        data-testid={testId}
        className={TEXTAREA}
      />
      <div className="mt-1.5 text-right text-[14px] tabular-nums text-[#6a6a6a]">
        {value.length}/{max}
      </div>
    </div>
  );
}

function PaneSkeleton() {
  return (
    <div aria-hidden>
      {[0, 1].map((s) => (
        <div key={s} className={s ? "mt-12" : "mt-2"}>
          <SkBar w={120} h={22} />
          {Array.from({ length: 3 }, (_, i) => (
            <div key={i} className="flex items-start justify-between gap-6 border-b border-[#ebebeb] py-6">
              <div className="space-y-2">
                <SkBar w={180} h={14} />
                <SkBar w={300} h={12} />
              </div>
              <SkBar w={48} h={28} />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

/**
 * Segretaria v2 (piano 004 fase 10, tavole 1–5). Linea attiva: una pagina sola
 * a sezioni (Linea, Cosa può fare, In chiamata, Registrazioni). Gli interruttori
 * salvano al tocco; numero di trasferimento, orari, saluto, trasferimento e
 * istruzioni si cambiano nel pannello laterale con un solo «Salva».
 * «Prenotare guide» è UNA riga: accende e spegne insieme l'azione `booking`
 * e `voiceBookingEnabled` (decisione di Tiziano, 20/12/2026).
 * Linea spenta: invito ad attivarla (tutorial) o «Linea in configurazione».
 */
export function VoiceSettingsPane() {
  const toast = useFeedbackToast();

  const [loading, setLoading] = React.useState(true);
  const [savingKey, setSavingKey] = React.useState<string | null>(null);

  // Stato linea / feature
  const [voiceFeatureEnabled, setVoiceFeatureEnabled] = React.useState(false);
  const [voiceProvisioningStatus, setVoiceProvisioningStatus] =
    React.useState<VoiceProvisioningStatus>("not_started");
  const [voiceLineRef, setVoiceLineRef] = React.useState<string | null>(null);
  const [voiceDisplayNumber, setVoiceDisplayNumber] = React.useState<string | null>(null);

  // Impostazioni voce (sempre i valori salvati)
  const [voiceAssistantEnabled, setVoiceAssistantEnabled] = React.useState(false);
  const [voiceBookingEnabled, setVoiceBookingEnabled] = React.useState(false);
  const [voiceLegalGreetingEnabled, setVoiceLegalGreetingEnabled] = React.useState(true);
  const [voiceRecordingEnabled, setVoiceRecordingEnabled] = React.useState(true);
  const [voiceTranscriptionEnabled, setVoiceTranscriptionEnabled] = React.useState(true);
  const [voiceHandoffPhone, setVoiceHandoffPhone] = React.useState<string | null>(null);
  const [voiceHandoffDuringCallEnabled, setVoiceHandoffDuringCallEnabled] = React.useState(false);
  const [voiceHandoffDuringCallInstructions, setVoiceHandoffDuringCallInstructions] =
    React.useState("");
  const [voiceOfficeDays, setVoiceOfficeDays] = React.useState<number[]>([1, 2, 3, 4, 5]);
  const [voiceOfficeStartMinutes, setVoiceOfficeStartMinutes] = React.useState(9 * 60);
  const [voiceOfficeEndMinutes, setVoiceOfficeEndMinutes] = React.useState(19 * 60);
  const [voiceAllowedActions, setVoiceAllowedActions] = React.useState<VoiceAllowedAction[]>([
    "faq",
    "lesson_info",
  ]);
  const [voiceInstructions, setVoiceInstructions] = React.useState("");
  const [voiceCustomGreeting, setVoiceCustomGreeting] = React.useState("");

  // UI
  const [tutorialOpen, setTutorialOpen] = React.useState(false);
  const [activating, setActivating] = React.useState(false);
  const [deactivateOpen, setDeactivateOpen] = React.useState(false);
  const [panel, setPanel] = React.useState<PanelKind | null>(null);
  const [shownPanel, setShownPanel] = React.useState<PanelKind>("handoff");
  const [panelSaving, setPanelSaving] = React.useState(false);

  // Bozze dei pannelli
  const [dPhone, setDPhone] = React.useState("");
  const [dDays, setDDays] = React.useState<number[]>([]);
  const [dStart, setDStart] = React.useState(9 * 60);
  const [dEnd, setDEnd] = React.useState(19 * 60);
  const [dGreetingOn, setDGreetingOn] = React.useState(false);
  const [dGreeting, setDGreeting] = React.useState("");
  const [dTransferOn, setDTransferOn] = React.useState(false);
  const [dRules, setDRules] = React.useState("");
  const [dInstructions, setDInstructions] = React.useState("");

  const applySettings = React.useCallback((d: VoiceSettingsData | null | undefined) => {
    if (!d) return;
    setVoiceAssistantEnabled(Boolean(d.voiceAssistantEnabled));
    setVoiceBookingEnabled(Boolean(d.voiceBookingEnabled));
    setVoiceLegalGreetingEnabled(d.voiceLegalGreetingEnabled !== false);
    setVoiceRecordingEnabled(d.voiceRecordingEnabled !== false);
    setVoiceTranscriptionEnabled(d.voiceTranscriptionEnabled !== false);
    setVoiceHandoffPhone(d.voiceHandoffPhone ?? null);
    setVoiceHandoffDuringCallEnabled(d.voiceHandoffDuringCallEnabled ?? false);
    setVoiceHandoffDuringCallInstructions(d.voiceHandoffDuringCallInstructions ?? "");
    setVoiceOfficeDays(normalizeDays(Array.from(d.voiceOfficeHours?.daysOfWeek ?? [1, 2, 3, 4, 5])));
    setVoiceOfficeStartMinutes(d.voiceOfficeHours?.startMinutes ?? 9 * 60);
    setVoiceOfficeEndMinutes(d.voiceOfficeHours?.endMinutes ?? 19 * 60);
    setVoiceInstructions(d.voiceInstructions ?? "");
    setVoiceCustomGreeting(d.voiceCustomGreeting ?? "");
    const loaded = (d.voiceAllowedActions ?? []).filter((a): a is VoiceAllowedAction =>
      VALID_ACTIONS.includes(a as VoiceAllowedAction),
    );
    setVoiceAllowedActions(loaded.length ? loaded : ["faq", "lesson_info"]);
  }, []);

  React.useEffect(() => {
    let active = true;
    const load = async () => {
      const res = await getAutoscuolaSettings();
      if (!active) return;
      if (res.success && res.data) {
        const d = res.data;
        setVoiceFeatureEnabled(Boolean(d.voiceFeatureEnabled));
        setVoiceProvisioningStatus(
          (d.voiceProvisioningStatus as VoiceProvisioningStatus) ?? "not_started",
        );
        setVoiceLineRef(d.voiceLineRef ?? null);
        setVoiceDisplayNumber(d.voiceDisplayNumber ?? null);
        applySettings(d);
      }
      setLoading(false);
    };
    load();
    return () => {
      active = false;
    };
  }, [applySettings]);

  /** Salva una patch e riallinea lo stato alla risposta del server. */
  const save = React.useCallback(
    async (patch: Parameters<typeof updateAutoscuolaSettings>[0], key: string) => {
      setSavingKey(key);
      const res = await updateAutoscuolaSettings(patch);
      setSavingKey(null);
      if (!res.success || !res.data) {
        toast.error({ description: res.message ?? "Impossibile salvare le impostazioni." });
        return false;
      }
      applySettings(res.data);
      return true;
    },
    [applySettings, toast],
  );

  const isReady = voiceProvisioningStatus === "ready" && Boolean(voiceLineRef);

  // ── Attivazione / disattivazione linea ──
  const handleActivate = React.useCallback(
    async (handoffPhone: string) => {
      if (!isReady) {
        toast.error({
          description:
            "Linea voce non pronta. Contatta il team Reglo per completare la configurazione.",
        });
        return false;
      }
      if (!voiceOfficeDays.length || voiceOfficeEndMinutes <= voiceOfficeStartMinutes) {
        toast.error({ description: "Orari segreteria voce non validi." });
        return false;
      }
      setActivating(true);
      const ok = await save(
        { voiceAssistantEnabled: true, voiceHandoffPhone: handoffPhone },
        "linea",
      );
      setActivating(false);
      if (ok) toast.success({ description: "Linea attivata: la segretaria risponde alle chiamate." });
      return ok;
    },
    [isReady, voiceOfficeDays, voiceOfficeEndMinutes, voiceOfficeStartMinutes, save, toast],
  );

  const handleDeactivate = async () => {
    const ok = await save({ voiceAssistantEnabled: false }, "linea");
    if (ok) {
      setDeactivateOpen(false);
      setPanel(null);
      toast.success({ description: "Linea disattivata." });
    }
  };

  // ── Interruttori (salvano al tocco) ──
  /** L'interruttore si sposta subito; se il server rifiuta torna com'era. */
  const shown = (key: string, value: boolean) => (savingKey === key ? !value : value);

  const toggleAction = (action: "faq" | "lesson_info") => {
    if (savingKey) return;
    const next = voiceAllowedActions.includes(action)
      ? voiceAllowedActions.filter((a) => a !== action)
      : [...voiceAllowedActions, action];
    if (!next.length) {
      toast.error({ description: "Deve restare attiva almeno un'azione." });
      return;
    }
    void save({ voiceAllowedActions: next }, `action-${action}`);
  };

  /** «Prenotare guide»: una riga sola per l'azione `booking` e `voiceBookingEnabled`. */
  const toggleBooking = () => {
    if (savingKey) return;
    if (voiceBookingEnabled) {
      const next = voiceAllowedActions.filter((a) => a !== "booking");
      if (!next.length) {
        toast.error({ description: "Deve restare attiva almeno un'azione." });
        return;
      }
      void save({ voiceBookingEnabled: false, voiceAllowedActions: next }, "booking");
      return;
    }
    const next = voiceAllowedActions.includes("booking") ? voiceAllowedActions : [...voiceAllowedActions, "booking" as const];
    void save({ voiceBookingEnabled: true, voiceAllowedActions: next }, "booking");
  };

  const toggleFlag = (
    key: "legal" | "recording" | "transcription",
    patch: Parameters<typeof updateAutoscuolaSettings>[0],
  ) => {
    if (savingKey) return;
    void save(patch, key);
  };

  // ── Pannelli ──
  const openPanel = (kind: PanelKind) => {
    setShownPanel(kind);
    setDPhone(voiceHandoffPhone ?? "");
    setDDays([...voiceOfficeDays]);
    setDStart(voiceOfficeStartMinutes);
    setDEnd(voiceOfficeEndMinutes);
    setDGreetingOn(Boolean(voiceCustomGreeting.trim()));
    setDGreeting(voiceCustomGreeting);
    setDTransferOn(voiceHandoffDuringCallEnabled);
    setDRules(voiceHandoffDuringCallInstructions);
    setDInstructions(voiceInstructions);
    setPanel(kind);
  };

  const toggleDay = (d: number) =>
    setDDays((days) => (days.includes(d) ? days.filter((x) => x !== d) : normalizeDays([...days, d])));

  const sameDays = (a: number[], b: number[]) => normalizeDays(a).join() === normalizeDays(b).join();
  const phoneMissing = !dPhone.trim() && voiceAssistantEnabled;
  const hoursInvalid = !dDays.length || dEnd <= dStart;

  const panelState: Record<PanelKind, { dirty: boolean; invalid: boolean }> = {
    handoff: { dirty: dPhone.trim() !== (voiceHandoffPhone ?? "").trim(), invalid: phoneMissing },
    hours: {
      dirty:
        !sameDays(dDays, voiceOfficeDays) || dStart !== voiceOfficeStartMinutes || dEnd !== voiceOfficeEndMinutes,
      invalid: hoursInvalid,
    },
    greeting: {
      dirty: dGreetingOn ? dGreeting.trim() !== voiceCustomGreeting.trim() : Boolean(voiceCustomGreeting.trim()),
      invalid: dGreetingOn && !dGreeting.trim(),
    },
    transfer: {
      dirty: dTransferOn !== voiceHandoffDuringCallEnabled || dRules !== voiceHandoffDuringCallInstructions,
      invalid: false,
    },
    instructions: { dirty: dInstructions !== voiceInstructions, invalid: false },
  };
  const cur = panelState[shownPanel];

  const savePanel = async () => {
    if (!panel || cur.invalid || !cur.dirty) return;
    setPanelSaving(true);
    const patch: Parameters<typeof updateAutoscuolaSettings>[0] =
      panel === "handoff"
        ? { voiceHandoffPhone: dPhone.trim() || null }
        : panel === "hours"
          ? { voiceOfficeHours: { daysOfWeek: normalizeDays(dDays), startMinutes: dStart, endMinutes: dEnd } }
          : panel === "greeting"
            ? { voiceCustomGreeting: dGreetingOn ? dGreeting.trim() || null : null }
            : panel === "transfer"
              ? { voiceHandoffDuringCallEnabled: dTransferOn, voiceHandoffDuringCallInstructions: dRules }
              : { voiceInstructions: dInstructions };
    const ok = await save(patch, `panel-${panel}`);
    setPanelSaving(false);
    if (ok) setPanel(null);
  };

  // ── Render ──

  if (loading) return <PaneSkeleton />;

  if (!voiceFeatureEnabled) {
    return <VoiceInactiveState hideTitle />;
  }

  const lineaAttiva = voiceAssistantEnabled;

  const tutorial = (
    <VoiceLineTutorialModal
      open={tutorialOpen}
      onClose={() => setTutorialOpen(false)}
      phoneNumber={voiceDisplayNumber ?? ""}
      initialHandoff={voiceHandoffPhone ?? ""}
      activating={activating}
      onActivate={handleActivate}
    />
  );

  if (!lineaAttiva) {
    return (
      <div data-testid="voice-settings-pane">
        <div className={`flex min-h-[55vh] flex-col items-center justify-center px-6 py-10 text-center ${FADE}`}>
          <Image
            src="/images/nav/segretaria-3d.png"
            alt=""
            width={120}
            height={120}
            className="select-none object-contain"
          />
          <div className="mt-4 text-[22px] font-semibold leading-7 tracking-[-0.3px] text-[#222222]">
            {isReady ? "Linea telefonica" : "Linea in configurazione"}
          </div>
          <p className="mt-2 max-w-[420px] text-[15px] leading-[22px] text-[#6a6a6a] [text-wrap:pretty]">
            {isReady
              ? "La segretaria risponde alle chiamate al posto tuo, a ogni ora. Attiva la linea per non perdere nessun contatto."
              : "Stiamo preparando il tuo numero: appena è pronto potrai attivare la linea da qui."}
          </p>
          <div className="mt-6">
            <Btn variant="primary" size="lg" disabled={!isReady} onClick={() => setTutorialOpen(true)}>
              Attiva linea
            </Btn>
          </div>
        </div>
        {tutorial}
      </div>
    );
  }

  const greeting = voiceCustomGreeting.trim();
  const phone = voiceHandoffPhone?.trim();

  const panelBody: Record<PanelKind, { title: string; sub: string; body: React.ReactNode }> = {
    handoff: {
      title: "Numero di trasferimento",
      sub: "Fuori orario e quando serve una persona, la chiamata passa qui.",
      body: (
        <div className="mt-6">
          <FloatingField
            label="Numero di telefono"
            value={dPhone}
            onChange={setDPhone}
            placeholder="+39…"
            maxLength={30}
            autoFocus
            onEnter={() => void savePanel()}
            testId="voice-handoff-input"
          />
          {phoneMissing ? (
            <p className="mt-3 text-[14px] leading-5 text-[#6a6a6a]">Con la linea attiva serve un numero.</p>
          ) : null}
        </div>
      ),
    },
    hours: {
      title: "Orari di ufficio",
      sub: "Fuori orario la chiamata passa al numero di trasferimento.",
      body: (
        <div>
          <div className="mt-6 text-[14px] font-semibold text-[#222222]">Giorni</div>
          <Tiles items={DAYS} selected={dDays} onToggle={toggleDay} cols={7} small label={(d) => DAY_LABEL[d]} />
          <div className="mt-6 text-[14px] font-semibold text-[#222222]">Orario</div>
          <div className="mt-3 flex items-center gap-2" role="group" aria-label="Orario di ufficio">
            <TimePickerInput value={mmToLabel(dStart)} onChange={(v) => setDStart(labelToMm(v))} minuteStep={15} className={TIME_FIELD} />
            <span className="text-[#6a6a6a]">–</span>
            <TimePickerInput
              value={mmToLabel(dEnd)}
              onChange={(v) => setDEnd(labelToMm(v))}
              minuteStep={15}
              maxTime="24:00"
              className={TIME_FIELD}
            />
          </div>
          {hoursInvalid ? (
            <p className="mt-3 text-[14px] leading-5 text-[#6a6a6a]">
              {dDays.length ? "La fine deve venire dopo l'inizio." : "Scegli almeno un giorno."}
            </p>
          ) : null}
        </div>
      ),
    },
    greeting: {
      title: "Saluto",
      sub: "La prima frase di ogni chiamata, dopo l'avviso legale.",
      body: (
        <div>
          <div className="mt-2">
            <SettingRow
              title="Saluto personalizzato"
              sub="Se lo spegni usa il saluto standard."
              right={<InlineToggle checked={dGreetingOn} onChange={() => setDGreetingOn((v) => !v)} size="lg" />}
            />
          </div>
          {dGreetingOn ? (
            <div className={`mt-6 ${FADE}`}>
              <div className="mb-3 text-[14px] font-semibold text-[#222222]">Testo</div>
              <TextArea
                value={dGreeting}
                onChange={setDGreeting}
                max={GREETING_MAX}
                rows={4}
                label="Testo del saluto"
                placeholder="Es. «Buongiorno, ha chiamato l'autoscuola. Come posso aiutarla?»"
                testId="voice-greeting-input"
              />
            </div>
          ) : null}
        </div>
      ),
    },
    transfer: {
      title: "Trasferimento a una persona",
      sub: "Durante la chiamata passa al numero di trasferimento quando serve.",
      body: (
        <div>
          <div className="mt-2">
            <SettingRow
              title="Trasferisci durante la chiamata"
              sub={phone ? `Al ${phone}.` : "Serve il numero di trasferimento."}
              right={<InlineToggle checked={dTransferOn} onChange={() => setDTransferOn((v) => !v)} size="lg" />}
            />
          </div>
          {dTransferOn ? (
            <div className={`mt-6 ${FADE}`}>
              <div className="mb-3 text-[14px] font-semibold text-[#222222]">Quando trasferire</div>
              <TextArea
                value={dRules}
                onChange={setDRules}
                max={RULES_MAX}
                rows={5}
                label="Regole di trasferimento"
                placeholder="Es. «Se vogliono parlare con una persona» oppure «Se chiedono insistentemente i prezzi»."
                testId="voice-rules-input"
              />
            </div>
          ) : null}
        </div>
      ),
    },
    instructions: {
      title: "Istruzioni",
      sub: "Tono, regole e informazioni che la segretaria deve seguire.",
      body: (
        <div className="mt-6">
          <TextArea
            value={dInstructions}
            onChange={setDInstructions}
            max={INSTRUCTIONS_MAX}
            rows={10}
            label="Istruzioni personalizzate"
            placeholder="Es. «Dai del lei. Per i prezzi rimanda alla segreteria.»"
            testId="voice-instructions-input"
          />
        </div>
      ),
    },
  };
  const P = panelBody[shownPanel];

  return (
    <div data-testid="voice-settings-pane" className={FADE}>
      <section className="mt-2">
        <SectionHead title="Linea" />
        <SettingRow
          testId="voice-line"
          title="Linea attiva"
          sub={voiceDisplayNumber ? `Risponde alle chiamate al ${voiceDisplayNumber}.` : "Risponde alle chiamate."}
          right={
            <InlineToggle checked={!deactivateOpen} onChange={() => setDeactivateOpen(true)} size="lg" />
          }
        />
        <SettingRow
          title="Numero di trasferimento"
          sub={phone ? `${phone} · fuori orario e quando serve una persona` : "Nessun numero."}
          right={<RowLink onClick={() => openPanel("handoff")}>Modifica</RowLink>}
        />
        <SettingRow
          title="Orari di ufficio"
          sub={`${daysText(voiceOfficeDays)}, ${mmToLabel(voiceOfficeStartMinutes)}–${mmToLabel(voiceOfficeEndMinutes)}. Fuori orario la chiamata passa al numero di trasferimento.`}
          right={<RowLink onClick={() => openPanel("hours")}>Modifica</RowLink>}
        />
      </section>

      <section className="mt-12">
        <SectionHead title="Cosa può fare" />
        <SettingRow
          testId="voice-action-faq"
          title="Rispondere alle domande"
          sub="Orari, prezzi e documenti, dalle informazioni dell'autoscuola."
          right={
            <InlineToggle
              checked={shown("action-faq", voiceAllowedActions.includes("faq"))}
              onChange={() => toggleAction("faq")}
              size="lg"
            />
          }
        />
        <SettingRow
          testId="voice-action-lesson-info"
          title="Dare informazioni sulle lezioni"
          sub="Corsi, lezioni di teoria e guide."
          right={
            <InlineToggle
              checked={shown("action-lesson_info", voiceAllowedActions.includes("lesson_info"))}
              onChange={() => toggleAction("lesson_info")}
              size="lg"
            />
          }
        />
        <SettingRow
          testId="voice-booking"
          title="Prenotare guide"
          sub="Fissa la guida direttamente in agenda."
          right={<InlineToggle checked={shown("booking", voiceBookingEnabled)} onChange={toggleBooking} size="lg" />}
        />
      </section>

      <section className="mt-12">
        <SectionHead title="In chiamata" />
        <SettingRow
          title="Avviso legale"
          sub="All'inizio dice che risponde un'intelligenza artificiale."
          right={
            <InlineToggle
              checked={shown("legal", voiceLegalGreetingEnabled)}
              onChange={() => toggleFlag("legal", { voiceLegalGreetingEnabled: !voiceLegalGreetingEnabled })}
              size="lg"
            />
          }
        />
        <SettingRow
          title="Saluto"
          sub={greeting ? <Clamp>«{greeting}»</Clamp> : "Saluto standard."}
          right={<RowLink onClick={() => openPanel("greeting")}>Modifica</RowLink>}
        />
        <SettingRow
          title="Trasferimento a una persona"
          sub={
            voiceHandoffDuringCallEnabled ? (
              <Clamp>{voiceHandoffDuringCallInstructions.trim() || "Acceso, senza regole."}</Clamp>
            ) : (
              "Spento."
            )
          }
          right={<RowLink onClick={() => openPanel("transfer")}>Modifica</RowLink>}
        />
        <SettingRow
          title="Istruzioni"
          sub={voiceInstructions.trim() ? <Clamp>{voiceInstructions.trim()}</Clamp> : "Nessuna istruzione."}
          right={<RowLink onClick={() => openPanel("instructions")}>Modifica</RowLink>}
        />
      </section>

      <section className="mt-12">
        <SectionHead title="Registrazioni" />
        <SettingRow
          title="Registra l'audio"
          sub="Salva la registrazione di ogni chiamata."
          right={
            <InlineToggle
              checked={shown("recording", voiceRecordingEnabled)}
              onChange={() => toggleFlag("recording", { voiceRecordingEnabled: !voiceRecordingEnabled })}
              size="lg"
            />
          }
        />
        <SettingRow
          title="Trascrivi le chiamate"
          sub="Salva il testo della conversazione."
          right={
            <InlineToggle
              checked={shown("transcription", voiceTranscriptionEnabled)}
              onChange={() =>
                toggleFlag("transcription", { voiceTranscriptionEnabled: !voiceTranscriptionEnabled })
              }
              size="lg"
            />
          }
        />
      </section>

      <SettingsSidePanel
        open={panel !== null}
        onClose={() => !panelSaving && setPanel(null)}
        contentKey={`voice-${shownPanel}`}
        footer={
          <Btn
            variant="primary"
            size="lg"
            block
            loading={panelSaving}
            disabled={!cur.dirty || cur.invalid}
            onClick={() => void savePanel()}
            data-testid="voice-panel-save"
          >
            Salva
          </Btn>
        }
      >
        <div>
          <PanelTitle title={P.title} sub={P.sub} />
          {P.body}
        </div>
      </SettingsSidePanel>

      <Sheet open={deactivateOpen} onClose={() => savingKey !== "linea" && setDeactivateOpen(false)}>
        <h2 className={kit.stitle}>Disattivare la linea?</h2>
        <p className={kit.scall}>
          La segretaria smette di rispondere alle chiamate finché non riattivi la linea.
        </p>
        <Btn
          variant="primary"
          size="lg"
          block
          style={{ marginTop: 24 }}
          loading={savingKey === "linea"}
          onClick={() => void handleDeactivate()}
          data-testid="voice-deactivate-confirm"
        >
          Disattiva
        </Btn>
      </Sheet>

      {tutorial}
    </div>
  );
}
