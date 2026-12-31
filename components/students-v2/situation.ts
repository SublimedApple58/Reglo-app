/**
 * Il punto della situazione di un allievo (piano ui/009, fase 20): dallo stato
 * una sola protagonista, i prossimi passi e cosa ha senso vedere. Puro, con i
 * test in `tests/unit/autoscuole/student-situation.test.ts`.
 *
 * Le condizioni sono quelle del backend: mai un'azione che poi fallisce.
 * - licenza quiz: `grantQuizSeat` (In attesa) o `updateStudentPhase` (Teoria);
 * - via: `approveStudentsDossier` / `awaitsApproval`;
 * - fase e data della teoria: `updateStudentPhase` (la pratica, se manca, nasce lì);
 * - pronto per l'esame: solo in Pratica; esito: `canRecordExamOutcome`.
 * Tabella approvata da Tiziano il 23/12/2026: vince la prima riga vera.
 * La CTA della protagonista è sempre un'azione vera (`HeroAction`), mai un
 * «Vedi…» o un redirect: quelli stanno nei passi. Senza niente da dire né da
 * fare la protagonista non c'è.
 */

import type { QuizCtx } from "./model";
import type { Phase } from "./profile-model";

export type SituationInput = {
  phase: Phase;
  /** null = licenze e fasi non lette: niente azioni che ne dipendono. */
  quiz: Pick<QuizCtx, "available" | "phasesEnabled" | "signupStartPhase"> | null;
  hasSeat: boolean;
  /** Modulo Gestionale acceso. */
  gestionale: boolean;
  /** null = fascicolo non letto. Ignorato senza Gestionale. */
  dossier: {
    lead: "review" | "go" | "missing" | "waiting" | "complete" | "off";
    awaitingGo: boolean;
    revoked: boolean;
    /** Ha il via ma qualcosa manca, e il fascicolo per questo allievo conta (`canRevoke`). */
    incomplete: boolean;
    /** Piano 012: già iscritto «non disturbarli» con richieste aperte: si aspetta lui. */
    waiting?: boolean;
  } | null;
  theoryExamAt: string | null;
  manualBlock: boolean;
  /** Prenotazioni ferme per guide non pagate (`unpaid_threshold`): si sblocca pagando. */
  unpaidBlock: boolean;
  hasNextExam: boolean;
  /** Esame passato, senza esito e senza guide dopo (in Teoria è quello di teoria). */
  examToRecord: boolean;
  /** REG-1005: l'ultimo esame di teoria è andato male (respinto o assente) e il prossimo non c'è. */
  theoryRetry?: boolean;
  examReady: boolean;
  hoursDone: boolean;
  /**
   * REG-882 piano 023 (solo col modulo Gestionale): «Pronto per l'esame» è un flag a mano, «Segna pronto»
   * sempre e da pronto «Segnato pronto · Togli». Spento = come prima (Segna pronto solo a ore finite).
   */
  readyByHand?: boolean;
  hasUpcoming: boolean;
  hasLessons: boolean;
  hasQuizHistory: boolean;
  now?: number;
};

export type HeroKind =
  | "review"
  | "go"
  | "awaiting"
  | "no-seats"
  | "theory"
  | "theory-date"
  | "theory-exam"
  | "theory-done"
  | "theory-retry"
  | "blocked"
  | "unpaid"
  | "exam"
  | "exam-outcome"
  | "ready"
  | "lesson"
  | "no-lesson"
  | "licensed";

export type SituationAction = "entry" | "go" | "seat" | "to-theory" | "to-practice" | "theory-date" | "unblock" | "agenda" | "outcome" | "book-exam" | "book" | "ready" | "unready" | "dossier" | "quiz";
/**
 * Navigazioni: solo nei passi. «entry» no: apre la conferma della voce
 * (conferma o chiedi di rifare), è l'azione vera della protagonista «da confermare».
 */
export type HeroAction = Exclude<SituationAction, "agenda" | "dossier" | "quiz">;
export type StepKind = "review" | "blocked" | "unpaid" | "exam" | "exam-outcome" | "book-exam" | "missing" | "go" | "seat" | "more-seats" | "to-practice" | "theory-date" | "quiz" | "ready" | "ready-on" | "dossier";

export type Situation = {
  hero: { kind: HeroKind; action: HeroAction | null } | null;
  steps: Array<{ kind: StepKind; action: SituationAction | null }>;
  /** Può guidare: «Prenota guida» e «Prossime guide». */
  drives: boolean;
  showGuides: boolean;
  showQuiz: boolean;
  /** Dall'app non prenota ancora: le righe che servono solo a quello non ci sono. */
  showBookingData: boolean;
  canGrantSeat: boolean;
};

export function studentSituation(i: SituationInput): Situation {
  const now = i.now ?? Date.now();
  const theoryOn = Boolean(i.quiz?.phasesEnabled.includes("TEORIA"));
  const practiceOn = Boolean(i.quiz?.phasesEnabled.includes("PRATICA"));
  const seats = (i.quiz?.available ?? 0) > 0;
  const dossier = i.gestionale ? i.dossier : null;
  // fascicolo non letto: non si sa se aspetta il via, quindi niente licenza (la consumerebbe ad app chiusa)
  const waits = i.gestionale && (dossier ? dossier.awaitingGo : i.phase === "AWAITING");
  const canGrantSeat = theoryOn && seats && !i.hasSeat && !waits && (i.phase === "AWAITING" || i.phase === "TEORIA");
  const drives = i.phase === "PRATICA" && !waits;
  const canDate = theoryOn && (i.hasSeat || seats);
  const toPractice: HeroAction | null = practiceOn ? "to-practice" : null;

  // «Dai il via» resterebbe spento: chi parte da Teoria vuole una licenza e non ce ne sono
  const goStuck = i.phase === "AWAITING" && theoryOn && i.quiz?.signupStartPhase === "TEORIA" && !seats;
  const goAction: HeroAction | null = goStuck ? toPractice : "go";

  const steps: Situation["steps"] = [];
  let hero: Situation["hero"];

  if (dossier?.lead === "review") {
    // L'azione è nella protagonista («Conferma la foto»): niente passo doppio.
    hero = { kind: "review", action: "entry" };
    if (dossier.awaitingGo) steps.push({ kind: "missing", action: "dossier" }, { kind: "go", action: goAction });
  } else if (dossier?.awaitingGo) {
    hero = { kind: "go", action: goAction };
    steps.push({ kind: "missing", action: "dossier" });
    if (goStuck) steps.push({ kind: "more-seats", action: null });
  } else if (i.phase === "AWAITING") {
    if (canGrantSeat) {
      hero = { kind: "awaiting", action: "seat" };
      if (toPractice) steps.push({ kind: "to-practice", action: toPractice });
    } else if (i.hasSeat && theoryOn && !waits) {
      hero = { kind: "awaiting", action: "to-theory" };
      if (toPractice) steps.push({ kind: "to-practice", action: toPractice });
    } else if (theoryOn && !seats && !waits) {
      hero = { kind: "no-seats", action: toPractice };
      steps.push({ kind: "more-seats", action: null });
    } else {
      // fascicolo non letto, o licenze e fasi non lette: niente da proporre, niente card
      hero = !waits && toPractice ? { kind: "awaiting", action: toPractice } : null;
    }
  } else if (i.phase === "TEORIA") {
    const at = i.theoryExamAt ? new Date(i.theoryExamAt) : null;
    // il giorno dell'esame vale ancora come «fissato»
    const over = at !== null && at.setHours(23, 59, 59, 999) < now;
    if (i.examToRecord) {
      // l'esame di teoria è in agenda e manca l'esito: lo si segna lì (idoneo → Pratica da solo)
      hero = { kind: "theory-done", action: "outcome" };
    } else if (i.theoryRetry) {
      hero = { kind: "theory-retry", action: canDate ? "theory-date" : null };
    } else if (over) {
      hero = { kind: "theory-done", action: toPractice };
      if (canDate) steps.push({ kind: "theory-date", action: "theory-date" });
    } else {
      hero = at ? { kind: "theory-exam", action: null } : canDate ? { kind: "theory-date", action: "theory-date" } : { kind: "theory", action: null };
    }
    if (canGrantSeat) steps.push({ kind: "seat", action: "seat" });
    else if (!i.hasSeat && theoryOn) steps.push({ kind: "more-seats", action: null });
    if (i.hasSeat) steps.push({ kind: "quiz", action: "quiz" });
    if (!over && toPractice) steps.push({ kind: "to-practice", action: toPractice });
  } else if (i.phase === "PATENTATO") {
    hero = { kind: "licensed", action: null };
  } else {
    if (i.manualBlock) hero = { kind: "blocked", action: "unblock" };
    else if (i.unpaidBlock) hero = { kind: "unpaid", action: null };
    else if (i.hasNextExam) hero = { kind: "exam", action: null };
    else if (i.examToRecord) hero = { kind: "exam-outcome", action: "outcome" };
    else if (i.examReady) hero = { kind: "ready", action: "book-exam" };
    else hero = { kind: i.hasUpcoming ? "lesson" : "no-lesson", action: "book" };
    // col blocco in cima l'esame scende nei passi, non sparisce
    if (hero.kind === "blocked" || hero.kind === "unpaid") {
      if (i.hasNextExam) steps.push({ kind: "exam", action: "agenda" });
      else if (i.examToRecord) steps.push({ kind: "exam-outcome", action: "outcome" });
      else if (i.examReady) steps.push({ kind: "book-exam", action: "book-exam" });
    }
    // «Pronto per l'esame» è un flag a mano (Tiziano 31/12, piano 023): «Segna pronto» sempre, anche con ore mancanti;
    // da pronto la riga «Segnato pronto · Togli» lo spegne.
    if (hero.kind === "lesson" || hero.kind === "no-lesson") steps.push({ kind: "ready", action: i.readyByHand || i.hoursDone ? "ready" : null });
    if (hero.kind === "ready" && i.readyByHand) steps.push({ kind: "ready-on", action: "unready" });
  }
  // un blocco si vede sempre: se la protagonista è un'altra, è un passo
  if (i.manualBlock && hero?.kind !== "blocked") steps.push({ kind: "blocked", action: "unblock" });
  if (i.unpaidBlock && hero?.kind !== "unpaid") steps.push({ kind: "unpaid", action: null });
  if ((dossier?.incomplete || dossier?.waiting) && !dossier.awaitingGo) steps.push({ kind: "dossier", action: "dossier" });

  return {
    hero,
    steps,
    drives,
    showGuides: drives || i.hasLessons,
    showQuiz: theoryOn && ((i.phase === "TEORIA" && !waits) || i.hasQuizHistory),
    showBookingData: i.phase === "PRATICA" || i.phase === "PATENTATO" || i.manualBlock || i.unpaidBlock,
    canGrantSeat,
  };
}

/**
 * La protagonista si ritira (dissolvenza) sulla tab Fascicolo quando è «da confermare»:
 * lì le voci stanno già in «Richieste», cliccabili (Tiziano, 26/12/2026).
 */
export function heroAwayOn(tab: string, heroKind: string | null | undefined): boolean {
  return tab === "fascicolo" && heroKind === "review";
}

/** CTA della protagonista «da confermare»: una voce apre la sua conferma, più voci portano alla tab Fascicolo. */
export function reviewCtaTarget(reviewCount: number): "entry" | "tab" {
  return reviewCount === 1 ? "entry" : "tab";
}
