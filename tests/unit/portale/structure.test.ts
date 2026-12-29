import { maskFrame, maskLine, shape, isSafeLabel, maskHref, type RawFrame } from "@/lib/portale/structure";

describe("struttura delle pagine senza dati personali", () => {
  it("forma dei valori", () => {
    expect(shape("RSSMRA80A01L219X")).toBe("AAAAAA99A99A999A");
    expect(shape("12/03/2026")).toBe("99/99/9999");
  });

  it("etichette sicure e no", () => {
    expect(isSafeLabel("Richiesta patenti")).toBe(true);
    expect(isSafeLabel("ROSSI MARIO")).toBe(false);
    expect(isSafeLabel("Benvenuto AGTO046501")).toBe(false);
    expect(isSafeLabel("Mario Luigi Rossi")).toBe(false);
  });

  it("etichetta: valore", () => {
    expect(maskLine("Codice fiscale: RSSMRA80A01L219X")).toBe("Codice fiscale: ⟨AAAAAA99A99A999A⟩");
    expect(maskLine("COGNOME: ROSSI")).toBe("COGNOME: ⟨AAAAA⟩");
    expect(maskLine("ROSSI MARIO")).toBe("⟨AAAAA AAAAA⟩");
  });

  it("link senza query e senza id lunghi", () => {
    expect(maskHref("https://x.it/a/1234567/b?cf=RSS")).toBe("https://x.it/a/9999999/b");
  });

  it("tabelle: intestazioni, righe contate, valori in forma; select personali mascherate", () => {
    const raw: RawFrame = {
      url: "https://x.it/p?x=1",
      title: "Elenco pratiche",
      headings: ["Ricerca pratiche"],
      labels: ["Marca operativa", "ROSSI MARIO 1"],
      links: [{ text: "ROSSI MARIO", href: "https://x.it/d?id=1" }],
      forms: [{ id: "f", name: null, action: "https://x.it/s", method: "post", fields: [
        { tag: "SELECT", type: "select-one", name: "istruttore", id: "", label: "Istruttore", options: ["BIANCHI LUCA"] },
        { tag: "SELECT", type: "select-one", name: "tipo", id: "", label: "Tipo", options: ["Extraurbana", "A"] },
      ] }],
      tables: [{ caption: "", headers: ["MARCA OPERATIVA", "Cognome"], rows: [["TO1234567", "ROSSI"], ["TO7654321", "VERDI"]] }],
      textLines: ["Stato: ATTIVO"],
      iframes: [],
    };
    const m = maskFrame(raw);
    expect(m.links[0].text).toBe("AAAAA AAAAA");
    expect(m.labels).toEqual(["Marca operativa", "AAAAA AAAAA 9"]);
    expect(m.forms[0].fields[0].options).toEqual(["AAAAAAA AAAA"]);
    expect(m.forms[0].fields[1].options).toEqual(["Extraurbana", "A"]);
    expect(m.tables[0]).toEqual({ caption: "", headers: ["MARCA OPERATIVA", "Cognome"], rowCount: 2, columnShapes: [["AA9999999"], ["AAAAA"]] });
    expect(JSON.stringify(m)).not.toMatch(/ROSSI|VERDI|BIANCHI|1234567/);
  });
});
