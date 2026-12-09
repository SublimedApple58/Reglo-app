/**
 * GET /api/autoscuole/me/fascicolo legge l'anagrafica di REG-845: salvata la
 * tessera (e la cittadinanza), «Codice fiscale» e «Dati anagrafici» sono fatti.
 */
const mockFindUnique = jest.fn();

jest.mock("next/server", () => ({
  NextResponse: {
    json: (body: unknown, init?: { status?: number }) => ({ body, status: init?.status ?? 200 }),
  },
}));
jest.mock("@/lib/utils", () => ({ formatError: (e: Error) => e.message }));
jest.mock("@/lib/service-access", () => ({
  requireServiceAccess: async () => ({
    membership: { autoscuolaRole: "STUDENT", companyId: "c1", userId: "u1", licenseCategory: "B" },
  }),
}));
jest.mock("@/lib/autoscuole/gestionale", () => ({ isGestionaleEnabled: async () => true }));
jest.mock("@/lib/company-context", () => ({
  ACTIVE_COMPANY_REQUIRED: "ACTIVE_COMPANY_REQUIRED",
  NO_COMPANY_FOUND: "NO_COMPANY_FOUND",
}));
jest.mock("@/lib/maintenance", () => ({ COMPANY_MAINTENANCE: "COMPANY_MAINTENANCE" }));
jest.mock("@/db/prisma", () => ({ prisma: { user: { findUnique: () => mockFindUnique() } } }));
jest.mock("@/lib/autoscuole/cases", () => ({ findCurrentCase: async () => null }));

import { GET } from "@/app/api/autoscuole/me/fascicolo/route";

type Item = { key: string; state: string; detail: string | null };
const items = async () =>
  ((await GET()) as unknown as { body: { data: { items: Item[] } } }).body.data.items;
const item = (list: Item[], key: string) => list.find((i) => i.key === key);

const empty = {
  name: "Sara Mancini",
  birthDate: new Date("2008-03-15T00:00:00.000Z"),
  image: null,
  signatureKey: null,
  firstName: null,
  lastName: null,
  taxCode: null,
  sex: null,
  birthMunicipalityCode: null,
  birthCountry: null,
  citizenship: null,
  residenceProvince: null,
  residenceMunicipalityCode: null,
  residenceStreetType: null,
  residenceStreet: null,
  residenceNumber: null,
  residencePostalCode: null,
};

it("senza anagrafica: codice fiscale e dati anagrafici da fare", async () => {
  mockFindUnique.mockResolvedValue(empty);
  const list = await items();
  expect(item(list, "tax_code")?.state).toBe("todo");
  expect(item(list, "personal_data")?.state).toBe("todo");
});

it("tessera salvata: codice fiscale fatto; dati anagrafici fatti con la cittadinanza", async () => {
  const tessera = {
    ...empty,
    firstName: "Sara",
    lastName: "Mancini",
    taxCode: "MNCSRA08C55F205N",
    sex: "F",
    birthMunicipalityCode: "F205",
  };
  mockFindUnique.mockResolvedValue(tessera);
  let list = await items();
  expect(item(list, "tax_code")).toMatchObject({ state: "done", detail: "MNCSRA08C55F205N" });
  expect(item(list, "personal_data")?.state).toBe("todo");

  mockFindUnique.mockResolvedValue({ ...tessera, citizenship: "ITA" });
  list = await items();
  expect(item(list, "personal_data")).toMatchObject({ state: "done", detail: "Sara Mancini · 15 marzo 2008" });
});
