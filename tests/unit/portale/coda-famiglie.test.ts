/**
 * REG-882 — coda delle operazioni sul Portale: classificazione e regole (piano 018, fase 1).
 */
import { ESITI, type CodiceEsito } from "@/lib/portale/bot/esiti";
import { chiaveOperazione, parametriStabili } from "@/lib/portale/coda/chiave";
import {
  ATTESE_MINUTI,
  attesaMinuti,
  comportamento,
  dentroOrario,
  entroOrario,
  oraRoma,
  eUrgente,
  FAMIGLIA_DI,
  famiglieCoprenoCatalogo,
  famigliaDi,
  interruttoreScatta,
  MOSTRA_NUMERO_TENTATIVI,
  prossimoTentativo,
  statoAttivo,
  TETTO_TENTATIVI,
} from "@/lib/portale/coda/famiglie";

describe("famiglie: ogni esito del catalogo ne ha una", () => {
  it("il Record copre tutto CodiceEsito, a compilazione e a runtime", () => {
    expect(famiglieCoprenoCatalogo()).toBe(true);
    for (const c of Object.keys(ESITI) as CodiceEsito[]) expect(FAMIGLIA_DI[c]).toMatch(/^[ABCDE]$/);
  });
  it("mappa i codici chiave sulle famiglie giuste (piano 018 §2)", () => {
    expect(FAMIGLIA_DI["portale-non-disponibile"]).toBe("A");
    expect(FAMIGLIA_DI["app-non-disponibili"]).toBe("A");
    expect(FAMIGLIA_DI["servizio-assente"]).toBe("D");
    expect(FAMIGLIA_DI.sessione).toBe("A");
    expect(FAMIGLIA_DI.blocco).toBe("B");
    expect(FAMIGLIA_DI.credenziali).toBe("C");
    expect(FAMIGLIA_DI["pin-mancante"]).toBe("C");
    expect(FAMIGLIA_DI["criteri-insufficienti"]).toBe("D");
    expect(FAMIGLIA_DI.escalation).toBe("D");
    expect(FAMIGLIA_DI["non-prenotabile"]).toBe("E");
  });
  it("un esito fuori catalogo cade in D: nel dubbio non si riprova", () => {
    expect(famigliaDi("codice-mai-visto")).toBe("D");
    expect(famigliaDi(null)).toBe("D");
  });
});

describe("comportamento della coda per esito", () => {
  it("A (Portale giù): riprogramma, non ferma l'account, conta per l'interruttore", () => {
    const c = comportamento("portale-non-disponibile");
    expect(c).toMatchObject({ famiglia: "A", riprogramma: true, fermaAccount: false, contaPerInterruttore: true, avvisoTitolare: "se-urgente" });
  });
  it("B (403): riprogramma, ferma l'account, conta per l'interruttore", () => {
    const c = comportamento("blocco");
    expect(c).toMatchObject({ famiglia: "B", riprogramma: true, fermaAccount: true, contaPerInterruttore: true });
  });
  it("C (credenziali): stop, ferma l'account, avvisa subito il titolare, stato da-sistemare", () => {
    const c = comportamento("password-scaduta");
    expect(c).toMatchObject({ famiglia: "C", riprogramma: false, fermaAccount: true, statoFinale: "da-sistemare", avvisoTitolare: "subito" });
  });
  it("D (errore nostro/tecnico): non si riprogramma, va a noi (ferma), nessun avviso al titolare", () => {
    const c = comportamento("criteri-insufficienti");
    expect(c).toMatchObject({ famiglia: "D", riprogramma: false, statoFinale: "ferma", avvisoTitolare: "no" });
  });
  it("E (esito previsto): operazione finita", () => {
    expect(comportamento("non-prenotabile")).toMatchObject({ famiglia: "E", riprogramma: false, statoFinale: "fatta" });
  });
});

describe("attese a scalare (Tiziano 29/12)", () => {
  it("5 → 5 → 10 → 15 → 30 → 60, poi stop al tetto", () => {
    expect(ATTESE_MINUTI).toEqual([5, 5, 10, 15, 30, 60]);
    expect([1, 2, 3, 4, 5, 6].map((n) => attesaMinuti(n))).toEqual([5, 5, 10, 15, 30, 60]);
    expect(attesaMinuti(TETTO_TENTATIVI)).toBeNull();
    expect(attesaMinuti(99)).toBeNull();
  });
  it("il margine ±20% sposta l'attesa senza stravolgerla", () => {
    expect(attesaMinuti(3, 0)).toBe(8); // 10 * 0.8
    expect(attesaMinuti(3, 0.999)).toBe(12); // ~10 * 1.2
  });
});

describe("orario del Portale 09:00–19:30", () => {
  // Istanti sull'ora di Roma (dicembre = CET, +01:00), qualunque sia il fuso della macchina.
  const at = (h: number, m = 0, giorno = 29) => new Date(`2026-12-${giorno}T${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00+01:00`);
  it("dentro e fuori orario", () => {
    expect(entroOrario(at(9, 0))).toBe(true);
    expect(entroOrario(at(19, 30))).toBe(true);
    expect(entroOrario(at(8, 59))).toBe(false);
    expect(entroOrario(at(19, 31))).toBe(false);
    expect(entroOrario(at(3))).toBe(false);
  });
  it("sposta prima dell'apertura all'apertura di oggi, dopo la chiusura a domani", () => {
    expect(dentroOrario(at(7, 0))).toEqual(at(9, 0));
    expect(dentroOrario(at(22, 0))).toEqual(at(9, 0, 30));
    expect(dentroOrario(at(11, 15))).toEqual(at(11, 15)); // dentro orario: invariato
  });
  it("usa l'ora di Roma anche se l'istante è scritto in UTC", () => {
    expect(oraRoma(new Date("2026-12-29T08:30:00Z"))).toEqual({ h: 9, m: 30 });
    expect(entroOrario(new Date("2026-12-29T08:30:00Z"))).toBe(true); // 09:30 a Roma
    expect(entroOrario(new Date("2026-12-29T18:45:00Z"))).toBe(false); // 19:45 a Roma
    expect(entroOrario(new Date("2026-07-01T07:30:00Z"))).toBe(true); // 09:30 a Roma (ora legale)
  });
  it("prossimoTentativo resta nell'orario e dà null al tetto", () => {
    const next = prossimoTentativo(at(19, 20), 1, 0.5); // 19:20 + 5 min = 19:25, dentro
    expect(next && entroOrario(next)).toBe(true);
    const tardi = prossimoTentativo(at(19, 29), 3, 0.5); // 19:29 + 10 min → oltre le 19:30 → domani 09:00
    expect(tardi).toEqual(at(9, 0, 30));
    expect(prossimoTentativo(at(10), TETTO_TENTATIVI)).toBeNull();
  });
});

describe("interruttore generale (Tiziano 29/12)", () => {
  it("scatta solo se TUTTE le autoscuole attive (>=2) falliscono", () => {
    expect(interruttoreScatta(3, 3)).toBe(true);
    expect(interruttoreScatta(2, 2)).toBe(true);
    expect(interruttoreScatta(3, 2)).toBe(false); // non tutte
    expect(interruttoreScatta(1, 1)).toBe(false); // una sola: ferma solo quella
  });
});

describe("urgenza (Tiziano 29/12, «entrambe le cose»)", () => {
  const now = new Date(2026, 11, 29, 10, 0, 0, 0);
  it("urgente se segnata dal titolare, se è una scrittura, o se la scadenza è < 48 h", () => {
    expect(eUrgente({ natura: "lettura", urgente: true }, now)).toBe(true);
    expect(eUrgente({ natura: "scrittura" }, now)).toBe(true);
    expect(eUrgente({ natura: "lettura", scadenza: new Date(now.getTime() + 10 * 3600_000) }, now)).toBe(true);
    expect(eUrgente({ natura: "lettura", scadenza: new Date(now.getTime() + 72 * 3600_000) }, now)).toBe(false);
    expect(eUrgente({ natura: "lettura" }, now)).toBe(false);
  });
});

describe("chiave di unicità", () => {
  it("lettura: fonde parametri uguali a prescindere dall'ordine", () => {
    const a = chiaveOperazione({ natura: "lettura", tipo: "verbali", parametri: { da: "2026-12-01", a: "2026-12-07", tipoEsame: "QUIZ" } });
    const b = chiaveOperazione({ natura: "lettura", tipo: "verbali", parametri: { tipoEsame: "QUIZ", a: "2026-12-07", da: "2026-12-01" } });
    expect(a).toBe(b);
    expect(a).toContain("lettura:verbali:");
  });
  it("scrittura: include allievo e dataHash, distingue hash diversi", () => {
    const base = { natura: "scrittura" as const, tipo: "exam_request", studentId: "stu-1" };
    expect(chiaveOperazione({ ...base, dataHash: "h1" })).toBe("scrittura:exam_request:stu-1:h1");
    expect(chiaveOperazione({ ...base, dataHash: "h1" })).not.toBe(chiaveOperazione({ ...base, dataHash: "h2" }));
  });
  it("parametriStabili scarta i vuoti", () => {
    expect(parametriStabili({ a: "1", b: "", c: null, d: undefined })).toBe("a=1");
    expect(parametriStabili(null)).toBe("");
  });
});

describe("regole di contorno", () => {
  it("default trasparenza: non si mostra il numero di tentativi", () => expect(MOSTRA_NUMERO_TENTATIVI).toBe(false));
  it("stati attivi occupano la chiave di unicità", () => {
    expect(statoAttivo("in-coda")).toBe(true);
    expect(statoAttivo("da-verificare")).toBe(true);
    expect(statoAttivo("fatta")).toBe(false);
    expect(statoAttivo("annullata")).toBe(false);
  });
});
