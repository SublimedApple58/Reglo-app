import { streetFromMarkers } from "@/lib/autoscuole/road/marker-street";

// Un metro di latitudine ≈ 1 / 111 320 gradi.
const LAT = 41.5;
const LNG = 14.2;
const north = (m: number) => LAT + m / 111_320;

describe("REG-834 — la via del mirino dalle segnalazioni che ce l'hanno", () => {
  it("prende la via della segnalazione più vicina entro 40 m", () => {
    const markers = [
      { lat: north(35), lng: LNG, street: "Via Lontana" },
      { lat: north(10), lng: LNG, street: "SS 365" },
    ];
    expect(streetFromMarkers(markers, { lat: LAT, lng: LNG })).toBe("SS 365");
  });

  it("senza nessuna vicina usa quella della stessa guida più vicina nel tempo", () => {
    const markers = [
      { lat: north(-250), lng: LNG, street: "SS 365", recordedAtMs: 1_000_000 - 40_000 },
      { lat: north(300), lng: LNG, street: "Contrada Cretone", recordedAtMs: 1_000_000 + 70_000 },
    ];
    expect(streetFromMarkers(markers, { lat: LAT, lng: LNG, atMs: 1_000_000 })).toBe("SS 365");
  });

  it("niente via se le segnalazioni sono lontane nel tempo o nello spazio", () => {
    const markers = [
      { lat: north(200), lng: LNG, street: "SS 365", recordedAtMs: 1_000_000 + 5 * 60_000 },
      { lat: north(900), lng: LNG, street: "Via Roma", recordedAtMs: 1_000_000 + 10_000 },
    ];
    expect(streetFromMarkers(markers, { lat: LAT, lng: LNG, atMs: 1_000_000 })).toBeNull();
    expect(streetFromMarkers(markers, { lat: LAT, lng: LNG })).toBeNull();
  });

  it("ignora le segnalazioni senza via", () => {
    const markers = [
      { lat: north(5), lng: LNG, street: null },
      { lat: north(20), lng: LNG, street: "  " },
      { lat: north(30), lng: LNG, street: "Via Cavour" },
    ];
    expect(streetFromMarkers(markers, { lat: LAT, lng: LNG })).toBe("Via Cavour");
  });
});
