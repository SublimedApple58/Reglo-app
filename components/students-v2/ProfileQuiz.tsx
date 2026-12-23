"use client";

/**
 * Allievi v2, scheda allievo: tab «Quiz» (piano plans/ui/003-allievi-v2.md,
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
import { createPortal } from "react-dom";
import { Btn, SidePanel, styles as kit } from "@/components/agenda-v3/kit";
import type { StudentQuizDetail } from "@/components/pages/Autoscuole/StudentQuizPanel";
import { SkBar, SkBlock } from "@/components/ui/skeleton-v2";
import { quizChapterIconSrc } from "@/lib/autoscuole/quiz-chapter-icons";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { regenerateStudentQuizCode, regenerateStudentSchede } from "@/lib/actions/sala-quiz.actions";
import { cn } from "@/lib/utils";
import t from "./tabs.module.css";

type Sala = { code: string | null; schede: { regeneratedAt?: string | null; done: number; total: number } | null } | null;
type QuizData = { detail: StudentQuizDetail | null; sala: Sala };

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
function useQuiz(studentId: string) {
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
const minutes = (a: string, b: string | null) => (b ? Math.max(1, Math.round((new Date(b).getTime() - new Date(a).getTime()) / 60_000)) : null);

export function QuizTab({
  studentId,
  firstName,
  theoryEnabled,
  hasSeat,
  host,
  onGrantSeat,
  granting,
  canGrant,
}: {
  studentId: string;
  firstName: string;
  /** null finché non si sa (skeleton). */
  theoryEnabled: boolean | null;
  hasSeat: boolean;
  host: HTMLElement | null;
  onGrantSeat: () => void;
  granting: boolean;
  canGrant: boolean;
}) {
  const { data, reload } = useQuiz(studentId);
  const [sala, setSala] = React.useState(false);
  const d = data?.detail ?? null;

  if (theoryEnabled === false)
    return (
      <div className={t.pane}>
        <p className={t.empty}>La fase di teoria non è attiva nell&apos;autoscuola: qui non c&apos;è niente da vedere.</p>
      </div>
    );
  if (data !== undefined && theoryEnabled !== null && !hasSeat && !d?.hasQuizAccess)
    return (
      <div className={t.pane}>
        <div className={t.hero}>
          <div>
            <h3>Senza licenza quiz</h3>
            <p>{firstName} potrà esercitarsi dall&apos;app quando gliela assegni.</p>
          </div>
          {canGrant && (
            <Btn variant="primary" size="lg" loading={granting} onClick={onGrantSeat}>
              Assegna la licenza
            </Btn>
          )}
        </div>
      </div>
    );
  if (data === undefined || theoryEnabled === null) return <QuizSkeleton />;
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
            <div className={t.qzGrid}>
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
          <div>
            {exams.map((s) => {
              const min = minutes(s.startedAt, s.completedAt);
              return (
                <div key={s.id} className={t.sess}>
                  <span>
                    <b>{when(s.completedAt!)}</b>
                    <small>
                      {s.wrongCount} {s.wrongCount === 1 ? "errore" : "errori"}
                      {min ? ` · ${min} minuti` : ""}
                    </small>
                  </span>
                  <span className={cn(s.passed && t.todo)} style={s.passed ? { fontWeight: 400 } : undefined}>
                    {s.passed ? "Passata" : "Non passata"}
                  </span>
                </div>
              );
            })}
            {!exams.length && (
              <div className={t.sess}>
                <span>
                  <b>Nessuna simulazione d&apos;esame</b>
                </span>
              </div>
            )}
            {showSala && (
              <div className={t.sess}>
                <span>
                  <b>In sala quiz</b>
                  <small>
                    {salaSessions ? `${salaSessions} ${salaSessions === 1 ? "sessione" : "sessioni"} in sede` : "Codice e schede"}
                  </small>
                </span>
                <Btn variant="secondary" onClick={() => setSala(true)}>Vedi</Btn>
              </div>
            )}
          </div>
        </>
      )}

      {host &&
        createPortal(
          <SalaPanel open={sala} onClose={() => setSala(false)} studentId={studentId} sala={data?.sala ?? null} onChanged={reload} />,
          host,
        )}
    </div>
  );
}

function SalaPanel({ open, onClose, studentId, sala, onChanged }: { open: boolean; onClose: () => void; studentId: string; sala: Sala; onChanged: () => Promise<unknown> }) {
  const toast = useFeedbackToast();
  const [ask, setAsk] = React.useState<null | "code" | "schede">(null);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    if (!open) setAsk(null);
  }, [open]);
  const run = async () => {
    if (!ask) return;
    setBusy(true);
    const r = ask === "code" ? await regenerateStudentQuizCode(studentId) : await regenerateStudentSchede(studentId);
    if (!r.success) {
      setBusy(false);
      toast.error({ description: r.message ?? "Non è andata. Riprova." });
      return;
    }
    await onChanged();
    setBusy(false);
    toast.success({ description: ask === "code" ? "Nuovo codice creato. Quello vecchio non vale più." : "Schede rigenerate." });
    setAsk(null);
  };
  const sch = sala?.schede ?? null;
  const reg = sch?.regeneratedAt ? new Date(sch.regeneratedAt) : null;
  const body = ask ? (
    <>
      <h2 className={kit.ptitle}>{ask === "code" ? "Nuovo codice?" : "Rigenerare le schede?"}</h2>
      <p className={kit.psub}>
        {ask === "code"
          ? "Il codice di adesso smette di valere e, se l'allievo è collegato in sala quiz, esce."
          : "Le schede già fatte restano nello storico e le statistiche non cambiano. Se ne ha una in corso la finisce; dalla prossima usa quelle nuove, anche nell'app."}
      </p>
    </>
  ) : (
    <>
      <h2 className={kit.ptitle}>Sala quiz</h2>
      <p className={kit.psub}>Il codice da scrivere sul PC della sala quiz</p>
      <div className={t.lines}>
        <div className={cn(t.line, t.lineStatic)}>
          <span>
            <b className={kit.num} style={{ fontSize: 22, letterSpacing: 2 }}>
              {sala?.code ?? "—"}
            </b>
            <small>Codice quiz</small>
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
              <small>{reg ? `Rigenerate il ${reg.getDate()} ${MON[reg.getMonth()]}` : "Rigenerale quando le ha finite"}</small>
            </span>
            <Btn variant="secondary" onClick={() => setAsk("schede")}>
              Rigenera
            </Btn>
          </div>
        )}
      </div>
    </>
  );
  return (
    <SidePanel
      open={open}
      onClose={onClose}
      contentKey={ask ? `sala:${ask}` : "sala"}
      footer={
        ask ? (
          <div style={{ display: "flex", gap: 12 }}>
            <Btn variant="secondary" size="lg" block onClick={() => setAsk(null)} disabled={busy}>
              Annulla
            </Btn>
            <Btn variant="primary" size="lg" block loading={busy} onClick={() => void run()}>
              {ask === "code" ? "Crea nuovo codice" : "Rigenera"}
            </Btn>
          </div>
        ) : undefined
      }
    >
      {body}
    </SidePanel>
  );
}

function QuizSkeleton() {
  return (
    <div aria-hidden className={t.pane}>
      <div className={t.qzHero}>
        <div className={t.qzHeroTop}>
          <SkBar w={110} h={44} />
          <SkBar w={170} h={14} />
        </div>
        <SkBar w="100%" h={8} />
      </div>
      <div className={t.qzRows}>
        {[0, 1].map((i) => (
          <div key={i} className={t.qzRow}>
            <SkBar w={150} h={14} />
            <SkBar w={90} h={14} />
          </div>
        ))}
      </div>
      <div className={t.qzTitle}>
        <SkBar w={130} h={22} />
      </div>
      <div className={t.qzGrid}>
        {[0, 1, 2].map((i) => (
          <div key={i} className={t.qzCard}>
            <SkBlock className={t.qzPhoto} />
            <div className={t.qzName}>
              <SkBar w="70%" h={14} />
            </div>
            <div className={t.qzPct}>
              <SkBar w="45%" h={12} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
