/** @jest-environment node */
/**
 * Piano gestionale/012 — richieste singole ai già iscritti «non disturbarli»
 * e attivazione del fascicolo (decisioni di Tiziano, 26/12/2026).
 */
import { dossierOutstanding, requestsOnlyDossier } from "@/lib/autoscuole/fascicolo/access";
import {
  canToggleDossier,
  dossierActiveFor,
  dossierScopeFor,
  effectiveDossierGate,
  existingStudentsPolicy,
} from "@/lib/autoscuole/fascicolo/existing-students";
import { MISSING_SNAPSHOT, activeRedos, redoKindOf, redoMessage, redoState, type RedoRow } from "@/lib/autoscuole/fascicolo/redo";
import { buildFascicoloTodo, type FascicoloTodoStudent } from "@/lib/autoscuole/fascicolo/todo";
import { buildAppDossier } from "@/lib/autoscuole/student-checks/app-dossier";
import { pendingOf } from "@/components/students-v2/model";

jest.mock("@/db/prisma", () => ({ prisma: {} }));

const SINCE = "2026-12-15T09:00:00.000Z";
const existing = { createdAt: new Date("2026-12-01T10:00:00Z") };
const fresh = { createdAt: new Date("2026-12-16T10:00:00Z") };
const skip = existingStudentsPolicy({ gestionaleSince: SINCE, gestionaleExistingStudents: "skip" });
const dossier = existingStudentsPolicy({ gestionaleSince: SINCE, gestionaleExistingStudents: "dossier" });
const at = (iso: string) => new Date(iso);

describe("quanto vale il fascicolo (dossierScopeFor)", () => {
  it("già iscritto «non disturbarli»: off senza richieste, requests con richieste, full se attivato", () => {
    expect(dossierScopeFor(existing, skip, false)).toBe("off");
    expect(dossierScopeFor(existing, skip, true)).toBe("requests");
    expect(dossierScopeFor({ ...existing, dossierActivatedAt: at("2026-12-26T10:00:00Z") }, skip, false)).toBe("full");
  });

  it("nuovi iscritti e scelta «fascicolo a tutti»: sempre full, attivazione non proposta", () => {
    expect(dossierScopeFor(fresh, skip, false)).toBe("full");
    expect(dossierScopeFor(existing, dossier, false)).toBe("full");
    expect(canToggleDossier(fresh, skip)).toBe(false);
    expect(canToggleDossier(existing, dossier)).toBe(false);
    expect(canToggleDossier(existing, skip)).toBe(true);
  });

  it("attivato: il fascicolo vale (Blocca app torna possibile), il cancello resta aperto", () => {
    const activated = { ...existing, dossierActivatedAt: at("2026-12-26T10:00:00Z") };
    expect(dossierActiveFor(activated, skip)).toBe(true);
    expect(effectiveDossierGate({ ...activated, dossierGate: null }, skip)).toBe("approved");
    // un Primo accesso di prima del REG-872 non lo chiude
    expect(effectiveDossierGate({ ...activated, dossierGate: "pending_review" }, skip)).toBe("approved");
    // «Blocca app» dato dopo l'attivazione sì
    expect(
      effectiveDossierGate({ ...activated, dossierGate: "pending_review", dossierRevokedAt: at("2026-12-27T10:00:00Z") }, skip),
    ).toBe("pending_review");
    // disattivato: torna come prima del modulo, anche se era bloccato
    expect(effectiveDossierGate({ ...existing, dossierGate: "pending_review", dossierRevokedAt: at("2026-12-27T10:00:00Z") }, skip)).toBe(
      "approved",
    );
  });
});

describe("richiesta «da caricare» (impronta vuota)", () => {
  const row = (over: Partial<RedoRow> = {}): RedoRow => ({
    target: "medical_certificate",
    reasons: [],
    note: "Entro venerdì",
    snapshot: MISSING_SNAPSHOT,
    requestedAt: at("2026-12-26T08:00:00Z"),
    requestedById: "staff-1",
    closedAt: null,
    ...over,
  });

  it("aperta finché la voce è vuota, poi da confermare, chiusa alla conferma", () => {
    expect(redoKindOf(row())).toBe("missing");
    expect(redoKindOf(row({ snapshot: "x" }))).toBe("redo");
    expect(redoState(row(), { snapshot: null, confirmedBySchoolAt: null, verifiable: true })).toBe("open");
    expect(redoState(row(), { snapshot: "P123|2026-12-27||", confirmedBySchoolAt: null, verifiable: true })).toBe("resubmitted");
    expect(redoState(row(), { snapshot: "P123", confirmedBySchoolAt: at("2026-12-28T08:00:00Z"), verifiable: true })).toBe("closed");
    // la firma non si conferma: caricata, è a posto
    expect(redoState(row({ target: "signature" }), { snapshot: "sig.png", confirmedBySchoolAt: null, verifiable: false })).toBe("closed");
  });

  it("la frase dice «da caricare», con la nota", () => {
    expect(redoMessage("medical_certificate", [], "Entro venerdì", null, "missing")).toBe("Certificato medico da caricare. Entro venerdì.");
    expect(activeRedos([row()], () => ({ snapshot: null, confirmedBySchoolAt: null, verifiable: true }))[0]).toMatchObject({
      kind: "missing",
      state: "open",
      message: "Certificato medico da caricare. Entro venerdì.",
    });
  });
});

describe("fascicolo dell'app con le richieste (scope requests)", () => {
  const base = {
    hasPhoto: true,
    hasSignature: false,
    displayName: "Serena Ruggiero",
    today: "2026-12-26",
    dossier: { birthDate: "1990-01-01", licenseCategory: "B" },
  };
  const request = {
    target: "signature" as const,
    kind: "missing" as const,
    state: "open" as const,
    reasons: [],
    note: null,
    message: "Firma da caricare.",
    requestedAt: at("2026-12-26T08:00:00Z"),
    requestedById: "staff-1",
    requestedBy: "Marta",
  };

  it("una voce da caricare non è «da rifare»: sta in requests e in outstanding.todo con chi e quando", () => {
    const d = buildAppDossier({ ...base, redos: [request] });
    const item = d.items.find((i) => i.key === "photo_signature")!;
    expect(item.redo).toEqual([]);
    expect(item.requests).toEqual([
      { target: "signature", field: "signature", note: null, message: "Firma da caricare.", requestedAt: "2026-12-26T08:00:00.000Z", requestedBy: "Marta" },
    ]);
    expect(dossierOutstanding(d).todo).toContainEqual({
      key: "photo_signature",
      title: item.title,
      field: "signature",
      target: "signature",
      requestedAt: "2026-12-26T08:00:00.000Z",
      requestedBy: "Marta",
      note: null,
      message: "Firma da caricare.",
    });
  });

  it("restano solo le voci richieste; senza richieste aperte niente (enabled: false)", () => {
    const only = requestsOnlyDossier(buildAppDossier({ ...base, redos: [request] }))!;
    expect(only.items.map((i) => i.key)).toEqual(["photo_signature"]);
    expect(only).toMatchObject({ total: 1, complete: false });
    expect(requestsOnlyDossier(buildAppDossier(base))).toBeNull();
    expect(requestsOnlyDossier(buildAppDossier({ ...base, redos: [{ ...request, state: "resubmitted" }] }))).toBeNull();
  });

  it("documento in più da caricare: request, non redo", () => {
    const d = buildAppDossier({
      ...base,
      extraLabels: { "other:patente": "Patente già posseduta" },
      redos: [{ ...request, target: "other:patente", message: "Patente già posseduta da caricare." }],
    });
    expect(d.extraDocuments).toEqual([
      expect.objectContaining({ requirement: "other:patente", state: "todo", redo: null, request: expect.objectContaining({ field: "other:patente" }) }),
    ]);
    expect(dossierOutstanding(d).todo).toContainEqual(expect.objectContaining({ key: "other:patente", title: "Patente già posseduta", target: "other:patente" }));
  });
});

describe("«Da fare» (Tiziano: i già iscritti no, salvo richieste o attivazione)", () => {
  const view = (scope: "full" | "requests" | "off", sentBack: Array<{ target: string; message: string }> = []) =>
    ({
      studentId: `s-${scope}`,
      studentName: `Allievo ${scope}`,
      studentPhase: "TEORIA",
      scope,
      lead: { kind: "complete", title: "", text: "" },
      reviewSummary: null,
      sentBack: sentBack.map((r) => ({ ...r, requestedOn: "26 dicembre", requestedDay: "2026-12-26" })),
      canRevoke: false,
    }) as unknown as FascicoloTodoStudent["view"];
  const student = (v: FascicoloTodoStudent["view"]): FascicoloTodoStudent => ({
    view: v,
    firstName: v.studentName,
    lastName: "",
    pinkSheetExpiresAt: null,
    medicalExpiresAt: "2027-01-02",
    documents: [],
  });

  it("off: fuori anche dalle scadenze; requests: in sospeso con la voce; full: come sempre", () => {
    const todo = buildFascicoloTodo(
      [
        student(view("off")),
        student(view("requests", [{ target: "medical_certificate", message: "Certificato medico da caricare." }])),
        student(view("full")),
      ],
      at("2026-12-26T10:00:00Z"),
    );
    expect(todo.expiring.map((e) => e.studentId).sort()).toEqual(["s-full", "s-requests"]);
    expect(todo.sentBack.map((s) => s.studentId)).toEqual(["s-requests"]);
    expect(pendingOf(todo).map((p) => p.why)).toEqual(["Certificato medico da caricare · oggi"]);
  });
});
