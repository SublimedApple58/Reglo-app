const findUnique = jest.fn();
const update = jest.fn();
const syncInstructorName = jest.fn();

jest.mock("@/db/prisma", () => ({
  prisma: { user: { findUnique: (...a: unknown[]) => findUnique(...a), update: (...a: unknown[]) => update(...a) } },
}));
jest.mock("@/lib/sync-instructor-name", () => ({ syncInstructorName: (...a: unknown[]) => syncInstructorName(...a) }));

import {
  composeUserName,
  safeNameSplit,
  syncDerivedUserName,
  userNameFields,
  userNameFieldsFromFull,
} from "@/lib/user-name";

describe("REG-966 nome in un solo posto", () => {
  beforeEach(() => jest.clearAllMocks());

  it("compone nome e cognome, spazi puliti", () => {
    expect(composeUserName("  Maria  Grazia ", " De Luca")).toBe("Maria Grazia De Luca");
    expect(composeUserName(null, null)).toBe("");
    expect(userNameFields("Sara", "Bianchi")).toEqual({ firstName: "Sara", lastName: "Bianchi", name: "Sara Bianchi" });
  });

  it("separa solo due parole", () => {
    expect(safeNameSplit("Sara Bianchi")).toEqual({ firstName: "Sara", lastName: "Bianchi" });
    expect(safeNameSplit("Maria Grazia Rossi")).toBeNull();
    expect(safeNameSplit("Sara")).toBeNull();
    expect(safeNameSplit("NO_NAME")).toBeNull();
  });

  it("nome tutto insieme non separabile azzera nome e cognome vecchi", () => {
    expect(userNameFieldsFromFull("Maria Grazia Rossi")).toEqual({ firstName: null, lastName: null, name: "Maria Grazia Rossi" });
    expect(userNameFieldsFromFull("Sara Bianchi")).toEqual({ firstName: "Sara", lastName: "Bianchi", name: "Sara Bianchi" });
  });

  it("riallinea name e istruttore solo con entrambi", async () => {
    findUnique.mockResolvedValueOnce({ firstName: "Sara", lastName: "Bianchi", name: "sara b" });
    await syncDerivedUserName("u1");
    expect(update).toHaveBeenCalledWith({ where: { id: "u1" }, data: { name: "Sara Bianchi" } });
    expect(syncInstructorName).toHaveBeenCalledWith("u1", "Sara Bianchi");

    jest.clearAllMocks();
    findUnique.mockResolvedValueOnce({ firstName: "Sara", lastName: null, name: "Sara Bianchi" });
    await syncDerivedUserName("u1");
    expect(update).not.toHaveBeenCalled();
    expect(syncInstructorName).not.toHaveBeenCalled();
  });
});
