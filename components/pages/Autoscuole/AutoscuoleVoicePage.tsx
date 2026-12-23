"use client";

import { useAtomValue } from "jotai";

import { companyAtom } from "@/atoms/company.store";
import { isAffiliateWithoutReglo } from "@/lib/services";
import { SegretariaLockedCard } from "./locked/SectionLockedCards";
import { LockedBackdrop } from "./locked/LockedSection";

import React from "react";
import { AnimatePresence, motion } from "motion/react";
import { usePathname, useRouter } from "next/navigation";

import { PageWrapper } from "@/components/Layout/PageWrapper";
import { PageHeader } from "@/components/ui/page-header";
import {
  getVoiceCallbackTasks,
  markVoiceCallbackTaskDone,
} from "@/lib/actions/autoscuole.actions";
import { getAutoscuolaSettings } from "@/lib/actions/autoscuole-settings.actions";
import { Skeleton } from "@/components/ui/skeleton";
import { FadeIn } from "@/components/ui/fade-in";
import { Button } from "@/components/ui/button";
import { UserPhotoCircle } from "@/components/ui/user-photo";
import { VoiceInactiveState } from "./VoiceInactiveState";
import { cn } from "@/lib/utils";
import { NameAvatar } from "@/components/ui/name-avatar";
import { LineIcon } from "@/components/ui/line-icon";
import { SkBar, SkCircle } from "@/components/ui/skeleton-v2";
import { LeadCard } from "@/components/ui/v2";
import { useIsDesktop } from "@/lib/ui/use-is-desktop";
import {
  Pause,
  Play,
  Settings,
  X,
} from "lucide-react";

// ─── Types ───────────────────────────────────────────────────────────────────

type CallbackTask = {
  id: string;
  phoneNumber: string;
  reason: string;
  status: string;
  attemptCount: number;
  nextAttemptAt: string | null;
  createdAt: string;
  student: { id: string; name: string | null; email: string; phone: string | null } | null;
  call: {
    id: string;
    startedAt: string;
    durationSec: number | null;
    recordingUrl: string | null;
    transcriptText: string | null;
  } | null;
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

const pad = (n: number) => String(n).padStart(2, "0");

function formatCallbackTime(iso: string) {
  const date = new Date(iso);
  const now = new Date();
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  if (sameDay(date, now)) return `oggi ${time}`;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(date, yesterday)) return `ieri ${time}`;
  return `${date.toLocaleDateString("it-IT", { day: "2-digit", month: "short" })} ${time}`;
}

const formatDuration = (sec: number) => `${Math.floor(sec / 60)}:${pad(Math.round(sec % 60))}`;

/** La trascrizione è accumulata come righe "[speaker] testo": rende i tag leggibili. */
const SPEAKER_LABELS: Record<string, string> = {
  caller: "Chiamante",
  user: "Chiamante",
  assistant: "Segretaria",
  agent: "Segretaria",
};

function formatTranscript(raw: string) {
  return raw
    .split("\n")
    .map((line) => {
      const match = line.match(/^\[([a-z_-]+)\]\s*(.*)$/i);
      if (!match) return line;
      const label = SPEAKER_LABELS[match[1].toLowerCase()] ?? match[1];
      return `${label}: ${match[2]}`;
    })
    .join("\n");
}

// ─── Typewriter sul saluto (una volta per sessione SPA, come il proto) ───────

let greetingTyped = false;

function useTypewriter(fullText: string) {
  const [text, setText] = React.useState(() => (greetingTyped ? fullText : ""));
  const [done, setDone] = React.useState(greetingTyped);

  React.useEffect(() => {
    if (greetingTyped || !fullText) {
      setText(fullText);
      setDone(true);
      return;
    }
    greetingTyped = true;
    let i = 0;
    let raf = 0;
    const step = () => {
      i += 2;
      setText(fullText.slice(0, i));
      if (i < fullText.length) raf = requestAnimationFrame(step);
      else setDone(true);
    };
    raf = requestAnimationFrame(step);
    // Rete di sicurezza: mai lasciare il testo a metà oltre i 5s.
    const safety = setTimeout(() => {
      cancelAnimationFrame(raf);
      setText(fullText);
      setDone(true);
    }, 5000);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(safety);
    };
  }, [fullText]);

  return { text, done };
}

// ─── Player registrazione (waveform stile proto pilotata da <audio> reale) ───

const WAVE_HEIGHTS = [
  8, 14, 20, 28, 22, 32, 26, 18, 30, 24, 14, 20, 34, 28, 22, 16, 26, 32, 20, 12,
  24, 30, 18, 26, 22, 14, 28, 20, 10, 24, 32, 18, 14, 22, 28, 16, 24, 12, 20, 14,
];

function RecordingPlayer({ url, durationSec }: { url: string; durationSec: number | null }) {
  const audioRef = React.useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = React.useState(false);
  const [progress, setProgress] = React.useState(0); // 0..1
  const [remaining, setRemaining] = React.useState<number | null>(durationSec);

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (playing) audio.pause();
    else void audio.play().catch(() => setPlaying(false));
  };

  const onTimeUpdate = () => {
    const audio = audioRef.current;
    if (!audio || !Number.isFinite(audio.duration) || audio.duration <= 0) return;
    setProgress(audio.currentTime / audio.duration);
    setRemaining(Math.max(0, audio.duration - audio.currentTime));
  };

  const seekTo = (event: React.MouseEvent<HTMLDivElement>) => {
    const audio = audioRef.current;
    if (!audio || !Number.isFinite(audio.duration) || audio.duration <= 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    audio.currentTime = ratio * audio.duration;
    setProgress(ratio);
  };

  const litBars = Math.round(progress * WAVE_HEIGHTS.length);

  return (
    <div className="mb-6 flex items-center gap-3 rounded-[26px] bg-[#f4f4f6] py-2.5 pl-2.5 pr-4">
      <audio
        ref={audioRef}
        src={url}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          setProgress(0);
          setRemaining(durationSec);
        }}
        onTimeUpdate={onTimeUpdate}
        onLoadedMetadata={onTimeUpdate}
      />
      <button
        type="button"
        onClick={togglePlay}
        aria-label={playing ? "Pausa" : "Riproduci"}
        className="flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#222222] transition-colors hover:bg-black"
      >
        {playing ? (
          <Pause className="size-4 text-white" fill="white" strokeWidth={0} />
        ) : (
          <Play className="ml-0.5 size-4 text-white" fill="white" strokeWidth={0} />
        )}
      </button>
      <div
        role="slider"
        aria-label="Posizione riproduzione"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(progress * 100)}
        tabIndex={0}
        onClick={seekTo}
        className="flex h-9 flex-1 cursor-pointer items-center gap-0.5 overflow-hidden"
      >
        {WAVE_HEIGHTS.map((h, i) => (
          <div
            key={i}
            className="w-[3px] shrink-0 rounded-[2px] transition-colors"
            style={{ height: h, backgroundColor: i < litBars ? "#222222" : "#c7c7cc" }}
          />
        ))}
      </div>
      <div className="min-w-[34px] shrink-0 text-right text-xs font-semibold text-[#6a6a6a]">
        {remaining != null ? formatDuration(remaining) : "--:--"}
      </div>
    </div>
  );
}

// ─── Modal Info chiamata (proto openCallInfo) ────────────────────────────────

function CallInfoModal({ task, onClose }: { task: CallbackTask | null; onClose: () => void }) {
  React.useEffect(() => {
    if (!task) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [task, onClose]);

  const sectionLabel = "mb-2.5 text-[11px] font-semibold uppercase tracking-[0.6px] text-[#929292]";

  return (
    <AnimatePresence>
      {task && (
        <motion.div
          key="call-info-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.12 }}
          className="fixed inset-0 z-[90] flex items-center justify-center bg-black/40 p-8"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: 4 }}
            transition={{ duration: 0.16, ease: "easeOut" }}
            className="relative max-h-[calc(100vh-64px)] w-[460px] max-w-[92vw] overflow-y-auto rounded-[20px] bg-white px-7 pb-[26px] pt-7 shadow-[0_16px_56px_rgba(0,0,0,0.28)]"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={onClose}
              aria-label="Chiudi"
              className="absolute right-[18px] top-[18px] flex size-8 cursor-pointer items-center justify-center rounded-full bg-transparent transition-colors hover:bg-[#f7f7f7]"
            >
              <X className="size-3.5 text-[#6a6a6a]" strokeWidth={1.8} />
            </button>
            <div className="text-[19px] font-semibold tracking-[-0.2px] text-foreground">
              {task.student?.name ?? task.phoneNumber}
            </div>
            <div className="mb-5 mt-0.5 text-[13px] font-medium text-[#929292]">
              Chiamata {formatCallbackTime(task.call?.startedAt ?? task.createdAt)}
            </div>

            {task.call?.recordingUrl && (
              <>
                <div className={sectionLabel}>Registrazione</div>
                <RecordingPlayer
                  url={task.call.recordingUrl}
                  durationSec={task.call.durationSec}
                />
              </>
            )}

            {task.call?.transcriptText?.trim() && (
              <>
                <div className={sectionLabel}>Trascrizione</div>
                <div className="whitespace-pre-line text-sm font-medium leading-[1.65] text-[#444444] [text-wrap:pretty]">
                  {formatTranscript(task.call.transcriptText.trim())}
                </div>
              </>
            )}

            {/* Motivo della richiamata, sempre disponibile */}
            <div className={cn(sectionLabel, task.call?.recordingUrl || task.call?.transcriptText?.trim() ? "mt-6" : undefined)}>
              Motivo della richiamata
            </div>
            <div className="text-sm font-medium leading-[1.65] text-[#444444]">{task.reason}</div>

            {!task.call?.recordingUrl && !task.call?.transcriptText?.trim() && (
              <div className="mt-4 rounded-xl bg-[#f8f8f8] px-4 py-3 text-[13px] font-medium leading-normal text-[#929292]">
                Nessuna registrazione o trascrizione disponibile per questa chiamata.
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// ─── Chiamata aperta (desktop) ────────────────────────────────────────────────

/** Righe «[speaker] testo» → fumetti: il chiamante a sinistra in grigio, la segretaria a destra in nero. */
function transcriptBubbles(raw: string) {
  return raw
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const m = line.match(/^\[([a-z_-]+)\]\s*(.*)$/i);
      const who = m ? m[1].toLowerCase() : "";
      return { ai: who === "assistant" || who === "agent", text: m ? m[2] : line };
    });
}

/** Volto dell'allievo; chi non è in anagrafica ha la cornetta, non le iniziali del numero. */
function CallerFace({ task, size }: { task: CallbackTask; size: number }) {
  if (!task.student) {
    return (
      <span className="grid shrink-0 place-items-center rounded-full bg-[#f2f2f2] text-ink" style={{ width: size, height: size }}>
        <LineIcon name="phone" size={Math.round(size * 0.42)} />
      </span>
    );
  }
  return (
    <UserPhotoCircle userId={task.student.id} size={size}>
      <NameAvatar name={task.student.name ?? task.phoneNumber} size={size} />
    </UserPhotoCircle>
  );
}

function CallDetail({ task, busy, onDone }: { task: CallbackTask; busy: boolean; onDone: () => void }) {
  const name = task.student?.name ?? task.phoneNumber;
  const transcript = task.call?.transcriptText?.trim() ? transcriptBubbles(task.call.transcriptText.trim()) : [];
  return (
    <div className="v2-fade min-w-0" data-testid="voice-call-detail">
      <div className="flex items-center gap-5">
        <CallerFace task={task} size={64} />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[26px] font-semibold leading-8 tracking-[-0.5px] text-ink">{name}</h2>
          <div className="mt-0.5 truncate text-[16px] leading-5 text-ink-2">
            Chiamata {formatCallbackTime(task.call?.startedAt ?? task.createdAt)}
            {task.student?.name ? ` · ${task.phoneNumber}` : ""}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button type="button" variant="secondary" size="sm" loading={busy} onClick={onDone}>
            Segna come fatta
          </Button>
          <a
            href={`tel:${task.phoneNumber.replace(/\s/g, "")}`}
            className="inline-flex h-10 items-center rounded-[12px] bg-brand px-4 text-[14px] font-semibold text-brand-on transition-colors duration-200 hover:bg-brand-hover"
          >
            Chiama
          </a>
        </div>
      </div>

      <section className="mt-8 border-t border-line pt-6">
        <h3 className="text-[16px] font-semibold leading-5 text-ink">Motivo</h3>
        <p className="mt-1.5 text-[16px] leading-6 text-ink">{task.reason}</p>
      </section>

      {task.call?.recordingUrl ? (
        <section className="mt-8">
          <h3 className="mb-3 text-[16px] font-semibold leading-5 text-ink">Registrazione</h3>
          <RecordingPlayer url={task.call.recordingUrl} durationSec={task.call.durationSec} />
        </section>
      ) : null}

      {transcript.length ? (
        <section className="mt-8">
          <h3 className="mb-3 text-[16px] font-semibold leading-5 text-ink">Trascrizione</h3>
          <div className="flex flex-col gap-2">
            {transcript.map((l, i) => (
              <div
                key={i}
                className={
                  l.ai
                    ? "max-w-[75%] self-end rounded-[18px] bg-[#222222] px-4 py-2.5 text-[15px] leading-5 text-white"
                    : "max-w-[75%] self-start rounded-[18px] bg-[#f2f2f2] px-4 py-2.5 text-[15px] leading-5 text-ink"
                }
              >
                {l.text}
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}

function CallDetailSkeleton() {
  return (
    <div aria-busy>
      <div className="flex items-center gap-5">
        <SkCircle size={64} />
        <div>
          <SkBar w={200} h={24} />
          <SkBar w={160} h={14} className="mt-2" />
        </div>
      </div>
      <SkBar w={120} h={16} className="mt-10" />
      <SkBar w={360} h={14} className="mt-3" />
    </div>
  );
}

// ─── Skeletons ────────────────────────────────────────────────────────────────

function CallbackRowsSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div aria-busy>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex min-h-[76px] items-center gap-4 py-3">
          <SkCircle size={48} />
          <div className="min-w-0 flex-1">
            <SkBar w={140} h={14} />
            <SkBar w={200} h={12} className="mt-2" />
          </div>
        </div>
      ))}
    </div>
  );
}

function VoicePageSkeleton() {
  return (
    <div className="lg:grid lg:grid-cols-[360px_minmax(0,1fr)] lg:gap-12">
      <div>
        <SkBar w={160} h={22} />
        <div className="mt-3">
          <CallbackRowsSkeleton />
        </div>
      </div>
      <div className="hidden lg:block">
        <CallDetailSkeleton />
      </div>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

/**
 * Consorziata senza Reglo: la Segretaria AI è a pagamento (REG-429). Il
 * controllo sta in un wrapper e non dentro il componente vero: lì gli hook
 * sono decine e un return anticipato li renderebbe condizionali.
 */
export function AutoscuoleVoicePage() {
  const company = useAtomValue(companyAtom);
  if (isAffiliateWithoutReglo(company?.services ?? null)) {
    // Dietro la card, la sezione piena e sfocata: una pagina bianca non
    // racconta cosa si sta perdendo (REG-429).
    return (
      <LockedBackdrop preview="segretaria">
        <SegretariaLockedCard />
      </LockedBackdrop>
    );
  }
  return <AutoscuoleVoicePageInner />;
}

function AutoscuoleVoicePageInner() {

  const router = useRouter();
  const pathname = usePathname() ?? "";

  const [loading, setLoading] = React.useState(true);
  const [voiceFeatureEnabled, setVoiceFeatureEnabled] = React.useState(false);
  const [voiceAssistantEnabled, setVoiceAssistantEnabled] = React.useState(false);
  const [voiceCustomGreeting, setVoiceCustomGreeting] = React.useState("");

  const [callbackTasks, setCallbackTasks] = React.useState<CallbackTask[]>([]);
  const [callbacksLoaded, setCallbacksLoaded] = React.useState(false);
  const [markingDone, setMarkingDone] = React.useState<string | null>(null);
  const [infoTask, setInfoTask] = React.useState<CallbackTask | null>(null);
  // Piano ui/009: sul desktop elenco a sinistra e chiamata aperta a destra; sul telefono il foglio.
  const desktop = useIsDesktop();
  const [pickedId, setPickedId] = React.useState<string | null>(null);

  // La pagina voice vive su /user/autoscuole/voice; le impostazioni della
  // segretaria sono il pane "voice" dell'overlay Impostazioni.
  const settingsUrl = `${pathname.replace(/\/voice\/?$/, "")}?tab=settings&pane=voice`;
  const openSettings = () => router.push(settingsUrl);

  React.useEffect(() => {
    let active = true;
    const load = async () => {
      const res = await getAutoscuolaSettings();
      if (!active) return;
      if (res.success && res.data) {
        setVoiceFeatureEnabled(Boolean(res.data.voiceFeatureEnabled));
        setVoiceAssistantEnabled(Boolean(res.data.voiceAssistantEnabled));
        setVoiceCustomGreeting(res.data.voiceCustomGreeting ?? "");
      }
      setLoading(false);
    };
    load();
    return () => {
      active = false;
    };
  }, []);

  const loadCallbacks = React.useCallback(async () => {
    const res = await getVoiceCallbackTasks("pending");
    if (res.success && res.data) {
      setCallbackTasks(res.data as CallbackTask[]);
    }
    setCallbacksLoaded(true);
  }, []);

  React.useEffect(() => {
    loadCallbacks();
  }, [loadCallbacks]);

  const handleMarkDone = React.useCallback(async (taskId: string) => {
    setMarkingDone(taskId);
    const res = await markVoiceCallbackTaskDone(taskId);
    if (res.success) {
      setCallbackTasks((prev) => prev.filter((t) => t.id !== taskId));
    }
    setMarkingDone(null);
  }, []);

  const current = callbackTasks.find((t) => t.id === pickedId) ?? callbackTasks[0] ?? null;

  const greeting = voiceCustomGreeting.trim();
  const { text: typedGreeting } = useTypewriter(greeting);


  return (
    <PageWrapper title="Segretaria" subTitle="Assistente vocale AI inbound" hideHero>
      <div className="relative w-full" data-testid="autoscuole-voice-page">
        <div className="page-in-shell space-y-5">
          {/* Header: rende subito, skeleton solo sotto. Spenta, il titolo sta nella colonna di sinistra (piano ui/009). */}
          {loading || voiceFeatureEnabled ? <PageHeader
            title="Segretaria"
            actions={
              loading ? (
                <Skeleton className="h-10 w-[150px] rounded-3xl" />
              ) : voiceFeatureEnabled ? (
                <Button
                  type="button"
                  variant="outline"
                  size="bare"
                  onClick={openSettings}
                  className="gap-2 px-5 py-2.5 text-sm"
                >
                  <Settings className="size-4" strokeWidth={1.8} />
                  Impostazioni
                </Button>
              ) : undefined
            }
          /> : null}

          {loading ? (
            <VoicePageSkeleton />
          ) : !voiceFeatureEnabled ? (
            /* ── Feature NOT enabled: pitch + richiesta attivazione ── */
            <FadeIn>
              <VoiceInactiveState />
            </FadeIn>
          ) : (
            /* ── Feature enabled ── */
            <FadeIn>
              {!voiceAssistantEnabled && (
                <LeadCard
                  className="mb-8"
                  art="/images/nav/segretaria-3d.png"
                  title="La linea è spenta"
                  sub="La segretaria non risponde alle chiamate"
                  cta="Attiva linea"
                  // con una chiamata aperta la primaria è «Chiama»
                  ctaVariant={callbackTasks.length ? "secondary" : "primary"}
                  onCta={openSettings}
                />
              )}
              <div className="lg:grid lg:grid-cols-[360px_minmax(0,1fr)] lg:items-start lg:gap-12">
                <div className="lg:sticky lg:top-[108px]">
                  <div className="flex items-baseline justify-between gap-3">
                    <h2 className="text-[22px] font-semibold leading-[26px] tracking-[-0.4px] text-ink">Da richiamare</h2>
                    {callbackTasks.length ? <span className="text-[16px] tabular-nums text-ink-2">{callbackTasks.length}</span> : null}
                  </div>
                  <div className="mt-3">
                    {!callbacksLoaded ? (
                      <CallbackRowsSkeleton />
                    ) : callbackTasks.length === 0 ? (
                      <div className="v2-fade flex min-h-[76px] items-center gap-4 border-b border-line py-3">
                        {/* eslint-disable-next-line @next/next/no-img-element -- icona 3D statica */}
                        <img src="/images/nav/segretaria-3d.png" alt="" className="size-12 shrink-0 object-contain" draggable={false} />
                        <span className="text-[16px] leading-5 text-ink">Nessuna chiamata da richiamare</span>
                      </div>
                    ) : (
                      <div className="v2-fade">
                        {callbackTasks.map((task) => {
                          const displayName = task.student?.name ?? task.phoneNumber;
                          const on = desktop && current?.id === task.id;
                          return (
                            <button
                              key={task.id}
                              type="button"
                              data-testid="voice-callback-row"
                              aria-current={on || undefined}
                              onClick={() => (desktop ? setPickedId(task.id) : setInfoTask(task))}
                              className={cn(
                                "-mx-3 flex min-h-[76px] w-[calc(100%+24px)] cursor-pointer items-center gap-4 rounded-[14px] px-3 py-3 text-left transition-colors duration-150 ease-v2 hover:bg-tile",
                                on && "bg-tile",
                              )}
                            >
                              <CallerFace task={task} size={48} />
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-[16px] leading-5 text-ink">{displayName}</span>
                                <span className="mt-0.5 block truncate text-[14px] leading-[18px] text-ink-2">
                                  {formatCallbackTime(task.createdAt)} · {task.reason}
                                </span>
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Il saluto letto a ogni chiamata */}
                  <section className="mt-10">
                    <h2 className="text-[22px] font-semibold leading-[26px] tracking-[-0.4px] text-ink">Saluto</h2>
                    <p className="mt-2 line-clamp-3 min-h-[24px] text-[16px] leading-6 text-ink-2">
                      {greeting ? <>&ldquo;{typedGreeting}&rdquo;</> : "Saluto standard della segretaria"}
                    </p>
                    <Button type="button" variant="secondary" size="sm" onClick={openSettings} className="mt-4">
                      {greeting ? "Modifica" : "Personalizza"}
                    </Button>
                  </section>
                </div>

                {desktop ? (
                  current ? (
                    <CallDetail
                      key={current.id}
                      task={current}
                      busy={markingDone === current.id}
                      onDone={() => void handleMarkDone(current.id)}
                    />
                  ) : callbacksLoaded ? (
                    <div className="v2-fade grid min-h-[360px] place-items-center rounded-card bg-[#f7f7f7] text-[16px] text-ink-2">
                      Nessuna chiamata aperta
                    </div>
                  ) : (
                    <CallDetailSkeleton />
                  )
                ) : null}
              </div>
            </FadeIn>
          )}
        </div>
        {/* ── Modal Info chiamata ── */}
        <CallInfoModal task={infoTask} onClose={() => setInfoTask(null)} />
      </div>
    </PageWrapper>
  );
}
