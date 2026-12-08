import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

// REG-878: WSDL ufficiali MIT nel repo. Rigenerare con
// `node scripts/motorizzazione/extract-wsdl.mjs` (vedi il README accanto).
const SPECS = join(__dirname, "../../../lib/integrations/motorizzazione/specs");

type ManifestService = {
  path: string;
  file: string;
  sha256: string;
  operations: string[];
  requestElements: string[];
};
const manifest = JSON.parse(readFileSync(join(SPECS, "manifest.json"), "utf8")) as {
  count: number;
  source: { sha256: string };
  services: ManifestService[];
};

// Servizi dell'MVP elencati nel 003 §2.2 e nel README.
const MVP = [
  "inserimentoRichiestaEsameCertificatoMedicoDecurtazione",
  "inserimentoRichiestaEsameDecurtazione",
  "inserimentoRichiestaEsameCertificatoMedicoPagoPA",
  "inserimentoRichiestaEsamePagoPA",
  "dettaglioRichiestaEsame",
  "ricercaRichiestaEsame",
  "stampaModelloTT2112RichiestaEsame",
  "facsimileRichiestaEsame",
  "modificaRichiestaEsame",
  "modificaRichiestaEsameCertificatoMedico",
  "modificaFotoFirmaRichiestaEsame",
  "annullaRichiestaEsamePagata",
  "annullaRichiestaEsame",
  "cancellazioneRichiestaEsame",
  "eliminaRichiestaEsameCarrello",
  "recuperoCreditoRichiestaEsame",
  "recuperoCreditoRichiestaEsameCertificatoMedico",
  "ricercaRichiestaEsameRecuperoCredito",
  "ricercaFoglioRosaStampa",
  "ricercaFoglioRosaRistampa",
  "stampaFoglioRosa",
  "ristampaFoglioRosa",
  "visualizzaSaldoCrediti",
  "inserimentoEsercitazioniGuida",
  "modificaEsercitazioniGuida",
  "cancellazioneEsercitazioniGuida",
  "dettaglioEsercitazioniGuida",
  "stampaAttestatoEsercitazioniGuida",
  "gestioneCertificatoMedico/inserimentoPrimaFaseCertificatoMedicoAgenzia",
  "gestioneCertificatoMedico/stampaRicevutaPrimaFase",
];

describe("specifiche Motorizzazione nel repo (REG-878)", () => {
  it("ha i 200 servizi delle specifiche v1.1, senza doppioni", () => {
    expect(manifest.count).toBe(200);
    expect(manifest.services).toHaveLength(200);
    expect(new Set(manifest.services.map((s) => s.path)).size).toBe(200);
  });

  it("ogni WSDL c'è ed è identico a quello estratto", () => {
    for (const service of manifest.services) {
      const file = join(SPECS, service.file);
      expect(existsSync(file)).toBe(true);
      const hash = createHash("sha256").update(readFileSync(file)).digest("hex");
      expect({ path: service.path, hash }).toEqual({ path: service.path, hash: service.sha256 });
      expect(service.operations.length).toBeGreaterThan(0);
    }
  });

  it("contiene tutti i servizi dell'MVP", () => {
    const paths = new Set(manifest.services.map((s) => s.path));
    expect(MVP.filter((p) => !paths.has(p))).toEqual([]);
  });
});
