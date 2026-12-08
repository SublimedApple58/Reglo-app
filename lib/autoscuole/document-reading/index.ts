/**
 * Lettura dei documenti dell'allievo senza AI (REG-850, gestionale T-1.8).
 * Doc: docs/features/lettura-documenti.md.
 */
export * from "./read-document";
export { findMrz, mrzCheckDigit, isMrzFullyChecked, mrzDocumentKind, type MrzResult, type MrzDocumentKind } from "./mrz";
export { findTaxCodes, namesMatchingTaxCode, readDrivingLicenseFields, titleCaseName } from "./text";

/** Oggi, `YYYY-MM-DD`, nel fuso di Roma. */
export const romeToday = (now: Date = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
