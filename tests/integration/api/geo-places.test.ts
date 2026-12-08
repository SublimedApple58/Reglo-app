/**
 * REG-879: route di ricerca nell'elenco ufficiale di comuni, province e stati
 * esteri. Solo membri dell'autoscuola (anche allievi, da app).
 */
jest.mock("@/lib/service-access", () => ({
  requireServiceAccess: jest.fn(async () => ({ membership: { companyId: "c1", userId: "u1" } })),
}));

import { GET as getComuni } from "@/app/api/geo/comuni/route";
import { GET as getProvince } from "@/app/api/geo/province/route";
import { GET as getStati } from "@/app/api/geo/stati-esteri/route";
import { requireServiceAccess } from "@/lib/service-access";

const url = (path: string) => new Request(`https://reglo.test/api/geo/${path}`);

beforeEach(() => {
  jest.mocked(requireServiceAccess).mockClear();
});

describe("GET /api/geo/comuni", () => {
  it("cerca per residenza", async () => {
    const res = await getComuni(url("comuni?q=roma&uso=residenza"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.comuni[0]).toMatchObject({ nome: "Roma", catastale: "H501" });
  });

  it("cerca per nascita alla data, con «oggi»", async () => {
    const res = await getComuni(url("comuni?q=rossano&uso=nascita&data=1995-04-12"));
    const body = await res.json();
    expect(body.comuni.find((c: { catastale: string }) => c.catastale === "H579")).toMatchObject({
      oggi: { nome: "Corigliano-Rossano" },
    });
  });

  it("restituisce un comune dal codice catastale", async () => {
    const body = await (await getComuni(url("comuni?catastale=h501"))).json();
    expect(body.comune).toMatchObject({ nome: "Roma" });
  });

  it("rifiuta parametri non validi", async () => {
    expect((await getComuni(url("comuni?q=roma"))).status).toBe(400);
    expect((await getComuni(url("comuni?q=roma&uso=residenza&data=12/04/1995"))).status).toBe(400);
    expect((await getComuni(url("comuni?catastale=ROMA"))).status).toBe(400);
  });

  it("senza accesso all'autoscuola risponde 401", async () => {
    jest.mocked(requireServiceAccess).mockRejectedValueOnce(new Error("UNAUTHORIZED"));
    expect((await getComuni(url("comuni?q=roma&uso=residenza"))).status).toBe(401);
  });
});

describe("GET /api/geo/stati-esteri e /api/geo/province", () => {
  it("stati esteri per nome e per codice", async () => {
    const list = await (await getStati(url("stati-esteri?q=albania&uso=nascita"))).json();
    expect(list.stati[0]).toMatchObject({ codice: "Z100" });
    const one = await (await getStati(url("stati-esteri?codice=z404"))).json();
    expect(one.stato).toMatchObject({ iso3: "USA" });
  });

  it("province", async () => {
    const body = await (await getProvince()).json();
    expect(body.province).toHaveLength(107);
  });
});
