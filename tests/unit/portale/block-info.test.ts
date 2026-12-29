/** REG-882 — chi blocca: codice, URL senza query, intestazioni non sensibili, corpo senza dati personali. */
import { portaleBlockInfo, safeErrorExcerpt } from "@/lib/portale/reading/block-info";

describe("portaleBlockInfo", () => {
  it("URL senza query né frammento; solo intestazioni della lista; niente cookie né location", () => {
    const b = portaleBlockInfo(403, "https://portale.example/web/servizi?sid=abc#x", {
      Server: "BigIP",
      "x-iinfo": "1-2-3",
      "set-cookie": "TS=segreto",
      location: "https://x/?t=1",
      "x-akamai-request-id": "a1",
      "x-sconosciuta": "v",
      "x-auth-token": "t",
      via: "1.1 proxy\r\nX-Inject: y",
    });
    expect(b.url).toBe("https://portale.example/web/servizi");
    expect(b.headers).toEqual({ server: "BigIP", "x-iinfo": "1-2-3", "x-akamai-request-id": "a1", via: "1.1 proxy X-Inject: y" });
    expect(b.corpo).toBeNull();
  });
});

describe("safeErrorExcerpt", () => {
  it("pagina del firewall: testo, al massimo 300 caratteri", () => {
    expect(safeErrorExcerpt("<html><head><style>p{}</style></head><body><h1>403 Forbidden</h1><p>Transaction ID: 12345</p></body></html>")).toBe("403 Forbidden Transaction ID: 12345");
    expect(safeErrorExcerpt(`<p>${"a".repeat(500)}</p>`)).toHaveLength(300);
  });

  it("qualsiasi possibile dato personale: niente corpo", () => {
    for (const t of ["Errore per RSSMRA80A01H501U", "scrivi a mario@example.it", "chiama 333 1234567", "nato il 01/02/1990", "Benvenuto Mario Rossi", "Cognome ROSSI"]) {
      expect(safeErrorExcerpt(`<p>${t}</p>`)).toBeNull();
    }
    expect(safeErrorExcerpt("")).toBeNull();
  });
});
