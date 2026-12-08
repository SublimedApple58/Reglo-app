/**
 * REG-850: POST /api/documents/read interpreta testo e codici a barre letti sul
 * telefono. Solo a modulo Gestionale acceso (REG-961).
 */
jest.mock("@/lib/service-access", () => ({
  GESTIONALE_NOT_ACTIVE: "GESTIONALE_NOT_ACTIVE",
  requireGestionaleAccess: jest.fn(async () => ({ membership: { companyId: "c1", userId: "u1" } })),
}));

import { POST } from "@/app/api/documents/read/route";
import { taxCodeCheckChar } from "@/lib/autoscuole/student-checks";
import { requireGestionaleAccess } from "@/lib/service-access";

const SARA = "BNCSRA10D52F205" + taxCodeCheckChar("BNCSRA10D52F205");
const post = (body: unknown) =>
  POST(new Request("https://reglo.test/api/documents/read", { method: "POST", body: JSON.stringify(body) }));

describe("POST /api/documents/read", () => {
  it("legge la tessera sanitaria", async () => {
    const res = await post({ kind: "health_card", barcodes: [SARA], lines: ["BIANCHI", "SARA"] });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.fields.taxCode).toEqual({ value: SARA, confidence: "high", source: "barcode" });
    expect(body.fields.birthPlace.value).toMatchObject({ name: "Milano" });
    expect(body.fields.lastName.value).toBe("Bianchi");
  });

  it("rifiuta dati non validi", async () => {
    expect((await post({ kind: "boarding_pass" })).status).toBe(400);
    expect((await post({ kind: "health_card", lines: ["x".repeat(201)] })).status).toBe(400);
    expect((await post(null)).status).toBe(400);
  });

  it("senza accesso risponde 401", async () => {
    jest.mocked(requireGestionaleAccess).mockRejectedValueOnce(new Error("UNAUTHORIZED"));
    expect((await post({ kind: "health_card" })).status).toBe(401);
  });

  it("a modulo Gestionale spento risponde 403", async () => {
    jest.mocked(requireGestionaleAccess).mockRejectedValueOnce(new Error("GESTIONALE_NOT_ACTIVE"));
    expect((await post({ kind: "health_card", barcodes: [SARA] })).status).toBe(403);
  });
});
