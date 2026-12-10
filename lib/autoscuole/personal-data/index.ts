/**
 * Anagrafica del fascicolo (REG-845, gestionale T-1.3, 002 §8.1).
 *
 * - `personalDataPatchSchema`: cosa si può scrivere, con i limiti del Ministero
 *   (nome e cognome ≤ 35, toponimo ≤ 6, indirizzo ≤ 34, civico ≤ 6, CAP 5 cifre).
 * - `resolvePersonalDataPatch`: controlla codice fiscale, comuni e stati sull'
 *   elenco ufficiale (REG-879) e ricava le province: mai testo libero.
 * - `suggestNameSplit`: proposta di nome/cognome dal vecchio `User.name`, da
 *   far confermare (si scrive solo con la conferma, T-1.31).
 * - `personalDataChecks`: i controlli di REG-852 sulle voci anagrafiche.
 *
 * Tutto vive dietro il modulo «Gestionale» (le route usano `guardGestionaleRoute`).
 */
import { z } from "zod";

import {
  checkMessage,
  evaluateDossier,
  MINISTRY_LENGTHS,
  normalizeTaxCode,
  parseTaxCode,
  type DossierItem,
  type StudentDossier,
} from "@/lib/autoscuole/student-checks";
import { getComune, getStatoEstero } from "@/lib/geo/italian-places";

export const PERSONAL_DATA_FIELDS = [
  "firstName",
  "lastName",
  "taxCode",
  "sex",
  "birthDate",
  "birthMunicipalityCode",
  "birthProvince",
  "birthCountry",
  "birthForeignPlace",
  "citizenship",
  "residenceProvince",
  "residenceMunicipalityCode",
  "residenceStreetType",
  "residenceStreet",
  "residenceNumber",
  "residencePostalCode",
  "personalDataConfirmedAt",
] as const;

/** Testo: spazi ripuliti; stringa vuota = cancella (null). */
const text = (max: number) =>
  z
    .string()
    .transform((v) => v.replace(/\s+/g, " ").trim())
    .pipe(z.string().max(max))
    .transform((v) => (v === "" ? null : v))
    .nullable();

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const personalDataPatchSchema = z
  .object({
    firstName: text(MINISTRY_LENGTHS.firstName),
    lastName: text(MINISTRY_LENGTHS.lastName),
    taxCode: z.string().max(32).nullable(),
    sex: z.enum(["M", "F"]).nullable(),
    birthDate: isoDate.nullable(),
    /** Nati in Italia: codice catastale. Esclude `birthCountry`. */
    birthMunicipalityCode: z.string().trim().regex(/^[A-Za-z]\d{3}$/).nullable(),
    /** Nati all'estero: codice Z. Esclude `birthMunicipalityCode`. */
    birthCountry: z.string().trim().regex(/^[Zz]\d{3}$/).nullable(),
    birthForeignPlace: text(60),
    citizenship: z.string().trim().regex(/^[A-Za-z]{3}$/).nullable(),
    residenceMunicipalityCode: z.string().trim().regex(/^[A-Za-z]\d{3}$/).nullable(),
    residenceStreetType: text(MINISTRY_LENGTHS.residenceStreetType),
    residenceStreet: text(MINISTRY_LENGTHS.residenceStreet),
    residenceNumber: text(MINISTRY_LENGTHS.residenceNumber),
    residencePostalCode: z.string().trim().regex(/^\d{5}$/).nullable(),
    /** true = l'allievo (o la segreteria) conferma che i dati sono giusti. */
    confirm: z.boolean(),
  })
  .partial()
  .strict();

export type PersonalDataPatch = z.infer<typeof personalDataPatchSchema>;

export type PersonalDataError =
  | "tax_code_format"
  | "tax_code_check_char"
  | "birth_place_conflict"
  | "birth_municipality_unknown"
  | "birth_country_unknown"
  | "residence_municipality_invalid";

export const PERSONAL_DATA_ERROR_MESSAGES: Record<PersonalDataError, string> = {
  tax_code_format: "Il codice fiscale non è scritto bene.",
  tax_code_check_char: "Il codice fiscale non è valido: l'ultima lettera non torna.",
  birth_place_conflict: "Scegli un comune italiano oppure uno stato estero, non tutti e due.",
  birth_municipality_unknown: "Il comune di nascita non è nell'elenco ufficiale.",
  birth_country_unknown: "Lo stato di nascita non è nell'elenco ufficiale.",
  residence_municipality_invalid: "Il comune di residenza deve essere un comune di oggi.",
};

/** I valori da scrivere su `User` (Prisma), già controllati e normalizzati. */
export type PersonalDataUpdate = Partial<{
  firstName: string | null;
  lastName: string | null;
  taxCode: string | null;
  sex: string | null;
  birthDate: Date | null;
  birthMunicipalityCode: string | null;
  birthProvince: string | null;
  birthCountry: string | null;
  birthForeignPlace: string | null;
  citizenship: string | null;
  residenceProvince: string | null;
  residenceMunicipalityCode: string | null;
  residenceStreetType: string | null;
  residenceStreet: string | null;
  residenceNumber: string | null;
  residencePostalCode: string | null;
  personalDataConfirmedAt: Date | null;
  personalDataConfirmedById: string | null;
}>;

/**
 * Dal patch ai valori da scrivere. Le province non si scrivono mai a mano: si
 * ricavano dal comune. `birthDate` serve a scegliere il comune giusto alla
 * data (comuni soppressi o rinominati).
 */
export function resolvePersonalDataPatch(
  patch: PersonalDataPatch,
  ctx: { actorUserId: string; now: Date; currentBirthDate?: string | null },
): { ok: true; update: PersonalDataUpdate } | { ok: false; error: PersonalDataError } {
  const update: PersonalDataUpdate = {};
  const set = <K extends keyof PersonalDataUpdate>(key: K, value: PersonalDataUpdate[K]) => {
    update[key] = value;
  };

  for (const key of [
    "firstName",
    "lastName",
    "sex",
    "birthForeignPlace",
    "residenceStreetType",
    "residenceStreet",
    "residenceNumber",
    "residencePostalCode",
  ] as const) {
    if (patch[key] !== undefined) set(key, patch[key] ?? null);
  }

  if (patch.taxCode !== undefined) {
    if (patch.taxCode === null || patch.taxCode.trim() === "") {
      set("taxCode", null);
    } else {
      const parsed = parseTaxCode(patch.taxCode);
      if (!parsed.ok) return { ok: false, error: parsed.error };
      set("taxCode", normalizeTaxCode(patch.taxCode));
    }
  }

  if (patch.birthDate !== undefined) {
    set("birthDate", patch.birthDate ? new Date(`${patch.birthDate}T00:00:00.000Z`) : null);
  }
  const birthDate = patch.birthDate !== undefined ? patch.birthDate : (ctx.currentBirthDate ?? null);

  if (patch.birthMunicipalityCode && patch.birthCountry) return { ok: false, error: "birth_place_conflict" };
  if (patch.birthMunicipalityCode !== undefined) {
    if (patch.birthMunicipalityCode === null) {
      set("birthMunicipalityCode", null);
      set("birthProvince", null);
    } else {
      const comune =
        getComune(patch.birthMunicipalityCode, { data: birthDate }) ?? getComune(patch.birthMunicipalityCode);
      if (!comune) return { ok: false, error: "birth_municipality_unknown" };
      set("birthMunicipalityCode", comune.catastale);
      set("birthProvince", comune.provincia.sigla);
      // Nato in Italia: niente stato estero.
      set("birthCountry", null);
      set("birthForeignPlace", null);
    }
  }
  if (patch.birthCountry !== undefined) {
    if (patch.birthCountry === null) {
      set("birthCountry", null);
    } else {
      const code = patch.birthCountry.toUpperCase();
      if (!getStatoEstero(code)) return { ok: false, error: "birth_country_unknown" };
      set("birthCountry", code);
      set("birthMunicipalityCode", null);
      set("birthProvince", null);
    }
  }

  if (patch.citizenship !== undefined) set("citizenship", patch.citizenship ? patch.citizenship.toUpperCase() : null);

  if (patch.residenceMunicipalityCode !== undefined) {
    if (patch.residenceMunicipalityCode === null) {
      set("residenceMunicipalityCode", null);
      set("residenceProvince", null);
    } else {
      const comune = getComune(patch.residenceMunicipalityCode);
      if (!comune || !comune.attivo) return { ok: false, error: "residence_municipality_invalid" };
      set("residenceMunicipalityCode", comune.catastale);
      set("residenceProvince", comune.provincia.sigla);
    }
  }

  if (patch.confirm === true) {
    set("personalDataConfirmedAt", ctx.now);
    set("personalDataConfirmedById", ctx.actorUserId);
  }
  return { ok: true, update };
}

/**
 * I dati sono stati confermati dalla segreteria (REG-865)? La conferma
 * dell'allievo su di sé non conta: i 🟡 li toglie solo chi guarda la tessera.
 */
export const isConfirmedBySchool = (row: {
  id: string;
  personalDataConfirmedAt: Date | null;
  personalDataConfirmedById: string | null;
}) =>
  Boolean(row.personalDataConfirmedAt && row.personalDataConfirmedById && row.personalDataConfirmedById !== row.id);

/** Le colonne di `User` lette dalle route. */
export const personalDataSelect = {
  id: true,
  name: true,
  birthDate: true,
  firstName: true,
  lastName: true,
  taxCode: true,
  sex: true,
  birthMunicipalityCode: true,
  birthProvince: true,
  birthCountry: true,
  birthForeignPlace: true,
  citizenship: true,
  residenceProvince: true,
  residenceMunicipalityCode: true,
  residenceStreetType: true,
  residenceStreet: true,
  residenceNumber: true,
  residencePostalCode: true,
  personalDataConfirmedAt: true,
  personalDataConfirmedById: true,
} as const;

export type PersonalDataRow = {
  id: string;
  name: string;
  birthDate: Date | null;
  firstName: string | null;
  lastName: string | null;
  taxCode: string | null;
  sex: string | null;
  birthMunicipalityCode: string | null;
  birthProvince: string | null;
  birthCountry: string | null;
  birthForeignPlace: string | null;
  citizenship: string | null;
  residenceProvince: string | null;
  residenceMunicipalityCode: string | null;
  residenceStreetType: string | null;
  residenceStreet: string | null;
  residenceNumber: string | null;
  residencePostalCode: string | null;
  personalDataConfirmedAt: Date | null;
  personalDataConfirmedById: string | null;
};

const isoDay = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
const asSex = (v: string | null): "M" | "F" | null => (v === "M" || v === "F" ? v : null);

/**
 * Proposta di nome e cognome dal vecchio `name`: l'ultima parola è il cognome,
 * salvo i prefissi dei cognomi composti («De», «Di», «Lo», «La», «Dal»…).
 * Solo una proposta: l'allievo la conferma o la corregge.
 */
export function suggestNameSplit(name: string | null | undefined): { firstName: string; lastName: string } | null {
  const words = (name ?? "").replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  if (words.length < 2 || (name ?? "").trim() === "NO_NAME") return null;
  const PREFIXES = new Set(["de", "di", "da", "del", "della", "dei", "degli", "dal", "dalla", "lo", "la", "li", "le", "van", "von", "mc", "d'", "dell'"]);
  let cut = words.length - 1;
  while (cut > 1 && PREFIXES.has(words[cut - 1].toLowerCase())) cut -= 1;
  return { firstName: words.slice(0, cut).join(" "), lastName: words.slice(cut).join(" ") };
}

export type PersonalDataView = {
  userId: string;
  displayName: string;
  fields: {
    firstName: string | null;
    lastName: string | null;
    taxCode: string | null;
    sex: "M" | "F" | null;
    birthDate: string | null;
    birthMunicipality: { code: string; name: string | null; province: string | null } | null;
    birthCountry: { code: string; name: string | null } | null;
    birthForeignPlace: string | null;
    citizenship: string | null;
    residence: {
      municipality: { code: string; name: string | null; province: string | null } | null;
      streetType: string | null;
      street: string | null;
      number: string | null;
      postalCode: string | null;
    };
  };
  confirmedAt: string | null;
  /** Solo se nome e cognome mancano: la divisione proposta del nome di oggi. */
  suggestedSplit: { firstName: string; lastName: string } | null;
  /** Voci anagrafiche del semaforo (REG-852): dati, codice fiscale, residenza. */
  checks: Array<Pick<DossierItem, "key" | "state"> & { issues: Array<{ code: string; severity: string; field?: string; message: string }> }>;
};

/** La vista dell'anagrafica per l'app e per la segreteria. */
export function personalDataView(row: PersonalDataRow, today: string): PersonalDataView {
  const birthDate = isoDay(row.birthDate);
  const birthComune = row.birthMunicipalityCode
    ? getComune(row.birthMunicipalityCode, { data: birthDate }) ?? getComune(row.birthMunicipalityCode)
    : null;
  const residenceComune = row.residenceMunicipalityCode ? getComune(row.residenceMunicipalityCode) : null;

  const dossier: StudentDossier = {
    firstName: row.firstName,
    lastName: row.lastName,
    taxCode: row.taxCode,
    sex: asSex(row.sex),
    birthDate,
    birthMunicipalityCode: row.birthMunicipalityCode,
    birthCountry: row.birthCountry,
    citizenship: row.citizenship,
    residenceProvince: row.residenceProvince,
    residenceMunicipalityCode: row.residenceMunicipalityCode,
    residenceStreetType: row.residenceStreetType,
    residenceStreet: row.residenceStreet,
    residenceNumber: row.residenceNumber,
    residencePostalCode: row.residencePostalCode,
  };
  const evaluation = evaluateDossier(dossier, { today });
  const checks = evaluation.items
    .filter((item) => item.key === "personal_data" || item.key === "tax_code" || item.key === "residence")
    .map((item) => ({
      key: item.key,
      state: item.state,
      issues: item.findings.map((f) => ({ code: f.code, severity: f.severity, field: f.field, message: checkMessage(f) })),
    }));

  return {
    userId: row.id,
    displayName: row.name,
    fields: {
      firstName: row.firstName,
      lastName: row.lastName,
      taxCode: row.taxCode,
      sex: asSex(row.sex),
      birthDate,
      birthMunicipality: row.birthMunicipalityCode
        ? { code: row.birthMunicipalityCode, name: birthComune?.nome ?? null, province: row.birthProvince }
        : null,
      birthCountry: row.birthCountry
        ? { code: row.birthCountry, name: getStatoEstero(row.birthCountry)?.nome ?? null }
        : null,
      birthForeignPlace: row.birthForeignPlace,
      citizenship: row.citizenship,
      residence: {
        municipality: row.residenceMunicipalityCode
          ? { code: row.residenceMunicipalityCode, name: residenceComune?.nome ?? null, province: row.residenceProvince }
          : null,
        streetType: row.residenceStreetType,
        street: row.residenceStreet,
        number: row.residenceNumber,
        postalCode: row.residencePostalCode,
      },
    },
    confirmedAt: row.personalDataConfirmedAt?.toISOString() ?? null,
    suggestedSplit: !row.firstName && !row.lastName ? suggestNameSplit(row.name) : null,
    checks,
  };
}
