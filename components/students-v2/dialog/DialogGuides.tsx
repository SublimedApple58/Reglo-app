"use client";

/**
 * Allievi v2, scheda allievo: le sotto-viste delle guide («Tutte le guide», la
 * guida aperta, Pagellino, Dove sbaglia), livelli del dialog (`ProfileDialog`).
 *
 * Le guide vengono dal registro che la scheda ha già (GET del profilo): niente
 * giri in più.
 *
 * La guida aperta segue le regole della web app
 * (REG-823/828, Tiziano 23/12/2026): in cima la mappa vera del percorso, il
 * pagamento è una riga con «Segna pagata» secondario (mai una card), presenza e pagamento scrivono subito, tipo, nota e pagellino con
 * «Salva», spento finché non cambia niente. Ogni scrittura aggiorna il registro
 * in cache (la lista delle guide e la Panoramica cambiano senza ricaricare) e
 * poi lo rilegge in silenzio.
 */

import { countsInTotal } from "@/lib/autoscuole/lesson-totals";
import * as React from "react";
import { useRouter, usePathname } from "next/navigation";
import { useAtomValue } from "jotai";
import { companyAtom } from "@/atoms/company.store";
import { useLate, useLateData, when } from "@/components/agenda-v3/LatePanel";
import { CancelSheet, PresenceSeg, type Presence } from "@/components/agenda-v3/DetailPanel";
import { paymentState, useExtras } from "@/components/agenda-v3/detail-data";
import { Btn, Check, FieldInput, IconBtn, IcoChev, IcoDots, Menu, MenuItem, TextArea, styles as kit } from "@/components/agenda-v3/kit";
import { OFFLINE, LESSON_TYPES, TYPE_VALUES, fail, sameList, stamp, typeLabel, type Appointment } from "@/components/agenda-v3/panel-kit";
import { paymentTrailSummary } from "@/components/pages/Autoscuole/LessonPaymentTrail";
import { StudentRoadLink, type LessonRoadSection, type useStudentRoad } from "@/components/pages/Autoscuole/road/StudentRoad";
import { RouteCover } from "@/components/pages/Autoscuole/road/RouteCover";
import { hasRoute } from "@/components/pages/Autoscuole/road/RouteTile";
import { LessonItem } from "@/components/ui/v2/lesson-item";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Layer, type LayerState } from "./ProfileDialog";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import {
  coverAppointmentWithLessonCredit,
  setExamOutcome,
  setGroupLessonSeatOutcome,
  setManualPaymentStatus,
  updateAutoscuolaAppointmentDetails,
  updateAutoscuolaAppointmentStatus,
} from "@/lib/actions/autoscuole.actions";
import { studentEvaluationLevels } from "@/lib/autoscuole/evaluation-sheet";
import { asExamOutcome, canRecordExamOutcome, examAttemptNumbers, examOutcomeLabel, type ExamOutcome } from "@/lib/autoscuole/exam-outcome";
import { examKindOf, examLabel, isAnyExam } from "@/lib/autoscuole/exam-kind";
import { isLessonUnpaid } from "@/lib/autoscuole/lesson-unpaid";
import type { PaymentHistoryEvent } from "@/lib/autoscuole/payment-history";
import { roadMarkerSymbol } from "@/lib/autoscuole/road/symbols";
import { cn } from "@/lib/utils";
import type { PayMode, ProfileLesson } from "../profile-model";
import { DataList, DataRow } from "@/components/ui/v2/data";
import dl from "./dialog.module.css";
import t from "../tabs.module.css";

/* ── la guida come la dà il registro (`getAutoscuolaStudentDrivingRegister`) ── */

export type Lesson = ProfileLesson & {
  types?: string[];
  durationMinutes?: number;
  vehicleName?: string | null;
  cancelledAt?: string | null;
  cancellationReason?: string | null;
  lateCancellationAction?: string | null;
  penaltyCutoffAt?: string | null;
  penaltyAmount?: number | null;
  paymentHistory?: PaymentHistoryEvent[];
  examOutcome?: string | null;
  notes?: string | null;
  group?: { id?: string; filled: number; capacity: number; kind: string } | null;
  evaluations?: Array<{ itemId: string; label: string; scaleMax: number; score: number | null; notApplicable?: boolean }>;
};

export type GuideFilter = "all" | "future" | "unpaid" | "done" | "cancelled";
type EvalItem = { id: string; label: string; scaleMax: number };

const DAY_SHORT = ["dom", "lun", "mar", "mer", "gio", "ven", "sab"];
const DAY_LONG = ["domenica", "lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato"];
const MONTHS = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
const pad = (n: number) => String(n).padStart(2, "0");
const hm = (d: Date) => `${d.getHours()}:${pad(d.getMinutes())}`;
const hhmm = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const st = (l: Lesson) => (l.status ?? "").toLowerCase();
const isExam = (l: Lesson) => isAnyExam(l.type);
const isCancelled = (l: Lesson) => st(l) === "cancelled";
const isDone = (l: Lesson) => st(l) === "completed" || st(l) === "checked_in";
const endOf = (l: Lesson) => (l.endsAt ? new Date(l.endsAt) : new Date(new Date(l.startsAt).getTime() + 60 * 60_000));
const lessonTypes = (l: Lesson) => {
  const list = (l.types ?? []).filter((x) => TYPE_VALUES.has(x));
  return list.length ? list : TYPE_VALUES.has(l.type) ? [l.type] : [];
};
const yearTail = (d: Date) => (d.getFullYear() !== new Date().getFullYear() ? ` ${d.getFullYear()}` : "");

/** «Presenza da segnare» su una guida finita senza esito (regola delle parole di Reglo). */
const needsPresence = (l: Lesson, now: number) =>
  !isExam(l) && !l.group && (st(l) === "pending_review" || (["scheduled", "confirmed"].includes(st(l)) && endOf(l).getTime() <= now));

function lessonState(l: Lesson, manual: boolean, now: number): { label: string; todo: boolean } {
  const s = st(l);
  if (s === "cancelled") return { label: "Annullata", todo: false };
  if (s === "proposal") return { label: "Proposta", todo: false };
  if (isExam(l)) {
    const o = asExamOutcome(l.examOutcome);
    if (o) return { label: examOutcomeLabel(o) ?? "", todo: false };
    return new Date(l.startsAt).getTime() <= now ? { label: "Esito da segnare", todo: true } : { label: "Prenotata", todo: false };
  }
  if (isLessonUnpaid(l, manual)) return { label: "Da pagare", todo: true };
  if (s === "no_show") return { label: "Assente", todo: false };
  if (needsPresence(l, now)) return { label: "Presenza da segnare", todo: true };
  if (isDone(l)) return { label: "Presente", todo: false };
  return { label: "Prenotata", todo: false };
}

const FILTERS: Array<{ k: GuideFilter; label: string; test: (l: Lesson, manual: boolean, now: number) => boolean }> = [
  { k: "all", label: "Tutte", test: (l) => countsInTotal(l.status) },
  { k: "future", label: "Future", test: (l, _m, now) => !isCancelled(l) && st(l) !== "no_show" && new Date(l.startsAt).getTime() > now },
  { k: "unpaid", label: "Da pagare", test: (l, m) => isLessonUnpaid(l, m) },
  { k: "done", label: "Fatte", test: (l) => isDone(l) },
  { k: "cancelled", label: "Annullate", test: (l) => !countsInTotal(l.status) },
];

/* ── voci del pagellino: una GET per sessione, condivisa fra le schede ───── */

let sheetCache: Promise<{ enabled: boolean; items: EvalItem[] } | null> | null = null;
let sheetValue: { enabled: boolean; items: EvalItem[] } | null | undefined;
function loadEvalSheet() {
  sheetCache ??= fetch("/api/autoscuole/evaluation-sheet", { cache: "no-store" })
    .then((r) => r.json().catch(() => null))
    .then((r: { success?: boolean; data?: { enabled: boolean; items: Array<EvalItem & { archived?: boolean }> } } | null) =>
      r?.success && r.data ? { enabled: r.data.enabled, items: r.data.items.filter((i) => !i.archived) } : null,
    )
    .catch(() => null)
    .then((v) => (sheetValue = v));
  return sheetCache;
}
/** Parte all'apertura della scheda: quando si apre «Guide» il pagellino c'è già. */
export const warmEvalSheet = () => loadEvalSheet();
export const evalSheetLoaded = () => sheetValue !== undefined;
function useEvalSheet(enabled: boolean) {
  const [v, setV] = React.useState<{ enabled: boolean; items: EvalItem[] } | null>(() => sheetValue ?? null);
  React.useEffect(() => {
    if (!enabled) return;
    let live = true;
    void loadEvalSheet().then((x) => live && setV(x));
    return () => {
      live = false;
    };
  }, [enabled]);
  return v;
}

/* ── «Tutte le guide» ────────────────────────────────────────────────────── */

type Road = ReturnType<typeof useStudentRoad>;

/** Pagellino e «Dove sbaglia»: si calcolano dalle guide e da Road, già in memoria. */
export function useGuideExtras(lessons: Lesson[] | null, road: Road) {
  const sheet = useEvalSheet(true);
  const levels = React.useMemo(() => (sheet?.enabled && lessons ? studentEvaluationLevels(lessons, sheet.items) : null), [sheet, lessons]);
  const hotspots = React.useMemo(() => road.data?.hotspots ?? [], [road.data]);
  const spots = React.useMemo(() => {
    const m = new Map<string, { kind: string; label: string; errors: number }>();
    for (const h of hotspots) {
      const cur = m.get(h.label) ?? { kind: h.kind, label: h.label, errors: 0 };
      cur.errors += h.errors;
      m.set(h.label, cur);
    }
    return [...m.values()].sort((a, b) => b.errors - a.errors).slice(0, 5);
  }, [hotspots]);
  return { sheet: sheet?.enabled ? sheet.items : null, levels: levels?.items.some((i) => !i.archived) ? levels : null, hotspots, spots };
}
export type GuideExtras = ReturnType<typeof useGuideExtras>;

/** Righe della scheda: le ultime guide passate (quelle da pagare hanno già la loro sezione). */
export function pastLessons(lessons: Lesson[], manual: boolean) {
  const now = Date.now();
  const past = lessons
    .filter((l) => !isCancelled(l) && new Date(l.startsAt).getTime() <= now)
    .sort((a, b) => b.startsAt.localeCompare(a.startsAt));
  const paid = past.filter((l) => !isLessonUnpaid(l, manual));
  return paid.length ? paid : past;
}

export function GuidesView({ lessons, manual, road, start, onOpen, ...layer }: { lessons: Lesson[]; manual: boolean; road: Road; start: GuideFilter; onOpen: (id: string) => void; onBack: () => void } & LayerState) {
  const [filter, setFilter] = React.useState<GuideFilter>(start);
  const now = Date.now();
  const sorted = React.useMemo(() => [...lessons].sort((a, b) => new Date(b.startsAt).getTime() - new Date(a.startsAt).getTime()), [lessons]);
  const attempts = React.useMemo(() => lessonAttempts(lessons), [lessons]);
  const counts = React.useMemo(() => {
    const c: Record<GuideFilter, number> = { all: 0, future: 0, unpaid: 0, done: 0, cancelled: 0 };
    for (const l of sorted) for (const f of FILTERS) if (f.test(l, manual, now)) c[f.k] += 1;
    return c;
  }, [sorted, manual, now]);
  const shown = React.useMemo(() => sorted.filter((l) => FILTERS.find((f) => f.k === filter)!.test(l, manual, now)), [sorted, filter, manual, now]);
  const months = React.useMemo(() => {
    const out: Array<{ key: string; label: string; rows: Lesson[] }> = [];
    for (const l of shown) {
      const d = new Date(l.startsAt);
      const key = `${d.getFullYear()}-${d.getMonth()}`;
      const last = out[out.length - 1];
      if (last?.key === key) last.rows.push(l);
      else out.push({ key, label: `${cap(MONTHS[d.getMonth()])}${yearTail(d)}`, rows: [l] });
    }
    return out;
  }, [shown]);
  const pills = FILTERS.filter((f) => f.k === "all" || f.k === filter || counts[f.k] > 0);
  return (
    <Layer {...layer}>
      <h2 className={kit.ptitle}>Tutte le guide</h2>
      {pills.length > 1 && (
        <div className={cn(t.seg, "mt-4")}>
          <SegmentedControl value={filter} onChange={setFilter} options={pills.map((f) => ({ value: f.k, label: f.label, count: counts[f.k] }))} />
        </div>
      )}
      {months.length === 0 && <p className={t.empty}>{sorted.length ? "Nessuna guida qui." : "Nessuna guida ancora."}</p>}
      <div key={filter} className={t.fade}>
        {months.map((m) => (
          <section key={m.key}>
            <p className={t.month}>{m.label}</p>
            <DataList>
            {m.rows.map((l) => (
              <LessonLine key={l.id} l={l} road={road.byLesson.get(l.id) ?? null} manual={manual} now={now} attempt={attempts.get(l.id)} onOpen={() => onOpen(l.id)} />
            ))}
            </DataList>
          </section>
        ))}
      </div>
    </Layer>
  );
}

/** Sotto le guide della scheda: due righe che aprono la loro sotto-vista. */
export function GuideExtraLines({ extras, onLevels, onRoad, late, onLate }: { extras: GuideExtras; onLevels: () => void; onRoad: () => void; late: Lesson[]; onLate: () => void }) {
  const { levels, spots } = extras;
  if (!levels && !spots.length && !late.length) return null;
  const open = late.filter((l) => !l.lateCancellationAction).length;
  return (
    <div className={t.lines}>
      {levels && (
        <Line
          title="Pagellino"
          sub={levels.average != null ? `Media ${levels.average.toFixed(1).replace(".", ",")}${levels.scaleMax ? ` su ${levels.scaleMax}` : ""}` : `${levels.items.filter((i) => !i.archived).length} voci valutate`}
          onClick={onLevels}
        />
      )}
      {spots.length > 0 && <Line title="Dove sbaglia" sub={spots.slice(0, 3).map((k) => k.label).join(", ")} onClick={onRoad} />}
      {late.length > 0 && <Line title="Cancellazioni tardive" sub={!open ? `${late.length} in tutto` : open === late.length ? `${open} da decidere` : `${late.length} in tutto, ${open} da decidere`} onClick={onLate} />}
    </div>
  );
}

/** Annullate oltre il preavviso e assenze: la stessa regola della coda «da decidere». */
export const lateLessons = (lessons: Lesson[]) =>
  lessons
    .filter((l) => st(l) === "no_show" || (isCancelled(l) && l.cancellationKind === "manual_cancel" && !!l.cancelledAt && !!l.penaltyCutoffAt && l.cancelledAt > l.penaltyCutoffAt))
    .sort((a, b) => b.startsAt.localeCompare(a.startsAt));

/** Lo storico delle tardive di un allievo: guida, preavviso, com'è finita. */
export function LateView({ rows, onOpen, ...layer }: { rows: Lesson[]; onOpen: (l: Lesson, pending: boolean) => void; onBack: () => void } & LayerState) {
  return (
    <Layer {...layer}>
      <h2 className={kit.ptitle}>Cancellazioni tardive</h2>
      <div className="mt-8">
      <DataList>
        {rows.map((l) => {
          const hours = l.cancelledAt ? Math.floor((new Date(l.startsAt).getTime() - new Date(l.cancelledAt).getTime()) / 3_600_000) : 0;
          const pending = !l.lateCancellationAction;
          return (
            <DataRow
              key={l.id}
              title={`Guida ${when(l.startsAt).toLowerCase()}`}
              sub={st(l) === "no_show" ? "Nessun preavviso, assente" : hours > 0 ? `Annullata ${hours} h prima` : "Annullata all'ultimo"}
              value={pending ? <span className="text-ink">Da decidere</span> : l.creditApplied ? (l.lateCancellationAction === "charged" ? "Credito trattenuto" : "Credito restituito") : l.lateCancellationAction === "charged" ? "Segnata da pagare" : "Non fatta pagare"}
              chevron
              onClick={() => onOpen(l, pending)}
            />
          );
        })}
      </DataList>
      </div>
    </Layer>
  );
}

/** La decisione, la stessa della campanella, come livello della scheda. */
export function LateOneView({ id, onDecided, ...layer }: { id: string; onDecided: () => Promise<unknown> | void; onBack: () => void } & LayerState) {
  const { data, reload } = useLateData(useAtomValue(companyAtom)?.id ?? null);
  const v = useLate({
    data,
    id,
    nameOrder: "nome_cognome",
    inProfile: true,
    onDecided: async () => {
      await Promise.all([reload(), onDecided()]);
      layer.onBack();
    },
  });
  return (
    <Layer {...layer} footer={v?.footer}>
      {v?.key === `late:${id}` ? v.body : null}
    </Layer>
  );
}

/** «Dove sbaglia»: gli errori per tipo, poi strada per strada. */
export function SpotsView({ extras, ...layer }: { extras: GuideExtras; onBack: () => void } & LayerState) {
  const list = [...extras.hotspots].sort((a, b) => b.errors - a.errors);
  return (
    <Layer {...layer}>
      <h2 className={kit.ptitle}>Dove sbaglia</h2>
      <div className={cn(t.qzGrid, dl.grid3, "mt-6")}>
        {extras.spots.map((k) => (
          <div key={k.label} className={t.qzCard}>
            <div className={t.qzPhoto}>
              {/* eslint-disable-next-line @next/next/no-img-element -- simboli statici di Road, stessi file dell'app */}
              <img src={roadMarkerSymbol(k.kind)} alt="" className={t.qzIcon} draggable={false} />
            </div>
            <div className={t.qzName}>{k.label}</div>
            <div className={t.qzPct}>{k.errors === 1 ? "1 volta" : `${k.errors} volte`}</div>
          </div>
        ))}
      </div>
      <h3 className={t.qzTitle}>Le strade</h3>
      <DataList>
        {list.map((h) => (
          <DataRow
            key={h.key}
            title={h.label}
            sub={h.street}
            wrap="phone"
            value={`${h.errors} ${h.errors === 1 ? "volta" : "volte"} in ${h.sessions} ${h.sessions === 1 ? "guida" : "guide"}`}
          />
        ))}
      </DataList>
    </Layer>
  );
}

/** La guida (o l'esame) aperta. Tipo, nota, pagellino e pagamento sono un livello sopra. */
export function LessonView({ onBack, open, covered, initial, ...rest }: Parameters<typeof useLessonPanel>[0] & { onBack: () => void } & LayerState) {
  const v = useLessonPanel(rest);
  const sub = v?.sub ?? null;
  return (
    <>
      <Layer open={open} covered={covered || sub !== null} initial={initial} onBack={onBack} right={v?.right} footer={v?.footer}>
        {v?.body ?? <p className={t.empty}>Questa guida non c&apos;è più.</p>}
      </Layer>
      <Layer open={open && sub !== null} covered={covered} onBack={() => v?.closeSub?.()} footer={sub?.footer}>
        {sub?.body}
      </Layer>
      {v?.sheet}
    </>
  );
}

type RoadItem = NonNullable<ReturnType<ReturnType<typeof useStudentRoad>["byLesson"]["get"]>>;

/** REG-1005: «2° tentativo» sugli esami con un esito, contati per tipo. */
export const lessonAttempts = (lessons: Lesson[]) =>
  examAttemptNumbers(lessons.map((l) => ({ id: l.id, type: l.type ?? "", startsAt: l.startsAt, examOutcome: l.examOutcome ?? null })));

export function LessonLine({ l, road, manual, now, stateless, attempt, onOpen }: { l: Lesson; road: RoadItem | null; manual: boolean; now: number; /** La sezione dice già lo stato. */ stateless?: boolean; /** Esami: numero del tentativo (dal secondo in poi). */ attempt?: number; onOpen: () => void }) {
  const d = new Date(l.startsAt);
  const state = lessonState(l, manual, now);
  const kind = isExam(l) ? examLabel(examKindOf(l.type) ?? "driving", "cell") : l.group ? (l.group.kind === "moto" ? "Gruppo moto" : "Guida di gruppo") : null;
  return (
    <LessonItem
      at={l.startsAt}
      route={road}
      sub={[
        kind,
        attempt && attempt > 1 ? `${attempt}° tentativo` : null,
        l.durationKnown === false || isExam(l) ? hhmm(d) : `${hhmm(d)} – ${hhmm(endOf(l))}`,
        l.instructorName,
        l.vehicleName,
        !isExam(l) && lessonTypes(l).length ? typeLabel(lessonTypes(l)) : null,
      ]
        .filter(Boolean)
        .join(" · ")}
      state={stateless ? undefined : state.label}
      todo={state.todo}
      off={isCancelled(l) || st(l) === "no_show"}
      onClick={onOpen}
    />
  );
}

/* ── pagellino ───────────────────────────────────────────────────────────── */

type Panel = { key: string; body: React.ReactNode; footer?: React.ReactNode; right?: React.ReactNode; sheet?: React.ReactNode; sub?: { body: React.ReactNode; footer?: React.ReactNode } | null; closeSub?: () => void };

type Level = { itemId: string; label: string; scaleMax: number; score: number; lastAt: string | null; archived: boolean };
const dayMon = (iso: string) => `${new Date(iso).getDate()} ${MONTHS[new Date(iso).getMonth()].slice(0, 3)}`;
/** Il voto in parole, come nell'app (`scoreWord` del mobile). */
const scoreWord = (i: { score: number; scaleMax: number }) => {
  const r = i.scaleMax > 0 ? i.score / i.scaleMax : 0;
  return r >= 0.75 ? "Bene" : r >= 0.5 ? "Da rifinire" : "Da rivedere";
};

function LevelLine({ item: i }: { item: Level }) {
  return (
    <>
      <div className={t.qzName} title={i.label}>
        {i.label}
      </div>
      <div className={t.qzPct}>
        {scoreWord(i)} · {i.score} su {i.scaleMax}
      </div>
      <span className={t.qzThin} aria-hidden>
        <i style={{ transform: `scaleX(${i.scaleMax ? i.score / i.scaleMax : 0})` }} />
      </span>
    </>
  );
}

/** Il pagellino: media, quante voci vanno bene, poi l'ultimo voto di ogni voce. */
export function LevelsView({ extras, ...layer }: { extras: GuideExtras; onBack: () => void } & LayerState) {
  const levels = extras.levels;
  const items = (levels?.items ?? []).filter((i) => !i.archived) as Level[];
  const good = items.filter((i) => scoreWord(i) === "Bene").length;
  const share = items.length ? items.reduce((n, i) => n + (i.scaleMax ? i.score / i.scaleMax : 0), 0) / items.length : 0;
  const last = items.map((i) => i.lastAt).filter(Boolean).sort().at(-1) ?? null;
  const rated = new Set((levels?.items ?? []).map((i) => i.itemId));
  const never = (extras.sheet ?? []).filter((i) => !rated.has(i.id));
  return (
    <Layer {...layer}>
      <h2 className={kit.ptitle}>Pagellino</h2>
      <div className={cn(t.qzTop, "mt-6")}>
        <div className={t.qzHero}>
          <div className={t.qzHeroTop}>
            <b className={t.qzBig}>{levels?.average != null ? levels.average.toFixed(1).replace(".", ",") : `${Math.round(share * 100)}%`}</b>
            <span>{levels?.scaleMax ? `Media su ${levels.scaleMax}` : "Media"}</span>
          </div>
          <span className={t.qzBar} aria-hidden>
            <i style={{ transform: `scaleX(${share})` }} />
          </span>
        </div>
        <div className={t.qzRows}>
          <div className={t.qzRow}>
            <span>Vanno bene</span>
            <b>
              {good} di {items.length}
            </b>
          </div>
          <div className={t.qzRow}>
            <span>Ultimo voto</span>
            <b>{last ? dayMon(last) : "—"}</b>
          </div>
        </div>
      </div>
      <h3 className={t.qzTitle}>Voce per voce</h3>
      {items.map((i) => (
        <div key={i.itemId} className={t.level}>
          <LevelLine item={i} />
          {i.lastAt ? <small>Il {dayMon(i.lastAt)}</small> : null}
        </div>
      ))}
      {never.map((i) => (
        <div key={i.id} className={t.score}>
          <span>{i.label}</span>
          <span>Mai valutata</span>
        </div>
      ))}
    </Layer>
  );
}

/* ── la guida aperta ─────────────────────────────────────────────────────── */

type Draft = { types?: string[]; notes?: string; evaluations?: Record<string, number | null> };
type Sub = null | "tipo" | "nota" | "pagellino" | "pagamento";

function useLessonPanel({
  lesson: l,
  studentId,
  firstName,
  manual,
  mode,
  phase,
  availableCredits,
  creditUnitMinutes,
  evalSheet,
  roadItem,
  roadAll,
  patchLesson,
  reload,
  onChanged,
  onClose,
}: {
  lesson: Lesson | null;
  studentId: string;
  firstName: string;
  manual: boolean;
  mode: PayMode | null;
  phase: string;
  availableCredits: number;
  creditUnitMinutes: boolean;
  evalSheet: EvalItem[] | null;
  roadItem: Parameters<typeof LessonRoadSection>[0]["item"] | null;
  roadAll: Parameters<typeof LessonRoadSection>[0]["all"];
  patchLesson: (id: string, patch: Partial<Lesson>) => void;
  reload: () => Promise<unknown>;
  onChanged: (patch?: { studentPhase?: string; licenseNumber?: string | null }) => void;
  onClose: () => void;
}): Panel | null {
  const router = useRouter();
  const pathname = usePathname();
  const toast = useFeedbackToast();
  const id = l?.id ?? null;
  const { extras, reloadExtras } = useExtras(l ? { id: l.id, startsAt: l.startsAt, student: { id: studentId } } : null);
  const [sub, setSub] = React.useState<Sub>(null);
  const [draft, setDraft] = React.useState<Draft>({});
  const [busy, setBusy] = React.useState<null | "save" | "pay" | "presence" | "credit">(null);
  const [menu, setMenu] = React.useState(false);
  const [cancelOpen, setCancelOpen] = React.useState(false);
  const [outcome, setOutcome] = React.useState<ExamOutcome | null | undefined>(undefined);
  const [license, setLicense] = React.useState<string | undefined>(undefined);
  const dots = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => {
    setSub(null);
    setDraft({});
    setMenu(false);
    setOutcome(undefined);
    setLicense(undefined);
  }, [id]);

  if (!l) return null;
  const now = Date.now();
  const start = new Date(l.startsAt);
  const end = endOf(l);
  const status = st(l);
  const cancelled = isCancelled(l);
  const exam = isExam(l);
  const past = start.getTime() <= now;
  const failMsg = (r: { success: boolean; message?: string }) => {
    const e = fail(r);
    if (e) toast.error({ description: e });
    return Boolean(e);
  };
  const quiet = () => void reload();

  /* menu «···»: Apri in agenda, Annulla la guida */
  const canCancel = !cancelled && l.cancellationKind !== "record_cleanup" && !status.startsWith("consortium_");
  const right = (
    <>
      <IconBtn ref={dots} label="Altro" onClick={() => setMenu((v) => !v)}>
        <IcoDots />
      </IconBtn>
      <Menu open={menu} onClose={() => setMenu(false)} anchor={dots}>
        <MenuItem
          onClick={() => {
            setMenu(false);
            router.push(`${pathname}?tab=agenda&date=${start.getFullYear()}-${pad(start.getMonth() + 1)}-${pad(start.getDate())}`);
          }}
        >
          Apri in agenda
        </MenuItem>
        {canCancel && !exam && (
          <MenuItem
            onClick={() => {
              setMenu(false);
              setCancelOpen(true);
            }}
          >
            {past ? "Rimuovi dallo storico" : "Annulla la guida"}
          </MenuItem>
        )}
      </Menu>
    </>
  );
  const cancelSheet = (
    <CancelSheet
      open={cancelOpen}
      onClose={() => setCancelOpen(false)}
      a={{ ...l, student: { id: studentId, firstName, lastName: "" } } as unknown as Appointment}
      name={firstName}
      past={past}
      onDone={async () => {
        setCancelOpen(false);
        onClose();
        await reload();
        onChanged();
      }}
    />
  );
  const examKind = examKindOf(l.type) ?? "driving";
  const title = `${exam ? examLabel(examKind) : "Guida"}, ${DAY_LONG[start.getDay()]} ${start.getDate()}`;
  const dateLine = `${start.getDate()} ${MONTHS[start.getMonth()]}${yearTail(start)}, ${exam || l.durationKnown === false ? hm(start) : `${hm(start)} – ${hm(end)}`}`;
  const withLine = [l.instructorName, l.vehicleName].filter(Boolean).join(" · ");

  /* ── esame: esito ── */
  if (exam) {
    const recordable = canRecordExamOutcome({ type: l.type, status: l.status, studentId, startsAt: l.startsAt });
    const saved: ExamOutcome | null = asExamOutcome(l.examOutcome);
    const theory = examKind === "theory";
    const cur = outcome !== undefined ? outcome : saved;
    const curLicense = license ?? "";
    const dirty = (outcome !== undefined && outcome !== saved) || (!theory && cur === "idoneo" && license !== undefined && license.trim() !== "");
    const saveOutcome = async () => {
      if (!cur) return;
      setBusy("save");
      const r = await setExamOutcome({ appointmentId: l.id, outcome: cur, ...(!theory && cur === "idoneo" && curLicense.trim() ? { licenseNumber: curLicense.trim() } : {}) } as Parameters<typeof setExamOutcome>[0]);
      setBusy(null);
      if (failMsg(r)) return;
      patchLesson(l.id, { examOutcome: cur });
      const msg = (r as { message?: string }).message;
      toast.success({ description: msg || "Esito salvato." });
      const phaseAfter = (r as { data?: { effects?: { phase?: string | null } } }).data?.effects?.phase ?? null;
      onChanged(
        phaseAfter === "PATENTATO"
          ? { studentPhase: "PATENTATO", ...(curLicense.trim() ? { licenseNumber: curLicense.trim() } : {}) }
          : phaseAfter === "PRATICA"
            ? { studentPhase: "PRATICA" }
            : undefined,
      );
      setOutcome(undefined);
      setLicense(undefined);
      quiet();
    };
    return {
      key: `e:${l.id}`,
      right,
      sheet: cancelSheet,
      body: (
        <>
          <h2 className={kit.ptitle}>{title}</h2>
          <p className={cn(kit.psub, kit.num)}>{dateLine}</p>
        {withLine && <p className={kit.psub}>{withLine}</p>}
          {cancelled ? (
            <p className={kit.psub}>Esame annullato</p>
          ) : recordable ? (
            <>
              <div className={kit.sec}>
                <p className={kit.lbl}>Esito</p>
                <SegmentedControl
                  fluid
                  value={cur}
                  onChange={(v) => setOutcome(v)}
                  options={[
                    { value: "idoneo", label: "Idoneo" },
                    { value: "respinto", label: "Respinto" },
                    { value: "assente", label: "Assente" },
                  ]}
                />
              </div>
              {theory && cur === "idoneo" && phase === "TEORIA" && saved !== "idoneo" && (
                <div className={cn(kit.sec, t.fade)}>
                  <div className={t.flat}>
                    <h3>{firstName} passa in Pratica</h3>
                    <p>Il foglio rosa parte dal giorno dell&apos;esame e vale 12 mesi.</p>
                  </div>
                </div>
              )}
              {!theory && cur === "idoneo" && (
                <div className={cn(kit.sec, t.fade)}>
                  <p className={kit.lbl}>Numero della patente</p>
                  <FieldInput value={curLicense} placeholder="Facoltativo" onChange={(e) => setLicense(e.target.value)} />
                  <p className={t.hint}>Lo trovi sulla ricevuta della Motorizzazione. Puoi aggiungerlo dopo.</p>
                  {phase !== "PATENTATO" && saved !== "idoneo" && (
                    <div className={t.flat}>
                      <h3>{firstName} passa in Patentati</h3>
                      <p>Le prenotazioni dall&apos;app si chiudono, lo storico resta.</p>
                    </div>
                  )}
                </div>
              )}
            </>
          ) : (
            <p className={kit.psub} style={{ marginTop: 16 }}>
              L&apos;esito si segna dopo l&apos;esame.
            </p>
          )}
        </>
      ),
      footer:
        recordable && !cancelled ? (
          <Btn variant="primary" size="lg" block disabled={!dirty || !cur} loading={busy === "save"} onClick={() => void saveOutcome()}>
            Salva l&apos;esito
          </Btn>
        ) : undefined,
    };
  }

  /* ── guida ── */
  const origTypes = lessonTypes(l);
  const curTypes = draft.types ?? origTypes;
  const curNotes = draft.notes ?? l.notes ?? "";
  const savedScores: Record<string, number | null> = {};
  for (const e of l.evaluations ?? []) savedScores[e.itemId] = e.notApplicable ? null : e.score;
  const scores = { ...savedScores, ...(draft.evaluations ?? {}) };
  const dirty =
    (draft.types !== undefined && !sameList(draft.types, origTypes)) ||
    (draft.notes !== undefined && draft.notes !== (l.notes ?? "")) ||
    Object.keys(draft.evaluations ?? {}).length > 0;

  const canPresence = !cancelled && status !== "proposal" && !status.startsWith("consortium_") && start.getTime() - 10 * 60_000 <= now;
  const presence: Presence | null = status === "checked_in" || status === "completed" ? "present" : status === "no_show" ? "absent" : null;
  const ex = { manualPaymentStatus: (l.manualPaymentStatus as "paid" | "unpaid" | null) ?? null, paymentHistory: l.paymentHistory ?? [], outcomeBy: null, outcomeAt: null, phone: null };
  const pay = paymentState({ ...l, groupLessonId: l.group?.id ?? null }, ex, mode);
  const due = isLessonUnpaid(l, manual);
  const trail = paymentTrailSummary(l.paymentHistory, { manualPaymentStatus: l.manualPaymentStatus, creditApplied: Boolean(l.creditApplied) });
  const minutes = Math.max(0, Math.round((end.getTime() - start.getTime()) / 60_000));
  const canCover = due && !l.group && !l.creditApplied && (creditUnitMinutes ? availableCredits >= minutes : availableCredits >= 1);
  const evalFilled = evalSheet ? evalSheet.filter((i) => scores[i.id] != null).length : 0;

  const setPresence = async (v: Presence) => {
    setBusy("presence");
    const next = v === "present" ? "checked_in" : "no_show";
    const r = l.group
      ? await setGroupLessonSeatOutcome({ appointmentId: l.id, outcome: v === "present" ? "present" : "absent" } as Parameters<typeof setGroupLessonSeatOutcome>[0]).catch(OFFLINE)
      : await updateAutoscuolaAppointmentStatus({ appointmentId: l.id, status: next }).catch(OFFLINE);
    setBusy(null);
    if (failMsg(r)) return;
    patchLesson(l.id, { status: next });
    reloadExtras();
    onChanged();
    quiet();
  };
  const setPaid = async (paid: boolean) => {
    setBusy("pay");
    const r = await setManualPaymentStatus({ appointmentId: l.id, status: paid ? "paid" : "unpaid" });
    setBusy(null);
    if (failMsg(r)) return;
    const ev = (r as { data?: { paymentEvent?: PaymentHistoryEvent | null } }).data?.paymentEvent;
    patchLesson(l.id, { manualPaymentStatus: paid ? "paid" : "unpaid", paymentHistory: ev ? [ev, ...(l.paymentHistory ?? [])] : l.paymentHistory });
    if (sub === "pagamento") setSub(null);
    onChanged();
    quiet();
  };
  const cover = async () => {
    setBusy("credit");
    const r = await coverAppointmentWithLessonCredit({ appointmentId: l.id });
    setBusy(null);
    if (failMsg(r)) return;
    patchLesson(l.id, { creditApplied: true });
    toast.success({ description: "Coperta con un credito." });
    onChanged();
    quiet();
  };
  const save = async () => {
    setBusy("save");
    const evals = draft.evaluations
      ? Object.entries(scores).map(([itemId, score]) => (score == null ? { itemId, notApplicable: true } : { itemId, score }))
      : undefined;
    const typesChanged = draft.types !== undefined && !sameList(draft.types, origTypes);
    const notesChanged = draft.notes !== undefined && draft.notes !== (l.notes ?? "");
    const r = await updateAutoscuolaAppointmentDetails({
      appointmentId: l.id,
      ...(typesChanged ? { lessonTypes: draft.types, lessonType: draft.types![0] } : {}),
      ...(notesChanged ? { notes: draft.notes!.trim() || null } : {}),
      ...(evals ? { evaluations: evals } : {}),
    } as Parameters<typeof updateAutoscuolaAppointmentDetails>[0]);
    setBusy(null);
    if (failMsg(r)) return;
    patchLesson(l.id, {
      ...(typesChanged ? { types: draft.types, type: draft.types![0] } : {}),
      ...(notesChanged ? { notes: draft.notes!.trim() || null } : {}),
      ...(evals && evalSheet
        ? {
            evaluations: evalSheet.map((i) => ({ itemId: i.id, label: i.label, scaleMax: i.scaleMax, score: scores[i.id] ?? null, notApplicable: scores[i.id] == null })),
          }
        : {}),
    });
    setDraft({});
    setSub(null);
    toast.success({ description: "Guida salvata." });
    quiet();
  };
  const footerSave = (
    <Btn variant="primary" size="lg" block disabled={!dirty} loading={busy === "save"} onClick={() => void save()}>
      Salva
    </Btn>
  );

  /* sotto-viste: un livello sopra la guida, stessa bozza */
  let subView: Panel["sub"] = null;
  if (sub) {
    let body: React.ReactNode = null;
    if (sub === "tipo")
      body = (
        <>
          <h2 className={kit.ptitle}>Tipo di guida</h2>
          <p className={kit.psub}>Anche più di uno.</p>
          <div className={kit.sec} style={{ marginTop: 16 }}>
            {LESSON_TYPES.map((x) => {
              const on = curTypes.includes(x.value);
              return (
                <Check
                  key={x.value}
                  checked={on}
                  onChange={() => {
                    const next = on ? curTypes.filter((v) => v !== x.value) : [...curTypes, x.value];
                    if (next.length) setDraft((d) => ({ ...d, types: LESSON_TYPES.map((v) => v.value).filter((v) => next.includes(v)) }));
                  }}
                >
                  {x.label}
                </Check>
              );
            })}
          </div>
        </>
      );
    if (sub === "nota")
      body = (
        <>
          <h2 className={kit.ptitle}>Nota</h2>
          <div className={kit.sec} style={{ marginTop: 16 }}>
            <TextArea autoFocus value={curNotes} placeholder="Facoltativa" onChange={(e) => setDraft((d) => ({ ...d, notes: e.target.value }))} />
          </div>
        </>
      );
    if (sub === "pagellino" && evalSheet)
      body = (
        <>
          <h2 className={kit.ptitle}>Pagellino</h2>
          {evalSheet.map((it) => {
            const v = scores[it.id];
            return (
              <div key={it.id} className={kit.sec} style={{ marginTop: 24 }}>
                <p className={kit.lbl}>{it.label}</p>
                <SegmentedControl
                  fluid
                  value={v == null ? null : String(v)}
                  onChange={(x) => setDraft((d) => ({ ...d, evaluations: { ...(d.evaluations ?? {}), [it.id]: Number(x) } }))}
                  options={Array.from({ length: it.scaleMax }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }))}
                />
              </div>
            );
          })}
        </>
      );
    if (sub === "pagamento")
      body = (
        <>
          <h2 className={kit.ptitle}>Pagamento</h2>
          <p className={kit.psub}>{pay?.label ?? ""}</p>
          {trail && (
            <p className={kit.who}>
              {trail.label} · {trail.actorName ? `${trail.actorName} · ` : ""}
              {trail.day}, {trail.time}
            </p>
          )}
          <div className={kit.sec}>
            <Btn variant="secondary" size="lg" loading={busy === "pay"} onClick={() => void setPaid(false)}>
              Segna da pagare
            </Btn>
          </div>
        </>
      );
    subView = {
      body,
      footer:
        sub === "tipo" || sub === "nota" || sub === "pagellino" ? (
          <Btn variant="primary" size="lg" block onClick={() => setSub(null)}>
            Fatto
          </Btn>
        ) : undefined,
    };
  }

  const roadSub = roadItem
    ? [
        roadItem.distanceMeters ? `${Math.max(1, Math.round(roadItem.distanceMeters / 1000))} km` : null,
        roadItem.markerCount ? `${roadItem.markerCount} ${roadItem.markerCount === 1 ? "segnalazione" : "segnalazioni"}` : null,
      ]
        .filter(Boolean)
        .join(" · ")
    : null;

  return {
    key: `g:${l.id}`,
    right,
    sheet: cancelSheet,
    sub: subView,
    closeSub: () => setSub(null),
    body: (
      <>
        {roadItem && hasRoute(roadItem.thumb) && (
          <RouteCover key={roadItem.id} item={roadItem} className="mb-5 aspect-[5/2]">
            <StudentRoadLink item={roadItem} all={roadAll} className={t.coverCta}>
              Apri su Road
            </StudentRoadLink>
          </RouteCover>
        )}
        <h2 className={kit.ptitle}>{title}</h2>
        <p className={cn(kit.psub, kit.num)}>{dateLine}</p>
        {withLine && <p className={kit.psub}>{withLine}</p>}
        {roadSub && <p className={cn(kit.psub, kit.num)}>{roadSub}</p>}
        {cancelled && <p className={kit.psub}>{l.cancellationReason && !/^[a-z]+(_[a-z]+)+$/.test(l.cancellationReason) ? `Annullata · ${l.cancellationReason}` : "Guida annullata"}</p>}

        {canPresence && (
          <div className={kit.sec}>
            <p className={kit.lbl}>{presence ? "Presenza" : "Presenza da segnare"}</p>
            <PresenceSeg value={presence} onChange={(v) => void setPresence(v)} disabled={busy === "presence"} />
            {presence && extras?.outcomeBy?.name && extras.outcomeAt && (
              <p className={cn(kit.who, t.fade)}>
                {extras.outcomeBy.name} · {stamp(extras.outcomeAt)}
              </p>
            )}
          </div>
        )}

        <div className={t.lines}>
          {/* il percorso è già in copertina; senza tracciato (piazzale) resta solo il collegamento */}
          {roadItem && !hasRoute(roadItem.thumb) && (
            <Line
              title="Guida in Road"
              sub={roadItem.surface === "yard" ? "In piazzale" : "Senza percorso"}
              right={
                <StudentRoadLink item={roadItem} all={roadAll} className={t.lineCta}>
                  Apri su Road
                </StudentRoadLink>
              }
            />
          )}
          {due && (
            <Line
              title="Pagamento"
              sub={status === "no_show" || cancelled ? `Penale da pagare${l.penaltyAmount ? ` · € ${l.penaltyAmount}` : ""}` : "Da pagare · in sede"}
              right={
                pay?.canToggle !== false ? (
                  <Btn variant="secondary" loading={busy === "pay"} onClick={() => void setPaid(true)}>
                    Segna pagata
                  </Btn>
                ) : undefined
              }
            />
          )}
          {canCover && (
            <Line
              title="Crediti"
              sub={creditUnitMinutes ? `${availableCredits} min disponibili` : availableCredits === 1 ? "1 disponibile" : `${availableCredits} disponibili`}
              right={
                <Btn variant="secondary" loading={busy === "credit"} onClick={() => void cover()}>
                  Usa un credito
                </Btn>
              }
            />
          )}
          {evalSheet && evalSheet.length > 0 && !cancelled && (
            <Line title="Pagellino" sub={evalFilled ? `${evalFilled} voci su ${evalSheet.length}` : past ? "Da compilare" : "Da compilare a fine guida"} onClick={() => setSub("pagellino")} />
          )}
          {!due && pay && (
            <Line
              title="Pagamento"
              sub={trail?.current ? `${pay.label} · ${trail.actorName ? `${trail.actorName} · ` : ""}${trail.day}` : pay.label}
              onClick={pay.canToggle ? () => setSub("pagamento") : undefined}
            />
          )}
          {!l.group && <Line title="Tipo" sub={typeLabel(curTypes)} onClick={!cancelled ? () => setSub("tipo") : undefined} />}
          {l.group && <Line title={l.group.kind === "moto" ? "Gruppo moto" : "Guida di gruppo"} sub={`${l.group.filled} su ${l.group.capacity}`} />}
          <Line title="Nota" sub={curNotes.trim() || "Nessuna"} onClick={() => setSub("nota")} />
        </div>
      </>
    ),
    footer: status.startsWith("consortium_") ? undefined : footerSave,
  };
}

export function Line({ title, sub, onClick, right }: { title: string; sub?: React.ReactNode; onClick?: () => void; right?: React.ReactNode }) {
  const inner = (
    <>
      <span>
        <b>{title}</b>
        {sub ? <small>{sub}</small> : null}
      </span>
      {right ?? (onClick && <IcoChev />)}
    </>
  );
  return onClick ? (
    <button type="button" className={t.line} onClick={onClick}>
      {inner}
    </button>
  ) : (
    <div className={cn(t.line, t.lineStatic)}>{inner}</div>
  );
}
