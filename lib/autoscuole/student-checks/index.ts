/**
 * Libreria comune dei controlli sui dati dell'allievo (REG-852, gestionale
 * T-1.10). La usano il fascicolo (F1) e la Motorizzazione (003 #13).
 * Tutto puro tranne `applyCaseReadiness` (scrive la pratica, solo a modulo
 * «Gestionale» acceso). Doc: docs/features/controlli-allievo.md.
 */
export * from "./types";
export * from "./tax-code";
export * from "./age";
export { checkBirthPlace } from "./places";
export {
  addMonths,
  CHECK_MESSAGES,
  checkMessage,
  DATA_REVIEW_CODES,
  evaluateDossier,
  EXPIRING_SOON_DAYS,
  MEDICAL_VISIT_VALIDITY_MONTHS,
  MINISTRY_LENGTHS,
  needsResidencePermit,
  type EvaluateOptions,
} from "./dossier";
