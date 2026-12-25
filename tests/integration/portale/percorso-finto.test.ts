/**
 * REG-882 — percorso fisso di lettura contro il Portale FINTO (SUPE con le
 * pagine vere del W0 del 23/12, dati inventati). Niente DB, niente Internet.
 */
import type { PortaleReaderDeps } from "@/lib/portale/reader";
import { postActionKeys } from "@/lib/portale/reader";
import { runPercorsoLettura } from "@/lib/portale/reading/percorso";

import { FINTO_PIN, SUPE, startPortaleFinto, type PortaleFinto, type SupeScenario } from "../../helpers/portale/portale-finto";

jest.setTimeout(90_000);

const deps = {
  getStatus: async () => ({ configured: true, consent: { textVersion: "t", acceptedAt: "", acceptedByName: null }, lastCheckOk: null }),
  loadSecret: async () => ({ username: "UTENTE", password: "segreta" }),
  recordCheck: async () => undefined,
} as unknown as PortaleReaderDeps;

let finto: PortaleFinto | null = null;
afterEach(async () => {
  await finto?.close();
  finto = null;
});

async function giro(supe: SupeScenario) {
  finto = await startPortaleFinto({ login: "ok", pin: "ok", supe });
  const r = await runPercorsoLettura({
    companyId: "c",
    origin: finto.origin,
    deps,
    pinProvider: () => FINTO_PIN,
    authWaitMs: 3_000,
    pause: async () => undefined,
    today: new Date("2027-01-02T10:00:00Z"),
  });
  const posts = finto.hits.filter((h) => h.startsWith("POST "));
  return { r, posts, hits: finto.hits };
}

const ALLOWED_POSTS = [
  "POST /SSO/SSOLogin/Login_initAction.action",
  "POST /SSO/SSOLogin/DispatcherEntry_executeDispatch.action",
  "POST /SSO/SSOLogin/Pin_executePinValidation.action",
  `POST ${SUPE.situazione}`,
  `POST ${SUPE.prenCandidato}`,
];

describe("percorso fisso di lettura", () => {
  it("completo: le pagine in ordine, solo i POST approvati, sedute lette, niente pagine fuori percorso", async () => {
    const { r, posts, hits } = await giro("ok");
    expect(r.stop).toBeNull();
    expect(r.outcome).toBe("completo");
    expect(r.steps.map((s) => s.step)).toEqual([
      "2 Richiesta patenti",
      "3 SUPE menu",
      "4 sedute",
      "4 paginazione",
      "5 situazione candidati",
      "5 ricerca situazione",
      "5 esito",
      "6 pren. esame da candidato",
      "6 ricerca candidato",
      "7 verbali aperti",
      "7 verbali svolti",
    ]);
    for (const p of posts) expect(ALLOWED_POSTS).toContain(p);
    expect(posts.filter((p) => p === `POST ${SUPE.situazione}`)).toHaveLength(1);
    expect(posts.filter((p) => p === `POST ${SUPE.prenCandidato}`)).toHaveLength(1);
    expect(hits).not.toContain(`GET ${SUPE.quizInterne}`);
    expect(hits).not.toContain(`GET ${SUPE.sposta}`);
    expect(r.summary).toMatchObject({ examSessions: 2, examSessionsWithSchoolSeats: 1 });
    // Situazione candidati: letta dalla pagina dopo l'unica ricerca, nel riepilogo solo numeri.
    expect(r.summary).toMatchObject({
      candidates: 4,
      candidatesByKind: { driving: 2, theory: 2 },
      candidatesByStatus: { booked: 2, cancelled: 1, passed: 1 },
      candidatesRange: ["2027-01-08", "2027-01-15"],
    });
    expect(JSON.parse(r.steps.find((s) => s.step === "4 paginazione")!.note!)).toMatchObject({ rows: 2, hiddenRows: 0 });
    // Nel risultato nessun valore letto: la struttura è mascherata, il riepilogo ha numeri.
    const out = JSON.stringify({ steps: r.steps, summary: r.summary, structure: r.structure });
    for (const v of ["ESEMPIO", "VIA DI PROVA", "12/01/2027", "XMPNUO80A01L219X", "QUATTRO"]) expect(out).not.toContain(v);
  });

  it("punto 6: se dopo la ricerca compare un passo di prenotazione, non lo tocca e chiude lì", async () => {
    const { r, posts, hits } = await giro("booking");
    expect(r.outcome).toBe("chiuso-al-6");
    expect(r.stop).toMatch(/^6: /);
    expect(posts.some((p) => /Prenota/.test(p))).toBe(false);
    expect(hits).not.toContain(`GET ${SUPE.verbaliAperti}`);
  });

  it("pagina d'arrivo diversa da quella attesa: stop, nessun passo dopo", async () => {
    const { r, hits } = await giro("redirect");
    expect(r.outcome).toBe("fermo");
    expect(r.stop).toMatch(/^4 sedute: pagina inattesa/);
    expect(hits).not.toContain(`GET ${SUPE.situazione}`);
  });

  it("«Richiesta patenti» non disponibile: si salta e si prosegue", async () => {
    const { r } = await giro("patenti-down");
    expect(r.steps[0]).toMatchObject({ step: "2 Richiesta patenti", note: "non disponibile: saltata" });
    // Pagina vera non ricognita: niente «HOME» inventato nel finto, SUPE saltata (Tiziano, 25/12).
    expect(r.steps[1]).toMatchObject({ step: "3 SUPE", note: expect.stringMatching(/^saltata/) });
    expect(r.steps).toHaveLength(2);
    expect(r.outcome).toBe("completo");
  });
});

describe("POST di ricerca: bottoni nel corpo", () => {
  it("urlencoded e multipart", () => {
    expect(postActionKeys("a=1&action%3ARead_paging=Ricerca", "application/x-www-form-urlencoded")).toEqual(["action:Read_paging"]);
    expect(postActionKeys('--x\r\nContent-Disposition: form-data; name="action:Read_paging"\r\n\r\nRicerca\r\n--x--', "multipart/form-data; boundary=x")).toEqual([
      "action:Read_paging",
    ]);
    expect(postActionKeys(null, null)).toEqual([]);
  });
});
