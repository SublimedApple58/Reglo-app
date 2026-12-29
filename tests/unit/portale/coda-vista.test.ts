/**
 * REG-882 — riga di stato e testi degli avvisi della coda (piano 018 §5, fase 5).
 */
import { destinazione } from "@/lib/portale/coda/avvisi";
import { cosaE, quando, rigaDiStato, testoAvviso } from "@/lib/portale/coda/vista";

const NOW = new Date("2026-12-29T10:00:00+01:00");
const MIN = 60_000;
const op = (o: Partial<Parameters<typeof rigaDiStato>[0]> = {}) => ({ stato: "in-coda" as const, tentativi: 0, prossimoTentativo: null, ultimaFamiglia: null, ultimoEsito: null, ...o });

describe("quando", () => {
  it("oggi, domani, altro giorno (ora di Roma, senza zero davanti all'ora)", () => {
    expect(quando(new Date("2026-12-29T14:30:00+01:00"), NOW)).toBe("alle 14:30");
    expect(quando(new Date("2026-12-30T09:05:00+01:00"), NOW)).toBe("domani alle 9:05");
    expect(quando(new Date("2027-01-04T09:00:00+01:00"), NOW)).toMatch(/^lun 4 gen alle 9:00$/);
  });
});

describe("rigaDiStato", () => {
  it("appena chiesta o in corso: niente riga, i tre puntini", () => {
    expect(rigaDiStato(op(), null, NOW).tipo).toBe("in-corso");
    expect(rigaDiStato(op({ stato: "in-corso", tentativi: 3 }), null, NOW).tipo).toBe("in-corso");
  });
  it("dopo un guasto: riga calma con l'ora, annullabile; mai il numero di tentativi", () => {
    const r = rigaDiStato(op({ tentativi: 2, prossimoTentativo: new Date(NOW.getTime() + 30 * MIN), ultimaFamiglia: "A" }), null, NOW);
    expect(r).toEqual({ tipo: "calma", testo: "Il Portale dell'Automobilista non risponde. Riproviamo alle 10:30.", annullabile: true });
  });
  it("pausa generale: «in difficoltà», l'ora è la più lontana fra tentativo e fine pausa", () => {
    const r = rigaDiStato(op({ tentativi: 1, prossimoTentativo: new Date(NOW.getTime() + 5 * MIN) }), { stato: "pausa", finoA: new Date(NOW.getTime() + 15 * MIN) }, NOW);
    expect(r.tipo === "calma" && r.testo).toBe("Il Portale dell'Automobilista è in difficoltà. Riproviamo alle 10:15.");
    // Pausa a mano: nessuna ora.
    const m = rigaDiStato(op(), { stato: "pausa", finoA: null }, NOW);
    expect(m.tipo === "calma" && m.testo).toBe("Il Portale dell'Automobilista è in difficoltà. Riproviamo appena possibile.");
  });
  it("credenziali: riga nera con UNA azione verso le impostazioni", () => {
    expect(rigaDiStato(op({ stato: "da-sistemare" }), null, NOW)).toMatchObject({ tipo: "azione", cta: { href: "impostazioni-portale" } });
  });
  it("da verificare: calma, mai annullabile né «Rinvia»", () => {
    expect(rigaDiStato(op({ stato: "da-verificare" }), null, NOW)).toEqual({ tipo: "calma", testo: "Stiamo controllando sul Portale se l'invio è arrivato.", annullabile: false });
  });
  it("fatta o annullata: nessuna riga", () => {
    expect(rigaDiStato(op({ stato: "fatta" }), null, NOW).tipo).toBe("nessuna");
    expect(rigaDiStato(op({ stato: "annullata" }), null, NOW).tipo).toBe("nessuna");
  });
});

describe("avvisi", () => {
  it("testi senza codici né numeri di tentativi; il tocco porta all'allievo o alle impostazioni", () => {
    const t = testoAvviso("troppo-a-lungo", cosaE("exam_booking"), "Giulia");
    expect(t).toContain("prenotazione d'esame di Giulia");
    expect(t).toContain("Call Center");
    expect(testoAvviso("da-sistemare", cosaE("sedute"), null)).toMatch(/password del Portale/);
    expect(destinazione({ studentId: "s1", stato: "in-coda" })).toBe("?tab=students&student=s1");
    expect(destinazione({ studentId: "s1", stato: "da-sistemare" })).toBe("?tab=settings&pane=portale");
    expect(destinazione({ studentId: null, stato: "in-coda" })).toBe("?tab=settings&pane=portale");
  });
});
