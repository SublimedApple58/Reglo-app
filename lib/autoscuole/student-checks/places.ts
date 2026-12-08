import { getComune, getStatoEstero } from "@/lib/geo/italian-places";

import type { CheckFinding } from "./types";

/**
 * Luogo di nascita: esiste nell'elenco ufficiale (REG-879) alla data di nascita,
 * ed è lo stesso del codice fiscale.
 *
 * Regola di Tiziano (8/12/2026): gli **stati esteri che non esistono più**
 * (Jugoslavia, URSS, Cecoslovacchia…) e i **comuni cessati senza un comune di
 * oggi** (54, vedi docs/features/elenco-comuni.md «Limiti noti») sono un
 * **avviso**, mai un errore: l'elenco non li ha completi, la persona sì.
 */
export function checkBirthPlace(input: {
  /** Codice catastale del comune di nascita (nati in Italia). */
  birthMunicipalityCode?: string | null;
  /** Codice Z dello stato estero (nati all'estero). */
  birthCountry?: string | null;
  /** `YYYY-MM-DD` */
  birthDate?: string | null;
  /** Codice del luogo letto dal codice fiscale, se il codice è valido. */
  taxCodePlace?: string | null;
}): CheckFinding[] {
  const out: CheckFinding[] = [];
  const municipality = input.birthMunicipalityCode?.trim().toUpperCase() || null;
  const country = input.birthCountry?.trim().toUpperCase() || null;
  const cfPlace = input.taxCodePlace?.trim().toUpperCase() || null;

  const placeCode = municipality ?? country;
  if (!placeCode) {
    out.push({ code: "birth_place_missing", severity: "error", field: "birthPlace" });
    return out;
  }

  if (municipality) {
    const atBirth = getComune(municipality, { data: input.birthDate ?? null });
    const anyPeriod = atBirth ?? getComune(municipality);
    if (!anyPeriod) {
      out.push({ code: "birth_place_unknown", severity: "error", field: "birthPlace" });
    } else if (!atBirth && input.birthDate) {
      // Il comune c'è, ma non con quel codice alla data di nascita: da guardare.
      out.push({ code: "birth_place_not_valid_at_date", severity: "review", field: "birthPlace" });
    }
    const chosen = atBirth ?? anyPeriod;
    if (chosen && !chosen.attivo && !chosen.oggi) {
      out.push({ code: "birth_place_ceased_without_successor", severity: "notice", field: "birthPlace" });
    }
  } else if (country && !getStatoEstero(country)) {
    out.push({ code: "birth_country_not_in_list", severity: "notice", field: "birthPlace" });
  }

  if (cfPlace && cfPlace !== placeCode) {
    // Codice Z del codice fiscale che l'elenco non ha (stato cessato): avviso.
    const historicState = cfPlace.startsWith("Z") && !getStatoEstero(cfPlace);
    out.push(
      historicState
        ? { code: "tax_code_place_historic_country", severity: "notice", field: "taxCode" }
        : { code: "tax_code_place_mismatch", severity: "review", field: "taxCode" },
    );
  }
  return out;
}
