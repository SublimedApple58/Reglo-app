/**
 * REG-882 — scritture sicure nella coda (piano 018, fase 3): mai un invio rifatto senza verifica, esito
 * incerto → verifica e mai rinvio, dati cambiati → stop, pagamenti sospesi. Registro in memoria e
 * scrittore simulato: niente DB, niente browser, niente Portale.
 */
import { createEsecutore, ScritturaInVolo, type EsitoInvio, type EsitoVerifica, type MotivoAvviso } from "@/lib/portale/coda/esecutore";
import { TETTO_TENTATIVI } from "@/lib/portale/coda/famiglie";
import { memoryCodaRepo } from "@/lib/portale/coda/repo";

const MIN = 60_000;
const INIZIO = new Date("2026-12-29T10:00:00+01:00");

function banco(o: { senzaScrittore?: boolean } = {}) {
  const repo = memoryCodaRepo();
  let t = INIZIO.getTime();
  const invii: EsitoInvio[] = [];
  const verifiche: EsitoVerifica[] = [];
  const conta = { invia: 0, verifica: 0, letture: 0 };
  const avvisi: MotivoAvviso[] = [];
  let hash: string | null = "h1";
  let credenziali: Date | null = null;
  let inviaLancia = false;
  const e = createEsecutore({
    repo,
    esegui: async () => {
      conta.letture++;
      return { ok: true, valore: null };
    },
    scrittore: o.senzaScrittore
      ? undefined
      : {
          hashAttuale: async () => hash,
          invia: async () => {
            conta.invia++;
            if (inviaLancia) throw new Error("pagina sparita dopo Conferma");
            return invii.shift() ?? { esito: "inviata", valore: { protocollo: "P1" } };
          },
          verifica: async () => {
            conta.verifica++;
            return verifiche.shift() ?? { esito: "non-fatta" };
          },
        },
    credenzialiAggiornateAt: async () => credenziali,
    avvisa: (_op, m) => void avvisi.push(m),
    ritmoMs: 0,
    now: () => new Date(t),
    rnd: () => 0.5,
  });
  const stato = async (id: string) => (await repo.trova(id))!;
  return {
    e,
    repo,
    invii,
    verifiche,
    conta,
    avvisi,
    stato,
    setHash: (h: string | null) => void (hash = h),
    lancia: () => void (inviaLancia = true),
    credenzialiSalvate: () => void (credenziali = new Date(t)),
    avanti: (ms: number) => void (t += ms),
    /** Salta all'ora del prossimo tentativo e fa un giro. */
    prossimo: async (id: string) => {
      const p = (await stato(id)).prossimoTentativo;
      if (p) t = Math.max(t, p.getTime());
      return e.giro();
    },
  };
}

const scrittura = (o: { tipo?: string; hash?: string; studentId?: string } = {}) => ({
  companyId: "c1",
  natura: "scrittura" as const,
  tipo: o.tipo ?? "exam_request",
  studentId: o.studentId ?? "s1",
  dataHash: o.hash ?? "h1",
  submissionId: "sub-1",
});

describe("accoda una scrittura", () => {
  it("servono allievo e dataHash; la stessa si fonde; la stessa pratica con altri dati in volo è bloccata", async () => {
    const b = banco();
    await expect(b.e.accoda({ companyId: "c1", natura: "scrittura", tipo: "exam_request" })).rejects.toThrow(/allievo e dataHash/);
    const a = await b.e.accoda(scrittura());
    expect((await b.e.accoda(scrittura())).op.id).toBe(a.op.id);
    await expect(b.e.accoda(scrittura({ hash: "h2" }))).rejects.toBeInstanceOf(ScritturaInVolo);
    // Altro allievo o altro tipo: libera.
    expect((await b.e.accoda(scrittura({ studentId: "s2" }))).fusa).toBe(false);
    expect((await b.e.accoda(scrittura({ tipo: "driving_lessons" }))).fusa).toBe(false);
  });

  it("senza scrittore collegato le scritture non entrano; quelle già in tabella restano intatte e le letture vanno", async () => {
    const b = banco({ senzaScrittore: true });
    await expect(b.e.accoda(scrittura())).rejects.toThrow(/nessuno scrittore/);
    const w = await b.repo.inserisci({ companyId: "c1", natura: "scrittura", tipo: "exam_request", chiave: "scrittura:exam_request:s1:h1", studentId: "s1", dataHash: "h1" }, INIZIO);
    await b.e.accoda({ companyId: "c1", natura: "lettura", tipo: "sedute" });
    await b.e.giro();
    expect(b.conta.letture).toBe(1);
    expect((await b.stato(w.id)).stato).toBe("in-coda");
    expect((await b.stato(w.id)).tentativi).toBe(0);
  });
});

describe("primo tentativo", () => {
  it("riuscito: UN invio, nessuna verifica prima, fatta", async () => {
    const b = banco();
    const { op } = await b.e.accoda(scrittura());
    await b.e.giro();
    expect((await b.stato(op.id)).stato).toBe("fatta");
    expect(b.conta).toMatchObject({ invia: 1, verifica: 0 });
  });

  it("rifiutata dal Portale (EP…) → da correggere, avviso al titolare, mai un nuovo invio", async () => {
    const b = banco();
    const { op } = await b.e.accoda(scrittura());
    b.invii.push({ esito: "rifiutata", errore: "EP2104 - Certificato medico non trovato" });
    await b.e.giro();
    expect((await b.stato(op.id)).stato).toBe("da-correggere");
    expect(b.avvisi).toEqual(["da-correggere"]);
    b.avanti(120 * MIN);
    await b.e.giro();
    expect(b.conta.invia).toBe(1);
  });
});

describe("esito incerto dopo «Conferma»", () => {
  it("→ da verificare; il tentativo dopo è SOLO una verifica: trovata = fatta, nessun nuovo invio", async () => {
    const b = banco();
    const { op } = await b.e.accoda(scrittura());
    b.invii.push({ esito: "incerta", errore: "nessuna risposta" });
    await b.e.giro();
    const s = await b.stato(op.id);
    expect([s.stato, s.ultimoEsito]).toEqual(["da-verificare", "incerta"]);
    expect(s.prossimoTentativo).toEqual(new Date(INIZIO.getTime() + 5 * MIN));
    b.verifiche.push({ esito: "fatta", valore: { protocollo: "P1" } });
    await b.prossimo(op.id);
    expect((await b.stato(op.id)).stato).toBe("fatta");
    expect(b.conta).toMatchObject({ invia: 1, verifica: 1 });
  });

  it("verifica «non arrivata» → si invia UNA volta (dati ancora uguali)", async () => {
    const b = banco();
    const { op } = await b.e.accoda(scrittura());
    b.invii.push({ esito: "incerta", errore: "nessuna risposta" });
    await b.e.giro();
    b.verifiche.push({ esito: "non-fatta" });
    await b.prossimo(op.id);
    expect((await b.stato(op.id)).stato).toBe("fatta");
    expect(b.conta).toMatchObject({ invia: 2, verifica: 1 });
  });

  it("verifica che non riesce (Portale giù): si riprova la VERIFICA, mai l'invio, anche oltre la scala; non si chiude mai da sola", async () => {
    const b = banco();
    const { op } = await b.e.accoda(scrittura());
    b.invii.push({ esito: "incerta", errore: "nessuna risposta" });
    await b.e.giro();
    for (let i = 0; i < TETTO_TENTATIVI + 3; i++) {
      b.verifiche.push({ esito: "non-verificabile", codice: "portale-non-disponibile", errore: "giù" });
      await b.prossimo(op.id);
      expect((await b.stato(op.id)).stato).toBe("da-verificare");
    }
    expect(b.conta.invia).toBe(1);
    expect(b.conta.verifica).toBe(TETTO_TENTATIVI + 3);
    // Oltre la scala, una verifica ogni ~60 min.
    const s = await b.stato(op.id);
    expect((s.prossimoTentativo!.getTime() - s.ultimoTentativoAt!.getTime()) / MIN).toBe(60);
  });

  it("un'eccezione durante l'invio è un esito incerto (forse «Conferma» è partita): verifica, mai rinvio", async () => {
    const b = banco();
    b.lancia();
    const { op } = await b.e.accoda(scrittura());
    await b.e.giro();
    expect((await b.stato(op.id)).stato).toBe("da-verificare");
    b.verifiche.push({ esito: "fatta", valore: null });
    await b.prossimo(op.id);
    expect(b.conta).toMatchObject({ invia: 1, verifica: 1 });
  });

  it("una scrittura da verificare non si annulla; superata la scadenza si chiude «scaduta» con avviso, segnata «forse arrivata»", async () => {
    const b = banco();
    const { op } = await b.e.accoda({ ...scrittura(), scadenza: new Date(INIZIO.getTime() + 2 * MIN) });
    b.invii.push({ esito: "incerta", errore: "x" });
    await b.e.giro();
    expect(await b.e.annulla(op.id)).toBe(false);
    await b.prossimo(op.id);
    const s = await b.stato(op.id);
    expect([s.stato, s.ultimoEsito]).toEqual(["scaduta", "scaduta-forse-arrivata"]);
    expect(b.avvisi).toEqual(["scaduta"]);
    expect(b.conta).toMatchObject({ invia: 1, verifica: 0 });
  });

  it("incerta non chiarita da un giorno (qualunque scrittura) → resta da verificare, UN avviso «sospesa»; verifiche solo in orario", async () => {
    const b = banco();
    const { op } = await b.e.accoda(scrittura());
    b.invii.push({ esito: "incerta", errore: "x" });
    await b.e.giro();
    const orari: number[] = [];
    for (let i = 0; i < 40; i++) {
      b.verifiche.push({ esito: "non-verificabile", codice: "sistema", errore: "giù" });
      await b.prossimo(op.id);
      const p = (await b.stato(op.id)).prossimoTentativo!;
      const h = Number(new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(p).replace(":", ""));
      orari.push(h);
    }
    expect(orari.every((h) => h >= 900 && h <= 1930)).toBe(true);
    expect((await b.stato(op.id)).stato).toBe("da-verificare");
    expect(b.avvisi).toEqual(["sospesa"]);
    expect(b.conta.invia).toBe(1);
  });

  it("verifica che il bot non sa fare (D) → ferma e avviso «da verificare a mano», mai un invio", async () => {
    const b = banco();
    const { op } = await b.e.accoda(scrittura());
    b.invii.push({ esito: "incerta", errore: "x" });
    await b.e.giro();
    b.verifiche.push({ esito: "non-verificabile", codice: "escalation", errore: "pagina mai vista" });
    await b.prossimo(op.id);
    expect((await b.stato(op.id)).stato).toBe("ferma");
    expect(b.avvisi).toEqual(["verifica-a-mano"]);
    expect(b.conta.invia).toBe(1);
  });

  it("credenziali da sistemare durante la verifica → da sistemare; risalvate, il primo passo è ancora la verifica", async () => {
    const b = banco();
    const { op } = await b.e.accoda(scrittura());
    b.invii.push({ esito: "incerta", errore: "x" });
    await b.e.giro();
    b.verifiche.push({ esito: "non-verificabile", codice: "password-scaduta", errore: "x" });
    await b.prossimo(op.id);
    expect((await b.stato(op.id)).stato).toBe("da-sistemare");
    b.avanti(MIN);
    b.credenzialiSalvate();
    b.avanti(MIN);
    b.verifiche.push({ esito: "fatta", valore: null });
    await b.e.giro();
    expect((await b.stato(op.id)).stato).toBe("fatta");
    expect(b.conta).toMatchObject({ invia: 1, verifica: 2 });
  });
});

describe("fermi PRIMA di «Conferma» (non partita)", () => {
  it("guasto del Portale → riprogrammata; al tentativo dopo PRIMA la verifica, poi l'invio", async () => {
    const b = banco();
    const { op } = await b.e.accoda(scrittura());
    b.invii.push({ esito: "non-partita", codice: "portale-non-disponibile", errore: "giù" });
    await b.e.giro();
    expect([(await b.stato(op.id)).stato, (await b.stato(op.id)).ultimaFamiglia]).toEqual(["in-coda", "A"]);
    await b.prossimo(op.id);
    expect((await b.stato(op.id)).stato).toBe("fatta");
    expect(b.conta).toMatchObject({ invia: 2, verifica: 1 });
  });

  it("se la verifica prima del nuovo invio non riesce, niente invio: si riprova più tardi", async () => {
    const b = banco();
    const { op } = await b.e.accoda(scrittura());
    b.invii.push({ esito: "non-partita", codice: "sistema", errore: "x" });
    await b.e.giro();
    b.verifiche.push({ esito: "non-verificabile", codice: "sistema", errore: "x" });
    await b.prossimo(op.id);
    expect((await b.stato(op.id)).stato).toBe("in-coda");
    expect(b.conta).toMatchObject({ invia: 1, verifica: 1 });
  });

  it("credenziali rifiutate → da sistemare; risalvate, riparte con la verifica prima dell'invio", async () => {
    const b = banco();
    const { op } = await b.e.accoda(scrittura());
    b.invii.push({ esito: "non-partita", codice: "credenziali", errore: "x" });
    await b.e.giro();
    expect((await b.stato(op.id)).stato).toBe("da-sistemare");
    b.avanti(MIN);
    b.credenzialiSalvate();
    b.avanti(MIN);
    await b.e.giro();
    expect((await b.stato(op.id)).stato).toBe("fatta");
    expect(b.conta).toMatchObject({ invia: 2, verifica: 1 });
  });

  it("dati cambiati in Reglo dopo la conferma → ferma, avviso, nessun invio", async () => {
    const b = banco();
    const { op } = await b.e.accoda(scrittura());
    b.invii.push({ esito: "non-partita", codice: "sistema", errore: "x" });
    await b.e.giro();
    b.setHash("h2");
    await b.prossimo(op.id);
    const s = await b.stato(op.id);
    expect([s.stato, s.ultimoEsito]).toEqual(["ferma", "dati-cambiati"]);
    expect(b.avvisi).toEqual(["dati-cambiati"]);
    expect(b.conta.invia).toBe(1);
  });

  it("dati cambiati già al primo tentativo → nessun invio", async () => {
    const b = banco();
    b.setHash(null);
    const { op } = await b.e.accoda(scrittura());
    await b.e.giro();
    expect((await b.stato(op.id)).ultimoEsito).toBe("dati-assenti");
    expect(b.conta.invia).toBe(0);
  });
});

describe("pagamenti", () => {
  it("verifica obbligatoria prima di ogni nuovo tentativo: senza verifica riuscita, mai un nuovo pagamento", async () => {
    const b = banco();
    const { op } = await b.e.accoda(scrittura({ tipo: "pagamento" }));
    b.invii.push({ esito: "non-partita", codice: "app-scaduta", errore: "x" });
    await b.e.giro();
    for (let i = 0; i < 3; i++) {
      b.verifiche.push({ esito: "non-verificabile", codice: "sistema", errore: "x" });
      await b.prossimo(op.id);
    }
    expect(b.conta).toMatchObject({ invia: 1, verifica: 3 });
    b.verifiche.push({ esito: "non-fatta" });
    await b.prossimo(op.id);
    expect((await b.stato(op.id)).stato).toBe("fatta");
    expect(b.conta).toMatchObject({ invia: 2, verifica: 4 });
  });

  it("esito incerto non verificabile per un giorno → resta sospeso (da verificare) e UN avviso al titolare; mai rinviato", async () => {
    const b = banco();
    const { op } = await b.e.accoda(scrittura({ tipo: "pagamento" }));
    b.invii.push({ esito: "incerta", errore: "x" });
    await b.e.giro();
    // Due giorni di verifiche che non riescono (il Portale lavora 09:00–19:30).
    for (let i = 0; i < 40; i++) {
      b.verifiche.push({ esito: "non-verificabile", codice: "portale-non-disponibile", errore: "giù" });
      await b.prossimo(op.id);
    }
    const s = await b.stato(op.id);
    expect(s.stato).toBe("da-verificare");
    expect(b.avvisi).toEqual(["sospesa"]); // nessun «troppo a lungo» al posto suo
    expect(b.conta.invia).toBe(1);
  });
});

describe("tentativo bloccato oltre il tempo massimo", () => {
  const bloccato = (cosa: "invia" | "verifica" | "esegui") => {
    const repo = memoryCodaRepo();
    const mai = () => new Promise<never>(() => undefined);
    let t = INIZIO.getTime();
    const conta = { invia: 0, verifica: 0 };
    const e = createEsecutore({
      repo,
      esegui: async () => (cosa === "esegui" ? mai() : { ok: true, valore: null }),
      scrittore: {
        hashAttuale: async () => "h1",
        invia: async () => (conta.invia++, cosa === "invia" ? mai() : { esito: "incerta", errore: "x" }),
        verifica: async () => (conta.verifica++, cosa === "verifica" ? mai() : { esito: "fatta", valore: null }),
      },
      credenzialiAggiornateAt: async () => null,
      durataMaxMs: 30,
      ritmoMs: 0,
      now: () => new Date(t),
      rnd: () => 0.5,
    });
    return { e, repo, conta, avanti: (ms: number) => void (t += ms) };
  };

  it("lettura bloccata → guasto (sistema, famiglia A) con la sua attesa", async () => {
    const b = bloccato("esegui");
    const { op } = await b.e.accoda({ companyId: "c1", natura: "lettura", tipo: "sedute" });
    await b.e.giro();
    const s = (await b.repo.trova(op.id))!;
    expect([s.stato, s.ultimoEsito, s.ultimaFamiglia]).toEqual(["in-coda", "sistema", "A"]);
    expect(s.prossimoTentativo).toEqual(new Date(INIZIO.getTime() + 5 * MIN));
  });

  it("invio bloccato → da verificare (forse è partito), mai un rinvio", async () => {
    const b = bloccato("invia");
    const { op } = await b.e.accoda(scrittura());
    await b.e.giro();
    expect([(await b.repo.trova(op.id))!.stato, (await b.repo.trova(op.id))!.ultimoEsito]).toEqual(["da-verificare", "incerta"]);
  });

  it("verifica bloccata → resta da verificare, si riprova la verifica, nessun invio", async () => {
    const b = bloccato("verifica");
    const { op } = await b.e.accoda(scrittura());
    await b.e.giro(); // invio incerto
    b.avanti(5 * MIN);
    await b.e.giro(); // verifica bloccata
    const s = (await b.repo.trova(op.id))!;
    expect([s.stato, s.ultimoEsito]).toEqual(["da-verificare", "sistema"]);
    expect(b.conta).toEqual({ invia: 1, verifica: 1 });
  });
});

describe("processo interrotto", () => {
  it("una scrittura rimasta «in corso» torna «da verificare»: il primo passo è la verifica", async () => {
    const b = banco();
    const { op } = await b.e.accoda(scrittura());
    await b.repo.prendi(op.id, INIZIO);
    expect(await b.e.recuperaInterrotte()).toBe(1);
    expect((await b.stato(op.id)).stato).toBe("da-verificare");
    b.verifiche.push({ esito: "fatta", valore: null });
    await b.e.giro();
    expect((await b.stato(op.id)).stato).toBe("fatta");
    expect(b.conta).toMatchObject({ invia: 0, verifica: 1 });
  });
});
