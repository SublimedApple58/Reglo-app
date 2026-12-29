import { dossierAccessStatus, dossierOutstanding } from "@/lib/autoscuole/fascicolo/access";

/** REG-981 — lo stato del via per l'app e ciò che resta da fare. */
describe("stato del via (REG-981)", () => {
  const at = new Date("2026-12-17T11:00:00Z");

  it("cancello aperto o mai passato dal cancello: dentro", () => {
    expect(dossierAccessStatus({ dossierGate: "approved", dossierRevokedAt: null })).toBe("inside");
    expect(dossierAccessStatus({ dossierGate: null, dossierRevokedAt: null })).toBe("inside");
  });

  it("cancello chiuso: aspetta il via, oppure il via gli è stato tolto", () => {
    expect(dossierAccessStatus({ dossierGate: "pending_review", dossierRevokedAt: null })).toBe("waiting_go");
    expect(dossierAccessStatus({ dossierGate: "pending_review", dossierRevokedAt: at })).toBe("revoked");
  });

  it("una revoca vecchia con il cancello aperto non conta", () => {
    expect(dossierAccessStatus({ dossierGate: "approved", dossierRevokedAt: at })).toBe("inside");
  });
});

describe("cosa resta da fare (REG-981)", () => {
  const item = (key: string, state: "done" | "todo" | "waiting" | "review", fields: string[] = []) => ({
    key: key as never,
    title: key,
    state,
    detail: null,
    value: null,
    fields,
    issues: [],
    redo: [],
    requests: [],
  });

  it("le voci in verifica e i documenti in più già ricaricati non sono cose da fare", () => {
    expect(
      dossierOutstanding({
        items: [item("photo_signature", "review"), item("tax_code", "done")],
        extraDocuments: [{ requirement: "other:x", label: "X", state: "review", redo: null, request: null }],
      }),
    ).toEqual({ any: false, todo: [], redo: [], waiting: [] });
  });

  it("una voce senza campi ha field null", () => {
    expect(dossierOutstanding({ items: [item("contract", "todo")], extraDocuments: [] }).todo).toEqual([
      { key: "contract", title: "contract", field: null, target: null, requestedAt: null, requestedBy: null, note: null, message: null },
    ]);
  });

  it("solo la firma del genitore che si aspetta: c'è comunque qualcosa (any)", () => {
    expect(dossierOutstanding({ items: [item("guardian", "waiting")], extraDocuments: [] })).toMatchObject({
      any: true,
      waiting: [{ key: "guardian", title: "guardian" }],
    });
  });
});
