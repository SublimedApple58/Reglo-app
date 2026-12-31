/**
 * REG-882 piano 021 — pagine di dati del Portale: stato dell'ultima lettura, gruppi dei candidati e pagamenti
 * dalle letture salvate. Tutto puro.
 */
import { prossimoGiro, quando, statoLettura, type OpStato } from "@/lib/portale/coda/stato-lettura";
import { candidatiDaLetture, finestraLeggibile, nomeEsame, nomePatente } from "@/lib/portale/reading/candidati-da-letture";
import { pagamentiDaLetture, perTariffa } from "@/lib/portale/reading/pagamenti-da-letture";

// 31/12/2026 15:00 a Roma = 14:00 UTC.
const ORA = new Date("2026-12-31T14:00:00Z");
const op = (o: Partial<OpStato>): OpStato => ({ stato: "fatta", tentativi: 1, ultimoEsito: null, ultimaFamiglia: null, ultimoTentativoAt: null, prossimoTentativo: null, updatedAt: ORA, ...o });
const base = { ora: ORA, participio: "Letti", giroAcceso: true };

describe("stato dell'ultima lettura", () => {
  it("orari di Roma: oggi, ieri, un altro giorno; prossimo giro", () => {
    expect(quando(new Date("2026-12-31T08:12:00Z"), ORA)).toBe("oggi alle 9:12");
    expect(quando(new Date("2026-12-30T08:12:00Z"), ORA)).toBe("ieri alle 9:12");
    expect(quando(new Date("2026-12-28T08:12:00Z"), ORA)).toBe("lunedì 28 dicembre alle 9:12");
    expect(prossimoGiro(new Date("2026-12-31T09:00:00Z"))).toBe("alle 14:00");
    expect(prossimoGiro(ORA)).toBe("domani alle 9:00");
    expect(prossimoGiro(new Date("2026-12-31T06:00:00Z"))).toBe("alle 9:00");
  });

  it("letta: quando e prossimo giro (solo col giro acceso); mai letta", () => {
    const lettoAt = new Date("2026-12-31T08:12:00Z");
    expect(statoLettura({ ...base, ops: [op({ updatedAt: lettoAt })], lettoAt })).toEqual({ tipo: "letta", testo: "Letti dal Portale oggi alle 9:12 · il prossimo giro domani alle 9:00", letti: "oggi alle 9:12" });
    expect(statoLettura({ ...base, giroAcceso: false, participio: "Lette", ops: [], lettoAt }).testo).toBe("Lette dal Portale oggi alle 9:12");
    expect(statoLettura({ ...base, ops: [], lettoAt: null }).tipo).toBe("mai");
    expect(statoLettura({ ...base, ops: [], lettoAt: null, mai: "Non ancora letti dal Portale" }).testo).toBe("Non ancora letti dal Portale");
  });

  it("in coda senza tentativi = in corso; riprogrammata dopo il Portale giù = non riuscita con l'ora del nuovo tentativo", () => {
    expect(statoLettura({ ...base, ops: [op({ stato: "in-coda", tentativi: 0 })], lettoAt: null }).tipo).toBe("in-corso");
    const s = statoLettura({
      ...base,
      ops: [op({ stato: "in-coda", ultimaFamiglia: "A", ultimoEsito: "portale-non-disponibile", ultimoTentativoAt: new Date("2026-12-31T13:03:00Z"), prossimoTentativo: new Date("2026-12-31T13:30:00Z"), updatedAt: new Date("2026-12-31T13:03:00Z") })],
      ora: new Date("2026-12-31T13:10:00Z"),
      lettoAt: new Date("2026-12-31T08:18:00Z"),
    });
    expect(s).toEqual({ tipo: "non-riuscita", testo: "L'ultima lettura, oggi alle 14:03, non è riuscita: il Portale non rispondeva. Riproviamo noi alle 14:30.", letti: "oggi alle 9:18" });
  });

  it("credenziali da sistemare; ferma senza lettura dopo = non riuscita; ferma ma letta dopo = letta", () => {
    expect(statoLettura({ ...base, ops: [op({ stato: "da-sistemare", ultimaFamiglia: "C" })], lettoAt: null }).tipo).toBe("credenziali");
    const ferma = op({ stato: "ferma", ultimaFamiglia: "A", ultimoTentativoAt: new Date("2026-12-31T12:00:00Z"), updatedAt: new Date("2026-12-31T12:00:00Z") });
    expect(statoLettura({ ...base, ops: [ferma], lettoAt: new Date("2026-12-31T08:00:00Z") }).testo).toBe("L'ultima lettura, oggi alle 13:00, non è riuscita. Riproviamo noi al prossimo giro.");
    expect(statoLettura({ ...base, ops: [ferma], lettoAt: new Date("2026-12-31T12:30:00Z") }).tipo).toBe("letta");
  });
});

describe("candidati dalle letture", () => {
  it("nomi leggibili", () => {
    expect([nomeEsame("TEORIA"), nomeEsame("QUIZ"), nomeEsame("GUIDA"), nomeEsame("")]).toEqual(["Teoria", "Teoria", "Guida", "Esame"]);
    expect([nomePatente("B"), nomePatente("a2"), nomePatente("CQC PERSONE")]).toEqual(["Patente B", "Patente A2", "Cqc persone"]);
    expect(finestraLeggibile("31/12/2026–07/01/2027")).toBe("sedute dal 31 dicembre al 7 gennaio");
    expect(finestraLeggibile(undefined)).toBeNull();
  });

  it("per ricerca vale la lettura più recente; gruppi vuoti fuori; teoria prima della guida", () => {
    const g = (indice: number, tipoEsame: string, abilitazione: string, candidati: number, finestra?: string) => ({ indice, ufficio: "TO", tipoEsame, abilitazione, candidati, stato: "x", finestra });
    const d = candidatiDaLetture([
      { parametri: { statoCandidati: "DA PRENOTARE" }, lettoAt: "2026-12-30T08:00:00Z", valore: [g(0, "TEORIA", "B", 99)] },
      { parametri: { statoCandidati: "DA PRENOTARE" }, lettoAt: "2026-12-31T08:00:00Z", valore: [g(0, "GUIDA", "B", 6), g(1, "TEORIA", "B", 9), g(2, "TEORIA", "AM", 0)] },
      { parametri: { statoCandidati: "PRENOTATI", tipoEsame: "GUIDA" }, lettoAt: "2026-12-31T08:05:00Z", valore: [g(0, "GUIDA", "B", 4, "31/12/2026–07/01/2027")] },
      { parametri: { statoCandidati: "PRENOTATI", tipoEsame: "QUIZ" }, lettoAt: "2026-12-31T08:06:00Z", valore: [] },
    ]);
    expect(d.readAt).toBe("2026-12-31T08:06:00.000Z");
    expect(d.daPrenotare.map((x) => [x.esame, x.patente, x.dove, x.candidati])).toEqual([
      ["Teoria", "Patente B", "TO · richiesta attiva", 9],
      ["Guida", "Patente B", "TO · richiesta attiva", 6],
    ]);
    expect(d.prenotati.map((x) => x.dove)).toEqual(["TO · sedute dal 31 dicembre al 7 gennaio"]);
    expect(candidatiDaLetture([])).toEqual({ readAt: null, daPrenotare: [], prenotati: [] });
  });
});

describe("pagamenti dalle letture", () => {
  const r = (id: string, stato: string, data: string, x: Partial<Record<string, string>> = {}) => ({ idCarrello: "C1", idRichiesta: id, codiceTariffa: "N001", ambito: "NAZIONALE", urgente: "NO", cumulativa: "NO", stato, dataCreazione: data, ...x });
  it("PAGATA = da usare, BRUCIATA = usati, altro a parte; la lettura più recente vince; ordine per giorno", () => {
    const d = pagamentiDaLetture([
      { lettoAt: "2026-12-30T08:00:00Z", valore: { richieste: [r("10", "PAGATA", "28/12/2026")], finestre: 1, pagineNonLette: 0 } },
      { lettoAt: "2026-12-31T08:00:00Z", valore: { richieste: [r("10", "BRUCIATA", "28/12/2026"), r("12", "PAGATA", "31/12/2026", { urgente: "SI" }), r("11", "ANNULLATA", "29/12/2026")], finestre: 1, pagineNonLette: 2 } },
    ]);
    expect(d.incompleto).toBe(true);
    expect(d.pagamenti.map((p) => [p.id, p.giorno, p.gruppo])).toEqual([
      ["12", "2026-12-31", "da-usare"],
      ["11", "2026-12-29", "altri"],
      ["10", "2026-12-28", "usati"],
    ]);
    // N001 non è nella mappa: titolo generico e il codice nella riga sotto; niente carrello.
    expect(d.pagamenti[0]).toMatchObject({ titolo: "Pagamento sul Portale", dettaglio: "Richiesta 12 · tariffa N001 · urgente" });
    expect(d.pagamenti[1].dettaglio).toBe("Richiesta 11 · tariffa N001 · annullata");
    const n = pagamentiDaLetture([{ lettoAt: ORA, valore: { richieste: [r("20", "PAGATA", "31/12/2026", { codiceTariffa: "N067" })], finestre: 1, pagineNonLette: 0 } }]);
    expect(n.pagamenti[0]).toMatchObject({ titolo: "Diritti per il conseguimento della patente", dettaglio: "Richiesta 20" });
    expect(pagamentiDaLetture([{ lettoAt: ORA, valore: null }]).pagamenti).toEqual([]);
  });

  it("«Da usare» per tariffa (piano 024): la più numerosa prima, la riga sotto senza la tariffa", () => {
    const d = pagamentiDaLetture([
      {
        lettoAt: ORA,
        valore: {
          richieste: [
            r("1", "PAGATA", "31/12/2026", { codiceTariffa: "N019" }),
            r("2", "PAGATA", "31/12/2026", { codiceTariffa: "N067" }),
            r("3", "PAGATA", "29/12/2026", { codiceTariffa: "N067", urgente: "SI" }),
            r("4", "PAGATA", "28/12/2026", { codiceTariffa: "N016" }),
          ],
          finestre: 1,
          pagineNonLette: 0,
        },
      },
    ]);
    const g = perTariffa(d.pagamenti);
    expect(g.map((x) => [x.titolo, x.righe.map((p) => p.richiesta)])).toEqual([
      ["Diritti per il conseguimento della patente", ["Richiesta 2", "Richiesta 3 · urgente"]],
      ["Bollo per la patente", ["Richiesta 1"]],
      ["Tariffa N016", ["Richiesta 4"]],
    ]);
  });
});
