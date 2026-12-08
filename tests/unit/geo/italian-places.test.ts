import {
  getComune,
  getProvincia,
  getStatoEstero,
  listProvince,
  normalizePlaceText,
  searchComuni,
  searchStatiEsteri,
} from "@/lib/geo/italian-places";

// REG-879: elenco ufficiale ANPR + ISTAT. I casi sono comuni veri.
describe("elenco comuni e province (REG-879)", () => {
  it("normalizza accenti, apostrofi e maiuscole", () => {
    expect(normalizePlaceText("Sant'Agata de' Goti")).toBe("sant agata de goti");
    expect(normalizePlaceText("CANTÙ")).toBe("cantu");
  });

  it("residenza: solo comuni di oggi, nome che comincia con la ricerca per primo", () => {
    const results = searchComuni("rossano", { uso: "residenza" });
    expect(results[0]).toMatchObject({ nome: "Rossano Veneto", catastale: "H580", attivo: true });
    expect(results.every((c) => c.attivo)).toBe(true);
    expect(searchComuni("roma", { uso: "residenza" })[0]).toMatchObject({
      catastale: "H501",
      provincia: { sigla: "RM" },
    });
  });

  it("trova senza accenti, per parole e con la sigla della provincia", () => {
    expect(searchComuni("cantu", { uso: "residenza" })[0]).toMatchObject({ nome: "Cantù", catastale: "B639" });
    const sanDonato = searchComuni("san donato mi", { uso: "residenza" });
    expect(sanDonato[0]).toMatchObject({ nome: "San Donato Milanese", provincia: { sigla: "MI" } });
    // Nome nell'altra lingua ufficiale.
    expect(searchComuni("bozen", { uso: "residenza" })[0]).toMatchObject({ nome: "Bolzano", altraDenominazione: "Bozen" });
  });

  it("nascita: anche i comuni fusi, validi alla data, con il comune di oggi", () => {
    const at1995 = searchComuni("rossano", { uso: "nascita", data: "1995-04-12" });
    const rossano = at1995.find((c) => c.catastale === "H579");
    expect(rossano).toMatchObject({
      nome: "Rossano",
      attivo: false,
      validoAl: "2018-03-30",
      oggi: { nome: "Corigliano-Rossano", catastale: "M403", siglaProvincia: "CS" },
    });
    // Nel 1995 Corigliano-Rossano non esisteva ancora.
    expect(searchComuni("corigliano rossano", { uso: "nascita", data: "1995-04-12" })).toEqual([]);
    // Oggi Rossano non si sceglie come residenza.
    expect(searchComuni("rossano", { uso: "residenza" }).some((c) => c.catastale === "H579")).toBe(false);
  });

  it("nascita senza data: un solo risultato per comune anche se ha cambiato provincia", () => {
    const camairago = searchComuni("camairago", { uso: "nascita" });
    expect(camairago).toHaveLength(1);
    expect(camairago[0]).toMatchObject({ provincia: { sigla: "LO" }, oggi: { nome: "Castelgerundo" } });
  });

  it("dal codice catastale: comune di oggi, o quello valido alla data", () => {
    expect(getComune("h501")).toMatchObject({ nome: "Roma", attivo: true, oggi: null });
    expect(getComune("A001", { data: "1900-01-01" })).toMatchObject({ nome: "Abano", oggi: { nome: "Abano Terme" } });
    expect(getComune("A001")).toMatchObject({ nome: "Abano Terme", attivo: true });
    expect(getComune("Z999")).toBeNull();
  });

  it("province di oggi con nome e regione", () => {
    expect(listProvince()).toHaveLength(107);
    expect(getProvincia("mi")).toEqual({ sigla: "MI", nome: "Milano", regione: "Lombardia" });
  });

  it("ricerche troppo corte non restituiscono niente", () => {
    expect(searchComuni("r", { uso: "residenza" })).toEqual([]);
  });
});

describe("stati esteri (REG-879)", () => {
  it("cerca per nome o ISO3 e restituisce il codice Z", () => {
    expect(searchStatiEsteri("stati uniti", { uso: "nascita" })[0]).toMatchObject({ codice: "Z404", iso3: "USA" });
    expect(searchStatiEsteri("alb", { uso: "nascita" })[0]).toMatchObject({ codice: "Z100", nome: "Albania" });
    expect(searchStatiEsteri("usa", { uso: "residenza" })[0]).toMatchObject({ codice: "Z404" });
    expect(getStatoEstero("z404")).toMatchObject({ nome: "Stati Uniti d'America" });
    expect(getStatoEstero("Z000")).toBeNull();
  });
});
