import { missingPortaleCodes, validatePortaleConfig, EMPTY_PORTALE_CONFIG } from "@/lib/portale/config-rules";

describe("codici dell'autoscuola per il Portale", () => {
  it("normalizza e accetta i formati dei WSDL", () => {
    const r = validatePortaleConfig({ officeCode: " to ", operatorCode: "a1b2", ciaProvince: "to", ciaCode: "x123", paymentMode: "pagopa" });
    expect(r).toEqual({
      ok: true,
      value: { officeCode: "TO", operatorCode: "A1B2", ciaProvince: "TO", ciaCode: "X123", paymentMode: "pagopa" },
    });
  });

  it("rifiuta un CIA senza la X e un operatore corto", () => {
    expect(validatePortaleConfig({ ciaCode: "1234" })).toMatchObject({ ok: false, field: "ciaCode" });
    expect(validatePortaleConfig({ operatorCode: "AB" })).toMatchObject({ ok: false, field: "operatorCode" });
  });

  it("vuoti ammessi, credito prepagato predefinito", () => {
    expect(validatePortaleConfig({})).toEqual({
      ok: true,
      value: { officeCode: null, operatorCode: null, ciaProvince: null, ciaCode: null, paymentMode: "decurtazione" },
    });
  });

  it("dice cosa manca", () => {
    expect(missingPortaleCodes(EMPTY_PORTALE_CONFIG)).toEqual(["ufficio operativo", "codice operatore", "codice CIA"]);
  });
});
