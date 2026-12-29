/** @jest-environment node */
jest.mock("@/db/prisma", () => ({ prisma: {} }));
jest.mock("@/lib/autoscuole/cached-service", () => ({
  getCachedCompanyServiceLimits: jest.fn(async () => ({
    gestionaleDocuments: { extra: [{ key: "patente_b", label: "Patente B già posseduta" }] },
  })),
}));

import { loadFascicoloNotifications } from "@/lib/autoscuole/fascicolo/notifications";

const since = new Date("2026-12-01T00:00:00Z");
const at = (iso: string) => new Date(iso);

const db = (
  redos: unknown[],
  approvedAt: Date | null,
  revoked: { dossierRevokedAt: Date; dossierRevokeNote: string | null } | null = null,
) => ({
  autoscuolaDossierRedo: { findMany: jest.fn(async () => redos) },
  companyMember: {
    findFirst: jest.fn(async (args: { select: Record<string, unknown> }) =>
      args.select.dossierRevokedAt ? revoked : approvedAt ? { dossierApprovedAt: approvedAt } : null,
    ),
  },
});
const load = (client: ReturnType<typeof db>, kinds: string[]) =>
  loadFascicoloNotifications({ companyId: "c1", studentId: "stu-1", since, limit: 20, kinds: new Set(kinds) }, client as never);

describe("notifiche del fascicolo nell'elenco dell'app (REG-965)", () => {
  it("una riga per voce rimandata, con l'id della push e la frase pronta", async () => {
    const client = db(
      [
        { id: "r1", target: "photo", reasons: ["face_not_visible"], note: null, requestedAt: at("2026-12-10T08:00:00Z") },
        { id: "r2", target: "other:patente_b", reasons: ["unreadable"], note: "Rifalla con più luce", requestedAt: at("2026-12-09T08:00:00Z") },
      ],
      null,
    );
    expect(await load(client, ["fascicolo_redo"])).toEqual([
      {
        id: "fascicolo_redo_r1",
        kind: "fascicolo_redo",
        data: {
          redoId: "r1",
          requestKind: "redo",
          target: "photo",
          item: "photo_signature",
          field: "photo",
          message: "Foto da rifare: il viso non si vede bene.",
          requestedAt: "2026-12-10T08:00:00.000Z",
        },
        createdAt: "2026-12-10T08:00:00.000Z",
      },
      {
        id: "fascicolo_redo_r2",
        kind: "fascicolo_redo",
        data: {
          redoId: "r2",
          requestKind: "redo",
          target: "other:patente_b",
          item: null,
          field: null,
          message: "Patente B già posseduta da rifare: non si legge. Rifalla con più luce.",
          requestedAt: "2026-12-09T08:00:00.000Z",
        },
        createdAt: "2026-12-09T08:00:00.000Z",
      },
    ]);
    // Solo le richieste non ritirate, dell'allievo, di questa autoscuola.
    expect(client.autoscuolaDossierRedo.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { companyId: "c1", studentId: "stu-1", closedAt: null, requestedAt: { gte: since } } }),
    );
    expect(client.companyMember.findFirst).not.toHaveBeenCalled();
  });

  it("l'approvazione: una riga sola, con l'id della push", async () => {
    const client = db([], at("2026-12-10T09:30:00Z"));
    expect(await load(client, ["fascicolo_approved"])).toEqual([
      {
        id: "fascicolo_approved_c1",
        kind: "fascicolo_approved",
        data: { companyId: "c1", approvedAt: "2026-12-10T09:30:00.000Z" },
        createdAt: "2026-12-10T09:30:00.000Z",
      },
    ]);
    expect(client.autoscuolaDossierRedo.findMany).not.toHaveBeenCalled();
  });

  it("un'app che non dichiara i due tipi non riceve niente e non legge niente", async () => {
    const client = db([{ id: "r1", target: "photo", reasons: [], note: "x", requestedAt: at("2026-12-10T08:00:00Z") }], at("2026-12-10T09:30:00Z"));
    expect(await load(client, ["appointment_created"])).toEqual([]);
    expect(client.autoscuolaDossierRedo.findMany).not.toHaveBeenCalled();
    expect(client.companyMember.findFirst).not.toHaveBeenCalled();
  });
});

describe("revoca del via nell'elenco dell'app (REG-981)", () => {
  it("una riga con l'id della push, quando e la nota", async () => {
    const client = db([], null, { dossierRevokedAt: at("2026-12-17T11:00:00Z"), dossierRevokeNote: "Rimanda la foto." });
    expect(await load(client, ["fascicolo_revoked"])).toEqual([
      {
        id: "fascicolo_revoked_c1",
        kind: "fascicolo_revoked",
        data: { companyId: "c1", revokedAt: "2026-12-17T11:00:00.000Z", note: "Rimanda la foto." },
        createdAt: "2026-12-17T11:00:00.000Z",
      },
    ]);
    expect(client.companyMember.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { companyId: "c1", userId: "stu-1", autoscuolaRole: "STUDENT", dossierRevokedAt: { gte: since } },
      }),
    );
  });

  it("via ridato (revoca svuotata): niente riga", async () => {
    expect(await load(db([], null, null), ["fascicolo_revoked"])).toEqual([]);
  });

  it("un'app che non dichiara il tipo non la riceve", async () => {
    const client = db([], null, { dossierRevokedAt: at("2026-12-17T11:00:00Z"), dossierRevokeNote: null });
    expect(await load(client, ["fascicolo_redo", "fascicolo_approved"])).toEqual([]);
  });
});
