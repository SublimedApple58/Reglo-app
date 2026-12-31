import { heroAwayOn, reviewCtaTarget, studentSituation, type SituationInput } from "@/components/students-v2/situation";

const quiz = { available: 3, phasesEnabled: ["TEORIA", "PRATICA"] as Array<"TEORIA" | "PRATICA">, signupStartPhase: "AWAITING" as const };
const base: SituationInput = {
  phase: "PRATICA",
  quiz,
  hasSeat: false,
  gestionale: false,
  dossier: null,
  theoryExamAt: null,
  manualBlock: false,
  unpaidBlock: false,
  hasNextExam: false,
  examToRecord: false,
  examReady: false,
  hoursDone: false,
  hasUpcoming: false,
  hasLessons: false,
  hasQuizHistory: false,
  now: new Date("2026-12-23T12:00:00Z").getTime(),
};
const run = (x: Partial<SituationInput>) => studentSituation({ ...base, ...x });
const dossier = { lead: "go" as const, awaitingGo: true, revoked: false, incomplete: false };
const kinds = (s: ReturnType<typeof run>) => s.steps.map((x) => x.kind);

describe("il punto della situazione dell'allievo", () => {
  it("aspetta il via: solo «Dai il via», mai la licenza né le guide", () => {
    for (const phase of ["AWAITING", "TEORIA", "PRATICA"] as const) {
      const s = run({ phase, gestionale: true, dossier });
      expect(s.hero).toEqual({ kind: "go", action: "go" });
      expect(s).toMatchObject({ canGrantSeat: false, drives: false, showGuides: false, showQuiz: false });
    }
  });

  it("un documento da controllare viene prima del via, e la protagonista lo fa confermare", () => {
    const s = run({ phase: "AWAITING", gestionale: true, dossier: { ...dossier, lead: "review" } });
    expect(s.hero).toEqual({ kind: "review", action: "entry" });
    expect(kinds(s)).toEqual(["missing", "go"]);
  });

  it("chi parte da Teoria senza licenze libere: il via resterebbe spento, si propone il Foglio rosa", () => {
    const s = run({ phase: "AWAITING", gestionale: true, dossier, quiz: { ...quiz, available: 0, signupStartPhase: "TEORIA" } });
    expect(s.hero).toEqual({ kind: "go", action: "to-practice" });
  });

  it("la protagonista non naviga mai: solo azioni vere o nessuna CTA", () => {
    const nav = ["agenda", "dossier", "quiz"];
    const bools = [true, false];
    for (const phase of ["AWAITING", "TEORIA", "PRATICA", "PATENTATO"] as const)
      for (const lead of [null, "review", "go", "missing", "complete"] as const)
        for (const available of [0, 3])
          for (const unpaidBlock of bools)
            for (const hasNextExam of bools) {
              const d = lead && { lead, awaitingGo: lead === "go", revoked: false, incomplete: lead === "missing" };
              const s = run({ phase, gestionale: true, dossier: d, quiz: { ...quiz, available }, unpaidBlock, hasNextExam });
              expect(nav).not.toContain(s.hero?.action);
            }
    expect(run({ hasNextExam: true }).hero).toEqual({ kind: "exam", action: null });
    expect(run({ unpaidBlock: true }).hero).toEqual({ kind: "unpaid", action: null });
    expect(run({ phase: "AWAITING", gestionale: true, dossier: null }).hero).toBeNull();
  });

  it("fascicolo non letto: niente licenza a chi è In attesa", () => {
    expect(run({ phase: "AWAITING", gestionale: true, dossier: null }).canGrantSeat).toBe(false);
  });

  it("In attesa: licenza se ce n'è una libera, altrimenti Foglio rosa", () => {
    expect(run({ phase: "AWAITING" }).hero).toEqual({ kind: "awaiting", action: "seat" });
    expect(run({ phase: "AWAITING", quiz: { ...quiz, available: 0 } }).hero).toEqual({ kind: "no-seats", action: "to-practice" });
    expect(run({ phase: "AWAITING", hasSeat: true }).hero?.action).toBe("to-theory");
    expect(run({ phase: "AWAITING", quiz: null }).hero).toBeNull();
  });

  it("la licenza non si propone mai in Foglio rosa o a un patentato", () => {
    expect(run({ phase: "PRATICA" }).canGrantSeat).toBe(false);
    expect(run({ phase: "PATENTATO" }).canGrantSeat).toBe(false);
  });

  it("Teoria: data da fissare, fissata, passata", () => {
    const t = { phase: "TEORIA" as const, hasSeat: true };
    expect(run(t).hero).toEqual({ kind: "theory-date", action: "theory-date" });
    expect(run({ ...t, theoryExamAt: "2027-01-12T00:00:00Z" }).hero).toEqual({ kind: "theory-exam", action: null });
    expect(run({ ...t, theoryExamAt: "2026-12-23T00:00:00Z" }).hero?.kind).toBe("theory-exam");
    expect(run({ ...t, theoryExamAt: "2026-12-10T00:00:00Z" }).hero).toEqual({ kind: "theory-done", action: "to-practice" });
    expect(run(t)).toMatchObject({ drives: false, showGuides: false, showQuiz: true });
  });

  it("Teoria con l'esame in agenda (REG-1005): esito da segnare, poi da rifissare se non è andata", () => {
    const t = { phase: "TEORIA" as const, hasSeat: true, theoryExamAt: "2026-12-10T00:00:00Z" };
    expect(run({ ...t, examToRecord: true }).hero).toEqual({ kind: "theory-done", action: "outcome" });
    expect(run({ ...t, theoryRetry: true }).hero).toEqual({ kind: "theory-retry", action: "theory-date" });
    // senza licenze né possibilità di fissarla, niente bottone
    expect(run({ ...t, theoryRetry: true, hasSeat: false, quiz: { ...quiz, available: 0 } }).hero).toEqual({ kind: "theory-retry", action: null });
  });

  it("Foglio rosa: blocco, esame, esito, pronto, guide, in quest'ordine", () => {
    const all = { manualBlock: true, hasNextExam: true, examToRecord: true, examReady: true, hasUpcoming: true };
    expect(run(all).hero?.kind).toBe("blocked");
    expect(run({ ...all, manualBlock: false }).hero?.kind).toBe("exam");
    expect(run({ ...all, manualBlock: false, hasNextExam: false }).hero?.kind).toBe("exam-outcome");
    expect(run({ examReady: true }).hero).toEqual({ kind: "ready", action: "book-exam" });
    // col Gestionale da pronto si può togliere, dai Prossimi passi; spento come prima
    expect(run({ examReady: true, readyByHand: true }).steps).toContainEqual({ kind: "ready-on", action: "unready" });
    expect(kinds(run({ examReady: true }))).not.toContain("ready-on");
    expect(kinds(run({ examReady: true, readyByHand: true, manualBlock: true }))).not.toContain("ready-on");
    expect(run({ hasUpcoming: true }).hero).toEqual({ kind: "lesson", action: "book" });
    expect(run({}).hero).toEqual({ kind: "no-lesson", action: "book" });
    expect(run(all).drives).toBe(true);
  });

  it("il blocco per guide non pagate sta sopra l'esame, che scende nei passi", () => {
    const s = run({ unpaidBlock: true, examReady: true });
    expect(s.hero).toEqual({ kind: "unpaid", action: null });
    expect(s.steps).toEqual([{ kind: "book-exam", action: "book-exam" }]);
    expect(run({ unpaidBlock: true, hasNextExam: true }).steps).toEqual([{ kind: "exam", action: "agenda" }]);
  });

  it("un blocco si vede sempre: se aspetta il via è un passo", () => {
    expect(kinds(run({ gestionale: true, dossier, unpaidBlock: true }))).toEqual(["missing", "unpaid"]);
    expect(kinds(run({ phase: "TEORIA", hasSeat: true, manualBlock: true }))).toContain("blocked");
  });

  it("«Segna pronto» solo a ore finite (col Gestionale sempre)", () => {
    expect(run({}).steps).toEqual([{ kind: "ready", action: null }]);
    expect(run({ hoursDone: true }).steps).toEqual([{ kind: "ready", action: "ready" }]);
    // col Gestionale «Segna pronto» sempre: è un flag a mano (Tiziano 31/12, piano 023)
    expect(run({ readyByHand: true }).steps).toEqual([{ kind: "ready", action: "ready" }]);
  });

  it("patentato: niente da fare e niente Prenota; quello che c'è già resta", () => {
    const s = run({ phase: "PATENTATO", hasLessons: true, hasQuizHistory: true });
    expect(s).toMatchObject({ hero: { kind: "licensed", action: null }, steps: [], drives: false, showGuides: true, showQuiz: true });
  });

  it("ha il via ma manca qualcosa: il fascicolo è un passo secondario", () => {
    const s = run({ gestionale: true, dossier: { ...dossier, lead: "missing", awaitingGo: false, incomplete: true } });
    expect(s.hero?.kind).toBe("no-lesson");
    expect(kinds(s)).toContain("dossier");
  });
});

describe("protagonista «da confermare» e tab Fascicolo (Tiziano, 26/12)", () => {
  it("si ritira solo sulla tab Fascicolo e solo se è «da confermare»", () => {
    expect(heroAwayOn("fascicolo", "review")).toBe(true);
    expect(heroAwayOn("panoramica", "review")).toBe(false);
    expect(heroAwayOn("fascicolo", "lesson")).toBe(false);
    expect(heroAwayOn("fascicolo", null)).toBe(false);
  });
  it("una voce apre la sua conferma, più voci portano alla tab", () => {
    expect(reviewCtaTarget(1)).toBe("entry");
    expect(reviewCtaTarget(2)).toBe("tab");
  });
});
