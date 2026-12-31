/** REG-882 piano 020 fase 5 — riga dell'escalation per il backoffice (`coda/escalation-backoffice.ts`). */
import type { BotEscalation } from "@/lib/portale/bot/escalation";
import { createEscalationBackoffice, MAX_PASSI, MAX_TESTO, rigaEscalation } from "@/lib/portale/coda/escalation-backoffice";

const esc = (o: Partial<BotEscalation> = {}): BotEscalation => ({
  esito: "escalation",
  flusso: "pagamenti",
  motivo: "1 pagamenti: né la tabella dei pagamenti né una risposta «nessun risultato» nota",
  percorso: "/pagopa/mieiPagamenti.action",
  titolo: "I miei pagamenti",
  struttura: null,
  catturaPng: "iVBORw0KGgo=",
  motivoSenzaCattura: null,
  testo: "Testo [NOME]",
  passi: ["1 pagamenti: «I miei pagamenti»"],
  quando: "2026-12-31T09:00:00.000Z",
  ...o,
});
const op = { id: "00000000-0000-0000-0000-0000abcd1234", companyId: "c1", tipo: "pagamenti" };

describe("escalation al backoffice", () => {
  it("riga: dati dell'operazione e del bot, senza la cattura PNG", () => {
    const r = rigaEscalation(op, esc());
    expect(r).toEqual({ companyId: "c1", operazioneId: op.id, tipo: "pagamenti", esito: "escalation", flusso: "pagamenti", motivo: esc().motivo, percorso: "/pagopa/mieiPagamenti.action", titolo: "I miei pagamenti", testo: "Testo [NOME]", passi: esc().passi });
    expect(JSON.stringify(r)).not.toContain("iVBOR");
  });

  it("tetti: testo, passi e righe tagliati", () => {
    const r = rigaEscalation(op, esc({ testo: "x".repeat(MAX_TESTO + 50), passi: Array.from({ length: 40 }, (_, i) => `passo ${i}`), motivo: "m".repeat(900) }));
    expect(r.testo!.length).toBe(MAX_TESTO + 1);
    expect(r.passi).toHaveLength(MAX_PASSI);
    expect(r.passi[0]).toBe("passo 10");
    expect(r.motivo.length).toBe(501);
  });

  it("scrive una riga e lo dice nel log (solo tipo e id breve)", async () => {
    const create = jest.fn(async () => undefined);
    const log: string[] = [];
    await createEscalationBackoffice({ portaleEscalation: { create } }, (l) => void log.push(l))(op as never, esc());
    expect(create).toHaveBeenCalledTimes(1);
    expect(log).toEqual(["escalation di pagamenti abcd1234 consegnata al backoffice"]);
  });
});
