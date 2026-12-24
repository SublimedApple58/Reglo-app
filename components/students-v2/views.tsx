"use client";

/**
 * Allievi v2 — le viste della lista (anteprime l-pratica, l-oggi, l-tardive,
 * l-ex, l-attesa, l-selezione). Righe in sola lettura: un tocco apre la scheda;
 * i soli bottoni sono le azioni che la vista chiede (Dai il via, Addebita,
 * Assegna quiz, Assegna nome).
 */

import * as React from "react";

import { Btn, Face, IcoChev, IcoPlus, Row, Rows } from "@/components/agenda-v3/kit";
import { CloseGlyph } from "@/components/ui/v2/close-glyph";
import { SkBar, SkBlock, SkCircle, SkTable, SkText, useSkSync } from "@/components/ui/skeleton-v2";
import { pathLabel } from "@/lib/autoscuole/license-paths";
import type { FormerStudentRow } from "@/lib/actions/autoscuole-former-students.actions";
import type { FascicoloTodo, TodoPerson } from "@/lib/autoscuole/fascicolo/todo";
import { formatStoredName, formatStudentName, type StudentNameOrder } from "@/lib/autoscuole/student-name-order";
import { cn } from "@/lib/utils";
import { useIsDesktop } from "@/lib/ui/use-is-desktop";

import {
  contactOf,
  dayMonth,
  hoursOf,
  nameOf,
  rowSub,
  theoryOf,
  todoOf,
  type DecidedLate,
  type LateCancellation,
  type PhaseView,
  type QuizCtx,
  type Student,
} from "./model";
import { prefetchProfile } from "./profile-cache";
import { lastLead, lastQuick, lastTabs, type TabStub } from "./students-cache";
import s from "./students.module.css";

const PAGE = 50;

const CheckMark = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="m5 12 5 5 9-10" />
  </svg>
);

export function Empty({ title, sub }: { title: string; sub?: string }) {
  return (
    <div className={cn(s.empty, s.fadeIn)}>
      <b>{title}</b>
      {sub && <span>{sub}</span>}
    </div>
  );
}

/* ── lista di una fase ──────────────────────────────────────────────────── */


export function PhaseList({
  phase,
  list,
  order,
  instructors,
  canSelect,
  selected,
  onToggle,
  onToggleAll,
  onOpen,
  emptyTitle,
}: {
  phase: PhaseView;
  list: Student[];
  order: StudentNameOrder;
  instructors: Map<string, string>;
  /** La fase permette la selezione (caselle al passaggio, barra delle azioni). */
  canSelect: boolean;
  selected: ReadonlySet<string>;
  onToggle: (id: string) => void;
  onToggleAll: (ids: string[] | null) => void;
  onOpen: (id: string) => void;
  emptyTitle: string;
}) {
  const [shown, setShown] = React.useState(PAGE);
  React.useEffect(() => setShown(PAGE), [phase]);
  const desktop = useIsDesktop();
  if (!list.length) return <Empty title={emptyTitle} />;
  if (desktop)
    return (
      <StudentsTable
        phase={phase}
        list={list}
        order={order}
        instructors={instructors}
        canSelect={canSelect}
        selected={selected}
        onToggle={onToggle}
        onToggleAll={onToggleAll}
        onOpen={onOpen}
        shown={shown}
        onMore={() => setShown((n) => n + PAGE)}
      />
    );
  const visible = list.slice(0, shown);
  const selecting = selected.size > 0;
  return (
    <div className={cn(s.list, s.fadeIn)}>
      {visible.map((st) => (
        <StudentRow
          key={st.id}
          st={st}
          phase={phase}
          order={order}
          instructors={instructors}
          canSelect={canSelect}
          selecting={selecting}
          on={selected.has(st.id)}
          onToggle={onToggle}
          onOpen={onOpen}
        />
      ))}
      {list.length > shown && (
        <div className={s.more}>
          <Btn variant="secondary" onClick={() => setShown((n) => n + PAGE)}>
            Mostra altri {Math.min(PAGE, list.length - shown)}
          </Btn>
        </div>
      )}
    </div>
  );
}

type SortCol = "name" | "path" | "progress" | "instructor" | "todo";

/** Casella di selezione 24 (mobile v2): accesa = lime pieno con la spunta verde scuro (il lime non tocca il nero). */
function SelectBox({ on, mixed, visible, label, onClick }: { on: boolean; mixed?: boolean; visible: boolean; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={mixed ? "mixed" : on}
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className={cn(s.cb, s.cbBtn, (on || mixed) && s.cbOn, visible || on || mixed ? "opacity-100" : "opacity-0 group-hover:opacity-100 focus-visible:opacity-100")}
    >
      {on ? <CheckMark /> : mixed ? <span className={s.cbDash} /> : null}
    </button>
  );
}

/**
 * Piano ui/009: sul desktop gli allievi sono una tabella con colonne ordinabili; sul telefono restano righe.
 * Selezione (review 23/12/2026): la casella compare passando sulla riga; dalla prima scelta le caselle restano
 * visibili, la riga intera seleziona e in fondo sale la barra delle azioni. Niente modalità nascoste nei menu.
 */
function StudentsTable({
  phase,
  list,
  order,
  instructors,
  canSelect,
  selected,
  onToggle,
  onToggleAll,
  onOpen,
  shown,
  onMore,
}: {
  phase: PhaseView;
  list: Student[];
  order: StudentNameOrder;
  instructors: Map<string, string>;
  canSelect: boolean;
  selected: ReadonlySet<string>;
  onToggle: (id: string) => void;
  onToggleAll: (ids: string[] | null) => void;
  onOpen: (id: string) => void;
  shown: number;
  onMore: () => void;
}) {
  const [sort, setSort] = React.useState<{ col: SortCol; dir: 1 | -1 } | null>(null);
  const selecting = canSelect && selected.size > 0;
  const progressOf = (st: Student) =>
    phase === "teoria" ? theoryOf(st).label : phase === "attesa" ? `Iscritto il ${dayMonth(st.createdAt)}` : hoursOf(st).label;
  const progressKey = (st: Student): number | string =>
    phase === "teoria" ? (st.theoryExamAt ? new Date(st.theoryExamAt).getTime() : Number.MAX_SAFE_INTEGER) : phase === "attesa" ? new Date(st.createdAt).getTime() : hoursOf(st).ratio;
  const instructorOf = (st: Student) => (st.assignedInstructorId ? instructors.get(st.assignedInstructorId) ?? "" : "");
  const key = (st: Student, col: SortCol): number | string => {
    switch (col) {
      case "name":
        return nameOf(st, order).toLocaleLowerCase("it");
      case "path":
        return st.licenseCategory ? pathLabel(st) : "~";
      case "progress":
        return progressKey(st);
      case "instructor":
        return instructorOf(st).toLocaleLowerCase("it") || "~";
      case "todo":
        return urgentOf(st) ? 0 : 1;
    }
  };
  const rows = sort
    ? [...list].sort((a, b) => {
        const x = key(a, sort.col);
        const y = key(b, sort.col);
        return (x < y ? -1 : x > y ? 1 : 0) * sort.dir;
      })
    : list;
  const visible = rows.slice(0, shown);
  // mai una colonna di soli vuoti: Istruttore e Da fare ci sono solo se servono a qualcuno della fase
  const showInstructor = list.some((st) => instructorOf(st));
  const showTodo = list.some((st) => urgentOf(st));
  const cols: Array<{ col: SortCol; label: string }> = [
    { col: "name", label: "Allievo" },
    { col: "path", label: "Patente" },
    { col: "progress", label: phase === "teoria" ? "Esame di teoria" : phase === "attesa" ? "Iscrizione" : "Ore di guida" },
    ...(showInstructor ? [{ col: "instructor" as const, label: "Istruttore" }] : []),
    ...(showTodo ? [{ col: "todo" as const, label: "Da fare" }] : []),
  ];
  const toggle = (col: SortCol) =>
    setSort((cur) => (cur?.col === col ? { col, dir: cur.dir === 1 ? -1 : 1 } : { col, dir: 1 }));
  const allOn = list.length > 0 && list.every((st) => selected.has(st.id));
  return (
    <div className={s.fadeIn}>
      <table className="v2-table mt-4 w-full table-fixed border-collapse text-left" data-testid="students-table">
        <colgroup>
          {canSelect ? <col style={{ width: SELECT_COL }} /> : null}
          {/* review 1b: Patente, Ore e Istruttore strette, «Da fare» prende il resto e non si taglia */}
          <col style={{ width: showTodo ? "25%" : "32%" }} />
          <col style={{ width: showTodo ? "13%" : "18%" }} />
          <col style={{ width: showInstructor || showTodo ? (phase === "teoria" ? "17%" : "11%") : undefined }} />
          {showInstructor ? <col style={{ width: showTodo ? "15%" : undefined }} /> : null}
          {showTodo ? <col /> : null}
        </colgroup>
        <thead>
          <tr className="group border-b border-[#ebebeb]">
            {canSelect ? (
              <th className="py-3 align-middle">
                <SelectBox
                  on={allOn}
                  mixed={selecting && !allOn}
                  visible={selecting}
                  label={allOn ? "Togli la selezione" : "Seleziona tutti"}
                  onClick={() => onToggleAll(allOn ? null : list.map((st) => st.id))}
                />
              </th>
            ) : null}
            {cols.map((c) => (
              <th key={c.col} className="py-3 pr-4 font-normal" aria-sort={sort?.col === c.col ? (sort.dir === 1 ? "ascending" : "descending") : undefined}>
                <button
                  type="button"
                  onClick={() => toggle(c.col)}
                  className={cn(
                    "inline-flex cursor-pointer items-center gap-1 text-[14px] leading-[18px] transition-colors duration-150 hover:text-ink",
                    sort?.col === c.col ? "text-ink" : "text-ink-2",
                  )}
                >
                  {c.label}
                  <span className={cn("inline-block w-3 text-[10px] transition-opacity duration-150", sort?.col === c.col ? "opacity-100" : "opacity-0")}>
                    {sort?.dir === -1 ? "▼" : "▲"}
                  </span>
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {visible.map((st) => {
            const name = nameOf(st, order);
            const todo = urgentOf(st);
            const on = selected.has(st.id);
            return (
              <tr
                key={st.id}
                aria-selected={canSelect ? on : undefined}
                data-on={on || undefined}
                onPointerEnter={selecting ? undefined : () => prefetchProfile(st.id)}
                onClick={() => (selecting ? onToggle(st.id) : onOpen(st.id))}
                className={cn(
                  "group v2-row border-b border-[#ebebeb] text-[16px] leading-5 text-ink",
                )}
              >
                {canSelect ? (
                  <td className="py-3 align-middle">
                    <SelectBox on={on} visible={selecting} label={`Seleziona ${name}`} onClick={() => onToggle(st.id)} />
                  </td>
                ) : null}
                <td className="py-3 pr-4">
                  <span className="flex min-w-0 items-center gap-3">
                    <Face name={name} userId={st.id} size={40} />
                    <TruncText text={name} />
                  </span>
                </td>
                <Cell className="text-ink-2">{st.licenseCategory ? pathLabel(st) : "—"}</Cell>
                <Cell className="tabular-nums">{progressOf(st)}</Cell>
                {showInstructor ? <Cell className="text-ink-2">{instructorOf(st) || "—"}</Cell> : null}
                {showTodo ? (
                  <td className="py-3 pr-0">
                    {todo ? (
                      <span className="flex min-w-0 items-center gap-2">
                        {isGoodNews(st) ? <span aria-hidden className={s.okDot} /> : null}
                        <TruncText text={todo} />
                      </span>
                    ) : null}
                  </td>
                ) : null}
              </tr>
            );
          })}
        </tbody>
      </table>
      {rows.length > shown && (
        <div className={s.more}>
          <Btn variant="secondary" onClick={onMore}>
            Mostra altri {Math.min(PAGE, rows.length - shown)}
          </Btn>
        </div>
      )}
    </div>
  );
}

/** Testo di cella che non si taglia mai di netto: puntini e, solo se tagliato, il tooltip col testo intero. */
function TruncText({ text, className }: { text: string; className?: string }) {
  const ref = React.useRef<HTMLSpanElement>(null);
  const [cut, setCut] = React.useState(false);
  return (
    <span
      ref={ref}
      className={cn("block min-w-0 overflow-hidden text-ellipsis whitespace-nowrap", className)}
      title={cut ? text : undefined}
      onPointerEnter={() => {
        const el = ref.current;
        setCut(Boolean(el && el.scrollWidth > el.clientWidth + 1));
      }}
    >
      {text}
    </span>
  );
}

function Cell({ children, className }: { children: string; className?: string }) {
  return (
    <td className="py-3 pr-4">
      <TruncText text={children} className={className} />
    </td>
  );
}

/** Larghezza della colonna delle caselle (tabella vera e skeleton). */
const SELECT_COL = 44;

const StudentRow = React.memo(function StudentRow({
  st,
  phase,
  order,
  instructors,
  canSelect,
  selecting,
  on,
  onToggle,
  onOpen,
}: {
  st: Student;
  phase: PhaseView;
  order: StudentNameOrder;
  instructors: Map<string, string>;
  canSelect: boolean;
  selecting: boolean;
  on: boolean;
  onToggle: (id: string) => void;
  onOpen: (id: string) => void;
}) {
  const name = nameOf(st, order);
  const todo = urgentOf(st);
  // Riga del mobile: volto, nome e UNA riga corta (2-3 informazioni). Se c'è una cosa urgente prende il posto
  // della patente, in nero a peso regolare; istruttore e guide da pagare stanno nella scheda.
  const progress =
    phase === "teoria" ? theoryOf(st).label : phase === "attesa" ? `Iscritto il ${dayMonth(st.createdAt)}` : hoursOf(st).label;
  const line = [todo ? null : st.licenseCategory ? pathLabel(st) : null, progress].filter(Boolean).join(" · ");
  void instructors;
  return (
    <button
      type="button"
      className={cn(s.lrow, on && s.lrowOn)}
      aria-pressed={canSelect && selecting ? on : undefined}
      onPointerEnter={selecting ? undefined : () => prefetchProfile(st.id)}
      onClick={() => (canSelect && selecting ? onToggle(st.id) : onOpen(st.id))}
    >
      {/* sul telefono il volto seleziona (come Gmail): un tocco sulla foto e parte la selezione */}
      <span
        role={canSelect ? "checkbox" : undefined}
        aria-checked={canSelect ? on : undefined}
        aria-label={canSelect ? `Seleziona ${name}` : undefined}
        onClick={
          canSelect
            ? (e) => {
                e.stopPropagation();
                onToggle(st.id);
              }
            : undefined
        }
        className={s.faceSel}
      >
        {on ? (
          <span className={cn(s.cb, s.cbOn, s.cbFace)}>
            <CheckMark />
          </span>
        ) : (
          <Face name={name} userId={st.id} size={48} />
        )}
      </span>
      <span style={{ minWidth: 0 }}>
        <span className={s.nm} style={{ display: "block" }}>
          {name}
        </span>
        <span className={s.sub} style={{ display: "block" }}>
          {todo ? <span className={s.subTodo}>{todo}</span> : null}
          {todo && line ? " · " : null}
          {line || (todo ? null : " ")}
        </span>
      </span>
      <IcoChev className={s.chev} />
    </button>
  );
});

/** Una buona notizia (pronto per l'esame): il pallino lime davanti, il solo accento della riga. */
function isGoodNews(st: Student) {
  return !st.bookingBlocked && !st.neverAccessed && Boolean(st.examReady) && st.studentPhase === "PRATICA";
}

/** La cosa urgente della riga (blocco, mai entrato, pronto per l'esame); le guide da pagare stanno nella scheda e nella protagonista. */
function urgentOf(st: Student): string | null {
  if (st.bookingBlocked)
    return st.bookingBlockReason === "unpaid_threshold" ? "Bloccato per guide non pagate" : "Prenotazioni bloccate";
  if (st.neverAccessed) return "Non usa ancora l'app";
  if (st.examReady && st.studentPhase === "PRATICA") return "Pronto per l'esame";
  return null;
}

/* ── Testa della lista: UNA card protagonista (gerarchia del mobile); i numeri stanno nelle capsule ── */

export type LeadFilter = "ready" | "unpaid";

function examWhen(at: Date) {
  const now = new Date();
  const a = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const b = new Date(at.getFullYear(), at.getMonth(), at.getDate()).getTime();
  const days = Math.round((b - a) / 86_400_000);
  if (days <= 0) return "oggi";
  if (days === 1) return "domani";
  return "il " + at.toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" });
}

function soonestExam(list: Student[]) {
  const now = Date.now();
  let best: { st: Student; at: Date } | null = null;
  for (const st of list) {
    if (!st.theoryExamAt) continue;
    const at = new Date(st.theoryExamAt);
    const d = at.getTime() - now;
    if (Number.isNaN(d) || d < -12 * 3_600_000 || d > 30 * 86_400_000) continue;
    if (!best || at < best.at) best = { st, at };
  }
  return best;
}

/** La card c'è? (lo skeleton la ricorda per la prossima apertura) */
export function hasLead(students: Student[]) {
  return soonestExam(students) !== null;
}

/**
 * In cima solo una cosa che si FA, mai un filtro (review 1b, 23/12/2026): l'esame di teoria più vicino,
 * che apre la scheda di quell'allievo. «Pronti per l'esame» e «Da pagare» sono filtri: stanno tra le
 * capsule (`QuickFilters`), con lo stato acceso sulla capsula stessa e la X per toglierlo.
 */
export function StudentsLead({ students, order, onOpen }: { students: Student[]; order: StudentNameOrder; onOpen: (id: string) => void }) {
  const exam = React.useMemo(() => soonestExam(students), [students]);
  if (!exam) return null;
  const first = nameOf(exam.st, order).split(" ")[0];
  return (
    <div className={s.lead}>
      <button type="button" className={s.leadMain} onClick={() => onOpen(exam.st.id)}>
        <img src="/images/3d/esame-3d.png" alt="" className={s.leadArt} draggable={false} />
        <span className={s.leadTx}>
          <span className={s.leadTitle}>{`${first} all’esame di teoria ${examWhen(exam.at)}`}</span>
          <span className={s.leadSub}>{[rowSub(exam.st, new Map()), "esame di teoria"].filter(Boolean).join(" · ")}</span>
        </span>
      </button>
    </div>
  );
}

/** Quanti sono i pronti e chi ha guide da pagare (per le capsule-filtro). */
export function quickCounts(students: Student[]) {
  let ready = 0;
  let unpaid = 0;
  for (const st of students) {
    if (st.examReady && st.studentPhase === "PRATICA") ready++;
    if ((st.manualUnpaid ?? 0) > 0) unpaid++;
  }
  return { ready, unpaid };
}

/**
 * Capsule-filtro della Pratica: spente col filo (diverse dalle fasi), accese nere con la X.
 * Un tocco accende, la X (o un altro tocco) spegne.
 */
export function QuickFilterPill({ label, n, on, onToggle }: { label: string; n: number; on: boolean; onToggle: () => void }) {
  return (
    <button type="button" aria-pressed={on} className={cn(s.phx, s.qf, on && s.qfOn)} onClick={onToggle} aria-label={on ? `Togli il filtro ${label}` : `Filtra: ${label}`}>
      {label}
      <span className={s.num}>{n}</span>
      {on ? (
        <span aria-hidden className={s.qfX}>
          <CloseGlyph size={10} />
        </span>
      ) : null}
    </button>
  );
}

/* ── In attesa: licenze quiz ────────────────────────────────────────────── */

export function SeatsBar({ quiz }: { quiz: QuizCtx }) {
  if (quiz.quizSeats <= 0)
    return (
      <div className={s.seats}>
        <span>Nessuna licenza quiz: chi è in attesa resta qui finché non ne aggiungi.</span>
      </div>
    );
  const full = quiz.available <= 0;
  const ratio = Math.min(1, quiz.used / quiz.quizSeats);
  return (
    <div className={s.seats}>
      <span className={s.num}>
        <b>
          {quiz.used} di {quiz.quizSeats}
        </b>{" "}
        licenze quiz usate{full && <b> · finite</b>}
      </span>
      <span className={s.bar}>
        <i style={{ width: `${Math.round(ratio * 100)}%` }} />
      </span>
    </div>
  );
}

export function AwaitingList({
  list,
  order,
  quiz,
  granting,
  onGrant,
  onOpen,
}: {
  list: Student[];
  order: StudentNameOrder;
  quiz: QuizCtx | null;
  granting: string | null;
  onGrant: (id: string) => void;
  onOpen: (id: string) => void;
}) {
  if (!list.length) return <Empty title="Nessun allievo in attesa" sub="Chi si iscrive dall'app e aspetta una licenza quiz compare qui." />;
  const noSeats = quiz !== null && quiz.available <= 0;
  return (
    <div className={cn(s.list, s.fadeIn)}>
      {list.map((st) => {
        const name = nameOf(st, order);
        return (
          <div
            key={st.id}
            className={cn(s.trow, s.trowWait, s.trowClick)}
            role="button"
            tabIndex={0}
            onClick={() => onOpen(st.id)}
            onKeyDown={(e) => (e.key === "Enter" ? onOpen(st.id) : undefined)}
          >
            <Face name={name} userId={st.id} size={48} />
            <span style={{ minWidth: 0 }}>
              <span className={s.nm} style={{ display: "block" }}>
                {name}
              </span>
              <span className={s.sub} style={{ display: "block" }}>
                {[st.licenseCategory, st.transmission === "automatic" ? "automatico" : st.transmission ? "manuale" : null]
                  .filter(Boolean)
                  .join(" · ") || contactOf(st)}
              </span>
            </span>
            <span className={s.state}>Iscritto il {dayMonth(st.createdAt)}</span>
            <span className={s.trowActs} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
              <Btn
                variant="secondary"
                className={s.smBtn}
                disabled={noSeats}
                loading={granting === st.id}
                title={noSeats ? "Nessuna licenza disponibile" : undefined}
                onClick={() => onGrant(st.id)}
              >
                Assegna quiz
              </Btn>
            </span>
          </div>
        );
      })}
    </div>
  );
}

/* ── Da fare oggi ───────────────────────────────────────────────────────── */

export function TodayView({
  todo,
  failed,
  order,
  onRetry,
  onOpen,
  onGiveGo,
  onBlock,
}: {
  todo: FascicoloTodo | null;
  failed: boolean;
  order: StudentNameOrder;
  onRetry: () => void;
  onOpen: (id: string) => void;
  onGiveGo: (people: TodoPerson[]) => void;
  onBlock: (p: TodoPerson) => void;
}) {
  if (!todo) {
    if (failed)
      return (
        <div className={s.empty}>
          <b>Non siamo riusciti a leggere le cose da fare</b>
          <span style={{ marginBottom: 16 }}>Controlla la connessione e riprova.</span>
          <Btn variant="secondary" onClick={onRetry}>
            Riprova
          </Btn>
        </div>
      );
    return <GroupSkeleton />;
  }
  const { ready, notReady, toReview, expiring, sentBack } = todo;
  if (!ready.length && !notReady.length && !toReview.length && !expiring.length && !sentBack.length)
    return <Empty title="Niente da fare oggi" sub="Fascicoli da guardare e scadenze compaiono qui." />;
  const nm = (p: TodoPerson) => formatStudentName(p, order) || p.name;
  const person = (p: TodoPerson, sub: React.ReactNode, actions?: React.ReactNode) => {
    const name = nm(p);
    const body = (
      <>
        <Face name={name} size={48} />
        <span style={{ minWidth: 0 }}>
          <span className={s.nm} style={{ display: "block" }}>
            {name}
          </span>
          <span className={s.sub} style={{ display: "block" }}>
            {sub}
          </span>
        </span>
      </>
    );
    return actions ? (
      <div
        key={p.studentId}
        className={cn(s.trow, s.trowClick)}
        role="button"
        tabIndex={0}
        onClick={() => onOpen(p.studentId)}
        onKeyDown={(e) => (e.key === "Enter" ? onOpen(p.studentId) : undefined)}
      >
        {body}
        <span className={s.trowActs} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
          {actions}
        </span>
      </div>
    ) : (
      <button key={p.studentId} type="button" className={s.trow} onClick={() => onOpen(p.studentId)}>
        {body}
        <IcoChev className={s.chev} />
      </button>
    );
  };
  return (
    <div className={cn(s.list, s.fadeIn)}>
      {ready.length > 0 && (
        <div className={s.hero}>
          <div className={s.heroTx}>
            <h3>{ready.length === 1 ? "1 fascicolo pronto" : `${ready.length} fascicoli pronti`}</h3>
            <div className={s.heroSub}>Tutto confermato: puoi dare il via alle guide</div>
          </div>
          <Btn variant="secondary" size="lg" onClick={() => onGiveGo(ready)}>
            {ready.length === 1 ? "Dai il via" : "Dai il via a tutti"}
          </Btn>
        </div>
      )}
      <Section title="Pronti" n={ready.length}>
      {ready.map((p) =>
        person(
          p,
          "Fascicolo completo",
          <Btn variant="secondary" className={s.smBtn} onClick={() => onGiveGo([p])}>
            Dai il via
          </Btn>,
        ),
      )}
      </Section>
      <Section title="Da guardare" n={toReview.length}>
      {toReview.map((p) => person(p, p.reason))}
      </Section>
      <Section title="In scadenza" n={expiring.length}>
      {expiring.map((p) => person(p, <span className={p.strong ? s.strong : undefined}>{`${p.what} · ${p.when}`}</span>))}
      </Section>
      <Section title="Via in sospeso" n={notReady.length}>
      {notReady.map((p) => person(p, p.what))}
      </Section>
      <Section title="In attesa dell'allievo" n={sentBack.length}>
      {sentBack.map((p) =>
        person(
          p,
          `${p.what} · ${p.since.toLowerCase()}`,
          p.canRevoke ? (
            <Btn variant="secondary" className={s.smBtn} onClick={() => onBlock(p)}>
              Blocca app
            </Btn>
          ) : undefined,
        ),
      )}
      </Section>
    </div>
  );
}

/** Una sezione della lista: titolo e righe insieme; senza righe non c'è. */
function Section({ title, n, children }: { title: string; n: number; children: React.ReactNode }) {
  if (!n) return null;
  return (
    <section>
      <div className={s.grp}>
        <b>{title}</b>
        <span className={s.num}>{n}</span>
      </div>
      {children}
    </section>
  );
}

/* ── Cancellazioni tardive ─────────────────────────────────────────────── */
/*
 * Review 23/12/2026: righe in sola lettura (niente bottoni accalcati); il tocco apre il pannello
 * con TUTTO quello che mostrava la pagina di prima (prenotata il, annullata il, preavviso dato e
 * minimo, guida, tipo, durata, istruttore, tardive nelle 4 settimane, credito) e UNA sola CTA
 * primaria in fondo («Addebita»), con «Non addebitare» secondario accanto.
 */

const LESSON_TYPE: Record<string, string> = {
  manovre: "Manovre",
  urbano: "Urbano",
  extraurbano: "Extraurbano",
  notturna: "Notturna",
  autostrada: "Autostrada",
  parcheggio: "Parcheggio",
  altro: "Altro",
  guida: "Guida",
  esame: "Esame",
  group_lesson: "Guida di gruppo",
  group: "Guida di gruppo",
};
const lessonType = (v: string) => LESSON_TYPE[v] ?? v.replace(/_/g, " ").replace(/^\w/, (l) => l.toUpperCase());

const dayLong = (iso: string) => new Date(iso).toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" });
const dayShort = (iso: string) => new Date(iso).toLocaleDateString("it-IT", { weekday: "short", day: "numeric", month: "short" });
const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
const hm = (iso: string) => new Date(iso).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
const WEEKDAY_DATE = (iso: string) => `${dayLong(iso)}, ${hm(iso)}`;
const dateTime = (iso: string) => `${new Date(iso).toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric" })}, ${hm(iso)}`;

const span = (minutes: number) => {
  const m = Math.abs(minutes);
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h >= 48) return `${Math.floor(h / 24)} giorni`;
  if (h > 0) return r ? `${h} h ${r} min` : `${h} h`;
  return `${r} min`;
};
/** Cosa è successo, corto, per la riga. */
const happened = (c: LateCancellation) => {
  if (c.kind === "no_show") return "Assente, senza disdetta";
  if (c.timeDeltaMinutes == null) return "Annullata in ritardo";
  if (c.timeDeltaMinutes <= 0) return "Annullata dopo l'inizio";
  return `Annullata ${span(c.timeDeltaMinutes)} prima`;
};
const minNotice = (c: LateCancellation) => `minimo ${c.penaltyCutoffHours} h`;

const DECIDED: Record<string, string> = {
  charged: "Addebitata",
  dismissed: "Non addebitata",
};

export function LateView({
  items,
  decided = [],
  order,
  openId,
  onDetail,
  onOpen,
}: {
  items: LateCancellation[];
  /** Già decise, ultimi 60 giorni: sola lettura, un tocco apre la scheda. */
  decided?: DecidedLate[];
  order: StudentNameOrder;
  /** La tardiva aperta nel pannello (riga accesa). */
  openId: string | null;
  onDetail: (c: LateCancellation) => void;
  onOpen: (id: string) => void;
}) {
  const desktop = useIsDesktop();
  if (!items.length && !decided.length) return <Empty title="Tutto in ordine" sub="Nessuna cancellazione tardiva da decidere." />;
  const nameOfLate = (n: string | null) => (n ? formatStoredName(n, order) : "Allievo sconosciuto");
  if (desktop)
    return (
      <div className={s.fadeIn}>
        {items.length > 0 && (
          <>
            <div className={s.grp} style={{ marginTop: 28 }}>
              <b>Da decidere</b>
              <span className={s.num}>{items.length}</span>
            </div>
            <table className="v2-table w-full table-fixed border-collapse text-left" data-testid="late-table">
              <colgroup>
                <col style={{ width: "28%" }} />
                <col style={{ width: "24%" }} />
                <col style={{ width: "26%" }} />
                <col />
                <col style={{ width: 32 }} />
              </colgroup>
              <thead>
                <tr className="border-b border-[#ebebeb] text-[14px] leading-[18px] text-ink-2">
                  <th className="py-3 pr-4 font-normal">Allievo</th>
                  <th className="py-3 pr-4 font-normal">Guida</th>
                  <th className="py-3 pr-4 font-normal">Cosa è successo</th>
                  <th className="py-3 pr-4 font-normal">Istruttore</th>
                  <th aria-label="Apri" />
                </tr>
              </thead>
              <tbody>
                {items.map((c) => {
                  const name = nameOfLate(c.studentName);
                  return (
                    <tr
                      key={c.id}
                      onClick={() => onDetail(c)}
                      data-on={openId === c.id || undefined}
                      className={cn(
                        "v2-row border-b border-[#ebebeb] text-[16px] leading-5 text-ink",
                      )}
                    >
                      <td className="py-3 pr-4">
                        <span className="flex min-w-0 items-center gap-3">
                          <Face name={name} userId={c.studentId} size={40} />
                          <span className="min-w-0">
                            <span className="block truncate">{name}</span>
                            {c.studentLateCancellationsCount > 1 ? (
                              <span className="block truncate text-[14px] leading-[18px] text-ink-2">{c.studentLateCancellationsCount} in 4 settimane</span>
                            ) : null}
                          </span>
                        </span>
                      </td>
                      <td className="py-3 pr-4">
                        <span className="block truncate">{cap(dayShort(c.startsAt))}, {hm(c.startsAt)}</span>
                        <span className="block truncate text-[14px] leading-[18px] text-ink-2">
                          {lessonType(c.lessonType)} · {c.durationMinutes} min
                        </span>
                      </td>
                      <td className="py-3 pr-4">
                        <span className="block truncate">{happened(c)}</span>
                        <span className="block truncate text-[14px] leading-[18px] text-ink-2">
                          {c.kind === "no_show" ? (c.creditApplied ? "Coperta da credito" : "Guida persa") : [minNotice(c), c.creditApplied ? "coperta da credito" : null].filter(Boolean).join(" · ")}
                        </span>
                      </td>
                      <td className="truncate py-3 pr-4 text-ink-2">{c.instructorName ?? "—"}</td>
                      <td className="py-3 text-right">
                        <IcoChev className={s.chev} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </>
        )}
        {decided.length > 0 && (
          <>
            <div className={s.grp}>
              <b>Decise</b>
              <span className={s.num}>{decided.length}</span>
            </div>
            <table className="v2-table w-full table-fixed border-collapse text-left">
              <colgroup>
                <col style={{ width: "28%" }} />
                <col style={{ width: "24%" }} />
                <col style={{ width: "26%" }} />
                <col />
                <col style={{ width: 32 }} />
              </colgroup>
              <tbody>
                {decided.map((c) => {
                  const name = nameOfLate(c.studentName);
                  return (
                    <tr
                      key={c.id}
                      onClick={() => onOpen(c.studentId)}
                      className="v2-row border-b border-[#ebebeb] text-[16px] leading-5 text-ink"
                    >
                      <td className="py-3 pr-4">
                        <span className="flex min-w-0 items-center gap-3">
                          <Face name={name} userId={c.studentId} size={40} />
                          <span className="truncate">{name}</span>
                        </span>
                      </td>
                      <td className="truncate py-3 pr-4">
                        {cap(dayShort(c.startsAt))}, {hm(c.startsAt)}
                      </td>
                      <td className="truncate py-3 pr-4 text-ink-2">{c.kind === "no_show" ? "Assente, senza disdetta" : "Annullata in ritardo"}</td>
                      <td className="truncate py-3 pr-4 text-ink-2">{c.creditRefunded ? "Credito restituito" : DECIDED[c.action]}</td>
                      <td className="py-3 text-right">
                        <IcoChev className={s.chev} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </>
        )}
      </div>
    );
  return (
    <div className={cn(s.list, s.fadeIn)}>
      {items.length > 0 && (
        <div className={s.grp} style={{ marginTop: 28 }}>
          <b>Da decidere</b>
          <span className={s.num}>{items.length}</span>
        </div>
      )}
      {items.map((c) => {
        const name = nameOfLate(c.studentName);
        return (
          <button key={c.id} type="button" className={cn(s.trow, openId === c.id && s.trowOn)} onClick={() => onDetail(c)}>
            <Face name={name} userId={c.studentId} size={48} />
            <span style={{ minWidth: 0 }}>
              <span className={s.nm} style={{ display: "block" }}>
                {name}
              </span>
              <span className={s.sub} style={{ display: "block" }}>
                {cap(dayShort(c.startsAt))}, {hm(c.startsAt)} · {happened(c).toLowerCase()}
              </span>
            </span>
            <IcoChev className={s.chev} />
          </button>
        );
      })}
      {decided.length > 0 && (
        <>
          <div className={s.grp}>
            <b>Decise</b>
            <span className={s.num}>{decided.length}</span>
          </div>
          {decided.map((c) => {
            const name = nameOfLate(c.studentName);
            const what = c.kind === "no_show" ? "assente" : "annullata in ritardo";
            const outcome = c.creditRefunded ? "Credito restituito" : DECIDED[c.action];
            return (
              <button key={c.id} type="button" className={s.trow} onClick={() => onOpen(c.studentId)}>
                <Face name={name} userId={c.studentId} size={48} />
                <span style={{ minWidth: 0 }}>
                  <span className={s.nm} style={{ display: "block" }}>
                    {name}
                  </span>
                  <span className={s.sub} style={{ display: "block" }}>
                    {WEEKDAY_DATE(c.startsAt)} · {what} · {outcome.toLowerCase()}
                  </span>
                </span>
                <IcoChev className={s.chev} />
              </button>
            );
          })}
        </>
      )}
    </div>
  );
}

/** Il pannello di una tardiva: tutto il racconto in righe, UNA CTA primaria in fondo. */
export function lateDetailPanel({
  c,
  order,
  busy,
  onResolve,
  onOpenStudent,
}: {
  c: LateCancellation;
  order: StudentNameOrder;
  busy: boolean;
  onResolve: (action: "charge" | "dismiss") => void;
  onOpenStudent: () => void;
}) {
  const name = c.studentName ? formatStoredName(c.studentName, order) : "Allievo sconosciuto";
  const noShow = c.kind === "no_show";
  const notice =
    noShow || c.timeDeltaMinutes == null
      ? null
      : c.timeDeltaMinutes <= 0
        ? `Nessuno: annullata ${span(c.timeDeltaMinutes)} dopo l'inizio`
        : `${span(c.timeDeltaMinutes)} (${minNotice(c)})`;
  const count = c.studentLateCancellationsCount;
  return {
    key: `late-${c.id}`,
    footer: (
      <div className="flex gap-3">
        <Btn variant="secondary" size="lg" className="flex-1" disabled={busy} onClick={() => onResolve("dismiss")}>
          {c.creditApplied ? "Restituisci il credito" : "Non addebitare"}
        </Btn>
        <Btn variant="primary" size="lg" className="flex-1" loading={busy} onClick={() => onResolve("charge")}>
          {c.creditApplied ? "Trattieni il credito" : "Addebita"}
        </Btn>
      </div>
    ),
    body: (
      <>
        <div className={s.ptitle}>{noShow ? "Assenza senza disdetta" : "Cancellazione tardiva"}</div>
        <p className={s.plead}>
          {noShow
            ? "La guida è saltata senza una disdetta. Decidi se addebitarla."
            : `Annullata con meno preavviso del minimo (${c.penaltyCutoffHours} h). Decidi se addebitarla.`}
        </p>
        <Rows>
          <Row k="Allievo" face={{ name }} onClick={onOpenStudent}>
            {name}
          </Row>
          <Row k="Guida" sub={`${hm(c.startsAt)} · ${c.durationMinutes} min`}>
            {cap(dayLong(c.startsAt))}
          </Row>
          <Row k="Tipo">{lessonType(c.lessonType)}</Row>
          {c.instructorName ? <Row k="Istruttore">{c.instructorName}</Row> : null}
          <Row k="Prenotata il">{dateTime(c.createdAt)}</Row>
          {!noShow && c.cancelledAt ? <Row k="Annullata il">{dateTime(c.cancelledAt)}</Row> : null}
          {notice ? <Row k="Preavviso">{notice}</Row> : null}
          <Row k="Ultime 4 settimane">{count <= 1 ? "È la prima" : `${count} tra tardive e assenze`}</Row>
          <Row k="Pagamento" wrap>
            {c.creditApplied ? "Coperta da un credito guida: puoi trattenerlo o restituirlo" : "Se la addebiti resta da pagare nella scheda dell'allievo"}
          </Row>
        </Rows>
      </>
    ),
  };
}

/* ── Ex allievi ─────────────────────────────────────────────────────────── */

const REASON: Record<string, string> = {
  self_delete: "ha eliminato l'account",
  office_removed: "rimosso dall'ufficio",
};

export function FormerView({
  rows,
  order,
  openId,
  onOpen,
  onHover,
}: {
  rows: FormerStudentRow[];
  order: StudentNameOrder;
  openId: string | null;
  onOpen: (id: string) => void;
  /** Prefetch del dettaglio: aprendo, il foglio è già pieno. */
  onHover?: (id: string) => void;
}) {
  if (!rows.length) return <Empty title="Nessun ex allievo" />;
  const debtors = rows.filter((r) => r.unpaidCount > 0);
  const unpaid = debtors.reduce((n, r) => n + r.unpaidCount, 0);
  return (
    <div className={cn(s.list, s.fadeIn)}>
      {debtors.length > 0 && (
        <div className={s.hero}>
          <div className={s.heroTx}>
            <h3 className={s.num}>{unpaid === 1 ? "1 guida da recuperare" : `${unpaid} guide da recuperare`}</h3>
            <div className={s.heroSub}>
              {debtors.length === 1 ? "1 ex allievo con guide non pagate" : `${debtors.length} ex allievi con guide non pagate`}
            </div>
          </div>
        </div>
      )}
      {rows.map((r) => {
        const name = r.name ? formatStoredName(r.name, order) : null;
        const sub = name
          ? [`Uscito il ${dayMonth(r.leftAt)}`, REASON[r.reason] ?? null]
              .filter(Boolean)
              .join(" · ")
          : r.lastLessonAt
            ? `Ultima guida il ${dayMonth(r.lastLessonAt)}`
            : `Uscito il ${dayMonth(r.leftAt)}`;
        return (
          <button
            key={r.userId}
            type="button"
            className={cn(s.trow, openId === r.userId && s.trowOn)}
            onPointerEnter={() => onHover?.(r.userId)}
            onClick={() => onOpen(r.userId)}
          >
            {name ? (
              <Face name={name} userId={r.userId} size={48} />
            ) : (
              <span className={s.cb} style={{ width: 40, height: 40, borderRadius: 20, boxShadow: "none", background: "#f2f2f2", color: "#6a6a6a" }}>
                ?
              </span>
            )}
            <span style={{ minWidth: 0 }}>
              <span className={s.nm} style={{ display: "block" }}>
                {name ?? "Senza nome"}
              </span>
              <span className={s.sub} style={{ display: "block" }}>
                {sub}
              </span>
            </span>
            {!name ? (
              <span className={s.link} style={{ fontSize: 15 }}>
                Assegna nome
              </span>
            ) : r.unpaidCount > 0 ? (
              <span className={cn(s.state, s.strong, s.num)}>
                {r.unpaidCount === 1 ? "1 guida da pagare" : `${r.unpaidCount} guide da pagare`}
              </span>
            ) : (
              <span className={s.state}>In pari</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/* ── skeleton: UNO per la pagina, con l'impalcatura vera ────────────────── */
/*
 * Review 23/12/2026: la pagina compare subito con lo skeleton completo (card in cima se c'era
 * all'ultima visita, capsule delle fasi, tabella con intestazione e righe alle stesse misure) e i
 * dati entrano tutti insieme con `Reveal` (una dissolvenza di 240 ms), mai a scaglioni.
 */

export const IcoKey = ({ size = 18 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <circle cx="8" cy="15" r="4" />
    <path d="m10.8 12.2 8.7-8.7M16 7l2.5 2.5M13.5 9.5 15.5 11.5" />
  </svg>
);

/** Le righe vuote della lista: tabella sul desktop, righe del mobile sul telefono. */
export function ListSkeleton({ selectable = true }: { selectable?: boolean }) {
  const desktop = useIsDesktop();
  if (desktop) return <SkTable className="mt-4" lead={selectable ? SELECT_COL : undefined} cols={["25%", "13%", "11%", "15%", "auto"]} rows={9} />;
  return (
    <div className={s.list} aria-busy="true" aria-label="Caricamento degli allievi">
      {Array.from({ length: 10 }).map((_, i) => (
        <div key={i} className={s.lrow} style={{ cursor: "default" }}>
          <SkCircle size={48} />
          <span>
            <SkBar w={[140, 120, 160, 132][i % 4]} h={14} />
            <SkBar w={[180, 150, 200, 170][i % 4]} h={12} style={{ marginTop: 8 }} />
          </span>
          <span />
        </div>
      ))}
    </div>
  );
}

function GroupSkeleton() {
  return (
    <div className={s.list} aria-busy="true">
      <div className={s.grp} style={{ marginTop: 28 }}>
        <SkBar w={90} h={16} />
      </div>
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className={s.trow}>
          <SkCircle size={48} />
          <span>
            <SkBar w={140} h={14} />
            <SkBar w={200} h={12} style={{ marginTop: 8 }} />
          </span>
          <span />
        </div>
      ))}
    </div>
  );
}

/** Quello che lo skeleton ricorda dell'ultima visita: fasi, card in cima, capsule-filtro. */
export type SkMemory = { tabs: TabStub[]; lead: boolean; quick: string[] };
export const SK_DEFAULT: SkMemory = { tabs: [{ v: "pratica", label: "Pratica" }], lead: false, quick: [] };
export function skMemory(): SkMemory {
  return { tabs: lastTabs(), lead: lastLead(), quick: lastQuick() };
}

/** Capsula fantasma larga quanto la vera: stesso testo (trasparente) dentro la stessa classe. */
function SkPill({ label, right, outline }: { label: string; right?: boolean; outline?: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(s.phx, right && s.phRight, "animate-[v2-pulse_1.4s_ease-in-out_infinite] [animation-delay:var(--sk-sync,0ms)]")}
      style={{ color: "transparent", background: "#f2f2f2", boxShadow: outline ? "none" : undefined, cursor: "default" }}
    >
      {label}
      <span className={s.num} style={{ color: "transparent" }}>
        00
      </span>
    </span>
  );
}

/** Bottone solo icona fantasma (lente, filtri, chiave): l'icona al suo posto, un osso tondo da 22. */
const SkIcon = () => (
  <span aria-hidden style={{ width: 44, height: 44, flex: "none", display: "grid", placeItems: "center" }}>
    <SkCircle size={22} />
  </span>
);

/**
 * LO skeleton della pagina Allievi (review 1b): testata, capsule, card in cima se c'era, tabella con le
 * colonne vere. Lo stesso componente fa da fallback del codice e da skeleton della pagina, col respiro
 * agganciato all'orologio: tra i due non si vede il cambio.
 */
export function StudentsSkeleton({ mem }: { mem: SkMemory }) {
  const sync = useSkSync();
  return (
    <div aria-busy="true" aria-label="Caricamento degli allievi" style={sync}>
      <div className={s.head}>
        <span className={s.title} style={{ display: "flex", alignItems: "center", height: 38 }}>
          <SkBar text="Allievi" h={30} style={{ fontSize: 32, letterSpacing: "-0.6px" }} />
        </span>
        <SkIcon />
        <SkIcon />
        <SkIcon />
        <SkBlock className={cn(s.headBtn, "w-[150px] max-[760px]:w-11")} />
      </div>
      {mem.lead ? (
        <div className={s.lead} style={{ animation: "none" }}>
          <div className={s.leadMain} style={{ boxShadow: "none", background: "#fff", outline: "1px solid #ebebeb", cursor: "default" }}>
            <SkBlock className={cn(s.leadArt, "rounded-[16px]")} />
            <span className={s.leadTx}>
              <SkText w="38%" line={24} h={16} className={s.leadTitle} />
              <SkText w="28%" line={18} h={11} className={s.leadSub} />
            </span>
          </div>
        </div>
      ) : null}
      <div className={s.phases}>
        {mem.tabs.filter((t) => !t.right).map((t) => (
          <SkPill key={t.v} label={t.label} />
        ))}
        {mem.quick.length ? <span aria-hidden className={s.qfSep} /> : null}
        {mem.quick.map((q) => (
          <SkPill key={q} label={q} outline />
        ))}
        {mem.tabs.filter((t) => t.right).map((t) => (
          <SkPill key={t.v} label={t.label} right />
        ))}
      </div>
      <ListSkeleton />
    </div>
  );
}

/** Mentre arriva il codice della pagina: lo stesso skeleton che la pagina mostra mentre arrivano i dati. */
export function StudentsPageSkeleton() {
  // sul server (il fallback di next/dynamic si disegna anche lì) niente localStorage
  const [mem, setMem] = React.useState<SkMemory>(SK_DEFAULT);
  React.useLayoutEffect(() => setMem(skMemory()), []);
  return (
    <div className={s.root} aria-busy="true">
      <StudentsSkeleton mem={mem} />
    </div>
  );
}
