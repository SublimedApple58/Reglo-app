"use client";

/**
 * Allievi v2 — le viste della lista (anteprime l-pratica, l-oggi,
 * l-ex, l-attesa, l-selezione). Righe in sola lettura: un tocco apre la scheda;
 * i soli bottoni sono le azioni che la vista chiede (Dai il via, Addebita,
 * Assegna quiz, Assegna nome).
 */

import * as React from "react";

import { Btn, Face, Row, Rows } from "@/components/agenda-v3/kit";
import { noticeShort, when, type LateCancellation } from "@/components/agenda-v3/LatePanel";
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
  type PhaseView,
  type QuizCtx,
  type Student,
} from "./model";
import { prefetchProfile } from "./profile-cache";
import { lastLead, lastTabs, type TabStub } from "./students-cache";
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
 *   Patentati, Ex allievi;
 * - TABELLA dove ci sono più dati da confrontare: Pratica (patente, ore, istruttore, da fare).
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
 * che apre la scheda di quell'allievo. «Pronti per l'esame» e «Guide da pagare» sono filtri: stanno nel
 * pulsante filtri (24/12/2026).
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
  filtered,
  order,
  quiz,
  granting,
  onGrant,
  onOpen,
}: {
  list: Student[];
  /** Ricerca o filtri accesi: il vuoto non vuol dire che non c'è nessuno. */
  filtered: boolean;
  order: StudentNameOrder;
  quiz: QuizCtx | null;
  granting: string | null;
  onGrant: (id: string) => void;
  onOpen: (id: string) => void;
}) {
  if (!list.length && filtered) return <Empty title="Nessun allievo con questi criteri" />;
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

/* ── Da fare ────────────────────────────────────────────────────────────── */

type TodayPart = "fascicoli" | "tardive";
/** Per la sessione: tornando in «Da fare» si ritrova la parte lasciata. */
let todayPart: TodayPart | null = null;

/** Due parti, fascicoli e cancellazioni tardive: filtro di secondo livello, liste sempre montate. */
export function TodayView({ gestionale, late, onLate, ...files }: FilesProps & { gestionale: boolean; /** `null` = non decide lui. */ late: LateCancellation[] | null; onLate: (id: string) => void }) {
  const nFiles = files.todo?.count ?? 0;
  // si apre dove c'è qualcosa da fare; poi comanda la scelta
  const [part, setPart] = React.useState<TodayPart>(() => todayPart ?? (gestionale && (nFiles || !late?.length) ? "fascicoli" : "tardive"));
  if (!late) return <FilesTodo {...files} />;
  const list = late.length ? (
    <DataList className={s.fadeIn}>
      {late.map((c) => {
        const name = c.studentName ? formatStoredName(c.studentName, files.order) : "Allievo";
        return (
          <DataRow
            key={c.id}
            face={<Face name={name} userId={c.studentId} size={48} />}
            title={name}
            sub={`Guida ${when(c.startsAt).toLowerCase()} · ${noticeShort(c).toLowerCase()}`}
            wrap="phone"
            chevron
            onClick={() => onLate(c.id)}
          />
        );
      })}
    </DataList>
  ) : (
    <Empty title="Niente da decidere" sub="Le guide annullate tardi e le assenze compaiono qui." />
  );
  if (!gestionale) return list;
  const pill = (k: TodayPart, label: string, n: number) => (
    <button
      type="button"
      className={cn(s.sub, part === k && s.subOn)}
      aria-pressed={part === k}
      onClick={() => {
        todayPart = k;
        setPart(k);
      }}
    >
      {label}
      <span className={s.num}>{n}</span>
    </button>
  );
  // un figlio solo: gli spazi tra pill e lista li decide `.subs`, non il corpo pagina
  return (
    <div>
      <div className={s.subs} role="group" aria-label="Da fare">
        {pill("fascicoli", "Fascicoli", nFiles)}
        {pill("tardive", "Cancellazioni tardive", late.length)}
      </div>
      <div className={s.part} hidden={part !== "fascicoli"}>
        <FilesTodo {...files} />
      </div>
      <div className={s.part} hidden={part !== "tardive"}>
        {list}
      </div>
    </div>
  );
}

type FilesProps = {
  todo: FascicoloTodo | null;
  failed: boolean;
  order: StudentNameOrder;
  onRetry: () => void;
  onOpen: (id: string) => void;
  onGiveGo: (people: TodoPerson[]) => void;
  onBlock: (p: TodoPerson) => void;
};

function FilesTodo({ todo, failed, order, onRetry, onOpen, onGiveGo, onBlock }: FilesProps) {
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

/** Quello che lo skeleton ricorda dell'ultima visita: fasi e card in cima. */
export type SkMemory = { tabs: TabStub[]; lead: boolean };
export const SK_DEFAULT: SkMemory = { tabs: [{ v: "pratica", label: "Pratica" }], lead: false };
export function skMemory(): SkMemory {
  return { tabs: lastTabs(), lead: lastLead() };
}

/** Capsula fantasma larga quanto la vera: stesso testo (trasparente) dentro la stessa classe. */
function SkPill({ label }: { label: string }) {
  return (
    <span
      aria-hidden
      className={cn(s.phx, "animate-[v2-pulse_1.4s_ease-in-out_infinite] [animation-delay:var(--sk-sync,0ms)]")}
      style={{ color: "transparent", background: "#f2f2f2", cursor: "default" }}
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
        {mem.tabs.map((t) => (
          <SkPill key={t.v} label={t.label} />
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
