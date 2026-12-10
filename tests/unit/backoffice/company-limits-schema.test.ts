import { backofficeCompanyLimitsSchema } from "@/lib/backoffice/company-limits-schema";

// Forma reale dei limits in prod (10/12/2026): «Salva modifiche» del backoffice
// rispondeva «Invalid input» perché `roadCustomMarkers` è un array di oggetti.
const prodLikeLimits = {
  roadEnabled: true,
  gestionaleEnabled: true,
  phasesEnabled: ["TEORIA", "PRATICA"],
  quizSeats: 30,
  voiceLineRef: null,
  slotFillChannels: ["push", "whatsapp"],
  agendaColorExceptions: { lesson: true },
  consorzioPricing: { hourlyByCategory: { B: 45 } },
  roadCustomMarkers: [
    { id: "91cd0fd1", label: "Strettoia" },
    { id: "e0e63597", label: "Partenza in salita" },
  ],
};

describe("backofficeCompanyLimitsSchema", () => {
  it("accetta i limits di un'autoscuola con segnalazioni Road personalizzate", () => {
    const parsed = backofficeCompanyLimitsSchema.safeParse(prodLikeLimits);
    expect(parsed.success).toBe(true);
    expect(parsed.success && parsed.data.roadCustomMarkers).toEqual(prodLikeLimits.roadCustomMarkers);
  });

  it("accetta valori JSON annidati su chiavi che il backoffice non governa", () => {
    const parsed = backofficeCompanyLimitsSchema.safeParse({
      futureKey: [{ a: [1, { b: null }] }],
    });
    expect(parsed.success).toBe(true);
  });

  it("rifiuta un modulo acceso con un valore non booleano", () => {
    expect(backofficeCompanyLimitsSchema.safeParse({ gestionaleEnabled: "true" }).success).toBe(false);
    expect(backofficeCompanyLimitsSchema.safeParse({ roadEnabled: 1 }).success).toBe(false);
  });

  it("rifiuta segnalazioni Road senza id o etichetta", () => {
    expect(
      backofficeCompanyLimitsSchema.safeParse({ roadCustomMarkers: [{ id: "x" }] }).success,
    ).toBe(false);
  });

  it("rifiuta valori non JSON", () => {
    expect(backofficeCompanyLimitsSchema.safeParse({ when: new Date() }).success).toBe(false);
    expect(backofficeCompanyLimitsSchema.safeParse({ fn: () => 1 }).success).toBe(false);
  });
});
