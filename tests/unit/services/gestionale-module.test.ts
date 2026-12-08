import { isGestionaleEnabled, type CompanyServiceInfo } from "@/lib/services";

// REG-961: il modulo Gestionale nasce spento e vale solo `=== true`.
const withLimits = (limits: Record<string, unknown> | null, status: "active" | "disabled" = "active") =>
  [{ key: "AUTOSCUOLE", status, limits }] as unknown as CompanyServiceInfo[];

describe("modulo Gestionale (REG-961)", () => {
  it("è spento di default, anche senza servizi o limits", () => {
    expect(isGestionaleEnabled(null)).toBe(false);
    expect(isGestionaleEnabled([])).toBe(false);
    expect(isGestionaleEnabled(withLimits(null))).toBe(false);
    expect(isGestionaleEnabled(withLimits({ roadEnabled: true }))).toBe(false);
  });

  it("vale solo true, non valori «quasi veri»", () => {
    expect(isGestionaleEnabled(withLimits({ gestionaleEnabled: true }))).toBe(true);
    expect(isGestionaleEnabled(withLimits({ gestionaleEnabled: "true" }))).toBe(false);
    expect(isGestionaleEnabled(withLimits({ gestionaleEnabled: 1 }))).toBe(false);
  });

  it("non dipende dagli altri moduli né dallo stato del servizio (standalone)", () => {
    expect(isGestionaleEnabled(withLimits({ gestionaleEnabled: true, secretaryOnly: true }))).toBe(true);
    expect(isGestionaleEnabled(withLimits({ gestionaleEnabled: true }, "disabled"))).toBe(true);
  });

  it("mai per un consorzio", () => {
    expect(isGestionaleEnabled(withLimits({ gestionaleEnabled: true, accountKind: "consorzio" }))).toBe(false);
  });
});
