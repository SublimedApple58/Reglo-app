/** @jest-environment node */
const gestionale = jest.fn();
const loadAppDossier = jest.fn();

jest.mock("@/db/prisma", () => ({ prisma: {} }));
// REG-872: `null` = modulo spento; altrimenti la scelta sui già iscritti.
jest.mock("@/lib/autoscuole/fascicolo/existing-students-server", () => ({
  loadExistingStudentsPolicy: (...a: unknown[]) => gestionale(...a),
}));
const ON = { since: new Date("2026-12-10T00:00:00Z"), mode: "skip", chosen: true };
jest.mock("@/lib/autoscuole/student-checks/load-app-dossier", () => ({
  loadAppDossier: (...a: unknown[]) => loadAppDossier(...a),
}));

import {
  applyFirstAccessGate,
  dossierUploads,
  entersWithoutReview,
  FIRST_ACCESS_ITEMS,
  type UploadRows,
} from "@/lib/autoscuole/fascicolo/first-access-gate";
import { keepsPhaseOnApproval } from "@/lib/autoscuole/fascicolo/gate";

const STUDENT = "stu-1";
const STAFF = "staff-1";

type State = "done" | "todo" | "waiting" | "review";
/** Il fascicolo con tutte le voci fatte, tranne quelle indicate. */
const dossier = (over: Record<string, State> = {}) => ({
  items: [...FIRST_ACCESS_ITEMS, "contract" as const].map((key) => ({
    key,
    state: (over[key] ?? (key === "contract" ? "todo" : "done")) as State,
  })),
});

const rows = (over: Partial<UploadRows["user"]> = {}, documents: UploadRows["documents"] = []): UploadRows => ({
  user: {
    image: "users/stu-1/photo-a.jpg",
    signatureKey: "users/stu-1/signature-a.png",
    photoUploadedKey: "users/stu-1/photo-a.jpg",
    photoUploadedById: STAFF,
    signatureUploadedKey: "users/stu-1/signature-a.png",
    signatureUploadedById: STAFF,
    ...over,
  },
  documents: documents.length
    ? documents
    : [{ kind: "identity", frontKey: "f.jpg", backKey: "b.jpg", frontUploadedById: STAFF, backUploadedById: STAFF }],
});

describe("«Primo accesso» nel cancello del fascicolo (REG-965)", () => {
  describe("chi ha caricato le immagini", () => {
    it("foto, firma, fronte e retro, ognuna con il suo autore", () => {
      expect(dossierUploads(rows())).toEqual([
        { what: "photo", uploadedById: STAFF },
        { what: "signature", uploadedById: STAFF },
        { what: "identity:front", uploadedById: STAFF },
        { what: "identity:back", uploadedById: STAFF },
      ]);
    });

    it("l'autore vale solo per la foto di adesso: cambiata per un'altra strada, non si sa", () => {
      const uploads = dossierUploads(rows({ image: "users/stu-1/photo-b.jpg" }));
      expect(uploads[0]).toEqual({ what: "photo", uploadedById: null });
    });

    it("ciò che non c'è non compare", () => {
      const uploads = dossierUploads(
        rows({ image: null, signatureKey: null }, [
          { kind: "health_card", frontKey: "t.jpg", backKey: null, frontUploadedById: STUDENT, backUploadedById: null },
        ]),
      );
      expect(uploads).toEqual([{ what: "health_card:front", uploadedById: STUDENT }]);
    });
  });

  describe("entra subito?", () => {
    const enters = (d: ReturnType<typeof dossier>, r = rows()) =>
      entersWithoutReview({ studentId: STUDENT, dossier: d as never, uploads: dossierUploads(r) });

    it("sì: tutte le voci ci sono e le ha caricate la segreteria", () => {
      expect(enters(dossier())).toBe(true);
    });

    it("contratto e firma del genitore non contano: li firmano l'allievo e il genitore", () => {
      expect(enters(dossier({ contract: "todo" }))).toBe(true);
    });

    it("una voce presente ma ancora da guardare conta come presente", () => {
      expect(enters(dossier({ medical_certificate: "review" }))).toBe(true);
    });

    it("no: fascicolo vuoto", () => {
      const empty = Object.fromEntries(FIRST_ACCESS_ITEMS.map((key) => [key, "todo" as State]));
      expect(enters(dossier(empty), { user: null, documents: [] })).toBe(false);
    });

    it("no: manca anche una sola voce", () => {
      expect(enters(dossier({ medical_certificate: "todo" }))).toBe(false);
      expect(enters(dossier({ photo_signature: "todo" }))).toBe(false);
    });

    it("no: anche una sola immagine l'ha caricata l'allievo", () => {
      expect(enters(dossier(), rows({ signatureUploadedById: STUDENT }))).toBe(false);
      expect(
        enters(
          dossier(),
          rows({}, [{ kind: "identity", frontKey: "f.jpg", backKey: "b.jpg", frontUploadedById: STAFF, backUploadedById: STUDENT }]),
        ),
      ).toBe(false);
    });
  });

  describe("al primo accesso", () => {
    const db = () => {
      const state = {
        members: [{ companyId: "c1", licenseCategory: "B", createdAt: new Date("2026-12-16T00:00:00Z") }],
        user: rows().user,
        documents: rows().documents,
        updates: [] as unknown[],
      };
      return {
        state,
        client: {
          companyMember: {
            findMany: jest.fn(async () => state.members),
            updateMany: jest.fn(async (args: unknown) => {
              state.updates.push(args);
              return { count: 1 };
            }),
          },
          user: { findUnique: jest.fn(async () => state.user) },
          autoscuolaDocument: { findMany: jest.fn(async () => state.documents) },
        },
      };
    };

    beforeEach(() => {
      gestionale.mockReset();
      loadAppDossier.mockReset();
    });

    it("modulo spento: non legge il fascicolo e non scrive niente", async () => {
      gestionale.mockResolvedValue(null);
      const { client, state } = db();
      expect(await applyFirstAccessGate(STUDENT, client as never)).toEqual([]);
      expect(loadAppDossier).not.toHaveBeenCalled();
      expect(state.updates).toEqual([]);
    });

    it("fascicolo caricato tutto dalla segreteria: entra, il cancello non si scrive", async () => {
      gestionale.mockResolvedValue(ON);
      loadAppDossier.mockResolvedValue(dossier());
      const { client, state } = db();
      expect(await applyFirstAccessGate(STUDENT, client as never)).toEqual([]);
      expect(state.updates).toEqual([]);
    });

    it("fascicolo incompleto: aspetta la conferma, senza toccare la fase", async () => {
      gestionale.mockResolvedValue(ON);
      loadAppDossier.mockResolvedValue(dossier({ identity_document: "todo" }));
      const { client, state } = db();
      expect(await applyFirstAccessGate(STUDENT, client as never)).toEqual(["c1"]);
      expect(state.updates).toEqual([
        {
          where: { companyId: "c1", userId: STUDENT, autoscuolaRole: "STUDENT", dossierGate: null },
          data: { dossierGate: "pending_review" },
        },
      ]);
    });

    it("REG-872: il già iscritto all'accensione non passa di qui, con tutte e due le scelte", async () => {
      for (const mode of ["skip", "dossier"]) {
        gestionale.mockResolvedValue({ ...ON, mode });
        loadAppDossier.mockResolvedValue(dossier({ identity_document: "todo" }));
        const { client, state } = db();
        state.members = [{ companyId: "c1", licenseCategory: "B", createdAt: new Date("2026-11-01T00:00:00Z") }];
        expect(await applyFirstAccessGate(STUDENT, client as never)).toEqual([]);
        expect(state.updates).toEqual([]);
      }
      expect(loadAppDossier).not.toHaveBeenCalled();
    });

    it("guarda solo chi non è mai passato dal cancello", async () => {
      gestionale.mockResolvedValue(ON);
      const { client } = db();
      client.companyMember.findMany.mockResolvedValueOnce([]);
      expect(await applyFirstAccessGate(STUDENT, client as never)).toEqual([]);
      expect(client.companyMember.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { userId: STUDENT, autoscuolaRole: "STUDENT", dossierGate: null } }),
      );
    });
  });

  it("all'approvazione chi ha già una fase la tiene; la fase si sceglie solo per chi è «In attesa»", () => {
    expect(keepsPhaseOnApproval({ studentPhase: "PRATICA" })).toBe(true);
    expect(keepsPhaseOnApproval({ studentPhase: "TEORIA" })).toBe(true);
    expect(keepsPhaseOnApproval({ studentPhase: "AWAITING" })).toBe(false);
    expect(keepsPhaseOnApproval({ studentPhase: null })).toBe(false);
  });
});
