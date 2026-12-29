/**
 * Codici dell'autoscuola per le pratiche sul Portale (REG-882, piano 014). File
 * puro: lo usano il server, la pane delle impostazioni e i test. Formati dai WSDL
 * Richiesta Patenti v1.7: `ufficioOperativo` CharDue, `codiceOperatore`
 * CharQuattro, `codiceCIA` `[X][0-9]{3}`, `provinciaCIA` stringa (la sigla della
 * provincia, 🟡 da confermare sul form vero).
 */
export type PortalePaymentMode = "decurtazione" | "pagopa";

export type PortaleConfigView = {
  officeCode: string | null;
  operatorCode: string | null;
  ciaProvince: string | null;
  ciaCode: string | null;
  paymentMode: PortalePaymentMode;
  updatedAt: string | null;
};

export const EMPTY_PORTALE_CONFIG: PortaleConfigView = {
  officeCode: null,
  operatorCode: null,
  ciaProvince: null,
  ciaCode: null,
  paymentMode: "decurtazione",
  updatedAt: null,
};

export const PAYMENT_MODE_LABEL: Record<PortalePaymentMode, string> = {
  decurtazione: "Credito prepagato",
  pagopa: "pagoPA",
};

const norm = (v: string | null | undefined) => {
  const t = (v ?? "").replace(/\s+/g, "").toUpperCase();
  return t.length ? t : null;
};

export type PortaleConfigInput = {
  officeCode?: string | null;
  operatorCode?: string | null;
  ciaProvince?: string | null;
  ciaCode?: string | null;
  paymentMode?: string | null;
};

/** Normalizza e controlla. Un campo vuoto è ammesso (si compila dopo, anche dalla lettura col PIN). */
export function validatePortaleConfig(input: PortaleConfigInput):
  | { ok: true; value: Omit<PortaleConfigView, "updatedAt"> }
  | { ok: false; field: keyof PortaleConfigInput; message: string } {
  const officeCode = norm(input.officeCode);
  const operatorCode = norm(input.operatorCode);
  const ciaProvince = norm(input.ciaProvince);
  const ciaCode = norm(input.ciaCode);
  if (officeCode && !/^[A-Z0-9]{2}$/.test(officeCode))
    return { ok: false, field: "officeCode", message: "L'ufficio operativo ha 2 caratteri." };
  if (operatorCode && !/^[A-Z0-9]{4}$/.test(operatorCode))
    return { ok: false, field: "operatorCode", message: "Il codice operatore ha 4 caratteri." };
  if (ciaProvince && !/^[A-Z]{2}$/.test(ciaProvince))
    return { ok: false, field: "ciaProvince", message: "La provincia del CIA è la sigla, es. TO." };
  if (ciaCode && !/^X\d{3}$/.test(ciaCode))
    return { ok: false, field: "ciaCode", message: "Il codice CIA è una X e tre cifre, es. X123." };
  const paymentMode: PortalePaymentMode = input.paymentMode === "pagopa" ? "pagopa" : "decurtazione";
  return { ok: true, value: { officeCode, operatorCode, ciaProvince, ciaCode, paymentMode } };
}

/** Codici che servono a ogni pratica: mancano = la pratica non parte. */
export function missingPortaleCodes(c: PortaleConfigView): string[] {
  const out: string[] = [];
  if (!c.officeCode) out.push("ufficio operativo");
  if (!c.operatorCode) out.push("codice operatore");
  if (!c.ciaProvince || !c.ciaCode) out.push("codice CIA");
  return out;
}
