import { getCachedCompanyServiceLimits } from "@/lib/autoscuole/cached-service";

/**
 * Il modulo «Gestionale» (fascicolo, pratica, Motorizzazione, cassa) è acceso
 * per questa autoscuola? Regola di Tiziano (8/12/2026): **a modulo spento niente
 * cambia** rispetto a oggi. Ogni comportamento nuovo del gestionale passa da qui.
 *
 * L'interruttore è `CompanyService(AUTOSCUOLE).limits.gestionaleEnabled`
 * (pattern di `roadEnabled`), acceso dal backoffice con REG-961. Spento di
 * default: manca o non è `true` = spento.
 */
export const GESTIONALE_LIMITS_KEY = "gestionaleEnabled" as const;

export const isGestionaleEnabledInLimits = (
  limits: Record<string, unknown> | null | undefined,
): boolean => limits?.[GESTIONALE_LIMITS_KEY] === true;

/** Letto dalla cache delle impostazioni (5 min, stessa di prenotazioni e slot). */
export async function isGestionaleEnabled(companyId: string): Promise<boolean> {
  const limits = await getCachedCompanyServiceLimits(companyId);
  return isGestionaleEnabledInLimits(limits);
}
