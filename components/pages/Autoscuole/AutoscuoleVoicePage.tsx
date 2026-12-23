"use client";

import { useAtomValue } from "jotai";

import { companyAtom } from "@/atoms/company.store";
import { isAffiliateWithoutReglo } from "@/lib/services";
import { SegretariaLockedCard } from "./locked/SectionLockedCards";
import { LockedBackdrop } from "./locked/LockedSection";

import React from "react";
import { IconSettings } from "@tabler/icons-react";
import { Pause, Play } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";

import { PageWrapper } from "@/components/Layout/PageWrapper";
import { SidePanel } from "@/components/agenda-v3/kit";
import { markVoiceCallbackTaskDone } from "@/lib/actions/autoscuole.actions";
import { Button } from "@/components/ui/button";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { NameAvatar } from "@/components/ui/name-avatar";
import { LineIcon } from "@/components/ui/line-icon";
import { Reveal, SkBar, SkBlock, SkCircle, SkGhost, useSkSync } from "@/components/ui/skeleton-v2";
import { LeadCard } from "@/components/ui/v2";
import { useIsDesktop } from "@/lib/ui/use-is-desktop";
import { cn } from "@/lib/utils";
import { updateAutoscuolaSettings } from "@/lib/actions/autoscuole-settings.actions";
import { VoiceLineTutorialModal } from "./dialogs/VoiceLineTutorialModal";
import { VoiceInactiveState } from "./VoiceInactiveState";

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
    <div className="flex items-center gap-3 rounded-[26px] bg-[#f7f7f7] py-2.5 pl-2.5 pr-4">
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
      <div className="min-w-[34px] shrink-0 text-right text-[14px] tabular-nums text-[#6a6a6a]">
        {remaining != null ? formatDuration(remaining) : "--:--"}
      </div>
    </div>
  );
}

// ─── Chiamata aperta ────────────────────────────────────────────────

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
  return <NameAvatar name={task.student.name ?? task.phoneNumber} userId={task.student.id} size={size} />;
}

const telHref = (phone: string) => `tel:${phone.replace(/\s/g, "")}`;
const CALL_CTA =
  "inline-flex items-center justify-center rounded-[12px] bg-brand font-semibold text-brand-on transition-colors duration-200 hover:bg-brand-hover";

function CallDetail({
  task,
  busy,
  onDone,
  inPanel,
}: {
  task: CallbackTask;
  busy: boolean;
  onDone: () => void;
  /** Nel pannello del telefono «Chiama» e «Segna come fatta» stanno in fondo. */
  inPanel?: boolean;
}) {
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
        {inPanel ? null : (
          <div className="flex shrink-0 items-center gap-2">
            <Button type="button" variant="secondary" size="sm" loading={busy} onClick={onDone}>
              Segna come fatta
            </Button>
            <a href={telHref(task.phoneNumber)} className={cn(CALL_CTA, "h-10 px-4 text-[14px]")}>
              Chiama
            </a>
          </div>
        )}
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

// ─── Skeleton totale ──────────────────────────────────────────────────────────

const COLS = "lg:grid lg:grid-cols-[360px_minmax(0,1fr)] lg:items-start lg:gap-16";
const TITLE = "text-[26px] font-semibold leading-8 tracking-[-0.6px] text-ink md:text-[32px] md:leading-[38px]";
const H2 = "text-[22px] font-semibold leading-[26px] tracking-[-0.4px] text-ink";

function VoicePageSkeleton() {
  const sync = useSkSync();
  return (
    <div style={sync}>
      <div className="flex min-h-12 items-center">
        <span className={cn(TITLE, "mr-auto")}>
          <SkGhost className="align-top">Segretaria</SkGhost>
        </span>
        <SkBlock className="size-11 !rounded-full" />
      </div>
      <div className={cn("mt-6", COLS)}>
        <div>
          <span className={cn(H2, "block")}>
            <SkGhost className="align-top">Da richiamare</SkGhost>
          </span>
          <div className="mt-3">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="flex min-h-[76px] items-center gap-4 py-3">
                <SkCircle size={48} />
                <div className="min-w-0 flex-1">
                  <SkBar w={120 + (i % 3) * 24} h={14} />
                  <SkBar w={200} h={12} className="mt-2" />
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="hidden lg:block">
          <div className="flex items-center gap-5">
            <SkCircle size={64} />
            <div className="flex-1">
              <SkBar w={200} h={24} />
              <SkBar w={160} h={14} className="mt-2" />
            </div>
            <SkBlock className="h-10 w-[140px]" />
            <SkBlock className="-ml-3 h-10 w-[80px]" />
          </div>
          <SkBar w={64} h={14} className="mt-[58px]" />
          <SkBar w={360} h={14} className="mt-3" />
        </div>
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

type Overview = { featureEnabled: boolean; lineOn: boolean; lineReady: boolean; phoneNumber: string | null; handoffPhone: string | null; tasks: CallbackTask[] };
/** L'ultima lettura, per autoscuola: tornando sulla pagina i dati ci sono già e si aggiornano sotto. */
const lastOverview = new Map<string, Overview>();

function AutoscuoleVoicePageInner() {
  const router = useRouter();
  const pathname = usePathname() ?? "";
  const toast = useFeedbackToast();
  const companyId = useAtomValue(companyAtom)?.id ?? "";

  const [data, setData] = React.useState<Overview | null>(() => lastOverview.get(companyId) ?? null);
  const [failed, setFailed] = React.useState(false);
  const [markingDone, setMarkingDone] = React.useState<string | null>(null);
  // Sul desktop elenco a sinistra e chiamata aperta a destra; sul telefono il pannello del kit.
  const desktop = useIsDesktop();
  const [pickedId, setPickedId] = React.useState<string | null>(null);
  const [panelTask, setPanelTask] = React.useState<CallbackTask | null>(null);
  const [panelOpen, setPanelOpen] = React.useState(false);

  // La pagina vive su /user/autoscuole/voice; le impostazioni sono il pane «voice» dell'overlay Impostazioni.
  const openSettings = () => router.push(`${pathname.replace(/\/voice\/?$/, "")}?tab=settings&pane=voice`);

  React.useEffect(() => {
    const ctrl = new AbortController();
    void (async () => {
      try {
        const res = await fetch("/api/autoscuole/voice/overview", { signal: ctrl.signal, cache: "no-store" });
        const json = (await res.json()) as { success: boolean; data?: Overview };
        if (!json.success || !json.data) throw new Error("overview");
        lastOverview.set(companyId, json.data);
        setData(json.data);
        setFailed(false);
      } catch {
        if (!ctrl.signal.aborted) setFailed(true);
      }
    })();
    return () => ctrl.abort();
  }, [companyId]);

  // «Attiva linea»: la stessa guida e la stessa scrittura delle Impostazioni
  const [activateOpen, setActivateOpen] = React.useState(false);
  const [activating, setActivating] = React.useState(false);
  const activateLine = async (handoffPhone: string) => {
    setActivating(true);
    const res = await updateAutoscuolaSettings({ voiceAssistantEnabled: true, voiceHandoffPhone: handoffPhone }).catch(() => null);
    setActivating(false);
    if (!res?.success) {
      toast.error({ description: res?.message ?? "Non sono riuscito ad attivare la linea. Riprova." });
      return false;
    }
    setData((prev) => {
      const next = prev && { ...prev, lineOn: true, handoffPhone };
      if (next) lastOverview.set(companyId, next);
      return next;
    });
    toast.success({ description: "Linea attivata: la segretaria risponde alle chiamate." });
    return true;
  };

  const tasks = data?.tasks ?? [];
  const current = tasks.find((t) => t.id === pickedId) ?? tasks[0] ?? null;

  const handleMarkDone = async (taskId: string) => {
    setMarkingDone(taskId);
    const res = await markVoiceCallbackTaskDone(taskId);
    setMarkingDone(null);
    if (!res.success) {
      toast.error({ description: res.message ?? "Chiamata non aggiornata." });
      return;
    }
    setPanelOpen(false);
    setData((prev) => {
      if (!prev) return prev;
      const next = { ...prev, tasks: prev.tasks.filter((t) => t.id !== taskId) };
      lastOverview.set(companyId, next);
      return next;
    });
  };

  return (
    <PageWrapper title="Segretaria" subTitle="Assistente vocale AI inbound" hideHero>
      <div className="relative w-full" data-testid="autoscuole-voice-page">
        <div className="page-in-shell">
          <Reveal ready={Boolean(data) || failed} skeleton={<VoicePageSkeleton />}>
            {!data ? (
              <p className="py-24 text-center text-[16px] text-ink-2">La Segretaria non si è caricata. Ricarica la pagina.</p>
            ) : !data.featureEnabled ? (
              <VoiceInactiveState />
            ) : (
              <>
                <div className="flex min-h-12 items-center">
                  <h1 className={cn(TITLE, "mr-auto")}>Segretaria</h1>
                  <button
                    type="button"
                    onClick={openSettings}
                    aria-label="Impostazioni della Segretaria"
                    className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full text-ink transition-colors duration-200 hover:bg-tile"
                  >
                    <IconSettings size={22} stroke={1.6} />
                  </button>
                </div>

                {data.lineOn ? null : (
                  <LeadCard
                    className="mt-6"
                    art="/images/nav/segretaria-3d.png"
                    title={data.lineReady ? "La linea è spenta" : "Linea in configurazione"}
                    sub={data.lineReady ? "La segretaria non risponde alle chiamate" : "Stiamo preparando il tuo numero"}
                    cta={data.lineReady ? "Attiva linea" : undefined}
                    // con una chiamata aperta la primaria è «Chiama»
                    ctaVariant={tasks.length ? "secondary" : "primary"}
                    onCta={() => setActivateOpen(true)}
                  />
                )}
                <VoiceLineTutorialModal
                  open={activateOpen}
                  onClose={() => setActivateOpen(false)}
                  phoneNumber={data.phoneNumber ?? ""}
                  initialHandoff={data.handoffPhone ?? ""}
                  activating={activating}
                  onActivate={activateLine}
                />

                {current ? (
                  <div className={cn(data.lineOn ? "mt-6" : "mt-10", COLS)}>
                    <div className="lg:sticky lg:top-[108px]">
                      <h2 className={H2}>
                        Da richiamare <span className="font-normal tabular-nums text-ink-2">{tasks.length}</span>
                      </h2>
                      <div className="mt-3">
                        {tasks.map((task) => {
                          const on = desktop && current.id === task.id;
                          return (
                            <button
                              key={task.id}
                              type="button"
                              data-testid="voice-callback-row"
                              aria-current={on || undefined}
                              onClick={() => {
                                if (desktop) return setPickedId(task.id);
                                setPanelTask(task);
                                setPanelOpen(true);
                              }}
                              className={cn(
                                "-mx-3 flex min-h-[76px] w-[calc(100%+24px)] cursor-pointer items-center gap-4 rounded-[14px] px-3 py-3 text-left transition-colors duration-150 ease-v2 hover:bg-[#f7f7f7]",
                                on && "bg-[#f2f2f2] hover:bg-[#f2f2f2]",
                              )}
                            >
                              <CallerFace task={task} size={48} />
                              <span className="min-w-0 flex-1">
                                <span className="flex items-baseline gap-3">
                                  <span className="min-w-0 flex-1 truncate text-[16px] leading-5 text-ink">
                                    {task.student?.name ?? task.phoneNumber}
                                  </span>
                                  <span className="shrink-0 text-[14px] leading-[18px] tabular-nums text-ink-2">
                                    {formatCallbackTime(task.call?.startedAt ?? task.createdAt)}
                                  </span>
                                </span>
                                <span className="mt-0.5 block truncate text-[14px] leading-[18px] text-ink-2">{task.reason}</span>
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="hidden lg:block">
                      <CallDetail
                        key={current.id}
                        task={current}
                        busy={markingDone === current.id}
                        onDone={() => void handleMarkDone(current.id)}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="grid min-h-[44vh] place-items-center content-center gap-4 text-center">
                    {/* eslint-disable-next-line @next/next/no-img-element -- icona 3D statica */}
                    <img src="/images/nav/segretaria-3d.png" alt="" className="size-24 object-contain" draggable={false} />
                    <h2 className={H2}>Nessuno da richiamare</h2>
                  </div>
                )}
              </>
            )}
          </Reveal>
        </div>

        <SidePanel
          open={panelOpen && !desktop}
          onClose={() => setPanelOpen(false)}
          contentKey={panelTask?.id ?? "none"}
          footer={
            panelTask ? (
              <div className="grid w-full grid-cols-2 gap-3">
                <Button
                  type="button"
                  variant="secondary"
                  loading={markingDone === panelTask.id}
                  onClick={() => void handleMarkDone(panelTask.id)}
                >
                  Fatta
                </Button>
                <a href={telHref(panelTask.phoneNumber)} data-cta="" className={cn(CALL_CTA, "h-12 px-6 text-[16px]")}>
                  Chiama
                </a>
              </div>
            ) : null
          }
        >
          {panelTask ? (
            <CallDetail task={panelTask} busy={false} onDone={() => undefined} inPanel />
          ) : null}
        </SidePanel>
      </div>
    </PageWrapper>
  );
}
