"use client";

/**
 * Allievi v2 — le viste della lista (anteprime l-pratica, l-oggi, l-tardive,
 * l-ex, l-attesa, l-selezione). Righe in sola lettura: un tocco apre la scheda;
 * i soli bottoni sono le azioni che la vista chiede (Dai il via, Addebita,
 * Assegna quiz, Assegna nome).
 */

import * as React from "react";

import { Btn, Face, Row, Rows } from "@/components/agenda-v3/kit";
import { CloseGlyph } from "@/components/ui/v2/close-glyph";
import { DataBody, DataList, DataRow, DataSection, DataTable, PersonCell, type DataCol } from "@/components/ui/v2/data";
import { SkBar, SkBlock, SkCircle, SkList, SkTable, SkText, useSkSync } from "@/components/ui/skeleton-v2";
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

export function Empty({ title, sub }: { title: string; sub?: string }) {
  return (
    <div className={cn(s.empty, s.fadeIn)}>
      <b>{title}</b>
      {sub && <span>{sub}</span>}
    </div>
  );
}

/* ── gli allievi: lista o tabella ───────────────────────────────────────── */
/*
 * Regola unica (Tiziano, 24/12/2026; componenti in `components/ui/v2/data.tsx`):
 * - LISTA dove di ognuno conta un solo dato: In attesa (quando si è iscritto), Teoria (l'esame),
 *   Patentati, Pronti per l'esame (le ore), Guide da pagare (quante), Ex allievi;
 * - TABELLA dove ci sono più dati da confrontare: Pratica (patente, ore, istruttore, da fare) e
 *   Cancellazioni tardive (guida, cosa è successo, istruttore).
 * Sul telefono è sempre una lista.
 */

export type Selection = { selected: ReadonlySet<string>; onToggle: (id: string) => void };

/** «Mostra altri 50» in fondo; cambiando vista si riparte dai primi (il componente è della vista). */
function usePaged(total: number) {
  const [shown, setShown] = React.useState(PAGE);
  const more =
    total > shown ? (
      <div className={s.more}>
        <Btn variant="secondary" onClick={() => setShown((n) => n + PAGE)}>
          Mostra altri {Math.min(PAGE, total - shown)}
        </Btn>
      </div>
    ) : null;
  return { shown, more };
}

type RowFace = { sub: React.ReactNode; value?: React.ReactNode; strong?: boolean };

const StudentRow = React.memo(function StudentRow({
  st,
  order,
  look,
  selecting,
  on,
  onToggle,
  onOpen,
}: {
  st: Student;
  order: StudentNameOrder;
  look: (st: Student) => RowFace;
  selecting: boolean;
  on: boolean;
  onToggle: ((id: string) => void) | null;
  onOpen: (id: string) => void;
}) {
  const name = nameOf(st, order);
  const r = look(st);
  return (
    <DataRow
      face={<Face name={name} userId={st.id} size={48} />}
      title={name}
      sub={r.sub}
      value={r.value}
      strong={r.strong}
      select={onToggle ? { on, onToggle: () => onToggle(st.id), label: `Seleziona ${name}` } : undefined}
      onHover={selecting ? undefined : () => prefetchProfile(st.id)}
      onClick={() => (selecting && onToggle ? onToggle(st.id) : onOpen(st.id))}
    />
  );
});

function StudentList({
  list,
  order,
  look,
  select,
  onOpen,
  shape,
}: {
  list: Student[];
  order: StudentNameOrder;
  /** Stabile fra i disegni (fuori dal componente o in memo): le righe non si ridisegnano. */
  look: (st: Student) => RowFace;
  select?: Selection;
  onOpen: (id: string) => void;
  shape?: string;
}) {
  const { shown, more } = usePaged(list.length);
  const selecting = Boolean(select && select.selected.size > 0);
  return (
    <div className={s.fadeIn}>
      <DataList data-testid="students-list" shape={shape}>
        {list.slice(0, shown).map((st) => (
          <StudentRow
            key={st.id}
            st={st}
            order={order}
            look={look}
            selecting={selecting}
            on={select?.selected.has(st.id) ?? false}
            onToggle={select?.onToggle ?? null}
            onOpen={onOpen}
          />
        ))}
      </DataList>
      {more}
    </div>
  );
}

/** Riga grigia: la cosa urgente in nero, poi patente. */
function pathSub(st: Student, extra?: string | null, first?: string | null) {
  const todo = [first, urgentOf(st)].filter(Boolean).join(" · ");
  const rest = [st.licenseCategory ? pathLabel(st) : null, extra].filter(Boolean).join(" · ") || (todo ? "" : contactOf(st));
  return (
    <>
      {todo ? <span className="text-ink">{todo}</span> : null}
      {todo && rest ? " · " : null}
      {rest}
    </>
  );
}

/** Guide da pagare in parole, se ne ha. */
function unpaidOf(st: Student): string | null {
  const n = st.manualUnpaid ?? 0;
  if (n <= 0) return null;
  return st.manualUnpaidLabel || (n === 1 ? "1 guida da pagare" : `${n} guide da pagare`);
}

/** «Da fare» (Teoria e Pratica) dice anche quante guide ha da pagare (Tiziano, 24/12/2026): prima quelle, poi il resto. */
const theoryLook = (st: Student): RowFace => {
  const exam = theoryOf(st);
  return { sub: pathSub(st, null, unpaidOf(st)), value: exam.label, strong: exam.strong };
};
const hoursLook = (st: Student): RowFace => ({ sub: pathSub(st, null, unpaidOf(st)), value: hoursOf(st).label });
/** Pronti per l'esame: lo dice già la vista, sotto il nome basta la patente. */
const readyLook = (st: Student): RowFace => ({ sub: st.licenseCategory ? pathLabel(st) : contactOf(st), value: hoursOf(st).label });
const unpaidLook = (st: Student): RowFace => ({
  sub: [st.licenseCategory ? pathLabel(st) : null, st.bookingBlocked ? "prenotazioni bloccate" : null].filter(Boolean).join(" · ") || contactOf(st),
  // «da pagare» lo dice già la vista
  value: unpaidOf(st)?.replace(/ da pagare$/, ""),
  strong: true,
});

/** In Teoria prima gli esami che arrivano, dal più vicino; poi chi deve fissarlo, infine i passati. */
function byExam(list: Student[]) {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const rank = (st: Student) => {
    const at = st.theoryExamAt ? new Date(st.theoryExamAt).getTime() : NaN;
    return Number.isNaN(at) ? Number.MAX_SAFE_INTEGER - 1 : at < today ? Number.MAX_SAFE_INTEGER : at;
  };
  return [...list].sort((a, b) => rank(a) - rank(b));
}

export function PhaseList({
  phase,
  list,
  sort,
  order,
  instructors,
  select,
  onOpen,
  emptyTitle,
}: {
  phase: PhaseView;
  list: Student[];
  sort: "recent" | "name";
  order: StudentNameOrder;
  instructors: Map<string, string>;
  select?: Selection;
  onOpen: (id: string) => void;
  emptyTitle: string;
}) {
  const desktop = useIsDesktop();
  const rows = React.useMemo(() => (phase === "teoria" && sort === "recent" ? byExam(list) : list), [phase, sort, list]);
  if (!list.length) return <Empty title={emptyTitle} />;
  if (phase === "pratica" && desktop) return <PracticeTable list={list} order={order} instructors={instructors} select={select} onOpen={onOpen} />;
  return <StudentList list={rows} order={order} look={phase === "teoria" ? theoryLook : hoursLook} shape={phase === "pratica" ? "allievi-pratica-lista" : undefined} select={select} onOpen={onOpen} />;
}

/** Pronti per l'esame e Guide da pagare: liste, conta un solo dato. */
export function OpsList({ kind, list, order, select, onOpen }: { kind: LeadFilter; list: Student[]; order: StudentNameOrder; select?: Selection; onOpen: (id: string) => void }) {
  if (!list.length) return <Empty title={kind === "ready" ? "Nessuno pronto per l'esame" : "Nessuna guida da pagare"} />;
  // da pagare: prima chi ne ha di più
  const rows = kind === "unpaid" ? [...list].sort((a, b) => (b.manualUnpaid ?? 0) - (a.manualUnpaid ?? 0)) : list;
  return <StudentList list={rows} order={order} look={kind === "ready" ? readyLook : unpaidLook} select={select} onOpen={onOpen} />;
}

/** La Pratica: più dati da confrontare, quindi tabella con le colonne ordinabili. */
function PracticeTable({
  list,
  order,
  instructors,
  select,
  onOpen,
}: {
  list: Student[];
  order: StudentNameOrder;
  instructors: Map<string, string>;
  select?: Selection;
  onOpen: (id: string) => void;
}) {
  const { shown, more } = usePaged(list.length);
  const cols = React.useMemo(() => {
    const instructorOf = (st: Student) => (st.assignedInstructorId ? instructors.get(st.assignedInstructorId) ?? "" : "");
    // mai una colonna di soli vuoti: Istruttore e Da fare ci sono solo se servono a qualcuno
    const showInstructor = list.some((st) => instructorOf(st));
    const showTodo = list.some((st) => unpaidOf(st) || urgentOf(st));
    const c: Array<DataCol<Student>> = [
      {
        key: "name",
        label: "Allievo",
        width: showTodo ? "26%" : "34%",
        sortBy: (st) => nameOf(st, order).toLocaleLowerCase("it"),
        cell: (st) => (
          <PersonCell
            face={<Face name={nameOf(st, order)} userId={st.id} size={40} />}
            name={nameOf(st, order)}
            select={select ? { on: select.selected.has(st.id), onToggle: () => select.onToggle(st.id), label: `Seleziona ${nameOf(st, order)}` } : undefined}
          />
        ),
      },
      { key: "path", label: "Patente", width: "15%", muted: true, sortBy: (st) => (st.licenseCategory ? pathLabel(st) : "~"), cell: (st) => (st.licenseCategory ? pathLabel(st) : "—") },
      { key: "progress", label: "Ore di guida", width: "13%", sortBy: (st) => hoursOf(st).ratio, cell: (st) => <span className="tabular-nums">{hoursOf(st).label}</span> },
    ];
    if (showInstructor) c.push({ key: "instructor", label: "Istruttore", width: showTodo ? "17%" : undefined, muted: true, sortBy: (st) => instructorOf(st).toLocaleLowerCase("it") || "~", cell: (st) => instructorOf(st) || "—" });
    if (showTodo)
      c.push({
        key: "todo",
        label: "Da fare",
        // prima chi ha più guide da pagare, poi le altre urgenze
        sortBy: (st) => ((st.manualUnpaid ?? 0) > 0 ? -(st.manualUnpaid ?? 0) : urgentOf(st) ? 0 : 1),
        cell: (st) => {
          const unpaid = unpaidOf(st);
          if (unpaid) return unpaid;
          const todo = urgentOf(st);
          if (!todo) return null;
          return (
            <>
              {isGoodNews(st) ? <span aria-hidden className={cn(s.okDot, "mr-2 inline-block align-middle")} /> : null}
              {todo}
            </>
          );
        },
        sub: (st) => (unpaidOf(st) ? urgentOf(st) : null),
      });
    return c;
  }, [list, order, instructors, select]);
  return (
    <div className={s.fadeIn}>
      <DataTable
        testId="students-table"
        shape="allievi-pratica"
        cols={cols}
        rows={list}
        rowKey={studentKey}
        limit={shown}
        onRow={(st) => onOpen(st.id)}
        onHover={(st) => prefetchProfile(st.id)}
        select={select}
      />
      {more}
    </div>
  );
}
const studentKey = (st: Student) => st.id;

/** Una buona notizia (pronto per l'esame): il pallino lime davanti, il solo accento della riga. */
function isGoodNews(st: Student) {
  return !st.bookingBlocked && !st.neverAccessed && Boolean(st.examReady) && st.studentPhase === "PRATICA";
}

/** La cosa urgente della riga (blocco, mai entrato, pronto per l'esame); le guide da pagare le dice `unpaidOf`, prima di questa. */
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
    <div className={s.fadeIn}>
      <DataList>
        {list.map((st) => {
          const name = nameOf(st, order);
          return (
            <DataRow
              key={st.id}
              face={<Face name={name} userId={st.id} size={48} />}
              title={name}
              sub={`Iscritto il ${dayMonth(st.createdAt)}${st.licenseCategory ? ` · ${pathLabel(st)}` : ""}`}
              onHover={() => prefetchProfile(st.id)}
              onClick={() => onOpen(st.id)}
              action={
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
              }
            />
          );
        })}
      </DataList>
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
  const person = (p: TodoPerson, sub: React.ReactNode, action?: React.ReactNode) => {
    const name = formatStudentName(p, order) || p.name;
    return <DataRow key={p.studentId} face={<Face name={name} size={48} />} title={name} sub={sub} action={action} onClick={() => onOpen(p.studentId)} />;
  };
  return (
    <DataBody className={cn("!mt-0", s.fadeIn)}>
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
      <DataSection title="Pronti" n={ready.length}>
        <DataList>
          {ready.map((p) =>
            person(
              p,
              "Fascicolo completo",
              <Btn variant="secondary" className={s.smBtn} onClick={() => onGiveGo([p])}>
                Dai il via
              </Btn>,
            ),
          )}
        </DataList>
      </DataSection>
      <DataSection title="Da guardare" n={toReview.length}>
        <DataList>{toReview.map((p) => person(p, p.reason))}</DataList>
      </DataSection>
      <DataSection title="In scadenza" n={expiring.length}>
        <DataList>{expiring.map((p) => person(p, <span className={p.strong ? s.strong : undefined}>{`${p.what} · ${p.when}`}</span>))}</DataList>
      </DataSection>
      <DataSection title="Via in sospeso" n={notReady.length}>
        <DataList>{notReady.map((p) => person(p, p.what))}</DataList>
      </DataSection>
      <DataSection title="In attesa dell'allievo" n={sentBack.length}>
        <DataList>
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
        </DataList>
      </DataSection>
    </DataBody>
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
  const personCol = <T extends { studentId: string; studentName: string | null }>(sub?: (c: T) => string | null): DataCol<T> => ({
    key: "name",
    label: "Allievo",
    width: "28%",
    sortBy: (c) => nameOfLate(c.studentName).toLocaleLowerCase("it"),
    cell: (c) => <PersonCell face={<Face name={nameOfLate(c.studentName)} userId={c.studentId} size={40} />} name={nameOfLate(c.studentName)} sub={sub?.(c)} />,
  });
  const when = (iso: string) => `${cap(dayShort(iso))}, ${hm(iso)}`;
  const outcome = (c: DecidedLate) => (c.creditRefunded ? "Credito restituito" : DECIDED[c.action]);
  const face = (c: { studentId: string; studentName: string | null }) => <Face name={nameOfLate(c.studentName)} userId={c.studentId} size={48} />;
  return (
    <DataBody className={cn("!mt-0", s.fadeIn)}>
      <DataSection title="Da decidere" n={items.length}>
        {desktop ? (
          <DataTable<LateCancellation>
            testId="late-table"
            rows={items}
            rowKey={(c) => c.id}
            isOn={(c) => openId === c.id}
            onRow={onDetail}
            cols={[
              personCol((c) => (c.studentLateCancellationsCount > 1 ? `${c.studentLateCancellationsCount} in 4 settimane` : null)),
              { key: "when", label: "Guida", width: "24%", sortBy: (c) => c.startsAt, cell: (c) => when(c.startsAt), sub: (c) => `${lessonType(c.lessonType)} · ${c.durationMinutes} min` },
              {
                key: "what",
                label: "Cosa è successo",
                width: "28%",
                sortBy: happened,
                cell: happened,
                sub: (c) => (c.kind === "no_show" ? (c.creditApplied ? "Coperta da credito" : "Guida persa") : [minNotice(c), c.creditApplied ? "coperta da credito" : null].filter(Boolean).join(" · ")),
              },
              { key: "instructor", label: "Istruttore", muted: true, sortBy: (c) => c.instructorName ?? "~", cell: (c) => c.instructorName ?? "—" },
            ]}
          />
        ) : (
          <DataList>
            {items.map((c) => (
              <DataRow key={c.id} face={face(c)} title={nameOfLate(c.studentName)} sub={`${when(c.startsAt)} · ${happened(c).toLowerCase()}`} on={openId === c.id} onClick={() => onDetail(c)} />
            ))}
          </DataList>
        )}
      </DataSection>
      <DataSection title="Decise" n={decided.length}>
        {desktop ? (
          <DataTable<DecidedLate>
            rows={decided}
            rowKey={(c) => c.id}
            onRow={(c) => onOpen(c.studentId)}
            cols={[
              personCol(),
              { key: "when", label: "Guida", width: "24%", sortBy: (c) => c.startsAt, cell: (c) => when(c.startsAt) },
              { key: "what", label: "Cosa è successo", width: "28%", cell: (c) => (c.kind === "no_show" ? "Assente, senza disdetta" : "Annullata in ritardo") },
              { key: "outcome", label: "Decisione", muted: true, sortBy: outcome, cell: outcome },
            ]}
          />
        ) : (
          <DataList>
            {decided.map((c) => (
              <DataRow
                key={c.id}
                face={face(c)}
                title={nameOfLate(c.studentName)}
                sub={`${when(c.startsAt)} · ${c.kind === "no_show" ? "assente" : "annullata in ritardo"} · ${outcome(c).toLowerCase()}`}
                onClick={() => onOpen(c.studentId)}
              />
            ))}
          </DataList>
        )}
      </DataSection>
    </DataBody>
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
    <DataBody className={cn("!mt-0", s.fadeIn)}>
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
      <DataList>
        {rows.map((r) => {
          const name = r.name ? formatStoredName(r.name, order) : null;
          const left = `Uscito il ${dayMonth(r.leftAt)}`;
          return (
            <DataRow
              key={r.userId}
              face={name ? <Face name={name} userId={r.userId} size={48} /> : <span className="grid size-12 place-items-center rounded-full bg-[#f2f2f2] text-[16px] text-ink-2">?</span>}
              title={name ?? "Senza nome"}
              sub={name ? [left, REASON[r.reason] ?? null].filter(Boolean).join(" · ") : r.lastLessonAt ? `Ultima guida il ${dayMonth(r.lastLessonAt)}` : left}
              action={
                name ? undefined : (
                  <Btn variant="secondary" className={s.smBtn} onClick={() => onOpen(r.userId)}>
                    Assegna nome
                  </Btn>
                )
              }
              value={r.unpaidCount > 0 ? (r.unpaidCount === 1 ? "1 guida da pagare" : `${r.unpaidCount} guide da pagare`) : "In pari"}
              strong={r.unpaidCount > 0}
              on={openId === r.userId}
              onHover={() => onHover?.(r.userId)}
              onClick={() => onOpen(r.userId)}
            />
          );
        })}
      </DataList>
    </DataBody>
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

/** La Pratica vuota: tabella sul desktop, lista sul telefono (la vista con cui si apre la pagina). */
export function ListSkeleton() {
  const desktop = useIsDesktop();
  if (desktop)
    return (
      <SkTable
        shape="allievi-pratica"
        rows={9}
        cols={[
          { label: "Allievo", width: "26%" },
          { label: "Patente", width: "15%" },
          { label: "Ore di guida", width: "13%" },
          { label: "Istruttore", width: "17%" },
          { label: "Da fare" },
        ]}
      />
    );
  return <SkList shape="allievi-pratica-lista" n={10} value />;
}

function GroupSkeleton() {
  return (
    <DataSection head={<SkText w={110} line={24} h={16} />}>
      <SkList n={4} />
    </DataSection>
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
      <DataBody>
        <ListSkeleton />
      </DataBody>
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
