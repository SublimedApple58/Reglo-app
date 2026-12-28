import {
  LESSON_TIMING,
  checkEndsAt,
  closingEndsAt,
  conflictWarningDue,
  creditableSeconds,
  extendedEndsAt,
  finalTopicChapter,
  patchEndsAtRange,
  shouldForceClose,
  startEndsAtRange,
} from "@/lib/aula/lesson-timing";

const at = (hhmm: string, ss = "00") => new Date(`2026-12-29T${hhmm}:${ss}+01:00`);
const hm = (d: Date | null | undefined) =>
  d ? d.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Rome" }) : null;

describe("Lezioni v2: fine prevista all'avvio", () => {
  it("default = il più vicino tra il prossimo impegno e adesso + 2 h; minimo adesso + 30'", () => {
    const r = startEndsAtRange(at("17:00"), at("19:30"));
    expect(hm(r?.min)).toBe("17:30");
    expect(hm(r?.max)).toBe("19:00"); // 2 h prima del prossimo impegno
    expect(hm(startEndsAtRange(at("17:00"), at("18:15"))?.max)).toBe("18:15");
    expect(hm(startEndsAtRange(at("17:00"), null)?.max)).toBe("19:00");
  });

  it("i secondi di adesso non spostano i limiti fuori dal minuto", () => {
    const r = startEndsAtRange(at("17:00", "40"), null);
    expect(hm(r?.min)).toBe("17:31"); // per eccesso: almeno 30' veri
    expect(hm(r?.max)).toBe("19:00"); // per difetto: mai oltre le 2 h
  });

  it("meno di 30' liberi = nessun intervallo (TOO_LITTLE_TIME)", () => {
    expect(startEndsAtRange(at("17:00"), at("17:29"))).toBeNull();
    expect(startEndsAtRange(at("17:00"), at("17:30"))).not.toBeNull();
  });

  it("controlla la fine chiesta al minuto", () => {
    const r = startEndsAtRange(at("17:00"), at("18:30"));
    expect(checkEndsAt(at("18:00", "45"), r)).toEqual({ ok: true, endsAt: at("18:00") });
    expect(checkEndsAt(at("17:20"), r)).toEqual({ ok: false, reason: "TOO_EARLY" });
    expect(checkEndsAt(at("18:45"), r)).toEqual({ ok: false, reason: "TOO_LATE" });
    expect(checkEndsAt(at("18:00"), null)).toEqual({ ok: false, reason: "NO_ROOM" });
  });
});

describe("Lezioni v2: cambio della fine dal countdown", () => {
  it("da adesso + 5' al prossimo impegno, tetto adesso + 2 h", () => {
    const r = patchEndsAtRange(at("18:10"), at("19:30"));
    expect(hm(r?.min)).toBe("18:15");
    expect(hm(r?.max)).toBe("19:30");
    expect(hm(patchEndsAtRange(at("18:10"), null)?.max)).toBe("20:10");
  });

  it("impegno tra meno di 5' = niente spazio", () => {
    expect(patchEndsAtRange(at("18:10"), at("18:13"))).toBeNull();
  });
});

describe("Lezioni v2: allungamento solo dopo la fine prevista", () => {
  const base = { plannedEndsAt: at("19:00"), nextCommitmentAt: null };

  it("prima della fine non cambia niente", () => {
    expect(extendedEndsAt({ ...base, now: at("18:59"), endsAt: at("19:00") })).toEqual(at("19:00"));
  });

  it("alla fine passata aggiunge 15'", () => {
    expect(extendedEndsAt({ ...base, now: at("19:00"), endsAt: at("19:00") })).toEqual(at("19:15"));
    expect(extendedEndsAt({ ...base, now: at("19:01"), endsAt: at("19:00") })).toEqual(at("19:15"));
  });

  it("dopo un buco di rete recupera tutti i passi che spettavano", () => {
    expect(extendedEndsAt({ ...base, now: at("19:40"), endsAt: at("19:00") })).toEqual(at("19:45"));
  });

  it("si ferma all'inizio del prossimo impegno, senza spostarlo", () => {
    const next = { ...base, nextCommitmentAt: at("19:20") };
    expect(extendedEndsAt({ ...next, now: at("19:05"), endsAt: at("19:00") })).toEqual(at("19:15"));
    expect(extendedEndsAt({ ...next, now: at("19:15"), endsAt: at("19:15") })).toEqual(at("19:20"));
    expect(extendedEndsAt({ ...next, now: at("19:25"), endsAt: at("19:20") })).toEqual(at("19:20"));
  });

  it("tetto: fine prevista + 2 h", () => {
    expect(extendedEndsAt({ ...base, now: at("21:30"), endsAt: at("20:55") })).toEqual(at("21:00"));
    expect(extendedEndsAt({ ...base, now: at("21:30"), endsAt: at("21:00") })).toEqual(at("21:00"));
  });

  it("un impegno forzato prima della fine non accorcia la lezione", () => {
    const forced = { ...base, nextCommitmentAt: at("18:30") };
    expect(extendedEndsAt({ ...forced, now: at("19:10"), endsAt: at("19:00") })).toEqual(at("19:00"));
  });
});

describe("Lezioni v2: chiusura forzata alla lettura", () => {
  const base = { endsAt: at("19:00"), plannedEndsAt: at("19:00") };

  it("console viva: mai chiusa", () => {
    expect(shouldForceClose({ ...base, now: at("19:20"), lastBeatAt: at("19:19") })).toBe(false);
  });

  it("console sparita prima della fine: si chiude 30' dopo la fine, non prima", () => {
    expect(shouldForceClose({ ...base, now: at("19:15"), lastBeatAt: at("18:10") })).toBe(false);
    expect(shouldForceClose({ ...base, now: at("19:30", "01"), lastBeatAt: at("18:10") })).toBe(true);
  });

  it("console sparita durante lo sforamento: 30' dopo l'ultimo battito", () => {
    const over = { endsAt: at("19:45"), plannedEndsAt: at("19:00") };
    expect(shouldForceClose({ ...over, now: at("20:10"), lastBeatAt: at("19:41") })).toBe(false);
    expect(shouldForceClose({ ...over, now: at("20:15", "01"), lastBeatAt: at("19:41") })).toBe(true);
  });

  it("tetto: fine prevista + 2 h + 30' anche con la console viva", () => {
    expect(shouldForceClose({ endsAt: at("21:00"), plannedEndsAt: at("19:00"), now: at("21:30", "01"), lastBeatAt: at("21:30") })).toBe(true);
  });
});

describe("Lezioni v2: fine scritta alla chiusura", () => {
  const common = {
    startedAt: at("18:00"),
    endsAt: at("19:00"),
    plannedEndsAt: at("19:00"),
    lastBeatAt: at("18:40"),
    nextCommitmentAt: null,
  };

  it("«Termina» da Aula: l'ora vera al minuto", () => {
    expect(closingEndsAt({ ...common, kind: "terminate", origin: "aula", now: at("18:42", "20") })).toEqual(at("18:43"));
  });

  it("«Termina» da Aula: almeno 15'", () => {
    expect(closingEndsAt({ ...common, kind: "terminate", origin: "aula", now: at("18:05") })).toEqual(at("18:15"));
  });

  it("«Termina» dall'agenda: il blocco non si accorcia mai sotto la fine prevista", () => {
    expect(closingEndsAt({ ...common, kind: "terminate", origin: "agenda", now: at("18:30") })).toEqual(at("19:00"));
  });

  it("«Termina» in sforamento: si toglie l'allungamento non usato", () => {
    const over = { ...common, endsAt: at("19:15") };
    expect(closingEndsAt({ ...over, kind: "terminate", origin: "agenda", now: at("19:03", "10") })).toEqual(at("19:04"));
    expect(closingEndsAt({ ...over, kind: "terminate", origin: "aula", now: at("19:03", "10") })).toEqual(at("19:04"));
  });

  it("«Termina» con un impegno: mai oltre il suo inizio", () => {
    const busy = { ...common, endsAt: at("19:20"), nextCommitmentAt: at("19:20") };
    expect(closingEndsAt({ ...busy, kind: "terminate", origin: "aula", now: at("19:28") })).toEqual(at("19:20"));
  });

  it("chiusura forzata: il più tardi tra fine prevista e ultimo battito, entro l'allungamento", () => {
    expect(closingEndsAt({ ...common, kind: "forced", origin: "aula", now: at("19:31") })).toEqual(at("19:00"));
    const over = { ...common, endsAt: at("19:45"), lastBeatAt: at("19:41", "30") };
    expect(closingEndsAt({ ...over, kind: "forced", origin: "aula", now: at("20:12") })).toEqual(at("19:42"));
  });
});

describe("Lezioni v2: argomento finale e secondi", () => {
  it("vince il capitolo con più tempo, a parità il primo aperto", () => {
    expect(finalTopicChapter({ a: 100, b: 300 }, { a: 1, b: 2 })).toBe("b");
    expect(finalTopicChapter({ a: 200, b: 200 }, { a: 5, b: 2 })).toBe("b");
    expect(finalTopicChapter({}, {})).toBeNull();
    expect(finalTopicChapter({ a: 0 }, { a: 1 })).toBeNull();
  });

  it("mai più secondi del tempo reale trascorso", () => {
    expect(creditableSeconds({ a: 30 }, 20_000)).toEqual({ a: 20 });
    expect(creditableSeconds({ a: 10, b: 15 }, 20_000)).toEqual({ a: 10, b: 10 });
    expect(creditableSeconds({ a: -5, b: 3.7 }, 60_000)).toEqual({ b: 3 });
    expect(creditableSeconds({ a: 30 }, -1)).toEqual({});
  });

  it("la riga d'avviso compare 10' prima della fine", () => {
    expect(conflictWarningDue(at("18:49"), at("19:00"))).toBe(false);
    expect(conflictWarningDue(at("18:50"), at("19:00"))).toBe(true);
    expect(LESSON_TIMING.conflictLeadMs).toBe(10 * 60_000);
  });
});
