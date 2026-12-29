/**
 * REG-882 piano 018 — «Invia» e «Verifica» della pratica passano dalla coda (regola fissa di Tiziano,
 * 29/12: la coda non fa mai aspettare). La richiesta web mette in coda e basta; il worker esegue e
 * ogni cambio di stato si riflette sull'invio che il fascicolo legge. Registri in memoria, dati inventati.
 */
import { createEsecutore, type EsitoInvio, type EsitoVerifica } from "@/lib/portale/coda/esecutore";
import { accodaInvio, allineaInvio, chiediVerifica, datiScritturaDaInvio, specchioInvii, statoInvioDa, type InviiDb } from "@/lib/portale/coda/invii";
import { memoryCodaRepo, type Operazione } from "@/lib/portale/coda/repo";

const INIZIO = new Date("2026-12-29T10:00:00+01:00");

type Sub = { id: string; status: string; preview: unknown; steps: unknown; [k: string]: unknown };
function dbFinto(iniziali: Sub[] = []) {
  const subs = new Map(iniziali.map((s) => [s.id, { ...s }]));
  const db: InviiDb = {
    portaleSubmission: {
      findUnique: async ({ where }) => subs.get(where.id) ?? null,
      update: async ({ where, data }) => {
        const s = subs.get(where.id)!;
        Object.assign(s, data);
        return s;
      },
    },
  };
  return { db, subs };
}

const preview = {
  kind: "exam_request",
  groups: [
    { key: "identity", fields: [{ key: "taxCode", label: "Codice fiscale", value: "XXXYYY00A00Z000Z", state: "ok" }] },
    { key: "medical", fields: [{ key: "medicalProtocol", label: "Protocollo", value: "CM1", state: "ok" }, { key: "vuoto", label: "Vuoto", value: "", state: "missing" }] },
    { key: "checks", fields: [{ key: "x", label: "Controllo di Reglo", value: "ok", state: "ok" }] },
  ],
};
const invio = { id: "sub1", companyId: "c1", studentId: "s1", kind: "exam_request", dataHash: "h1", requestedById: "u1" };

function banco() {
  const memoria = memoryCodaRepo();
  const { db, subs } = dbFinto([{ id: "sub1", status: "pending", preview, steps: [] }]);
  const repo = specchioInvii(memoria, db);
  let t = INIZIO.getTime();
  const invii: EsitoInvio[] = [];
  const verifiche: EsitoVerifica[] = [];
  const conta = { invia: 0, verifica: 0 };
  const e = createEsecutore({
    repo,
    esegui: async () => ({ ok: true, valore: null }),
    scrittore: {
      hashAttuale: async () => "h1",
      invia: async () => {
        conta.invia++;
        return invii.shift() ?? { esito: "inviata", valore: { marcaOperativa: "26TOA00001", protocollo: "P1", stato: "ATTIVO" } };
      },
      verifica: async () => {
        conta.verifica++;
        return verifiche.shift() ?? { esito: "non-fatta" };
      },
    },
    credenzialiAggiornateAt: async () => null,
    onFatta: (op, valore) => allineaInvio(db, op, valore),
    ritmoMs: 0,
    now: () => new Date(t),
    rnd: () => 0.5,
  });
  return { e, repo, memoria, subs, invii, verifiche, conta, avanti: (min: number) => void (t += min * 60_000), ora: () => new Date(t) };
}

describe("stato dell'invio dall'operazione", () => {
  it.each([
    ["in-coda", null, "pending"],
    ["in-corso", null, "pending"],
    ["fatta", "inviata", "sent"],
    ["da-verificare", "incerta", "unknown"],
    ["da-correggere", "rifiutata", "rejected"],
    ["annullata", null, "stopped"],
    ["ferma", "dati-cambiati", "stopped"],
    ["scaduta", null, "stopped"],
    ["da-sistemare", "credenziali", "stopped"],
  ])("%s (%s) → %s", (stato, ultimoEsito, atteso) => {
    expect(statoInvioDa({ stato: stato as Operazione["stato"], ultimoEsito }).status).toBe(atteso);
  });
});

describe("«Invia» dalla coda", () => {
  it("la richiesta web mette in coda e basta: nessun invio finché non passa il worker", async () => {
    const b = banco();
    const op = await accodaInvio(b.repo, invio, b.ora());
    expect(op).toMatchObject({ natura: "scrittura", tipo: "exam_request", stato: "in-coda", submissionId: "sub1", studentId: "s1", dataHash: "h1", requestedById: "u1" });
    expect(b.conta.invia).toBe(0);
    expect(b.subs.get("sub1")!.status).toBe("pending");
    // Un doppio clic (o due schede) non fa due operazioni.
    expect((await accodaInvio(b.repo, invio, b.ora())).id).toBe(op.id);
    expect(b.memoria.righe.size).toBe(1);
  });

  it("al giro del worker: UN invio, l'invio diventa «inviata» con marca e protocollo", async () => {
    const b = banco();
    await accodaInvio(b.repo, invio, b.ora());
    await b.e.giro();
    expect(b.conta.invia).toBe(1);
    expect(b.subs.get("sub1")).toMatchObject({ status: "sent", marcaOperativa: "26TOA00001", protocollo: "P1", portaleStatus: "ATTIVO", errorCode: null });
    expect(b.subs.get("sub1")!.steps).toEqual([expect.objectContaining({ key: "confirm" })]);
  });

  it("esito incerto → «da verificare»; il giro dopo verifica e NON reinvia se è arrivata", async () => {
    const b = banco();
    b.invii.push({ esito: "incerta", errore: "nessuna risposta" });
    await accodaInvio(b.repo, invio, b.ora());
    await b.e.giro();
    expect(b.subs.get("sub1")!.status).toBe("unknown");
    b.verifiche.push({ esito: "fatta", valore: { marcaOperativa: "26TOA00002", protocollo: "P2" } });
    b.avanti(30);
    await b.e.giro();
    expect(b.conta).toEqual({ invia: 1, verifica: 1 });
    expect(b.subs.get("sub1")).toMatchObject({ status: "sent", marcaOperativa: "26TOA00002" });
    expect(b.subs.get("sub1")!.verifiedAt).toBeInstanceOf(Date);
  });

  it("rifiutata dal Portale → «rifiutata»; annullata prima di partire → fermata", async () => {
    const b = banco();
    b.invii.push({ esito: "rifiutata", errore: "EP2104" });
    await accodaInvio(b.repo, invio, b.ora());
    await b.e.giro();
    expect(b.subs.get("sub1")!.status).toBe("rejected");

    const c = banco();
    const op = await accodaInvio(c.repo, invio, c.ora());
    expect(await c.e.annulla(op.id)).toBe(true);
    expect(c.subs.get("sub1")).toMatchObject({ status: "stopped", errorCode: "annullata" });
    await c.e.giro();
    expect(c.conta.invia).toBe(0);
  });
});

describe("«Cerca sul Portale» dalla coda", () => {
  it("con l'operazione già da verificare: passa in cima e il giro VERIFICA subito, senza nuovo invio", async () => {
    const b = banco();
    b.invii.push({ esito: "incerta", errore: "nessuna risposta" });
    const op = await accodaInvio(b.repo, invio, b.ora());
    await b.e.giro();
    const dv = (await b.repo.trova(op.id))!;
    expect(dv.stato).toBe("da-verificare");
    const pronta = await chiediVerifica(b.repo, invio, dv, b.ora());
    expect(pronta).toMatchObject({ urgente: true, stato: "da-verificare" });
    b.verifiche.push({ esito: "non-fatta" });
    b.invii.push({ esito: "inviata", valore: { protocollo: "P3" } });
    await b.e.giro();
    // Non arrivata: allora (e solo allora) UN invio.
    expect(b.conta).toEqual({ invia: 2, verifica: 1 });
    expect(b.subs.get("sub1")!.status).toBe("sent");
  });

  it("invio incerto di prima della coda (nessuna operazione): ne nasce una che PARTE dalla verifica", async () => {
    const b = banco();
    b.subs.get("sub1")!.status = "unknown";
    const op = await chiediVerifica(b.repo, invio, null, b.ora());
    expect(op).toMatchObject({ stato: "da-verificare", urgente: true, submissionId: "sub1" });
    b.verifiche.push({ esito: "fatta", valore: { protocollo: "P9" } });
    await b.e.giro();
    expect(b.conta).toEqual({ invia: 0, verifica: 1 });
    expect(b.subs.get("sub1")).toMatchObject({ status: "sent", protocollo: "P9" });
  });
});

describe("dati del modulo per il worker", () => {
  it("dall'anteprima confermata: solo campi valorizzati, niente «Controlli di Reglo», codice fiscale per la verifica", async () => {
    const { db } = dbFinto([{ id: "sub1", status: "pending", preview, steps: [] }]);
    const op = { submissionId: "sub1" } as Operazione;
    expect(await datiScritturaDaInvio(db, op)).toEqual({
      tipoPratica: "exam_request",
      campi: [
        { name: "taxCode", label: "Codice fiscale", value: "XXXYYY00A00Z000Z" },
        { name: "medicalProtocol", label: "Protocollo", value: "CM1" },
      ],
      codiceFiscale: "XXXYYY00A00Z000Z",
    });
    expect(await datiScritturaDaInvio(db, { submissionId: "altro" } as Operazione)).toBeNull();
  });

  it("un invio chiuso come «void» non si riapre", async () => {
    const { db, subs } = dbFinto([{ id: "sub1", status: "void", preview, steps: [] }]);
    await allineaInvio(db, { submissionId: "sub1", stato: "in-coda", ultimoEsito: null } as Operazione);
    expect(subs.get("sub1")!.status).toBe("void");
  });
});
