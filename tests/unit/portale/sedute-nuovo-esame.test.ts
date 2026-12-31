import { seduteDelTipo, seduteNuovoEsame } from "@/lib/portale/reading/sedute-nuovo-esame";
import type { SedutaView } from "@/lib/portale/reading/sedute-view";

const s = (date: string, kind: "driving" | "theory", free: number, deadline: string | null, place: string | null = "Torino Nord"): SedutaView => ({
  id: `${date}-${kind}-${free}`,
  date,
  deadline,
  kind,
  exam: kind === "driving" ? "Esame di guida" : "Esame di teoria",
  where: place ?? "",
  place,
  free,
  schoolSeats: 8,
});

describe("seduteNuovoEsame (piano 023, fase 3)", () => {
  it("testi come l'anteprima: giorno, località · posti · prenoti entro (mese solo se cambia)", () => {
    const r = seduteNuovoEsame([s("2027-01-14", "driving", 5, "2027-01-08"), s("2027-02-02", "driving", 1, "2027-01-27", null)], "2026-12-31");
    expect(seduteNuovoEsame([s("2027-01-14", "driving", 5, null, "Motorizzazione di Torino")], "2026-12-31")[0].quando).toBe("Seduta del Portale · Torino · 5 posti");
    expect(r.map((x) => [x.title, x.sub, x.quando])).toEqual([
      ["Giovedì 14 gennaio", "Torino Nord · 5 posti · prenoti entro venerdì 8", "Seduta del Portale · Torino Nord · 5 posti"],
      ["Martedì 2 febbraio", "1 posto · prenoti entro mercoledì 27 gennaio", "Seduta del Portale · 1 posto"],
    ]);
  });

  it("fuori: passate, piene, con la prenotazione già chiusa; per tipo, le prime 3 in ordine di giorno", () => {
    const all = seduteNuovoEsame(
      [
        s("2026-12-30", "driving", 4, null),
        s("2027-01-10", "driving", 0, null),
        s("2027-01-12", "driving", 3, "2026-12-30"),
        s("2027-01-28", "driving", 6, null),
        s("2027-01-19", "driving", 2, null),
        s("2027-01-14", "driving", 5, null),
        s("2027-01-15", "theory", 9, null),
        s("2027-01-29", "driving", 2, null),
      ],
      "2026-12-31",
    );
    expect(seduteDelTipo(all, "driving").map((x) => x.date)).toEqual(["2027-01-14", "2027-01-19", "2027-01-28"]);
    expect(seduteDelTipo(all, "theory").map((x) => x.date)).toEqual(["2027-01-15"]);
  });
});
