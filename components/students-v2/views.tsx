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
import { SkBar, SkBlock, SkCircle, SkTable, SkText } from "@/components/ui/skeleton-v2";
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
import { lastLead, lastTabs, type TabStub } from "./students-cache";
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
          <Btn variant="outline" onClick={() => setShown((n) => n + PAGE)}>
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
      <table className="w-full table-fixed border-collapse text-left" data-testid="students-table">
        <colgroup>
          {canSelect ? <col style={{ width: SELECT_COL }} /> : null}
          <col style={{ width: "30%" }} />
          <col style={{ width: "16%" }} />
          <col style={{ width: showInstructor || showTodo ? "18%" : undefined }} />
          {showInstructor ? <col style={{ width: showTodo ? "16%" : undefined }} /> : null}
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
                onPointerEnter={selecting ? undefined : () => prefetchProfile(st.id)}
                onClick={() => (selecting ? onToggle(st.id) : onOpen(st.id))}
                className={cn(
                  "group cursor-pointer border-b border-[#ebebeb] text-[16px] leading-5 text-ink transition-colors duration-150 ease-v2",
                  on ? "bg-[color-mix(in_oklch,var(--brand-soft)_45%,white)]" : "hover:bg-tile",
                )}
              >
                {canSelect ? (
                  <td className="py-3 align-middle">
                    <SelectBox on={on} visible={selecting} label={`Seleziona ${name}`} onClick={() => onToggle(st.id)} />
                  </td>
                ) : null}
                <td className="py-3 pr-4">
                  <span className="flex min-w-0 items-center gap-3">
                    <Face name={name} size={40} />
                    <span className="truncate">{name}</span>
                  </span>
                </td>
                <td className="truncate py-3 pr-4 text-ink-2">{st.licenseCategory ? pathLabel(st) : "—"}</td>
                <td className="truncate py-3 pr-4 tabular-nums">{progressOf(st)}</td>
                {showInstructor ? <td className="truncate py-3 pr-4 text-ink-2">{instructorOf(st) || "—"}</td> : null}
                {showTodo ? (
                  <td className="truncate py-3 pr-4">
                    {todo ? (
                      <span className="inline-flex items-center gap-2">
                        {isGoodNews(st) ? <span aria-hidden className={s.okDot} /> : null}
                        {todo}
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
          <Btn variant="outline" onClick={onMore}>
            Mostra altri {Math.min(PAGE, rows.length - shown)}
          </Btn>
        </div>
      )}
    </div>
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
          <Face name={name} size={48} />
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
  if (st.neverAccessed) return "Non è mai entrato nell'app";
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

type Lead =
  | { kind: "open"; art: string; title: string; sub: string; id: string }
  | { kind: "filter"; art: string; title: string; titleOn: string; sub: string; subOn: string; only: LeadFilter };

/** La card c'è? (lo skeleton la ricorda per la prossima apertura) */
export function hasLead(students: Student[]) {
  return computeLead(students, "nome", null) !== null;
}

function computeLead(students: Student[], order: StudentNameOrder | "nome", only: LeadFilter | null): Lead | null {
  const nm = (st: Student) => (order === "nome" ? st.id : nameOf(st, order));
  const ready = students.filter((st) => st.examReady && st.studentPhase === "PRATICA");
  const unpaid = students.filter((st) => (st.manualUnpaid ?? 0) > 0);
  const unpaidN = unpaid.reduce((sum, st) => sum + (st.manualUnpaid ?? 0), 0);
  const readyCard = (): Lead => ({
    kind: "filter",
    only: "ready",
    art: "/images/v2/3d/certificato@3x.png",
    title: ready.length === 1 ? "1 allievo pronto per l’esame" : `${ready.length} allievi pronti per l’esame`,
    titleOn: ready.length === 1 ? "Stai vedendo l’allievo pronto per l’esame" : `Stai vedendo i ${ready.length} pronti per l’esame`,
    sub: "Hanno finito le ore obbligatorie di guida",
    subOn: "Togli il filtro per tornare a tutta la pratica",
  });
  const unpaidCard = (): Lead => ({
    kind: "filter",
    only: "unpaid",
    art: "/images/v2/3d/biglietto@3x.png",
    title: unpaidN === 1 ? "1 guida da pagare" : `${unpaidN} guide da pagare`,
    titleOn: unpaid.length === 1 ? "Stai vedendo chi ha guide da pagare" : `Stai vedendo i ${unpaid.length} con guide da pagare`,
    sub: unpaid.length === 1 ? `Di ${nm(unpaid[0])}` : `Di ${unpaid.length} allievi`,
    subOn: "Togli il filtro per tornare a tutta la pratica",
  });
  // un filtro acceso resta in vista finché non lo togli: la card ne è lo stato
  if (only === "ready") return readyCard();
  if (only === "unpaid") return unpaidCard();
  const exam = soonestExam(students);
  if (exam) {
    const first = nm(exam.st).split(" ")[0];
    return {
      kind: "open",
      art: "/images/3d/esame-3d.png",
      title: `${first} all’esame di teoria ${examWhen(exam.at)}`,
      sub: [rowSub(exam.st, new Map()), "esame di teoria"].filter(Boolean).join(" · "),
      id: exam.st.id,
    };
  }
  if (ready.length === 1)
    return { kind: "open", art: "/images/v2/3d/certificato@3x.png", title: `${nm(ready[0])} è pronto per l’esame`, sub: "Ha finito le ore obbligatorie di guida", id: ready[0].id };
  if (ready.length) return readyCard();
  if (unpaidN) return unpaidCard();
  // niente di urgente: niente card, solo le righe (Tiziano, 22/12/2026)
  return null;
}

/**
 * La cosa più importante della pagina, come la card dell'esame in cima agli Allievi del mobile:
 * esame di teoria più vicino → pronti per l'esame → guide da pagare. Se non c'è niente di urgente, niente card.
 *
 * Review 23/12/2026: quando la card FILTRA (pronti, da pagare) non ha una CTA da azione. È una card
 * selezionabile: a destra il cerchio da spuntare; toccata si accende (fondo lime tenue, cerchio lime
 * con la spunta), il titolo dice cosa stai vedendo e la X la spegne. Apre la scheda solo quando
 * porta a UN allievo (esame vicino, un solo pronto): lì la CTA è un'azione vera.
 */
export function StudentsLead({
  students,
  order,
  only,
  onOpen,
  onFilter,
}: {
  students: Student[];
  order: StudentNameOrder;
  only: LeadFilter | null;
  onOpen: (id: string) => void;
  onFilter: (only: LeadFilter | null) => void;
}) {
  const lead = React.useMemo(() => computeLead(students, order, only), [students, order, only]);
  if (!lead) return null;
  if (lead.kind === "open")
    return (
      <div className={s.lead}>
        <button type="button" className={s.leadMain} onClick={() => onOpen(lead.id)}>
          <img src={lead.art} alt="" className={s.leadArt} draggable={false} />
          <span className={s.leadTx}>
            <span className={s.leadTitle}>{lead.title}</span>
            <span className={s.leadSub}>{lead.sub}</span>
          </span>
          <span className={s.leadCta}>Apri la scheda</span>
        </button>
      </div>
    );
  const on = only === lead.only;
  return (
    <div className={s.lead}>
      <div className={cn(s.leadMain, s.leadFilter, on && s.leadOn)}>
        <button
          type="button"
          aria-pressed={on}
          className={s.leadHit}
          onClick={() => onFilter(on ? null : lead.only)}
          aria-label={on ? "Togli il filtro" : `Mostra solo: ${lead.title}`}
        />
        <img src={lead.art} alt="" className={s.leadArt} draggable={false} />
        <span className={s.leadTx}>
          <span className={s.leadTitle}>{on ? lead.titleOn : lead.title}</span>
          <span className={s.leadSub}>{on ? lead.subOn : lead.sub}</span>
        </span>
        {on ? (
          <button type="button" className={s.leadClear} onClick={() => onFilter(null)} aria-label="Togli il filtro" title="Togli il filtro">
            <CloseGlyph />
          </button>
        ) : (
          <span aria-hidden className={s.leadPick} />
        )}
      </div>
    </div>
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
            className={cn(s.trow, s.trowClick)}
            style={{ gridTemplateColumns: "40px minmax(0,1fr) 200px auto" }}
            role="button"
            tabIndex={0}
            onClick={() => onOpen(st.id)}
            onKeyDown={(e) => (e.key === "Enter" ? onOpen(st.id) : undefined)}
          >
            <Face name={name} size={48} />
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
          <Btn variant="outline" onClick={onRetry}>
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
          <Btn variant="primary" size="lg" onClick={() => onGiveGo(ready)}>
            {ready.length === 1 ? "Dai il via" : "Dai il via a tutti"}
          </Btn>
        </div>
      )}
      {ready.length > 0 && <Group title="Pronti" n={ready.length} />}
      {ready.map((p) =>
        person(
          p,
          "Fascicolo completo",
          <Btn variant="outline" className={s.smBtn} onClick={() => onGiveGo([p])}>
            Dai il via
          </Btn>,
        ),
      )}
      {toReview.length > 0 && <Group title="Da guardare" n={toReview.length} />}
      {toReview.map((p) => person(p, p.reason))}
      {expiring.length > 0 && <Group title="In scadenza" n={expiring.length} />}
      {expiring.map((p) => person(p, <span className={p.strong ? s.strong : undefined}>{`${p.what} · ${p.when}`}</span>))}
      {notReady.length > 0 && <Group title="Via in sospeso" n={notReady.length} />}
      {notReady.map((p) => person(p, p.what))}
      {sentBack.length > 0 && <Group title="In attesa dell'allievo" n={sentBack.length} />}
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
    </div>
  );
}

function Group({ title, n }: { title: string; n?: number }) {
  return (
    <div className={s.grp}>
      <b>{title}</b>
      {n != null && <span className={s.num}>{n}</span>}
    </div>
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
            <table className="w-full table-fixed border-collapse text-left" data-testid="late-table">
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
                      className={cn(
                        "cursor-pointer border-b border-[#ebebeb] text-[16px] leading-5 text-ink transition-colors duration-150 ease-v2",
                        openId === c.id ? "bg-tile" : "hover:bg-tile",
                      )}
                    >
                      <td className="py-3 pr-4">
                        <span className="flex min-w-0 items-center gap-3">
                          <Face name={name} size={40} />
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
            <table className="w-full table-fixed border-collapse text-left">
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
                      className="cursor-pointer border-b border-[#ebebeb] text-[16px] leading-5 text-ink transition-colors duration-150 ease-v2 hover:bg-tile"
                    >
                      <td className="py-3 pr-4">
                        <span className="flex min-w-0 items-center gap-3">
                          <Face name={name} size={40} />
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
            <Face name={name} size={48} />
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
                <Face name={name} size={48} />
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
  onOpen: (id: string, assignName: boolean) => void;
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
            onClick={() => onOpen(r.userId, !name)}
          >
            {name ? (
              <Face name={name} size={48} />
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
 * dati entrano tutti insieme con `Reveal` (dissolvenza 200 ms), mai a scaglioni.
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
  if (desktop) return <SkTable lead={selectable ? SELECT_COL : undefined} cols={["30%", "16%", "18%", "16%", "auto"]} rows={9} />;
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

/** Card in cima, capsule delle fasi e righe: lo skeleton di tutto ciò che sta sotto la testata. */
export function StudentsBodySkeleton({ tabs, lead }: { tabs: TabStub[]; lead: boolean }) {
  return (
    <div aria-busy="true" aria-label="Caricamento degli allievi">
      {lead ? (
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
        {tabs.map((t) => (
          <span key={t.v} className={cn(s.phx, t.v === "pratica" && s.on, t.right && s.phRight)}>
            {t.label}
            <SkBar w={14} h={12} style={{ alignSelf: "center", opacity: t.v === "pratica" ? 0.35 : 1 }} />
          </span>
        ))}
      </div>
      <ListSkeleton />
    </div>
  );
}

/** Mentre arriva il codice della pagina: la stessa testata e lo stesso skeleton della pagina vera. */
export function StudentsPageSkeleton() {
  // sul server (il fallback di next/dynamic si disegna anche lì) niente localStorage
  const [mem, setMem] = React.useState<{ tabs: TabStub[]; lead: boolean }>({ tabs: [{ v: "pratica", label: "Pratica" }], lead: false });
  React.useEffect(() => setMem({ tabs: lastTabs(), lead: lastLead() }), []);
  return (
    <div className={s.root} aria-busy="true">
      <div className={s.listWrap} style={{ animation: "none" }}>
        <div className={s.head}>
          <h1 className={s.title}>Allievi</h1>
          <span aria-hidden style={{ width: 44, height: 44, flex: "none" }} />
          <span aria-hidden style={{ width: 44, height: 44, flex: "none" }} />
          <Btn variant="outline" className={s.headBtn} tabIndex={-1}>
            <IcoKey />
            <span className={s.label}>Chiave di accesso</span>
          </Btn>
          <Btn variant="primary" className={s.headBtn} tabIndex={-1}>
            <IcoPlus />
            <span className={s.label}>Nuovo allievo</span>
          </Btn>
        </div>
        <StudentsBodySkeleton tabs={mem.tabs} lead={mem.lead} />
      </div>
    </div>
  );
}
