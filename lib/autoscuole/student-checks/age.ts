import type { CheckFinding } from "./types";

/**
 * Età minima per categoria, art. 115 del Codice della Strada (scelte di Tiziano,
 * 8/12/2026). Le eccezioni di legge (A a 20 anni con A2 da 2 anni; C/CE a 18 e
 * D/DE a 21 con la CQC) stanno nel messaggio: il controllo è un **avviso**,
 * perché ci si iscrive anche qualche mese prima dell'età.
 *
 * Diventerà bloccante solo per l'invio alla Motorizzazione, se alla data della
 * domanda la norma non lo consente: da quando si possa presentare la domanda per
 * ogni categoria è una domanda aperta (plans/gestionale/003 §8).
 *
 * CQC, CQCP e ADR sono qualificazioni, non patenti: nessuna età qui.
 */
export const MIN_AGE_BY_CATEGORY: Readonly<Record<string, number>> = {
  AM: 14,
  AMQ: 14,
  A1: 16,
  B1: 16,
  A2: 18,
  B: 18,
  BE: 18,
  C1: 18,
  C1E: 18,
  A: 24,
  C: 21,
  CE: 21,
  D1: 21,
  D1E: 21,
  D: 24,
  DE: 24,
};

/** Eccezioni di legge ricordate nel messaggio dell'avviso. */
export const MIN_AGE_EXCEPTIONS: Readonly<Record<string, string>> = {
  A: "20 anni con la A2 da almeno 2 anni",
  C: "18 anni con la CQC",
  CE: "18 anni con la CQC",
  D: "21 anni con la CQC",
  DE: "21 anni con la CQC",
};

/** Età compiuta al giorno `on` (`YYYY-MM-DD`). Null se la data non è valida. */
export function ageOn(birthDate: string, on: string): number | null {
  const b = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthDate);
  const o = /^(\d{4})-(\d{2})-(\d{2})$/.exec(on);
  if (!b || !o) return null;
  const [by, bm, bd] = b.slice(1).map(Number);
  const [oy, om, od] = o.slice(1).map(Number);
  let age = oy - by;
  if (om < bm || (om === bm && od < bd)) age -= 1;
  return age;
}

export const isMinorOn = (birthDate: string, on: string) => {
  const age = ageOn(birthDate, on);
  return age !== null && age < 18;
};

export function checkMinimumAge(input: {
  licenseCategory?: string | null;
  birthDate?: string | null;
  today: string;
}): CheckFinding[] {
  const category = input.licenseCategory?.trim().toUpperCase();
  if (!category || !input.birthDate) return [];
  const min = MIN_AGE_BY_CATEGORY[category];
  if (min === undefined) return [];
  const age = ageOn(input.birthDate, input.today);
  if (age === null || age >= min) return [];
  return [
    {
      code: "age_below_category_minimum",
      severity: "notice",
      field: "licenseCategory",
      params: {
        category,
        minAge: min,
        age,
        ...(MIN_AGE_EXCEPTIONS[category] ? { exception: MIN_AGE_EXCEPTIONS[category] } : {}),
      },
    },
  ];
}
