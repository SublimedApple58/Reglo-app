/**
 * REG-882 I1: invio contro il Portale FINTO, registro in memoria (niente DB).
 */
import { startPortaleFinto, type PortaleFinto, type FintoScenario } from "../../helpers/portale/portale-finto";

const rows = new Map<string, Record<string, unknown>>();
jest.mock("@/db/prisma", () => ({
  prisma: {
    portaleSubmission: {
      findUnique: async ({ where }: { where: { id: string } }) => rows.get(where.id) ?? null,
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const r = { ...rows.get(where.id), ...data };
        rows.set(where.id, r);
        return r;
      },
    },
  },
}));

import { runPortaleSubmission, verifyPortaleSubmission } from "@/lib/portale/submit/run";

jest.setTimeout(90_000);

const preview = {
  kind: "exam_request",
  groups: [
    { key: "applicant", title: "Richiedente", fields: [
      { key: "lastName", label: "Cognome", value: "ESEMPIO", state: "ok" },
      { key: "taxCode", label: "Codice fiscale", value: "XXXXXX00A01L219X", state: "ok" },
    ] },
    { key: "checks", title: "Controlli di Reglo", fields: [{ key: "identity", label: "Documento", value: "Carta", state: "ok" }] },
  ],
};

let finto: PortaleFinto | null = null;
const env = { ...process.env };
afterEach(async () => {
  await finto?.close();
  finto = null;
  process.env = { ...env };
});

async function invio(sc: FintoScenario) {
  finto = await startPortaleFinto(sc);
  process.env.PORTALE_FINTO_ORIGIN = finto.origin;
  process.env.PORTALE_FINTO_CONFIRM_WAIT_MS = "3000";
  const id = `s-${rows.size + 1}`;
  rows.set(id, { id, companyId: "c", status: "pending", preview, steps: [] });
  await runPortaleSubmission(id);
  return { id, row: rows.get(id)!, hits: finto.hits };
}
const n = (hits: string[], path: string) => hits.filter((h) => h === `POST ${path}`).length;

describe("invio sul Portale finto", () => {
  it("riuscito: quattro passi, ricevuta, un solo POST di conferma, i Controlli di Reglo non vanno sul form", async () => {
    const { row, hits } = await invio({ login: "ok", pin: "ok", submit: "ok" });
    expect(row).toMatchObject({ status: "sent", marcaOperativa: "26TOA00001", protocollo: "EATO000001", portaleStatus: "ATTIVO" });
    expect((row.steps as { key: string }[]).map((s) => s.key)).toEqual(["access", "compiled", "check", "confirm"]);
    expect(n(hits, "/RichiestaPatenti/conferma.action")).toBe(1);
    expect(hits.some((h) => h.includes("identity"))).toBe(false);
  });

  it("rifiutato: testo e codice del Portale", async () => {
    const { row } = await invio({ login: "ok", pin: "ok", submit: "reject" });
    expect(row).toMatchObject({ status: "rejected", errorCode: "EP2104" });
    expect(String(row.errorMessage)).toMatch(/Certificato medico/);
  });

  it("nessuna risposta dopo Conferma: da verificare, poi «Cerca sul Portale» la trova", async () => {
    const { id, row, hits } = await invio({ login: "ok", pin: "ok", submit: "hang" });
    expect(row.status).toBe("unknown");
    expect(n(hits, "/RichiestaPatenti/conferma.action")).toBe(1);
    await verifyPortaleSubmission(id);
    expect(rows.get(id)).toMatchObject({ status: "sent", marcaOperativa: "26TOA00001" });
    expect(n(hits, "/RichiestaPatenti/conferma.action")).toBe(1);
  });

  it("PIN rifiutato: accesso fermo, nessun form", async () => {
    const { row, hits } = await invio({ login: "ok", pin: "wrong", submit: "ok" });
    expect(row).toMatchObject({ status: "stopped", errorCode: "pin-rejected" });
    expect(n(hits, "/RichiestaPatenti/conferma.action")).toBe(0);
  });

  it("senza Portale finto non parte niente", async () => {
    rows.set("x", { id: "x", companyId: "c", status: "pending", preview, steps: [] });
    delete process.env.PORTALE_FINTO_ORIGIN;
    await runPortaleSubmission("x");
    expect(rows.get("x")).toMatchObject({ status: "stopped", errorCode: "no-target" });
  });
});
