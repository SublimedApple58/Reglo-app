/** REG-882 — dati della sezione «Sedute d'esame» (tavola B). */
import { seduteFinte } from "@/lib/portale/reading/sedute-finte";
import { filtraSedute, giornoIniziale, perGiorno, sedutePerVista } from "@/lib/portale/reading/sedute-view";

const list = sedutePerVista(seduteFinte(new Date("2026-12-23T10:00:00Z")));

describe("sedute d'esame per la vista", () => {
  it("dalle 19 colonne: posti liberi = posti dell'autoscuola meno quelli presi da lei", () => {
    expect(list).toHaveLength(17);
    expect(list[0]).toMatchObject({ date: "2027-01-05", deadline: "2026-12-29", kind: "driving", exam: "Esame di guida", free: 0, schoolSeats: 4 });
    expect(list[0].where).toBe("Torino Nord · aula 1 · 2 turni");
  });
  it("di base solo con posti liberi; filtro per tipo", () => {
    expect(filtraSedute(list, { soloLiberi: true, tipo: "tutti" }).every((s) => s.free > 0)).toBe(true);
    expect(filtraSedute(list, { soloLiberi: false, tipo: "theory" }).every((s) => s.kind === "theory")).toBe(true);
  });
  it("giorno iniziale = primo giorno da oggi con posti liberi; i giorni raccolgono le sedute", () => {
    expect(giornoIniziale(list, "2026-12-23")).toBe("2027-01-07");
    expect(perGiorno(list).get("2027-01-12")).toHaveLength(3);
  });
});
