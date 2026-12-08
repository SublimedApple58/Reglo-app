import { getCachedCompanyServiceLimits } from "@/lib/autoscuole/cached-service";
import { isGestionaleEnabled as isGestionaleEnabledForServices, type ServiceLimits } from "@/lib/services";

/**
 * Adattatori dell'interruttore del modulo «Gestionale» (REG-961,
 * `isGestionaleEnabled` in `lib/services.ts`: unica regola, qui non si duplica)
 * per i punti che hanno in mano solo i `limits` o solo il `companyId`.
 * Regola dell'8/12/2026: a modulo spento niente cambia rispetto a oggi.
 */
export const isGestionaleEnabledInLimits = (
  limits: Record<string, unknown> | null | undefined,
): boolean =>
  isGestionaleEnabledForServices([
    { key: "AUTOSCUOLE", status: "active", limits: (limits ?? null) as ServiceLimits | null },
  ]);

/** Dalla cache delle impostazioni (5 min, invalidata dal backoffice al salvataggio). */
export async function isGestionaleEnabled(companyId: string): Promise<boolean> {
  const limits = await getCachedCompanyServiceLimits(companyId);
  return isGestionaleEnabledInLimits(limits);
}
