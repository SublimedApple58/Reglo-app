/** REG-882 — riga di conteggio sotto le tabelle del Portale: le forme viste sul vero e quella su più pagine. */
import { leggiConteggio } from "@/lib/portale/bot/pagina";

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
