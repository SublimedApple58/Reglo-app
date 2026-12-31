import { studentSituation, type SituationInput } from "@/components/students-v2/situation";
import type { ValorePratica } from "@/lib/portale/coda/pratica";
import { daFarePortale, situazioneConPortale, vistaPortaleAllievo, type PortaleAllievoInput } from "@/lib/portale/vista-allievo";

const ora = new Date("2026-12-31T10:00:00Z");
const quiz = { available: 3, phasesEnabled: ["TEORIA", "PRATICA"] as Array<"TEORIA" | "PRATICA">, signupStartPhase: "AWAITING" as const };
const sit: SituationInput = {
  phase: "PRATICA",
  quiz,
  hasSeat: false,
  gestionale: true,
  dossier: null,
  theoryExamAt: null,
  manualBlock: false,
  unpaidBlock: false,
  hasNextExam: false,
  examToRecord: false,
  examReady: true,
  hoursDone: true,
  hasUpcoming: false,
  hasLessons: true,
  hasQuizHistory: false,
  now: ora.getTime(),
};
const valore = (x: Partial<ValorePratica> = {}): ValorePratica => ({
  trovata: true,
  statoRichiesta: "ATTIVO",
  foglioRosa: { codice: null, emissione: "01/10/2026", scadenza: "01/04/2027" },
  prenotazione: { stato: null, prenotabile: true },
  esercitazioni: 6,
  ...x,
});
const input = (x: Partial<PortaleAllievoInput> = {}): PortaleAllievoInput => ({
  gestionale: true,
  pratica: { marcaOperativa: "MARCA", ministryStatus: "ATTIVO", pinkSheetExpiresAt: "2027-04-01T00:00:00Z" },
  lettura: { valore: valore(), lettoAt: "2026-12-31T09:42:00Z" },
  ops: [],
  esameInAgenda: null,
  guideObbligatorieFatte: 6,
  ora,
  ...x,
});
const op = (stato: string, x: Record<string, unknown> = {}) => ({
  stato,
  tentativi: 0,
  ultimoEsito: null,
  ultimaFamiglia: null,
  ultimoTentativoAt: null,
  prossimoTentativo: null,
  updatedAt: "2026-12-31T09:50:00Z",
  ...x,
});

describe("modulo spento = scheda identica a oggi", () => {
  it("senza Gestionale o senza pratica non c'è vista", () => {
    expect(vistaPortaleAllievo(input({ gestionale: false }))).toBeNull();
    expect(vistaPortaleAllievo(input({ pratica: null }))).toBeNull();
  });
  it("con la vista null la situazione è LO STESSO oggetto, per ogni fase e protagonista", () => {
    const casi: Array<Partial<SituationInput>> = [
      {},
      { phase: "TEORIA" },
      { phase: "AWAITING" },
      { manualBlock: true },
      { unpaidBlock: true, hasNextExam: true },
      { hasNextExam: true },
      { examToRecord: true },
      { examReady: false, hasUpcoming: true },
      { phase: "PATENTATO" },
    ];
    for (const c of casi) {
      const base = studentSituation({ ...sit, ...c });
      expect(situazioneConPortale(base, null)).toBe(base);
      expect(situazioneConPortale(base, vistaPortaleAllievo(input({ gestionale: false })))).toBe(base);
    }
  });
  it("una pratica in ordine e già in agenda non cambia niente", () => {
    const base = studentSituation({ ...sit, hasNextExam: true });
    const v = vistaPortaleAllievo(input({ lettura: { valore: valore({ prenotazione: { stato: "APPROVATA", prenotabile: false } }), lettoAt: "2026-12-31T09:42:00Z" }, esameInAgenda: { startsAt: "2027-01-14T09:00:00Z", creatoAt: "2026-12-20T10:00:00Z" } }));
    expect(v?.esame).toBe("coincide");
    expect(situazioneConPortale(base, v)).toBe(base);
  });
  it("«Esame da prenotare» solo col Portale", () => {
    expect(daFarePortale(null)).toBeNull();
    expect(daFarePortale(vistaPortaleAllievo(input()))).toEqual({ label: "Esame da prenotare", strong: true });
  });
});

describe("esame: prenotazione letta e agenda", () => {
  const prenotato = { valore: valore({ prenotazione: { stato: "APPROVATA", prenotabile: false } }), lettoAt: "2026-12-31T09:42:00Z" };
  it("prenotato sul Portale e non in agenda → protagonista «Mettilo in agenda» al posto di «Pronto per l'esame»", () => {
    const base = studentSituation(sit);
    expect(base.hero?.kind).toBe("ready");
    const s = situazioneConPortale(base, vistaPortaleAllievo(input({ lettura: prenotato })));
    expect(s.hero).toEqual({ kind: "exam-portale", action: "exam-to-agenda" });
    expect(s.steps.map((x) => x.kind)).not.toContain("book-exam");
  });
  it("con una protagonista più urgente (blocco) l'esame del Portale scende fra i passi", () => {
    const base = studentSituation({ ...sit, manualBlock: true });
    const s = situazioneConPortale(base, vistaPortaleAllievo(input({ lettura: prenotato })));
    expect(s.hero?.kind).toBe("blocked");
    expect(s.steps).toContainEqual({ kind: "exam-portale", action: "exam-to-agenda" });
  });
  it("una prenotazione annullata non conta", () => {
    const v = vistaPortaleAllievo(input({ lettura: { valore: valore({ prenotazione: { stato: "ANNULLATA", prenotabile: true } }), lettoAt: "2026-12-31T09:42:00Z" } }));
    expect(v?.esame).toBeNull();
    expect(v?.daPrenotare).toBe(true);
  });
  it("in agenda ma il Portale, letto DOPO, non ha la prenotazione → passo «Apri in agenda»", () => {
    const esame = { startsAt: "2027-01-14T09:00:00Z", creatoAt: "2026-12-30T10:00:00Z" };
    const v = vistaPortaleAllievo(input({ esameInAgenda: esame }));
    expect(v?.esame).toBe("solo-agenda");
    expect(v?.daPrenotare).toBe(false);
    const s = situazioneConPortale(studentSituation({ ...sit, hasNextExam: true }), v);
    expect(s.steps).toContainEqual({ kind: "exam-not-booked", action: "agenda" });
  });
  it("letto PRIMA della creazione dell'esame non dice niente (il Portale non poteva saperlo)", () => {
    const v = vistaPortaleAllievo(input({ esameInAgenda: { startsAt: "2027-01-14T09:00:00Z", creatoAt: "2026-12-31T09:50:00Z" } }));
    expect(v?.esame).toBeNull();
  });
});

describe("foglio rosa, stato della pratica, guide", () => {
  it("foglio rosa in scadenza entro 60 giorni e scaduto", () => {
    expect(vistaPortaleAllievo(input({ pratica: { marcaOperativa: "M", ministryStatus: null, pinkSheetExpiresAt: "2027-02-10T00:00:00Z" } }))?.foglioRosa).toMatchObject({ stato: "in-scadenza", giorni: 41 });
    const s = situazioneConPortale(studentSituation(sit), vistaPortaleAllievo(input({ pratica: { marcaOperativa: "M", ministryStatus: null, pinkSheetExpiresAt: "2026-12-01T00:00:00Z" } })));
    expect(s.steps).toContainEqual({ kind: "pink-expired", action: null });
  });
  it("«Attiva» non si mostra; uno stato che chiede un gesto è il primo passo", () => {
    expect(vistaPortaleAllievo(input())?.statoPratica).toBeNull();
    const v = vistaPortaleAllievo(input({ pratica: { marcaOperativa: "M", ministryStatus: "DA_PAGARE", pinkSheetExpiresAt: null } }));
    expect(v?.statoPratica).toEqual({ codice: "DA_PAGARE", testo: "Da pagare" });
    const s = situazioneConPortale(studentSituation({ ...sit, examReady: false, hasUpcoming: true }), v);
    expect(s.steps[0]).toEqual({ kind: "case-status", action: "dossier" });
  });
  it("guide obbligatorie fatte che non risultano sul Portale", () => {
    const v = vistaPortaleAllievo(input({ lettura: { valore: valore({ esercitazioni: 4 }), lettoAt: "2026-12-31T09:42:00Z" } }));
    expect(v?.guideNonSulPortale).toBe(2);
    expect(vistaPortaleAllievo(input({ lettura: { valore: valore({ esercitazioni: null }), lettoAt: "2026-12-31T09:42:00Z" } }))?.guideNonSulPortale).toBeNull();
  });
});

describe("stato della lettura (testata di «Pratica sul Portale»)", () => {
  it("letta, mai, senza Marca", () => {
    expect(vistaPortaleAllievo(input())?.lettura).toEqual({ stato: "letta", letta: "oggi alle 10:42", puoAggiornare: true });
    expect(vistaPortaleAllievo(input({ lettura: null }))?.lettura).toMatchObject({ stato: "mai", puoAggiornare: true });
    expect(vistaPortaleAllievo(input({ pratica: { marcaOperativa: " ", ministryStatus: null, pinkSheetExpiresAt: null } }))?.lettura).toMatchObject({ stato: "senza-marca", puoAggiornare: false });
  });
  it("in lettura, non riuscita (ci pensa Reglo), credenziali", () => {
    expect(vistaPortaleAllievo(input({ ops: [op("in-coda")] }))?.lettura).toMatchObject({ stato: "in-corso", puoAggiornare: false });
    expect(vistaPortaleAllievo(input({ ops: [op("in-coda", { tentativi: 1, ultimaFamiglia: "A" })] }))?.lettura.stato).toBe("non-riuscita");
    expect(vistaPortaleAllievo(input({ ops: [op("da-sistemare")] }))?.lettura.stato).toBe("credenziali");
    // una lettura salvata dopo il fallimento vale più del fallimento
    expect(vistaPortaleAllievo(input({ ops: [op("fallita", { updatedAt: "2026-12-31T09:00:00Z" })] }))?.lettura.stato).toBe("letta");
    expect(vistaPortaleAllievo(input({ ops: [op("fallita")] }))?.lettura).toMatchObject({ stato: "non-riuscita", puoAggiornare: false });
  });
});
