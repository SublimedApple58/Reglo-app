"use client";

/**
 * Allievi v2, scheda allievo: vista «Quiz» e «Sala quiz» (piano plans/ui/003-allievi-v2.md,
 * fase 5; rifatta nel piano 005 il 21/12/2026): in cima la preparazione alla
 * teoria come unico protagonista, simulazioni e domande in righe calme; «Da
 * rivedere» = card con l'icona 3D del capitolo (`quiz-chapter-icons.ts`), poi le
 * simulazioni e «In sala quiz» (pannello con codice e schede, solo titolare).
 *
 * Una GET (`/api/autoscuole/students/[id]/quiz`, dettaglio e sala quiz in
 * parallelo sul server), avviata quando la scheda si apre e tenuta in cache
 * per allievo: tornando sulla tab i dati ci sono già.
 */

import { EmptyState } from "@/components/ui/v2";
import * as React from "react";
import { Btn, styles as kit } from "@/components/agenda-v3/kit";
import type { StudentQuizDetail } from "@/components/pages/Autoscuole/StudentQuizPanel";
import { quizChapterIconSrc } from "@/lib/autoscuole/quiz-chapter-icons";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { regenerateStudentQuizCode, regenerateStudentSchede } from "@/lib/actions/sala-quiz.actions";
import { cn } from "@/lib/utils";
import { Layer, type LayerState } from "./ProfileDialog";
import { DataList, DataRow } from "@/components/ui/v2/data";
import dl from "./dialog.module.css";
import t from "../tabs.module.css";

type Sala = { code: string | null; schede: { regeneratedAt?: string | null; done: number; total: number } | null } | null;
type TheoryLesson = {
  blockId: string;
  startsAt: string;
  endsAt: string;
  instructor: { id: string; name: string };
  chapter?: { chapterNumber: number; title: string } | null;
  topics?: { chapterNumber: number; title: string; topics: { title: string }[] }[];
  aulaQuiz?: { correctCount: number; totalQuestions: number } | null;
  presence?: { source: "aula_checkin" | "aula_qr" | "manual"; markedAt: string | null; markedBy: { name: string } | null };
};
type QuizData = { detail: StudentQuizDetail | null; sala: Sala; theoryLessons?: TheoryLesson[]; theoryNoShows?: number };

const cache = new Map<string, { data?: QuizData | null; inflight?: Promise<QuizData | null> }>();
export function loadQuiz(studentId: string, force = false) {
  const e = cache.get(studentId) ?? {};
  cache.set(studentId, e);
  if (e.inflight && !force) return e.inflight;
  e.inflight = fetch(`/api/autoscuole/students/${studentId}/quiz`, { cache: "no-store" })
    .then((r) => r.json().catch(() => null))
    .then((r: { success?: boolean; data?: QuizData } | null) => {
      e.data = r?.success && r.data ? r.data : null;
      return e.data;
    })
    .catch(() => (e.data = null))
    .finally(() => {
      e.inflight = undefined;
    });
  return e.inflight;
}
/** Lo legge la scheda, una volta: vista e sotto-viste ricevono gli stessi dati. */
export function useQuiz(studentId: string) {
  const [v, setV] = React.useState<QuizData | null | undefined>(() => cache.get(studentId)?.data);
  React.useEffect(() => {
    let live = true;
    void loadQuiz(studentId).then((x) => live && setV(x));
    return () => {
      live = false;
    };
  }, [studentId]);
  const reload = () => loadQuiz(studentId, true).then(setV);
  return { data: v, reload };
}
export type Quiz = ReturnType<typeof useQuiz>;

const MON = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"];
const MONTHS = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
const pad = (n: number) => String(n).padStart(2, "0");
// «1.240»: in italiano `toLocaleString` non mette il punto sotto le 5 cifre
const n = (x: number) => String(Math.round(x)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
function when(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const y = new Date(today);
  y.setDate(today.getDate() - 1);
  const time = `${d.getHours()}:${pad(d.getMinutes())}`;
  if (d.toDateString() === today.toDateString()) return `Oggi, ${time}`;
  if (d.toDateString() === y.toDateString()) return `Ieri, ${time}`;
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${d.getFullYear() !== today.getFullYear() ? ` ${d.getFullYear()}` : ""}, ${time}`;
}
const DAYS = ["Domenica", "Lunedì", "Martedì", "Mercoledì", "Giovedì", "Venerdì", "Sabato"];
const hhmm = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

/**
 * REG-1004 — «Lezioni di teoria»: le presenze confermate, in sola lettura (si cambiano
 * dalla lezione in agenda). Le ultime tre, poi «Vedi tutte» allarga sul posto.
 */
/** Lezioni v2 (anteprima 09): da dove viene la presenza, in due righe a destra. */
function presenceLines(l: TheoryLesson): [string, string] | null {
  const p = l.presence;
  if (!p) return null;
  const at = p.markedAt ? hhmm(new Date(p.markedAt)) : null;
  const quiz = l.aulaQuiz ? `quiz ${l.aulaQuiz.correctCount} su ${l.aulaQuiz.totalQuestions}` : null;
  if (p.source === "aula_checkin") return ["In aula col QR", [at && `alle ${at}`, quiz].filter(Boolean).join(" · ")];
  if (p.source === "aula_qr") return ["Dal quiz in aula", [at && `entrato alle ${at}`, quiz].filter(Boolean).join(" · ")];
  return ["Appello", p.markedBy?.name ? `segnato da ${p.markedBy.name}` : quiz ?? ""];
}

/** Il titolo della riga: l'argomento con più tempo (regola di §3.9: un tema solo del capitolo → il tema). */
function lessonTitle(l: TheoryLesson): { title: string; number: number | null } {
  const top = l.topics?.[0];
  if (top) return { title: top.topics.length === 1 ? top.topics[0].title : top.title, number: top.chapterNumber };
  if (l.chapter) return { title: l.chapter.title, number: l.chapter.chapterNumber };
  return { title: "Lezione di teoria", number: null };
}

function TheoryLessons({ lessons, noShows = 0, first = false }: { lessons: TheoryLesson[]; noShows?: number; first?: boolean }) {
  const [all, setAll] = React.useState(false);
  if (!lessons.length) return null;
  const now = new Date().getFullYear();
  const shown = all ? lessons : lessons.slice(0, 3);
  return (
    <>
      <div className={t.qzHead} style={first ? { marginTop: 0 } : undefined}>
        <h3 className={t.qzTitle} style={{ margin: 0 }}>
          Lezioni seguite · {lessons.length}
        </h3>
        {noShows > 0 && (
          <span className={t.qzHeadNote}>
            {noShows === 1 ? "1 volta ha detto «ci sarò» e non è venuto" : `${noShows} volte ha detto «ci sarò» e non è venuto`}
          </span>
        )}
      </div>
      <DataList>
        {shown.map((l) => {
          const a = new Date(l.startsAt);
          const { title, number } = lessonTitle(l);
          const icon = number ? quizChapterIconSrc(number) : null;
          const lines = presenceLines(l);
          const day = `${DAYS[a.getDay()]} ${a.getDate()} ${MONTHS[a.getMonth()]}${a.getFullYear() !== now ? ` ${a.getFullYear()}` : ""}`;
          return (
            <DataRow
              key={l.blockId}
              // eslint-disable-next-line @next/next/no-img-element
              face={icon ? <img src={icon} alt="" width={44} height={44} style={{ objectFit: "contain" }} /> : undefined}
              title={title}
              sub={`${day}, ${hhmm(a)} · ${l.instructor.name}`}
              value={
                lines ? (
                  <span className={t.qzPresence}>
                    <b>{lines[0]}</b>
                    {lines[1] ? <small>{lines[1]}</small> : null}
                  </span>
                ) : undefined
              }
            />
          );
        })}
      </DataList>
      {lessons.length > 3 && !all && (
        <div style={{ marginTop: 16 }}>
          <Btn variant="secondary" onClick={() => setAll(true)}>
            Vedi tutte
          </Btn>
        </div>
      )}
    </>
  );
}

const minutes = (a: string, b: string | null) => (b ? Math.max(1, Math.round((new Date(b).getTime() - new Date(a).getTime()) / 60_000)) : null);

export function QuizTab({
  quiz,
  firstName,
  theoryEnabled,
  hasSeat,
  onSala,
  onGrantSeat,
  granting,
  canGrant,
  onlyTheoryLessons = false,
}: {
  quiz: Quiz;
  /** REG-1004: l'allievo non fa quiz ma ha seguito lezioni di teoria: il tab mostra solo quelle. */
  onlyTheoryLessons?: boolean;
  firstName: string;
  /** null finché non si sa (skeleton). */
  theoryEnabled: boolean | null;
  hasSeat: boolean;
  /** Apre «Sala quiz» (codice e schede). */
  onSala: () => void;
  onGrantSeat: () => void;
  granting: boolean;
  canGrant: boolean;
}) {
  const { data } = quiz;
  const d = data?.detail ?? null;

  if (onlyTheoryLessons || (theoryEnabled === false && data?.theoryLessons?.length))
    return (
      <div className={cn(t.pane, t.qzFade)}>
        <TheoryLessons first lessons={data?.theoryLessons ?? []} noShows={data?.theoryNoShows} />
      </div>
    );
  if (theoryEnabled === false)
    return (
      <div className={t.pane}>
        <p className={t.empty}>La fase di teoria non è attiva nell&apos;autoscuola: qui non c&apos;è niente da vedere.</p>
      </div>
    );
  if (data !== undefined && theoryEnabled !== null && !hasSeat && !d?.hasQuizAccess)
    return (
      <div className={t.pane}>
        <EmptyState
          icon="libri"
          title="Senza licenza quiz"
          text={`${firstName} potrà esercitarsi dall'app quando gliela assegni.`}
          action={
            canGrant ? (
              <Btn variant="secondary" size="lg" loading={granting} onClick={onGrantSeat}>
                Assegna la licenza
              </Btn>
            ) : undefined
          }
        />
        <TheoryLessons lessons={data?.theoryLessons ?? []} noShows={data?.theoryNoShows} />
      </div>
    );
  if (data === undefined || theoryEnabled === null) return null; // lo skeleton lo tiene la scheda (`Reveal`)
  if (!d) return <p className={t.empty}>Non siamo riusciti a leggere i quiz. Riprova tra poco.</p>;

  const exams = d.recentSessions.filter((s) => s.mode === "EXAM" && s.completedAt).slice(0, 4);
  const weak = [...d.weakChapters].sort((a, b) => a.correctRate - b.correctRate).slice(0, 5);
  const showSala = Boolean(data?.sala?.code);
  const salaSessions = d.recentSessions.filter((s) => s.mode === "AULA").length;

  const ready = d.readinessScore;
  return (
    <div className={cn(t.pane, t.qzFade)}>
      {/* un solo protagonista: la preparazione; gli altri numeri in righe calme (sul desktop in una riga sola) */}
      <div className={t.qzTop}>
      <div className={t.qzHero}>
        <div className={t.qzHeroTop}>
          <b className={t.qzBig}>{ready}%</b>
          <span>Preparazione alla teoria</span>
        </div>
        <span className={t.qzBar} aria-hidden>
          <i style={{ transform: `scaleX(${Math.min(100, Math.max(0, ready)) / 100})` }} />
        </span>
      </div>
      <div className={t.qzRows}>
        <div className={t.qzRow}>
          <span>Simulazioni d&apos;esame</span>
          <b>
            {d.examsTaken ? `${n(d.examsTaken)} · ${d.examsPassed} ${d.examsPassed === 1 ? "passata" : "passate"}` : "0"}
          </b>
        </div>
        <div className={t.qzRow}>
          <span>Domande fatte</span>
          <b>
            {n(d.coverage.attemptedCount)} di {n(d.coverage.totalQuestions)}
          </b>
        </div>
      </div>
      </div>

      {d.totalSessions === 0 ? (
        <EmptyState
          icon="libri"
          className="mt-6"
          title="Ancora nessun quiz"
          text={`Quando ${firstName} inizia a esercitarsi, qui trovi gli argomenti da rivedere e le simulazioni.`}
        />
      ) : (
        <>
          <h3 className={t.qzTitle}>Da rivedere</h3>
          {weak.length ? (
            <div className={cn(t.qzGrid, dl.grid3)}>
              {weak.map((c) => {
                const pct = Math.round(c.correctRate);
                return (
                  <div key={c.chapterNumber} className={t.qzCard}>
                    <div className={t.qzPhoto}>
                      {quizChapterIconSrc(c.chapterNumber) ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={quizChapterIconSrc(c.chapterNumber)!} alt="" className={t.qzIcon} draggable={false} />
                      ) : null}
                    </div>
                    <div className={t.qzName}>{c.description}</div>
                    <div className={t.qzPct}>{pct}% di risposte giuste</div>
                    <span className={t.qzThin} aria-hidden>
                      <i style={{ transform: `scaleX(${pct / 100})` }} />
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className={t.empty}>Nessun argomento indietro: {firstName} va bene su tutto.</p>
          )}

          <h3 className={t.qzTitle}>Simulazioni</h3>
          <DataList>
            {exams.map((s) => {
              const min = minutes(s.startedAt, s.completedAt);
              return (
                <DataRow
                  key={s.id}
                  title={when(s.completedAt!)}
                  sub={`${s.wrongCount} ${s.wrongCount === 1 ? "errore" : "errori"}${min ? ` · ${min} minuti` : ""}`}
                  value={s.passed ? "Passata" : "Non passata"}
                  strong={Boolean(s.passed)}
                />
              );
            })}
            {!exams.length && <DataRow title="Nessuna simulazione d'esame" />}
            {showSala && (
              <DataRow
                title="In sala quiz"
                sub={salaSessions ? `${salaSessions} ${salaSessions === 1 ? "sessione" : "sessioni"} in sede` : "Codice e schede"}
                action={
                  <Btn variant="secondary" onClick={onSala}>
                    Vedi
                  </Btn>
                }
              />
            )}
          </DataList>
        </>
      )}
      <TheoryLessons lessons={data?.theoryLessons ?? []} noShows={data?.theoryNoShows} />
    </div>
  );
}

/** Codice e schede della sala quiz; la conferma è un livello sopra. */
export function SalaView({ studentId, quiz, onBack, open, covered, initial }: { studentId: string; quiz: Quiz; onBack: () => void } & LayerState) {
  const sala = quiz.data?.sala ?? null;
  const toast = useFeedbackToast();
  const [ask, setAsk] = React.useState<null | "code" | "schede">(null);
  const [busy, setBusy] = React.useState(false);
  const run = async () => {
    if (!ask) return;
    setBusy(true);
    const r = ask === "code" ? await regenerateStudentQuizCode(studentId) : await regenerateStudentSchede(studentId);
    if (!r.success) {
      setBusy(false);
      toast.error({ description: r.message ?? "Non è andata. Riprova." });
      return;
    }
    await quiz.reload();
    setBusy(false);
    toast.success({ description: ask === "code" ? "Nuovo codice creato. Quello vecchio non vale più." : "Schede rigenerate." });
    setAsk(null);
  };
  const sch = sala?.schede ?? null;
  const reg = sch?.regeneratedAt ? new Date(sch.regeneratedAt) : null;
  return (
    <>
      <Layer open={open} covered={covered || ask !== null} initial={initial} onBack={onBack}>
        <h2 className={kit.ptitle}>Sala quiz</h2>
        <div className={t.lines}>
          <div className={cn(t.line, t.lineStatic)}>
            <span>
              <b data-testid="student-quiz-code-value" className={kit.num} style={{ fontSize: 22, letterSpacing: 2 }}>
                {sala?.code ?? "—"}
              </b>
              <small>Il codice da scrivere sul PC della sala quiz</small>
            </span>
            <Btn variant="secondary" onClick={() => setAsk("code")}>
              Nuovo codice
            </Btn>
          </div>
          {sch && (
            <div className={cn(t.line, t.lineStatic)}>
              <span>
                <b>
                  {sch.done} su {sch.total} schede fatte
                </b>
                {reg ? <small>{`Rigenerate il ${reg.getDate()} ${MON[reg.getMonth()]}`}</small> : null}
              </span>
              <Btn variant="secondary" onClick={() => setAsk("schede")}>
                Rigenera
              </Btn>
            </div>
          )}
        </div>
      </Layer>
      <Layer
        open={open && ask !== null}
        covered={covered}
        onBack={() => !busy && setAsk(null)}
        footer={
          <Btn variant="primary" size="lg" loading={busy} onClick={() => void run()}>
            {ask === "code" ? "Crea nuovo codice" : "Rigenera"}
          </Btn>
        }
      >
        <h2 className={kit.ptitle}>{ask === "code" ? "Nuovo codice?" : "Rigenerare le schede?"}</h2>
        <p className={kit.psub}>
          {ask === "code"
            ? "Il codice di adesso smette di valere e, se l'allievo è collegato in sala quiz, esce."
            : "Le schede già fatte restano nello storico e le statistiche non cambiano. Se ne ha una in corso la finisce; dalla prossima usa quelle nuove, anche nell'app."}
        </p>
      </Layer>
    </>
  );
}
