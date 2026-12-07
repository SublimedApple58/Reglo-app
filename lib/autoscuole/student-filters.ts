/**
 * Filtri della lista Allievi (REG-469), salvati nel browser.
 *
 * REG-841: la chiave è **per autoscuola** (`reglo-students-filters:<companyId>`).
 * Con la vecchia chiave globale un filtro scelto in un'autoscuola restava acceso
 * nelle altre, e un valore di patente o cambio che lì nessuno ha svuotava la
 * lista («0 di 27 allievi») senza che si capisse perché.
 */

export const LEGACY_STUDENT_FILTERS_KEY = "reglo-students-filters";

export function studentFiltersKey(companyId: string): string {
  return `${LEGACY_STUDENT_FILTERS_KEY}:${companyId}`;
}

export type PersistedStudentFilters = {
  license: string[];
  transmission: string[];
  location: string[];
  instructor: string[];
};

export const EMPTY_STUDENT_FILTERS: PersistedStudentFilters = {
  license: [],
  transmission: [],
  location: [],
  instructor: [],
};

const stringList = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];

/** Legge il JSON salvato; qualsiasi cosa malformata vale «nessun filtro». */
export function parseStudentFilters(raw: string | null): PersistedStudentFilters {
  if (!raw) return EMPTY_STUDENT_FILTERS;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return EMPTY_STUDENT_FILTERS;
    const p = parsed as Record<string, unknown>;
    return {
      license: stringList(p.license),
      transmission: stringList(p.transmission),
      location: stringList(p.location),
      instructor: stringList(p.instructor),
    };
  } catch {
    return EMPTY_STUDENT_FILTERS;
  }
}

/**
 * Toglie i valori di patente e cambio che nessun allievo dell'autoscuola ha.
 * Va chiamata con la lista **intera** (non quella di una ricerca): su una lista
 * parziale toglierebbe filtri validi. Restituisce lo stesso oggetto se non
 * cambia niente, così lo stato React non si aggiorna a vuoto.
 */
export function pruneStudentAttributeFilters(
  filters: PersistedStudentFilters,
  students: ReadonlyArray<{ licenseCategory?: string | null; transmission?: string | null }>,
): PersistedStudentFilters {
  const licenses = new Set(students.map((s) => s.licenseCategory).filter(Boolean));
  const transmissions = new Set(students.map((s) => s.transmission).filter(Boolean));
  const license = filters.license.filter((v) => licenses.has(v));
  const transmission = filters.transmission.filter((v) => transmissions.has(v));
  if (
    license.length === filters.license.length &&
    transmission.length === filters.transmission.length
  ) {
    return filters;
  }
  return { ...filters, license, transmission };
}
