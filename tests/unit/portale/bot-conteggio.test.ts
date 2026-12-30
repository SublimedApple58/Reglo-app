/** REG-882 — riga di conteggio sotto le tabelle del Portale: le forme viste sul vero e quella su più pagine. */
import { frasiDiConteggio, leggiConteggio, righeDellEsito } from "@/lib/portale/bot/pagina";

describe("leggiConteggio", () => {
  it.each([
    ["20 elementi trovati.", { totale: 20, da: null, a: null, completo: false }], // [VERO 28/12] Sessioni Approvate
    ["3 elementi trovati, elenco completo.", { totale: 3, da: null, a: null, completo: true }], // [VERO 28/12] Prenotazione
    ["Un solo elemento trovato.", { totale: 1, da: null, a: null, completo: false }], // [VERO] Verbali
    ["45 elementi trovati, visualizzati da 1 a 30.", { totale: 45, da: 1, a: 30, completo: false }], // mai visto sul vero
  ])("%s", (testo, atteso) => {
    expect(leggiConteggio(`Ricerca ... ${testo} Esporta Excel`)).toEqual(atteso);
  });

  it("senza riga di conteggio: null (caso dubbio)", () => {
    expect(leggiConteggio("Sel. Data Ses. Esame")).toBeNull();
  });
});


describe("log del conteggio (solo frasi del Portale e numeri)", () => {
  it("prende solo la frase di conteggio e quella di pagina, niente del resto della pagina", () => {
    const testo = "ROSSI MARIO RSSMRA80A01L219X\n20 elementi trovati.\nEsporta: Excel PDF\nPagina 1 di 2";
    expect(frasiDiConteggio(testo)).toEqual(["20 elementi trovati.", "Pagina 1 di 2"]);
    expect(frasiDiConteggio("nessun conteggio qui")).toEqual([]);
  });

  it("righe lette: un elenco o il primo elenco nell'oggetto", () => {
    expect(righeDellEsito([1, 2, 3])).toBe(3);
    expect(righeDellEsito({ app: ["a", "b"], mancanti: [] })).toBe(2);
    expect(righeDellEsito(null)).toBeNull();
  });
});
