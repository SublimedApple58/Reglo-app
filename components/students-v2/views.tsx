"use client";

/**
 * Allievi v2 — le viste della lista (anteprime l-pratica, l-oggi, l-tardive,
 * l-ex, l-attesa, l-selezione). Righe in sola lettura: un tocco apre la scheda;
 * i soli bottoni sono le azioni che la vista chiede (Dai il via, Addebita,
 * Assegna quiz, Assegna nome).
 */

import * as React from "react";

import { Btn, Face, IcoChev, IcoDots, IcoFilters, IcoPlus, IconBtn } from "@/components/agenda-v3/kit";
import { SkBar, SkCircle } from "@/components/ui/skeleton-v2";
import type { FormerStudentRow } from "@/lib/actions/autoscuole-former-students.actions";
import type { FascicoloTodo, TodoPerson } from "@/lib/autoscuole/fascicolo/todo";
import { formatStoredName, formatStudentName, type StudentNameOrder } from "@/lib/autoscuole/student-name-order";
import { cn } from "@/lib/utils";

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
import { lastTabs, type TabStub } from "./students-cache";
import s from "./students.module.css";

const PAGE = 50;

const CheckMark = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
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
  selecting,
  selected,
  onToggle,
  onOpen,
  emptyTitle,
}: {
  phase: PhaseView;
  list: Student[];
  order: StudentNameOrder;
  instructors: Map<string, string>;
  selecting: boolean;
  selected: ReadonlySet<string>;
  onToggle: (id: string) => void;
  onOpen: (id: string) => void;
  emptyTitle: string;
}) {
  const [shown, setShown] = React.useState(PAGE);
  React.useEffect(() => setShown(PAGE), [phase]);
  if (!list.length) return <Empty title={emptyTitle} />;
  const visible = list.slice(0, shown);
  return (
    <div className={cn(s.list, selecting && s.sel, s.fadeIn)}>
      {visible.map((st) => (
        <StudentRow
          key={st.id}
          st={st}
          phase={phase}
          order={order}
          instructors={instructors}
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

const StudentRow = React.memo(function StudentRow({
  st,
  phase,
  order,
  instructors,
  selecting,
  on,
  onToggle,
  onOpen,
}: {
  st: Student;
  phase: PhaseView;
  order: StudentNameOrder;
  instructors: Map<string, string>;
  selecting: boolean;
  on: boolean;
  onToggle: (id: string) => void;
  onOpen: (id: string) => void;
}) {
  const name = nameOf(st, order);
  const todo = todoOf(st);
  // Riga del mobile: volto, nome e UNA riga (patente · istruttore · avanzamento), più la cosa da fare in nero.
  const progress =
    phase === "teoria" ? theoryOf(st).label : phase === "attesa" ? `Iscritto il ${dayMonth(st.createdAt)}` : hoursOf(st).label;
  const line = [rowSub(st, instructors), progress].filter(Boolean).join(" · ");
  return (
    <button
      type="button"
      className={s.lrow}
      aria-pressed={selecting ? on : undefined}
      onPointerEnter={selecting ? undefined : () => prefetchProfile(st.id)}
      onClick={() => (selecting ? onToggle(st.id) : onOpen(st.id))}
    >
      {selecting && <span className={cn(s.cb, on && s.cbOn)}>{on && <CheckMark />}</span>}
      <Face name={name} size={48} />
      <span style={{ minWidth: 0 }}>
        <span className={s.nm} style={{ display: "block" }}>
          {name}
        </span>
        <span className={s.sub} style={{ display: "block" }}>
          {todo ? <span className={cn(todo.strong && s.subTodo)}>{todo.label}</span> : null}
          {todo && line ? " · " : null}
          {line || (todo ? null : " ")}
        </span>
      </span>
      <IcoChev className={s.chev} />
    </button>
  );
});

/* ── Testa della lista: la card protagonista e due secondarie (gerarchia del mobile) ── */

export type LeadTarget = { kind: "student"; id: string } | { kind: "view"; view: string };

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

/**
 * La cosa più importante della pagina, come la card dell'esame in cima agli Allievi del mobile:
 * esame di teoria più vicino → pronti per l'esame → guide da pagare → allievi in guida.
 */
export function StudentsLead({
  students,
  order,
  side,
  onGo,
}: {
  students: Student[];
  order: StudentNameOrder;
  /** le due card secondarie: le prime fasi «da guardare» della pagina (oggi, in attesa, tardive, teoria) */
  side: Array<{ v: string; label: string; n: number | null }>;
  onGo: (t: LeadTarget) => void;
}) {
  const lead = React.useMemo(() => {
    const exam = soonestExam(students);
    if (exam) {
      const first = nameOf(exam.st, order).split(" ")[0];
      return {
        art: "/images/3d/esame-3d.png",
        title: `${first} all’esame di teoria ${examWhen(exam.at)}`,
        sub: [rowSub(exam.st, new Map()), "esame di teoria"].filter(Boolean).join(" · "),
        cta: "Apri la scheda",
        go: { kind: "student", id: exam.st.id } as LeadTarget,
      };
    }
    const ready = students.filter((st) => st.examReady && st.studentPhase === "PRATICA");
    if (ready.length) {
      return {
        art: "/images/v2/3d/certificato@3x.png",
        title: ready.length === 1 ? `${nameOf(ready[0], order)} è pronto per l’esame` : `${ready.length} allievi pronti per l’esame`,
        sub: "Hanno finito le ore obbligatorie di guida",
        cta: ready.length === 1 ? "Apri la scheda" : "Vedi la pratica",
        go: (ready.length === 1 ? { kind: "student", id: ready[0].id } : { kind: "view", view: "pratica" }) as LeadTarget,
      };
    }
    const unpaid = students.filter((st) => (st.manualUnpaid ?? 0) > 0);
    const n = unpaid.reduce((sum, st) => sum + (st.manualUnpaid ?? 0), 0);
    if (n) {
      return {
        art: "/images/v2/3d/biglietto@3x.png",
        title: n === 1 ? "1 guida da pagare" : `${n} guide da pagare`,
        sub: unpaid.length === 1 ? `Di ${nameOf(unpaid[0], order)}` : `Di ${unpaid.length} allievi`,
        cta: "Vedi chi",
        go: { kind: "view", view: "pratica" } as LeadTarget,
      };
    }
    const driving = students.filter((st) => st.studentPhase === "PRATICA").length;
    return {
      art: "/images/v2/3d/persone@3x.png",
      title: driving === 1 ? "1 allievo in guida" : `${driving} allievi in guida`,
      sub: "Nessun esame vicino e niente da pagare",
      cta: "Vedi la pratica",
      go: { kind: "view", view: "pratica" } as LeadTarget,
    };
  }, [students, order]);

  const SIDE_ART: Record<string, string> = {
    oggi: "/images/v2/3d/calendario@3x.png",
    attesa: "/images/v2/3d/clessidra@3x.png",
    tardive: "/images/v2/3d/barriera@3x.png",
    teoria: "/images/v2/3d/libri@3x.png",
  };

  return (
    <div className={s.lead}>
      <button type="button" className={s.leadMain} onClick={() => onGo(lead.go)}>
        <img src={lead.art} alt="" className={s.leadArt} draggable={false} />
        <span className={s.leadTx}>
          <span className={s.leadTitle}>{lead.title}</span>
          <span className={s.leadSub}>{lead.sub}</span>
        </span>
        <span className={s.leadCta}>{lead.cta}</span>
      </button>
      {side.slice(0, 2).map((c) => (
        <button key={c.v} type="button" className={s.leadSide} onClick={() => onGo({ kind: "view", view: c.v })}>
          <img src={SIDE_ART[c.v] ?? SIDE_ART.oggi} alt="" className={s.leadSideArt} draggable={false} />
          <span className={cn(s.leadN, s.num)}>{c.n === null ? <SkBar w={28} h={24} /> : c.n}</span>
          <span className={s.leadSideLabel}>{c.label}</span>
        </button>
      ))}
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
                variant="primary"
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

const WEEKDAY_DATE = (iso: string) => {
  const d = new Date(iso);
  const day = d.toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" });
  const time = d.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
  return `${day}, ${time}`;
};
const notice = (c: LateCancellation) => {
  if (c.kind === "no_show") return "non si è presentato";
  if (c.timeDeltaMinutes == null) return "annullata in ritardo";
  const m = Math.abs(c.timeDeltaMinutes);
  const h = Math.floor(m / 60);
  return h > 0 ? `annullata ${h === 1 ? "1 ora" : `${h} ore`} prima` : `annullata ${m} minuti prima`;
};

const DECIDED: Record<string, string> = {
  charged: "Addebitata",
  dismissed: "Non addebitata",
};

export function LateView({
  items,
  decided = [],
  order,
  busy,
  onResolve,
  onOpen,
}: {
  items: LateCancellation[];
  /** Già decise, ultimi 60 giorni: sola lettura, un tocco apre la scheda. */
  decided?: DecidedLate[];
  order: StudentNameOrder;
  busy: string | null;
  onResolve: (id: string, action: "charge" | "dismiss") => void;
  onOpen: (id: string) => void;
}) {
  if (!items.length && !decided.length) return <Empty title="Tutto in ordine" sub="Nessuna cancellazione tardiva da decidere." />;
  return (
    <div className={cn(s.list, s.fadeIn)}>
      {items.length > 0 && (
        <div className={s.grp} style={{ marginTop: 28 }}>
          <b>Da decidere</b>
          <span className={s.num}>{items.length}</span>
        </div>
      )}
      {items.map((c) => {
        const name = c.studentName ? formatStoredName(c.studentName, order) : "Allievo sconosciuto";
        const extra = [
          c.studentLateCancellationsCount > 1 ? `${c.studentLateCancellationsCount} tardive in 4 settimane` : null,
          c.creditApplied ? "coperta da credito" : null,
        ].filter(Boolean);
        return (
          <div
            key={c.id}
            className={cn(s.trow, s.trowClick)}
            style={{ gridTemplateColumns: "40px minmax(0,1fr) auto" }}
            role="button"
            tabIndex={0}
            onClick={() => onOpen(c.studentId)}
            onKeyDown={(e) => (e.key === "Enter" ? onOpen(c.studentId) : undefined)}
          >
            <Face name={name} size={48} />
            <span style={{ minWidth: 0 }}>
              <span className={s.nm} style={{ display: "block" }}>
                {name}
              </span>
              <span className={s.sub} style={{ display: "block" }}>
                Guida di {WEEKDAY_DATE(c.startsAt)} · {notice(c)}
                {extra.length ? ` · ${extra.join(" · ")}` : ""}
              </span>
            </span>
            <span className={s.trowActs} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
              <Btn variant="secondary" className={s.smBtn} disabled={busy === c.id} onClick={() => onResolve(c.id, "dismiss")}>
                {c.creditApplied ? "Restituisci il credito" : "Non addebitare"}
              </Btn>
              <Btn variant="primary" className={s.smBtn} loading={busy === c.id} onClick={() => onResolve(c.id, "charge")}>
                {c.creditApplied ? "Trattieni il credito" : "Addebita"}
              </Btn>
            </span>
          </div>
        );
      })}
      {decided.length > 0 && (
        <>
          <div className={s.grp}>
            <b>Decise</b>
            <span className={s.num}>{decided.length}</span>
          </div>
          {decided.map((c) => {
            const name = c.studentName ? formatStoredName(c.studentName, order) : "Allievo sconosciuto";
            const what = c.kind === "no_show" ? "assente" : "annullata in ritardo";
            const outcome = c.creditRefunded ? "Credito restituito" : DECIDED[c.action];
            return (
              <button
                key={c.id}
                type="button"
                className={cn(s.trow, s.trowClick)}
                style={{ gridTemplateColumns: "40px minmax(0,1fr) auto", width: "100%", textAlign: "left" }}
                onClick={() => onOpen(c.studentId)}
              >
                <Face name={name} size={48} />
                <span style={{ minWidth: 0 }}>
                  <span className={s.nm} style={{ display: "block" }}>
                    {name}
                  </span>
                  <span className={s.sub} style={{ display: "block" }}>
                    Guida di {WEEKDAY_DATE(c.startsAt)} · {what}
                  </span>
                </span>
                <span className={s.state}>{outcome}</span>
              </button>
            );
          })}
        </>
      )}
    </div>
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

/* ── skeleton: la stessa impalcatura delle righe vere ───────────────────── */

export function ListSkeleton() {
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

/** Mentre arriva il codice della pagina: testata, fasi e righe vere, vuote. */
export function StudentsPageSkeleton() {
  // sul server (il fallback di next/dynamic si disegna anche lì) niente localStorage
  const [tabs, setTabs] = React.useState<TabStub[]>([{ v: "pratica", label: "Pratica" }]);
  React.useEffect(() => setTabs(lastTabs()), []);
  return (
    <div className={s.root} aria-busy="true">
      <div className={s.head}>
        <h1 className={s.title}>Allievi</h1>
        <span aria-hidden style={{ width: 44, height: 44, flex: "none" }} />
        <Btn variant="outline" className={s.headBtn} tabIndex={-1}>
          <IcoFilters />
          <span className={s.label}>Filtri</span>
        </Btn>
        <IconBtn label="Altro" className={s.headIcon} tabIndex={-1}>
          <IcoDots />
        </IconBtn>
        <Btn variant="primary" className={s.headBtn} tabIndex={-1}>
          <IcoPlus />
          <span className={s.label}>Nuovo allievo</span>
        </Btn>
      </div>
      <div className={s.phases}>
        {tabs.map((t) => (
          <span key={t.v} className={cn(s.phx, t.v === "pratica" && s.on, t.right && s.phRight)}>
            {t.label}
            <SkBar w={14} h={12} style={{ alignSelf: "center" }} />
          </span>
        ))}
      </div>
      <ListSkeleton />
    </div>
  );
}
