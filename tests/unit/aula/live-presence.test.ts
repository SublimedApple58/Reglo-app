import { computePresence, STALE_MS, type PresenceInput } from "@/lib/aula/live-presence";

const Q = ["q1", "q2", "q3"];
const P = [
  { participantId: "p-marco", name: "Marco" },
  { participantId: "p-alessia", name: "Alessia" },
  { participantId: "p-davide", name: "Davide" },
];
const NOW = 1_000_000;

const exam = (over: Partial<PresenceInput> = {}): PresenceInput => ({
  mode: "EXAM",
  status: "IN_PROGRESS",
  questionIds: Q,
  currentQuestionId: null,
  participants: P,
  answers: {},
  seen: { "p-marco": NOW, "p-alessia": NOW, "p-davide": NOW },
  away: {},
  now: NOW,
  ...over,
});

const byName = (r: ReturnType<typeof computePresence>) =>
  Object.fromEntries(r.participants.map((p) => [p.name, p]));

describe("REG-982 presenza: tutte insieme", () => {
  it("lista in ordine alfabetico e senza id dei partecipanti", () => {
    const r = computePresence(exam());
    expect(r.participants.map((p) => p.name)).toEqual(["Alessia", "Davide", "Marco"]);
    expect(JSON.stringify(r)).not.toContain("p-");
  });

  it("a che domanda è = la prima senza risposta, anche se ha saltato avanti", () => {
    const r = computePresence(
      exam({ answers: { q1: { "p-marco": true }, q3: { "p-marco": false, "p-alessia": true } } }),
    );
    const n = byName(r);
    expect(n.Marco.at).toBe(1);
    expect(n.Alessia.at).toBe(0);
    expect(r.minQuestionIndex).toBe(0);
    expect(n.Alessia.state).toBe("wait");
    expect(n.Davide.state).toBe("wait");
    expect(n.Marco.state).toBe("ok");
  });

  it("i rossi non trattengono la domanda minima", () => {
    const r = computePresence(
      exam({
        answers: { q1: { "p-marco": true, "p-alessia": true } },
        away: { "p-davide": true },
      }),
    );
    expect(r.minQuestionIndex).toBe(1);
    expect(byName(r).Davide.state).toBe("away");
  });

  it("telefono muto da più di 6 s = fuori; appena sotto = presente", () => {
    const r = computePresence(
      exam({ seen: { "p-marco": NOW - STALE_MS - 1, "p-alessia": NOW - STALE_MS, "p-davide": NOW } }),
    );
    const n = byName(r);
    expect(n.Marco.state).toBe("away");
    expect(n.Alessia.state).not.toBe("away");
  });

  it("chi rientra torna nel conto della minima", () => {
    const answers = { q1: { "p-marco": true, "p-alessia": true } };
    const fuori = computePresence(exam({ answers, away: { "p-davide": true } }));
    const dentro = computePresence(exam({ answers, away: { "p-davide": false } }));
    expect(fuori.minQuestionIndex).toBe(1);
    expect(dentro.minQuestionIndex).toBe(0);
    expect(byName(dentro).Davide.state).toBe("wait");
  });

  it("hanno finito tutti: minima null, tutti verdi", () => {
    const all = { "p-marco": true, "p-alessia": false, "p-davide": true };
    const r = computePresence(exam({ answers: { q1: all, q2: all, q3: all } }));
    expect(r.minQuestionIndex).toBeNull();
    expect(r.participants.every((p) => p.state === "ok" && p.at === null)).toBe(true);
  });

  it("solo rossi alla minima: la minima è quella dei presenti", () => {
    const r = computePresence(
      exam({
        answers: { q1: { "p-marco": true, "p-alessia": true }, q2: { "p-marco": true } },
        away: { "p-davide": true },
      }),
    );
    expect(r.minQuestionIndex).toBe(1);
    expect(byName(r).Alessia.state).toBe("wait");
    expect(byName(r).Marco.state).toBe("ok");
  });

  it("a quiz finito il rosso non conta più", () => {
    for (const status of ["REVIEWING", "ENDED"] as const) {
      const r = computePresence(exam({ status, away: { "p-davide": true }, seen: {} }));
      expect(r.participants.some((p) => p.state === "away")).toBe(false);
      expect(r.minQuestionIndex).toBeNull();
    }
  });

  it("appena entrato, senza battito: presente", () => {
    const r = computePresence(exam({ seen: {} }));
    expect(r.participants.some((p) => p.state === "away")).toBe(false);
  });
});

describe("REG-982 presenza: una alla volta", () => {
  const live = (over: Partial<PresenceInput> = {}): PresenceInput =>
    exam({ mode: "LIVE", status: "QUESTION_OPEN", currentQuestionId: "q2", ...over });

  it("verde chi ha risposto alla domanda aperta, arancione chi no", () => {
    const r = computePresence(live({ answers: { q2: { "p-marco": false } } }));
    const n = byName(r);
    expect(n.Marco.state).toBe("ok");
    expect(n.Alessia.state).toBe("wait");
    expect(n.Marco.at).toBeNull();
    expect(r.minQuestionIndex).toBeNull();
  });

  it("dopo lo svelamento resta lo stesso semaforo", () => {
    const r = computePresence(live({ status: "QUESTION_REVEALED", answers: { q2: { "p-alessia": true } } }));
    expect(byName(r).Alessia.state).toBe("ok");
    expect(byName(r).Davide.state).toBe("wait");
  });

  it("in sala d'attesa tutti verdi, tranne chi è fuori", () => {
    const r = computePresence(live({ status: "LOBBY", currentQuestionId: null, away: { "p-marco": true } }));
    const n = byName(r);
    expect(n.Alessia.state).toBe("ok");
    expect(n.Marco.state).toBe("away");
  });
});

describe("01/01/2027 chi ha finito non è mai «fuori»", () => {
  const tutte = { q1: { "p-marco": true }, q2: { "p-marco": false }, q3: { "p-marco": true } };
  const muto = { "p-marco": NOW - 10_000, "p-alessia": NOW, "p-davide": NOW };

  it("tutte insieme: ha finito + telefono muto da 10 s = non away, «ha finito»", () => {
    const r = computePresence(exam({ answers: tutte, seen: muto }));
    const m = byName(r).Marco;
    expect(m.state).toBe("ok");
    expect(m.done).toBe(true);
    expect(m.at).toBeNull();
  });

  it("tutte insieme: ha finito + away:true = non away, e non frena la minima", () => {
    const r = computePresence(exam({ answers: tutte, away: { "p-marco": true } }));
    expect(byName(r).Marco.state).toBe("ok");
    expect(byName(r).Marco.done).toBe(true);
    expect(r.minQuestionIndex).toBe(0);
  });

  it("tutte insieme: a metà quiz chi esce resta rosso", () => {
    const r = computePresence(exam({ answers: { q1: { "p-davide": true } }, away: { "p-davide": true } }));
    expect(byName(r).Davide.state).toBe("away");
    expect(byName(r).Davide.done).toBe(false);
  });

  const last = (over: Partial<PresenceInput> = {}): PresenceInput =>
    exam({ mode: "LIVE", status: "QUESTION_OPEN", currentQuestionId: "q3", ...over });

  it("una alla volta: risposto all'ultima + telefono muto da 10 s = non away", () => {
    const r = computePresence(last({ answers: tutte, seen: muto }));
    expect(byName(r).Marco.state).toBe("ok");
    expect(byName(r).Marco.done).toBe(true);
  });

  it("una alla volta: risposto all'ultima + away:true = non away (anche dopo lo svelamento)", () => {
    for (const status of ["QUESTION_OPEN", "QUESTION_REVEALED"] as const) {
      const r = computePresence(last({ status, answers: tutte, away: { "p-marco": true } }));
      expect(byName(r).Marco.state).toBe("ok");
      expect(byName(r).Marco.done).toBe(true);
    }
  });

  it("una alla volta: chi esce fra una domanda e l'altra resta rosso", () => {
    const r = computePresence(
      last({ currentQuestionId: "q2", answers: { q1: { "p-marco": true }, q2: { "p-marco": true } }, away: { "p-marco": true } }),
    );
    expect(byName(r).Marco.state).toBe("away");
    expect(byName(r).Marco.done).toBe(false);
  });
});
