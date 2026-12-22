import { portaleSubmitOrigin } from "@/lib/portale/submit/target";
import { sentLabel, submissionView, type SubmissionRow } from "@/lib/portale/submit/view";

describe("destinazione degli invii", () => {
  it("solo il Portale finto su 127.0.0.1, mai il Portale vero né in produzione", () => {
    expect(portaleSubmitOrigin({})).toBeNull();
    expect(portaleSubmitOrigin({ PORTALE_FINTO_ORIGIN: "http://127.0.0.1:3883" })).toBe("http://127.0.0.1:3883");
    expect(portaleSubmitOrigin({ PORTALE_FINTO_ORIGIN: "https://www.ilportaledellautomobilista.it" })).toBeNull();
    expect(portaleSubmitOrigin({ PORTALE_FINTO_ORIGIN: "http://localhost:3883" })).toBeNull();
    expect(portaleSubmitOrigin({ PORTALE_FINTO_ORIGIN: "http://127.0.0.1:3883", NODE_ENV: "production" })).toBeNull();
    expect(portaleSubmitOrigin({ PORTALE_FINTO_ORIGIN: "http://127.0.0.1:3883", VERCEL: "1" })).toBeNull();
  });
});

const row = (o: Partial<SubmissionRow>): SubmissionRow => ({
  id: "s",
  kind: "exam_request",
  status: "pending",
  steps: [],
  startedAt: new Date("2026-12-22T13:02:00Z"),
  finishedAt: null,
  marcaOperativa: null,
  protocollo: null,
  portaleStatus: null,
  errorCode: null,
  errorMessage: null,
  confirmedByName: null,
  ...o,
});
const preview = { groups: [{ key: "medical", title: "Certificato medico", fields: [{ key: "medicalProtocol", label: "Protocollo del certificato", value: "CM1", state: "ok" as const }] }] };

describe("vista dell'invio", () => {
  it("passi con l'ora di Roma", () => {
    const v = submissionView(row({ steps: [{ key: "access", at: "2026-12-22T13:02:10Z" }] }), null, null);
    expect(v.steps.map((s) => s.at)).toEqual(["14:02", null, null, null]);
  });
  it("rifiuto: testo del Portale, frase nostra, campo dell'anteprima", () => {
    const v = submissionView(row({ status: "rejected", errorMessage: "EP2104 - Certificato medico non trovato" }), preview, "GIULIA");
    expect(v.meaning).toMatch(/protocollo del certificato medico/);
    expect(v.field).toMatchObject({ key: "medicalProtocol", value: "CM1", note: "Chiedi a Giulia il protocollo esatto o aggiornalo nel fascicolo." });
  });
  it("accesso fermo per PIN", () => {
    const v = submissionView(row({ status: "stopped", errorCode: "pin-rejected" }), null, null);
    expect(v.meaning).toBe("Il Portale ha rifiutato il PIN.");
  });
  it("riga dopo l'invio", () => {
    const v = submissionView(row({ status: "sent", finishedAt: new Date("2026-12-22T13:04:00Z"), marcaOperativa: "26TOA00001", portaleStatus: "ATTIVO" }), null, null);
    expect(sentLabel(v)).toBe("Inviata il 22/12 · marca 26TOA00001 · Attiva");
  });
});
