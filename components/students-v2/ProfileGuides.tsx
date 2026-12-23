"use client";

/**
 * Allievi v2, scheda allievo: tab «Guide» (piano plans/ui/003-allievi-v2.md,
 * fase 5). Anteprime `g-lista`, `g-aperta`, `g-esame`, `m-guida`.
 *
 * Le guide vengono dal registro che la scheda ha già (GET del profilo): la tab
 * si disegna subito, senza giri in più. Road («Dove sbaglia») e le voci del
 * pagellino arrivano dopo, in dissolvenza.
 *
 * La guida aperta sta nel pannello unico del kit, con le regole della web app
 * (REG-823/828): una sola cosa protagonista (la card «Da pagare» con la CTA
 * nera), presenza e pagamento scrivono subito, tipo, nota e pagellino con
 * «Salva», spento finché non cambia niente. Ogni scrittura aggiorna il registro
 * in cache (la lista delle guide e la Panoramica cambiano senza ricaricare) e
 * poi lo rilegge in silenzio.
 */

import * as React from "react";
import { createPortal } from "react-dom";
import { useRouter, usePathname } from "next/navigation";
import { CancelSheet, PresenceSeg, type Presence } from "@/components/agenda-v3/DetailPanel";
import { paymentState, useExtras } from "@/components/agenda-v3/detail-data";
import { Btn, Check, FieldInput, IconBtn, IcoChev, IcoDots, Menu, MenuItem, SidePanel, TextArea, TextLink, styles as kit } from "@/components/agenda-v3/kit";
import { Back, LESSON_TYPES, TYPE_VALUES, fail, sameList, stamp, typeLabel, type Appointment } from "@/components/agenda-v3/panel-kit";
import { paymentTrailSummary } from "@/components/pages/Autoscuole/LessonPaymentTrail";
import { LessonRoadSection, StudentRoadLink, useStudentRoad } from "@/components/pages/Autoscuole/road/StudentRoad";
import { RouteTile, hasRoute } from "@/components/pages/Autoscuole/road/RouteTile";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Reveal } from "@/components/ui/skeleton-v2";
import { GuidesSkeleton, rememberGuideShape, type GuideShape } from "./ProfileSkeleton";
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
import { canRecordExamOutcome } from "@/lib/autoscuole/exam-outcome";
import { isLessonUnpaid } from "@/lib/autoscuole/lesson-unpaid";
import type { PaymentHistoryEvent } from "@/lib/autoscuole/payment-history";
import { roadMarkerSymbol } from "@/lib/autoscuole/road/symbols";
import { cn } from "@/lib/utils";
import { useIsDesktop } from "@/lib/ui/use-is-desktop";
import type { PayMode, ProfileLesson } from "./profile-model";
import t from "./tabs.module.css";

/* ── la guida come la dà il registro (`getAutoscuolaStudentDrivingRegister`) ── */

export type Lesson = ProfileLesson & {
  types?: string[];
  durationMinutes?: number;
  vehicleName?: string | null;
  cancelledAt?: string | null;
  cancellationReason?: string | null;
  penaltyCutoffAt?: string | null;
  penaltyAmount?: number | null;
  paymentHistory?: PaymentHistoryEvent[];
  examOutcome?: string | null;
  notes?: string | null;
  group?: { id?: string; filled: number; capacity: number; kind: string } | null;
  evaluations?: Array<{ itemId: string; label: string; scaleMax: number; score: number | null; notApplicable?: boolean }>;
};

type Filter = "all" | "future" | "unpaid" | "done" | "cancelled";
type EvalItem = { id: string; label: string; scaleMax: number };

const DAY_SHORT = ["dom", "lun", "mar", "mer", "gio", "ven", "sab"];
const DAY_LONG = ["domenica", "lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato"];
const MONTHS = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
const pad = (n: number) => String(n).padStart(2, "0");
const hm = (d: Date) => `${d.getHours()}:${pad(d.getMinutes())}`;
const hhmm = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const st = (l: Lesson) => (l.status ?? "").toLowerCase();
const isExam = (l: Lesson) => l.type === "esame";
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
    if (l.examOutcome === "idoneo") return { label: "Promossa", todo: false };
    if (l.examOutcome === "respinto") return { label: "Bocciata", todo: false };
    return new Date(l.startsAt).getTime() <= now ? { label: "Esito da segnare", todo: true } : { label: "Prenotata", todo: false };
  }
  if (isLessonUnpaid(l, manual)) return { label: "Da pagare", todo: true };
  if (s === "no_show") return { label: "Assente", todo: false };
  if (needsPresence(l, now)) return { label: "Presenza da segnare", todo: true };
  if (isDone(l)) return { label: "Presente", todo: false };
  return { label: "Prenotata", todo: false };
}

const FILTERS: Array<{ k: Filter; label: string; test: (l: Lesson, manual: boolean, now: number) => boolean }> = [
  { k: "all", label: "Tutte", test: () => true },
  { k: "future", label: "Future", test: (l, _m, now) => !isCancelled(l) && st(l) !== "no_show" && new Date(l.startsAt).getTime() > now },
  { k: "unpaid", label: "Da pagare", test: (l, m) => isLessonUnpaid(l, m) },
  { k: "done", label: "Fatte", test: (l) => isDone(l) },
  { k: "cancelled", label: "Annullate", test: (l) => isCancelled(l) || st(l) === "no_show" },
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

/* ── la tab ──────────────────────────────────────────────────────────────── */

/** Guide in vista prima di «Mostra tutte». */
const FIRST_ROWS = 12;

export function GuidesTab({
  studentId,
  firstName,
  lessons,
  manual,
  mode,
  phase,
  availableCredits,
  creditUnitMinutes,
  host,
  ready,
  road,
  openId,
  setOpenId,
  patchLesson,
  reload,
  onChanged,
}: {
  studentId: string;
  firstName: string;
  lessons: Lesson[] | null;
  manual: boolean;
  mode: PayMode | null;
  phase: string;
  availableCredits: number;
  creditUnitMinutes: boolean;
  /** Dove montare il pannello: fuori dalla pagina, che con la sua animazione farebbe da contenitore ai fissi. */
  host: HTMLElement | null;
  /** Tutti i dati della tab ci sono. Il pannello della guida funziona anche prima (da «Da pagare»). */
  ready: boolean;
  /** Road dell'allievo, già chiesto dalla scheda. */
  road: ReturnType<typeof useStudentRoad>;
  /** Guida aperta: la decide la scheda, che la apre anche da «Da pagare» in Panoramica. */
  openId: string | null;
  setOpenId: (id: string | null) => void;
  patchLesson: (id: string, patch: Partial<Lesson>) => void;
  reload: () => Promise<unknown>;
  onChanged: (patch?: { studentPhase?: string; licenseNumber?: string | null }) => void;
}) {
  const [filter, setFilter] = React.useState<Filter>("all");
  const [side, setSide] = React.useState<null | "road" | "pagellino">(null);
  const sheet = useEvalSheet(true);
  const now = Date.now();
  // Piano ui/009: sul desktop le guide sono una tabella, sotto `lg` restano le righe del mobile.
  const desktop = useIsDesktop();

  const sorted = React.useMemo(
    () => [...(lessons ?? [])].sort((a, b) => new Date(b.startsAt).getTime() - new Date(a.startsAt).getTime()),
    [lessons],
  );
  const counts = React.useMemo(() => {
    const c: Record<Filter, number> = { all: 0, future: 0, unpaid: 0, done: 0, cancelled: 0 };
    for (const l of sorted) for (const f of FILTERS) if (f.test(l, manual, now)) c[f.k] += 1;
    return c;
  }, [sorted, manual, now]);
  const shown = React.useMemo(() => sorted.filter((l) => FILTERS.find((f) => f.k === filter)!.test(l, manual, now)), [sorted, filter, manual, now]);
  /* le prime 12, poi «Mostra tutte»: Pagellino e «Dove sbaglia» restano a portata sotto la lista */
  const [full, setFull] = React.useState(false);
  const cut = !full && shown.length > FIRST_ROWS + 2;
  const months = React.useMemo(() => {
    const out: Array<{ key: string; label: string; rows: Lesson[] }> = [];
    for (const l of cut ? shown.slice(0, FIRST_ROWS) : shown) {
      const d = new Date(l.startsAt);
      const key = `${d.getFullYear()}-${d.getMonth()}`;
      const last = out[out.length - 1];
      if (last?.key === key) last.rows.push(l);
      else out.push({ key, label: `${cap(MONTHS[d.getMonth()])}${yearTail(d)}`, rows: [l] });
    }
    return out;
  }, [shown, cut]);

  /* in cima: «Dove sbaglia» (Road) e «Pagellino» */
  const hotspots = React.useMemo(() => road.data?.hotspots ?? [], [road.data]);
  const byKind = React.useMemo(() => {
    const m = new Map<string, { kind: string; label: string; errors: number }>();
    for (const h of hotspots) {
      const cur = m.get(h.label) ?? { kind: h.kind, label: h.label, errors: 0 };
      cur.errors += h.errors;
      m.set(h.label, cur);
    }
    return [...m.values()].sort((a, b) => b.errors - a.errors).slice(0, 5);
  }, [hotspots]);
  const levels = React.useMemo(
    () => (sheet?.enabled && lessons ? studentEvaluationLevels(lessons, sheet.items) : null),
    [sheet, lessons],
  );

  const nLevels = levels ? Math.min(5, levels.items.filter((i) => !i.archived).length) : 0;
  const showKind = shown.some((l) => isExam(l) || l.group || lessonTypes(l).length > 0);
  const showRoad = shown.some((l) => hasRoute(road.byLesson.get(l.id)?.thumb));
  const pills = FILTERS.filter((f) => f.k === "all" || counts[f.k] > 0);
  const shape: GuideShape | null = lessons
    ? { months: months.map((m) => ({ label: m.label, n: m.rows.length })), kind: showKind, road: showRoad, pills: pills.map((f) => `${f.label} ${counts[f.k]}`), more: cut, levels: nLevels, spots: byKind.length }
    : null;
  const shapeKey = ready && filter === "all" && !full && sorted.length > 0 ? JSON.stringify(shape) : null;
  React.useEffect(() => {
    if (shapeKey) rememberGuideShape(studentId, JSON.parse(shapeKey) as GuideShape);
  }, [studentId, shapeKey]);

  const open = openId ? sorted.find((l) => l.id === openId) ?? null : null;
  const panelLesson = useLessonPanel({
    lesson: open,
    studentId,
    firstName,
    manual,
    mode,
    phase,
    availableCredits,
    creditUnitMinutes,
    evalSheet: sheet?.enabled ? sheet.items : null,
    roadItem: open ? road.byLesson.get(open.id) ?? null : null,
    roadAll: road.data?.items ?? [],
    roadColor: open ? road.colorByLesson.get(open.id) ?? "#222" : "#222",
    patchLesson,
    reload,
    onChanged,
    onClose: () => setOpenId(null),
  });
  const panelSide = side === "road" ? roadPanel(hotspots) : side === "pagellino" && levels ? levelsPanel(levels.items, sheet?.items ?? []) : null;
  const content = panelLesson ?? panelSide;
  const last = React.useRef(content);
  if (content) last.current = content;
  const panelOpen = Boolean(open || panelSide);
  const close = () => {
    setOpenId(null);
    setSide(null);
  };

  return (
    <>
    <Reveal ready={ready} skeleton={<GuidesSkeleton studentId={studentId} shape={shape} />}>
    <div className={t.pane}>
      {sorted.length === 0 ? (
        <p className={t.empty}>Nessuna guida ancora.</p>
      ) : (
        <>
          {/* titolo a sinistra, filtro a destra: pill per navigare, segmentato per filtrare (Tiziano, 23/12) */}
          <div className={cn(t.blockHead, t.listHead)}>
          <h3 className={t.qzTitle}>Tutte le guide</h3>
          {pills.length > 1 && (
            <div className={t.seg}>
              <SegmentedControl value={filter} onChange={setFilter} options={pills.map((f) => ({ value: f.k, label: f.label, count: counts[f.k] }))} />
            </div>
          )}
          </div>
          {months.length === 0 && <p className={t.empty}>Nessuna guida qui.</p>}
          {desktop ? (
            <LessonsTable key={filter} months={months} showKind={showKind} roads={showRoad ? road.byLesson : null} manual={manual} now={now} openId={openId} onOpen={(id) => (setSide(null), setOpenId(id))} />
          ) : (
          <div key={filter} className={t.fade}>
            {months.map((m) => (
              <section key={m.key}>
                <p className={t.month}>{m.label}</p>
                {m.rows.map((l) => (
                  <LessonLine key={l.id} l={l} road={road.byLesson.get(l.id) ?? null} manual={manual} now={now} on={l.id === openId} onOpen={() => (setSide(null), setOpenId(l.id))} />
                ))}
              </section>
            ))}
          </div>
          )}
          {cut && (
            <Btn variant="secondary" className="mt-6" onClick={() => setFull(true)}>
              Mostra tutte ({shown.length})
            </Btn>
          )}
        </>
      )}

      {levels && levels.items.length > 0 && <LevelsBlock levels={levels} onAll={() => (setOpenId(null), setSide("pagellino"))} />}

      {byKind.length > 0 && (
        <section className={cn(t.block, t.below)}>
          <div className={t.blockHead}>
            <h3 className={t.qzTitle}>Dove sbaglia</h3>
            <Btn variant="secondary" onClick={() => (setOpenId(null), setSide("road"))}>
              Vedi le strade
            </Btn>
          </div>
          <div className={t.qzGrid}>
            {byKind.map((k) => (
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
        </section>
      )}
    </div>
    </Reveal>

      {host &&
        createPortal(
          <>
            <SidePanel open={panelOpen} onClose={close} contentKey={content?.key ?? last.current?.key ?? "none"} right={(content ?? last.current)?.right} footer={(content ?? last.current)?.footer}>
              {(content ?? last.current)?.body}
            </SidePanel>
            {panelLesson?.sheet}
          </>,
          host,
        )}
    </>
  );
}

type RoadByLesson = ReturnType<typeof useStudentRoad>["byLesson"];
type RoadItem = NonNullable<ReturnType<RoadByLesson["get"]>>;

/** Desktop: una tabella per tutte le guide, il mese come riga di sezione; la riga apre il pannello laterale. */
function LessonsTable({
  showKind,
  roads,
  months,
  manual,
  now,
  openId,
  onOpen,
}: {
  /** Colonna «Tipo» solo se almeno una guida del filtro ce l'ha; le guide normali la lasciano bianca (niente «—»). */
  showKind: boolean;
  /** Percorsi Road per guida: la colonna c'è solo se almeno una guida ne ha uno; senza percorso la cella resta vuota. */
  roads: RoadByLesson | null;
  months: Array<{ key: string; label: string; rows: Lesson[] }>;
  manual: boolean;
  now: number;
  openId: string | null;
  onOpen: (id: string) => void;
}) {
  return (
    <table className={cn("mt-4 w-full table-fixed border-collapse text-left", t.fade)} data-testid="lessons-table">
      <colgroup>
        <col style={{ width: 88 }} />
        <col style={{ width: 140 }} />
        <col style={{ width: "18%" }} />
        <col style={{ width: showKind ? "15%" : undefined }} />
        {showKind ? <col /> : null}
        {roads ? <col style={{ width: 96 }} /> : null}
        <col style={{ width: 156 }} />
      </colgroup>
      <thead>
        <tr className="border-b border-[#ebebeb] text-[14px] leading-[18px] text-ink-2">
          <th className="py-3 pr-4 font-normal">Giorno</th>
          <th className="py-3 pr-4 font-normal">Orario</th>
          <th className="py-3 pr-4 font-normal">Istruttore</th>
          <th className="py-3 pr-4 font-normal">Veicolo</th>
          {showKind ? <th className="py-3 pr-4 font-normal">Tipo</th> : null}
          {roads ? <th className="py-3 pr-4 font-normal">Percorso</th> : null}
          <th className="py-3 text-right font-normal">Stato</th>
        </tr>
      </thead>
      {months.map((m) => (
        <tbody key={m.key}>
          <tr>
            <th colSpan={5 + (showKind ? 1 : 0) + (roads ? 1 : 0)} className="pb-2 pt-8 text-[18px] font-semibold leading-6 tracking-[-0.2px] text-ink">
              {m.label}
            </th>
          </tr>
          {m.rows.map((l) => {
            const d = new Date(l.startsAt);
            const state = lessonState(l, manual, now);
            const gone = isCancelled(l);
            const kind = isExam(l)
              ? "Esame"
              : [l.group ? (l.group.kind === "moto" ? "Gruppo moto" : "Guida di gruppo") : null, lessonTypes(l).length ? typeLabel(lessonTypes(l)) : null].filter(Boolean).join(" · ");
            return (
              <tr
                key={l.id}
                tabIndex={0}
                aria-selected={l.id === openId}
                data-on={l.id === openId || undefined}
                onClick={() => onOpen(l.id)}
                onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onOpen(l.id))}
                className={cn(
                  "v2-row border-b border-[#ebebeb] text-[16px] leading-5 text-ink outline-none", roads && "h-[76px]",
                )}
              >
                <td className="py-4 pr-4 tabular-nums">
                  {cap(DAY_SHORT[d.getDay()])} {d.getDate()}
                </td>
                <td className={cn("py-4 pr-4 tabular-nums", gone && "text-ink-2 line-through")}>
                  {l.durationKnown === false || isExam(l) ? hhmm(d) : `${hhmm(d)} – ${hhmm(endOf(l))}`}
                </td>
                <td className="truncate py-4 pr-4 text-ink-2">{l.instructorName || "—"}</td>
                <td className="truncate py-4 pr-4 text-ink-2">{l.vehicleName || "—"}</td>
                {showKind ? <td className="truncate py-4 pr-4 text-ink-2">{kind}</td> : null}
                {roads ? (
                  <td className="py-0 pr-4">
                    {hasRoute(roads.get(l.id)?.thumb) ? <RouteTile track={roads.get(l.id)!.thumb} parts={roads.get(l.id)!.thumbParts} width={56} /> : null}
                  </td>
                ) : null}
                <td className={cn("truncate py-4 text-right", state.todo ? "font-medium text-ink" : "text-ink-2")}>{state.label}</td>
              </tr>
            );
          })}
        </tbody>
      ))}
    </table>
  );
}

function LessonLine({ l, road, manual, now, on, onOpen }: { l: Lesson; road: RoadItem | null; manual: boolean; now: number; on: boolean; onOpen: () => void }) {
  const d = new Date(l.startsAt);
  const e = endOf(l);
  const state = lessonState(l, manual, now);
  const when = isExam(l) ? `Esame · ${hm(d)}` : l.durationKnown === false ? hhmm(d) : `${hhmm(d)} – ${hhmm(e)}`;
  const sub = [l.group ? (l.group.kind === "moto" ? "Gruppo moto" : "Guida di gruppo") : null, l.instructorName, l.vehicleName, isExam(l) ? null : lessonTypes(l).length ? typeLabel(lessonTypes(l)) : null]
    .filter(Boolean)
    .join(" · ");
  return (
    <button type="button" className={cn(t.lesson, on && t.lessonOn)} onClick={onOpen}>
      {/* come le righe dell'app: il percorso al posto della data, che passa nel testo */}
      {road && hasRoute(road.thumb) ? (
        <RouteTile track={road.thumb} parts={road.thumbParts} width={56} className="h-auto w-full" />
      ) : (
        <span className={t.day}>
          <b>{d.getDate()}</b>
          <span>{DAY_SHORT[d.getDay()]}</span>
        </span>
      )}
      <span style={{ minWidth: 0 }}>
        <span className={cn(t.when, isCancelled(l) && t.struck)}>{road && hasRoute(road.thumb) ? `${cap(DAY_SHORT[d.getDay()])} ${d.getDate()} · ${when}` : when}</span>
        {sub && <span className={t.sub} style={{ display: "block" }}>{sub}</span>}
      </span>
      <span className={cn(t.state, state.todo && t.todo)}>{state.label}</span>
    </button>
  );
}

/* ── pannelli in cima: «Dove sbaglia», «Pagellino» ───────────────────────── */

type Panel = { key: string; body: React.ReactNode; footer?: React.ReactNode; right?: React.ReactNode; sheet?: React.ReactNode };

function roadPanel(hotspots: NonNullable<ReturnType<typeof useStudentRoad>["data"]>["hotspots"]): Panel {
  const list = [...(hotspots ?? [])].sort((a, b) => b.errors - a.errors);
  return {
    key: "road",
    body: (
      <>
        <h2 className={kit.ptitle}>Dove sbaglia</h2>
        <p className={kit.psub}>Dalle guide registrate con Road</p>
        <div className={t.lines}>
          {list.map((h) => (
            <div key={h.key} className={cn(t.line, t.lineStatic)}>
              <span>
                <b>{h.label}</b>
                <small>{[h.street, `${h.errors} ${h.errors === 1 ? "volta" : "volte"} in ${h.sessions} ${h.sessions === 1 ? "guida" : "guide"}`].filter(Boolean).join(" · ")}</small>
              </span>
            </div>
          ))}
        </div>
      </>
    ),
  };
}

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

/** Il pagellino come contenuto (stessa testa della tab Quiz): media, quante voci vanno bene, le più deboli. */
function LevelsBlock({ levels, onAll }: { levels: { items: Level[]; average: number | null; scaleMax: number | null; notEvaluated: number }; onAll: () => void }) {
  const items = levels.items.filter((i) => !i.archived);
  if (!items.length) return null;
  const good = items.filter((i) => scoreWord(i) === "Bene").length;
  const share = items.reduce((n, i) => n + (i.scaleMax ? i.score / i.scaleMax : 0), 0) / items.length;
  const weak = [...items].sort((a, b) => a.score / a.scaleMax - b.score / b.scaleMax).slice(0, 5);
  const last = items.map((i) => i.lastAt).filter(Boolean).sort().at(-1) ?? null;
  const more = items.length > weak.length || levels.notEvaluated > 0;
  return (
    <section className={cn(t.block, t.below)}>
      <div className={t.qzTop}>
        <div className={t.qzHero}>
          <div className={t.qzHeroTop}>
            <b className={t.qzBig}>{levels.average != null ? levels.average.toFixed(1).replace(".", ",") : `${Math.round(share * 100)}%`}</b>
            <span>{levels.scaleMax ? `Pagellino, media su ${levels.scaleMax}` : "Pagellino"}</span>
          </div>
          <span className={t.qzBar} aria-hidden>
            <i style={{ transform: `scaleX(${share})` }} />
          </span>
        </div>
        <div className={t.qzRows}>
          <div className={t.qzRow}>
            <span>Voci che vanno bene</span>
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
      <div className={t.blockHead}>
        <h3 className={t.qzTitle}>Voce per voce</h3>
        {more && (
          <Btn variant="secondary" onClick={onAll}>
            Tutte le voci
          </Btn>
        )}
      </div>
      <div className={t.qzGrid}>
        {weak.map((i) => (
          <div key={i.itemId} className={t.qzCard}>
            <LevelLine item={i} />
          </div>
        ))}
      </div>
    </section>
  );
}

function levelsPanel(items: Level[], sheetItems: EvalItem[]): Panel {
  const rated = new Set(items.map((i) => i.itemId));
  const never = sheetItems.filter((i) => !rated.has(i.id));
  return {
    key: "pagellino",
    body: (
      <>
        <h2 className={kit.ptitle}>Pagellino</h2>
        <p className={kit.psub}>L&apos;ultimo voto di ogni voce</p>
        <div className={t.lines}>
          {items
            .filter((i) => !i.archived)
            .map((i) => (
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
        </div>
      </>
    ),
  };
}

/* ── la guida aperta ─────────────────────────────────────────────────────── */

type Draft = { types?: string[]; notes?: string; evaluations?: Record<string, number | null> };
type Sub = null | "tipo" | "nota" | "pagellino" | "pagamento" | "road";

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
  roadColor,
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
  roadColor: string;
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
  const [outcome, setOutcome] = React.useState<"idoneo" | "respinto" | null | undefined>(undefined);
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
  const title = `${exam ? "Esame" : "Guida"} di ${DAY_LONG[start.getDay()]} ${start.getDate()}`;
  const dateLine = `${start.getDate()} ${MONTHS[start.getMonth()]}${yearTail(start)}, ${exam || l.durationKnown === false ? hm(start) : `${hm(start)} – ${hm(end)}`}`;
  const subtitle = [dateLine, l.instructorName, l.vehicleName].filter(Boolean).join(" · ");

  /* ── esame: esito ── */
  if (exam) {
    const recordable = canRecordExamOutcome({ type: l.type, status: l.status, studentId, startsAt: l.startsAt });
    const saved = (l.examOutcome === "idoneo" || l.examOutcome === "respinto" ? l.examOutcome : null) as "idoneo" | "respinto" | null;
    const cur = outcome !== undefined ? outcome : saved;
    const curLicense = license ?? "";
    const dirty = (outcome !== undefined && outcome !== saved) || (cur === "idoneo" && license !== undefined && license.trim() !== "");
    const saveOutcome = async () => {
      if (!cur) return;
      setBusy("save");
      const r = await setExamOutcome({ appointmentId: l.id, outcome: cur, ...(cur === "idoneo" && curLicense.trim() ? { licenseNumber: curLicense.trim() } : {}) } as Parameters<typeof setExamOutcome>[0]);
      setBusy(null);
      if (failMsg(r)) return;
      patchLesson(l.id, { examOutcome: cur });
      toast.success({ description: cur === "idoneo" ? `${firstName} è promosso.` : "Esito salvato." });
      onChanged(cur === "idoneo" ? { studentPhase: "PATENTATO", ...(curLicense.trim() ? { licenseNumber: curLicense.trim() } : {}) } : undefined);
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
          <p className={cn(kit.psub, kit.num)}>{subtitle}</p>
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
                    { value: "idoneo", label: "Promossa" },
                    { value: "respinto", label: "Bocciata" },
                  ]}
                />
              </div>
              {cur === "idoneo" && (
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
      ? await setGroupLessonSeatOutcome({ appointmentId: l.id, outcome: v === "present" ? "present" : "absent" } as Parameters<typeof setGroupLessonSeatOutcome>[0])
      : await updateAutoscuolaAppointmentStatus({ appointmentId: l.id, status: next });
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

  /* sotto-viste */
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
            <Btn variant="secondary" size="lg" block loading={busy === "pay"} onClick={() => void setPaid(false)}>
              Segna da pagare
            </Btn>
          </div>
        </>
      );
    if (sub === "road" && roadItem)
      body = (
        <>
          <h2 className={kit.ptitle}>Percorso Road</h2>
          <div style={{ marginTop: 16 }}>
            <LessonRoadSection item={roadItem} all={roadAll} color={roadColor} studentId={studentId} />
          </div>
        </>
      );
    return {
      key: `g:${l.id}:${sub}`,
      right,
      sheet: cancelSheet,
      body: (
        <>
          <Back onClick={() => setSub(null)} />
          {body}
        </>
      ),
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
        roadItem.markerCount ? `${roadItem.markerCount} ${roadItem.markerCount === 1 ? "segnalazione" : "segnalazioni"}` : null,
        roadItem.distanceMeters ? `${Math.max(1, Math.round(roadItem.distanceMeters / 1000))} km` : null,
      ]
        .filter(Boolean)
        .join(" · ") || "Apri il percorso"
    : null;

  return {
    key: `g:${l.id}`,
    right,
    sheet: cancelSheet,
    body: (
      <>
        {roadItem && hasRoute(roadItem.thumb) && (
          <div className={t.cover}>
            <RouteTile track={roadItem.thumb} parts={roadItem.thumbParts} width={400} height={240} foot={44} fluid className="rounded-none" />
            <StudentRoadLink item={roadItem} all={roadAll} className={t.coverCta}>
              Apri su Road
            </StudentRoadLink>
          </div>
        )}
        <h2 className={kit.ptitle}>{title}</h2>
        <p className={cn(kit.psub, kit.num)}>{subtitle}</p>
        {cancelled && <p className={kit.psub}>{l.cancellationReason ? `Annullata · ${l.cancellationReason}` : "Guida annullata"}</p>}

        {/* una sola cosa protagonista: il pagamento da incassare */}
        {due && (
          <div className={cn(t.flat, t.fade)}>
            <h3>Da pagare</h3>
            <p>
              {status === "no_show" || cancelled
                ? `Penale per annullamento tardivo${l.penaltyAmount ? ` · € ${l.penaltyAmount}` : ""}`
                : "Pagamento in sede"}
            </p>
            {pay?.canToggle !== false && (
              <div className={t.cta}>
                {/* con modifiche in attesa la primaria è «Salva» in fondo: mai due nere insieme */}
                <Btn variant={dirty ? "secondary" : "primary"} size="lg" block loading={busy === "pay"} onClick={() => void setPaid(true)}>
                  Segna come pagata
                </Btn>
              </div>
            )}
            {canCover && (
              <div className={t.flatLink}>
                <TextLink className="!inline-flex !h-10 !items-center !rounded-[12px] !bg-[#f2f2f2] !px-4 !text-[14px] !font-semibold !no-underline hover:!bg-[#e8e8e8]" onClick={() => void cover()} disabled={busy === "credit"}>
                  Copri con un credito ({availableCredits})
                </TextLink>
              </div>
            )}
          </div>
        )}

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
          {roadItem && <Line title="Percorso Road" sub={roadSub} onClick={() => setSub("road")} />}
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

function Line({ title, sub, onClick }: { title: string; sub?: React.ReactNode; onClick?: () => void }) {
  const inner = (
    <>
      <span>
        <b>{title}</b>
        {sub ? <small>{sub}</small> : null}
      </span>
      {onClick && <IcoChev />}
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
