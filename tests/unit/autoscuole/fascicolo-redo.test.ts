import {
  activeRedos,
  answeredRedos,
  isLiveRedo,
  isRedoTarget,
  redoAppTarget,
  redoMessage,
  redoReasonsFor,
  redoState,
  resolveRedoReasons,
  type RedoContent,
  type RedoRow,
} from "@/lib/autoscuole/fascicolo/redo";
import { redoContentOf } from "@/lib/autoscuole/fascicolo/redo-content";
import { buildAppDossier } from "@/lib/autoscuole/student-checks/app-dossier";

const at = (iso: string) => new Date(iso);

const row = (over: Partial<RedoRow> = {}): RedoRow => ({
  target: "photo",
  reasons: ["face_not_visible"],
  note: null,
  snapshot: "users/u1/photo-a.jpg",
  requestedAt: at("2026-12-10T08:00:00Z"),
  requestedById: "staff-1",
  closedAt: null,
  ...over,
});

const content = (over: Partial<RedoContent> = {}): RedoContent => ({
  snapshot: "users/u1/photo-a.jpg",
  confirmedBySchoolAt: null,
  verifiable: true,
  ...over,
});

describe("«Chiedi di rifare» (REG-865)", () => {
  it("le voci che si possono rimandare, con i motivi adatti", () => {
    expect(isRedoTarget("photo")).toBe(true);
    expect(isRedoTarget("other:patente_b")).toBe(true);
    expect(isRedoTarget("guardian")).toBe(false);
    expect(redoReasonsFor("photo").map((r) => r.code)).toEqual([
      "face_not_visible",
      "background_not_plain",
      "dark_glasses",
      "blurry",
    ]);
    expect(redoReasonsFor("identity").map((r) => r.code)).toContain("back_missing");
    expect(redoReasonsFor("other:patente_b")).toEqual(redoReasonsFor("identity"));
    // Un motivo che non è di quella voce si scarta.
    expect(resolveRedoReasons("photo", ["back_missing", "blurry"]).map((r) => r.code)).toEqual(["blurry"]);
  });

  it("la frase per l'allievo: voce, motivi, nota", () => {
    expect(redoMessage("photo", redoReasonsFor("photo").slice(0, 2), "Senza occhiali da sole, grazie")).toBe(
      "Foto da rifare: il viso non si vede bene, lo sfondo non è chiaro. Senza occhiali da sole, grazie.",
    );
    expect(redoMessage("identity", [], "Carica anche il retro.")).toBe("Documento d'identità da rifare. Carica anche il retro.");
    expect(redoMessage("other:patente_b", [], null, "Patente B già posseduta")).toBe("Patente B già posseduta da rifare.");
  });

  it("ogni voce porta alla voce e al campo giusti dell'app", () => {
    expect(redoAppTarget("photo")).toEqual({ item: "photo_signature", field: "photo" });
    expect(redoAppTarget("health_card")).toEqual({ item: "tax_code", field: "taxCode" });
    expect(redoAppTarget("residence_permit")).toEqual({ item: "identity_document", field: "residencePermit" });
    expect(redoAppTarget("other:patente_b")).toBeNull();
  });

  describe("stato di una richiesta", () => {
    it("aperta finché il contenuto è quello rimandato", () => {
      expect(redoState(row(), content())).toBe("open");
    });

    it("rifatta: il contenuto è cambiato e la segreteria non ha ancora confermato", () => {
      expect(redoState(row(), content({ snapshot: "users/u1/photo-b.jpg" }))).toBe("resubmitted");
    });

    it("una conferma di PRIMA della richiesta non la chiude", () => {
      const before = content({ snapshot: "users/u1/photo-b.jpg", confirmedBySchoolAt: at("2026-12-09T10:00:00Z") });
      expect(redoState(row(), before)).toBe("resubmitted");
    });

    it("chiusa quando la segreteria conferma il contenuto nuovo", () => {
      const after = content({ snapshot: "users/u1/photo-b.jpg", confirmedBySchoolAt: at("2026-12-11T10:00:00Z") });
      expect(redoState(row(), after)).toBe("closed");
    });

    it("la firma non la verifica nessuno: rifatta, è chiusa", () => {
      expect(redoState(row({ target: "signature" }), content({ snapshot: "nuova", verifiable: false }))).toBe("closed");
    });

    it("ritirata dalla segreteria: chiusa anche a contenuto uguale", () => {
      expect(redoState(row({ closedAt: at("2026-12-10T09:00:00Z") }), content())).toBe("closed");
    });
  });

  it("per ogni voce conta solo la richiesta più recente", () => {
    const rows = [
      row({ reasons: ["blurry"], requestedAt: at("2026-12-09T08:00:00Z") }),
      row({ reasons: ["dark_glasses"], requestedAt: at("2026-12-10T08:00:00Z") }),
    ];
    const active = activeRedos(rows, () => content());
    expect(active).toHaveLength(1);
    expect(active[0]).toMatchObject({ target: "photo", state: "open" });
    expect(active[0].reasons.map((r) => r.code)).toEqual(["dark_glasses"]);
  });

  describe("contenuto delle voci (impronta)", () => {
    const rows = {
      studentId: "stu-1",
      user: { image: "users/stu-1/photo-a.jpg", signatureKey: "users/stu-1/sig.png", photoVerifiedKey: null, photoVerifiedAt: null },
      documents: [
        {
          kind: "identity",
          holder: "student",
          requirementKey: null,
          frontKey: "f1.jpg",
          backKey: "b1.jpg",
          number: "CA1",
          expiresAt: at("2031-04-12T00:00:00Z"),
          confirmedAt: at("2026-12-09T10:00:00Z"),
          confirmedById: "stu-1",
        },
        // Il documento del genitore non è una voce dell'allievo.
        { kind: "health_card", holder: "guardian", requirementKey: null, frontKey: "g.jpg", backKey: null, number: null, expiresAt: null, confirmedAt: null, confirmedById: null },
      ],
      currentCase: null,
    };

    it("la conferma dell'allievo su di sé non vale come conferma della segreteria", () => {
      const identity = redoContentOf(rows)("identity");
      expect(identity?.snapshot).toBe("f1.jpg|b1.jpg|CA1|2031-04-12");
      expect(identity?.confirmedBySchoolAt).toBeNull();
    });

    it("voce non ancora caricata: niente da rifare", () => {
      expect(redoContentOf(rows)("health_card")?.snapshot).toBeNull();
      expect(redoContentOf(rows)("medical_certificate")?.snapshot).toBeNull();
    });

    it("una foto nuova cambia l'impronta", () => {
      const before = redoContentOf(rows)("photo")?.snapshot;
      const after = redoContentOf({ ...rows, user: { ...rows.user, image: "users/stu-1/photo-b.jpg" } })("photo")?.snapshot;
      expect(before).not.toBe(after);
    });
  });

  describe("nel fascicolo dell'app", () => {
    const base = {
      hasPhoto: true,
      hasSignature: true,
      displayName: "Sara Bianchi",
      today: "2026-12-10",
      dossier: { birthDate: "1990-01-01", licenseCategory: "B" },
    };
    const redo = {
      target: "photo" as const,
      reasons: redoReasonsFor("photo").slice(0, 1),
      note: null,
      message: "Foto da rifare: il viso non si vede bene.",
      requestedAt: at("2026-12-10T08:00:00Z"),
      requestedById: "staff-1",
      requestedBy: "Anna",
    };

    it("senza richieste ogni voce ha `redo: []`", () => {
      const d = buildAppDossier(base);
      expect(d.items.every((i) => Array.isArray(i.redo) && i.redo.length === 0)).toBe(true);
      expect(d.items.find((i) => i.key === "photo_signature")?.state).toBe("done");
    });

    it("aperta: la voce torna da fare, «Da rifare», con il motivo e il campo da riaprire", () => {
      const d = buildAppDossier({ ...base, redos: [{ ...redo, state: "open" }] });
      const item = d.items.find((i) => i.key === "photo_signature")!;
      expect(item).toMatchObject({ state: "todo", value: "Da rifare" });
      expect(item.redo).toEqual([
        {
          target: "photo",
          field: "photo",
          reasons: [{ code: "face_not_visible", label: "Il viso non si vede bene" }],
          note: null,
          message: "Foto da rifare: il viso non si vede bene.",
          requestedAt: "2026-12-10T08:00:00.000Z",
          requestedBy: "Anna",
        },
      ]);
      expect(item.issues).toContainEqual({
        code: "redo_requested",
        severity: "error",
        field: "photo",
        message: "Foto da rifare: il viso non si vede bene.",
      });
      // Nel semaforo conta come mancante.
      expect(d.done).toBe(buildAppDossier(base).done - 1);
    });

    it("rifatta: «In verifica» finché la segreteria non conferma, senza più il motivo", () => {
      const d = buildAppDossier({ ...base, redos: [{ ...redo, state: "resubmitted" }] });
      const item = d.items.find((i) => i.key === "photo_signature")!;
      expect(item).toMatchObject({ state: "review", value: "In verifica", redo: [] });
    });
  });
});

describe("risposte e ritiro (fix 26/12): una voce confermata non sparisce", () => {
  const row = (target: string, snapshot: string, closedAt: Date | null = null) => ({
    target,
    reasons: [],
    note: null,
    snapshot,
    requestedAt: new Date("2026-12-26T04:11:00Z"),
    requestedById: "staff-1",
    closedAt,
  });
  const content = {
    photo: { snapshot: "users/s/photo-new.jpg", confirmedBySchoolAt: new Date("2026-12-26T05:00:00Z"), verifiable: true },
    signature: { snapshot: "users/s/signature-1.png", confirmedBySchoolAt: null, verifiable: false },
    identity: { snapshot: "front|back", confirmedBySchoolAt: null, verifiable: true },
  } as const;
  const contentOf = (target: string) => (content as Record<string, (typeof content)[keyof typeof content]>)[target] ?? null;

  it("confermata e firma fatta: risposte, non vive; la ritirata non conta", () => {
    const rows = [row("photo", "users/s/photo-old.heic"), row("signature", ""), row("identity", "", new Date())];
    expect(answeredRedos(rows, contentOf)).toEqual([
      expect.objectContaining({ target: "photo", confirmed: true }),
      expect.objectContaining({ target: "signature", confirmed: false }),
    ]);
    expect(rows.map((r) => isLiveRedo(r, contentOf))).toEqual([false, false, false]);
  });

  it("aperta e rifatta da confermare: vive, si ritirano", () => {
    const open = row("identity", "front|back");
    const resubmitted = row("photo", "users/s/photo-old.heic");
    const notYetConfirmed = (t: string) => (t === "photo" ? { ...content.photo, confirmedBySchoolAt: null } : contentOf(t));
    expect(isLiveRedo(open, contentOf)).toBe(true);
    expect(isLiveRedo(resubmitted, notYetConfirmed)).toBe(true);
    expect(answeredRedos([open], contentOf)).toEqual([]);
  });
});
