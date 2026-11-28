/**
 * REG-819 — percorso unico dell'app (registrazione, primo accesso,
 * onboarding): cosa serve sapere PRIMA del login per costruire i passi, e cosa
 * la registrazione può ricevere in più in un colpo solo. Regole pure.
 *
 * Tutto additivo: le app già installate non mandano questi campi e ignorano
 * quelli nuovi nelle risposte.
 */
import {
  STUDENT_AVAILABILITY_BANDS,
  STUDENT_RANGE_RULES,
} from "@/lib/autoscuole/student-availability";
import { decideSignupPhase } from "@/lib/autoscuole/signup-start-phase";
import { STUDENT_LICENSE_CATEGORIES, TRANSMISSIONS } from "@/lib/autoscuole/license";

type LimitsLike = Record<string, unknown> | null | undefined;

/** Quello che serve allo step Disponibilità senza una sessione. */
export type PreLoginAvailability = {
  /** true = in fase guide: lo step non si può rimandare. */
  required: boolean;
  bands: Array<{ key: string; label: string; startMinutes: number; endMinutes: number }>;
  rules: {
    minMinutes: number;
    maxMinutes: number;
    stepMinutes: number;
    maxPerDay: number;
    minDurationMinutes: number;
  };
};

export const preLoginAvailability = (required: boolean, minDurationMinutes: number): PreLoginAvailability => ({
  required,
  bands: STUDENT_AVAILABILITY_BANDS.map((b) => ({ ...b })),
  rules: { ...STUDENT_RANGE_RULES, minDurationMinutes },
});

/**
 * Chi si registra parte dalle guide? Solo allora le disponibilità sono
 * obbligatorie. I posti quiz non contano: fanno scegliere fra TEORIA e
 * AWAITING, mai PRATICA.
 */
export const signupStartsInDrivingPhase = (limits: LimitsLike): boolean =>
  decideSignupPhase(limits, 0).studentPhase === "PRATICA";

/**
 * Patente e cambio mandati con la registrazione: valgono solo se l'autoscuola
 * lascia la scelta all'allievo (REG-424) e la categoria è fra quelle che può
 * scegliere. Altrimenti null: decide l'autoscuola, o lo chiederà l'onboarding.
 */
export const signupLicenseChoice = (
  limits: LimitsLike,
  input: { licenseCategory?: string | null; transmission?: string | null },
): { licenseCategory: string; transmission: string } | null => {
  if (limits?.licensePathMode === "fixed_default") return null;
  const category = input.licenseCategory;
  if (!category || !(STUDENT_LICENSE_CATEGORIES as readonly string[]).includes(category)) return null;
  const transmission =
    input.transmission && (TRANSMISSIONS as readonly string[]).includes(input.transmission)
      ? input.transmission
      : "manual";
  return { licenseCategory: category, transmission };
};
