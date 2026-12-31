"use client";

import * as React from "react";
import Link from "next/link";
import { useLocale } from "next-intl";

import { Button } from "@/components/ui/button";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Reveal, SkBar, SkBlock, SkGhost, SkList, useSkSync } from "@/components/ui/skeleton-v2";
import { UnderlineTabs } from "@/components/ui/underline-tabs";
import { DataBody, DataList, DataRow, DataSection } from "@/components/ui/v2/data";
import type { StatoLettura } from "@/lib/portale/coda/stato-lettura";
import type { CandidatiData, GruppoView } from "@/lib/portale/reading/candidati-da-letture";
import type { PagamentiData, PagamentoView } from "@/lib/portale/reading/pagamenti-da-letture";
import type { SeduteData } from "@/lib/portale/reading/sedute-view";
import { cn } from "@/lib/utils";

import { Fade, Refresh, SeduteScheletro, SeduteVista, VuotoPortale } from "./SeduteEsamePage";

/**
 * REG-882 piano 021 — la sezione «Portale» (`/portale[/candidati|/pagamenti]`; i vecchi `?tab=sedute&vista=`
 * rimandano qui): «Sedute d'esame», «Candidati» e «Pagamenti», i dati dell'ultima lettura del Portale.
 *
 * Regole UI web v2 (31/12, «Sviluppo Reglo»): testata come Allievi (titolo 32 della sezione, una riga grigia
 * con lo stato della lettura, UNA CTA lime «Aggiorna dal Portale»), capsule per navigare fra le viste,
 * segmentato per filtrare dentro la vista, dati solo con `DataSection`/`DataList`/`DataRow`.
 * Le tre viste restano montate e i dati partono insieme (GET in parallelo): UN solo skeleton totale per la
 * pagina (testata e capsule comprese) finché non sono arrivati tutti, poi una sola dissolvenza (`Reveal`).
 */

export type Vista = "sedute" | "candidati" | "pagamenti";
type Dati = { sedute: SeduteData; candidati: CandidatiData; pagamenti: PagamentiData };
type ConStato<T> = T & { stato?: StatoLettura };

const VISTE: { key: Vista; label: string; url: string }[] = [
  { key: "sedute", label: "Sedute d'esame", url: "/api/autoscuole/portale/sedute" },
  { key: "candidati", label: "Candidati", url: "/api/autoscuole/portale/candidati" },
  { key: "pagamenti", label: "Pagamenti", url: "/api/autoscuole/portale/pagamenti" },
];
const VUOTI: Dati = {
  sedute: { readAt: null, sedute: [] },
  candidati: { readAt: null, daPrenotare: [], prenotati: [] },
  pagamenti: { readAt: null, pagamenti: [], incompleto: false },
};

/** Se la pagina non riesce a leggere i dati salvati (rete, server): lo dice, niente skeleton infinito. */
const NON_LETTI: StatoLettura = { tipo: "non-riuscita", testo: "Non riesco a mostrare i dati ora: riprova tra poco." };

/** Ogni quanto si guarda se la lettura chiesta è arrivata (solo mentre la pagina è aperta). */
const GUARDA_OGNI_MS = 30_000;
const cache: Partial<Dati> = {};

const carica = <K extends Vista>(k: K): Promise<Dati[K]> =>
  fetch(VISTE.find((v) => v.key === k)!.url, { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
    .then((j: { data: Dati[K] }) => (cache[k] = j.data));

/** Mette in coda le letture della vista; `null` = niente coda (worker assente, credenziali o consenso mancanti). */
async function accoda(vista: Vista): Promise<string | null> {
  const res = await fetch(`/api/autoscuole/portale/aggiorna?vista=${vista}`, { method: "POST", cache: "no-store" });
  if (!res.ok) throw new Error("aggiorna");
  const j = (await res.json()) as { data: { coda: boolean; id?: string } };
  return j.data.coda && j.data.id ? j.data.id : null;
}

/** `true` = la lettura in coda è finita (bene o no). Solo stato: la lettura la fa il worker. */
async function finita(id: string) {
  const res = await fetch(`/api/autoscuole/portale/aggiorna/${id}`, { cache: "no-store" });
  if (!res.ok) return true;
  const j = (await res.json()) as { data: { finito: boolean } };
  return j.data.finito;
}

/** Indirizzo pulito della vista: la base è il percorso fino a `/portale`. */
const indirizzo = (v: Vista) => {
  const base = window.location.pathname.replace(/(\/autoscuole\/portale)(\/.*)?$/, "$1");
  return v === "sedute" ? base : `${base}/${v}`;
};

/* Cornice di Allievi: colonna unica contenuta e centrata (`--list-max`), margini della shell. */
const CORNICE = "page-in-shell page-list pb-24 pt-1";

export function PortalePage({ iniziale = "sedute" }: { iniziale?: Vista }) {
  const toast = useFeedbackToast();
  const [vista, setVista] = React.useState<Vista>(iniziale);
  const [dati, setDati] = React.useState<Partial<Dati>>(() => ({ ...cache }));
  const [chieste, setChieste] = React.useState<Partial<Record<Vista, string>>>({});
  const [refreshing, setRefreshing] = React.useState(false);
  const alive = React.useRef(true);
  // `true` anche al secondo montaggio (StrictMode in sviluppo monta, smonta e rimonta).
  React.useEffect(() => {
    alive.current = true;
    return () => void (alive.current = false);
  }, []);

  React.useEffect(() => {
    for (const v of VISTE) {
      carica(v.key)
        .then((d) => alive.current && setDati((x) => ({ ...x, [v.key]: d })))
        .catch(() => alive.current && setDati((x) => ({ ...x, [v.key]: x[v.key] ?? { ...VUOTI[v.key], stato: NON_LETTI } })));
    }
  }, []);

  const scegli = (v: Vista) => {
    setVista(v);
    // Le viste restano montate: cambia solo l'indirizzo, senza navigazione.
    window.history.replaceState(window.history.state, "", indirizzo(v));
  };

  // Le letture chieste: la pagina guarda lo stato ogni 30 s finché resta aperta (chiuderla non ferma niente).
  React.useEffect(() => {
    const attese = Object.entries(chieste) as [Vista, string][];
    if (!attese.length) return;
    const t = setInterval(async () => {
      for (const [v, id] of attese) {
        try {
          if (!(await finita(id))) continue;
          const d = await carica(v);
          if (!alive.current) return;
          setDati((x) => ({ ...x, [v]: d }));
          setChieste((c) => {
            const n = { ...c };
            delete n[v];
            return n;
          });
        } catch {
          /* si riguarda al giro dopo */
        }
      }
    }, GUARDA_OGNI_MS);
    return () => clearInterval(t);
  }, [chieste]);

  const aggiorna = async () => {
    const v = vista;
    setRefreshing(true);
    try {
      const id = await accoda(v);
      if (id) setChieste((c) => ({ ...c, [v]: id }));
      else {
        const d = await carica(v);
        if (alive.current) setDati((x) => ({ ...x, [v]: d }));
      }
    } catch {
      toast.error({ description: "Il Portale non è raggiungibile ora." });
    } finally {
      if (alive.current) setRefreshing(false);
    }
  };

  // Un solo stato di caricamento per la pagina: pronta quando ci sono i dati di tutte e tre le viste.
  const pronta = VISTE.every((v) => Boolean(dati[v.key]));
  const stato = (dati[vista] as ConStato<object> | undefined)?.stato;
  const chiesta = Boolean(chieste[vista]);

  return (
    <div className={CORNICE} data-testid="portale-pagine">
      <Reveal ready={pronta} skeleton={<Scheletro vista={vista} />}>
        <div className="flex min-h-12 flex-wrap items-center gap-3">
          <h1 className="mr-auto whitespace-nowrap text-[32px] font-semibold leading-[38px] tracking-[-0.6px] text-ink">Portale</h1>
          <Button onClick={aggiorna} loading={refreshing} disabled={chiesta} className="h-12 px-[22px] text-[16px] max-md:order-last max-md:w-full" data-testid="portale-aggiorna">
            <Refresh />
            Aggiorna dal Portale
          </Button>
        </div>
        <div className="mt-1 min-h-5">
          {chiesta ? (
            <p className="text-[14px] leading-5 text-ink-2" data-testid="sedute-aggiornamento-chiesto">
              Aggiornamento chiesto: i dati arrivano qui da soli, puoi chiudere.
            </p>
          ) : stato ? (
            <Fade swapKey={`${vista}|${stato.testo}`}>
              <RigaStato stato={stato} />
            </Fade>
          ) : null}
        </div>

        <UnderlineTabs
          className="mt-5"
          ariaLabel="Dati dal Portale"
          testId="portale-viste"
          items={VISTE.map((v) => ({ key: v.key, label: v.label, testId: `portale-vista-${v.key}` }))}
          value={vista}
          onChange={(k) => scegli(k)}
        />

        {VISTE.map((v) => (
          <div key={v.key} hidden={v.key !== vista} data-testid={`portale-corpo-${v.key}`}>
            {v.key === "sedute" && dati.sedute ? <SeduteVista data={dati.sedute} /> : null}
            {v.key === "candidati" && dati.candidati ? <CandidatiVista data={dati.candidati} /> : null}
            {v.key === "pagamenti" && dati.pagamenti ? <PagamentiVista data={dati.pagamenti} /> : null}
          </div>
        ))}

      </Reveal>
    </div>
  );
}

function RigaStato({ stato }: { stato: StatoLettura }) {
  const locale = useLocale();
  if (stato.tipo === "credenziali") {
    return (
      <p className="text-[14px] leading-5 text-ink" data-testid="portale-stato">
        Il Portale non accetta le credenziali salvate: controllale in{" "}
        <Link href={`/${locale}/user/autoscuole?tab=settings&pane=portale`} className="underline underline-offset-[3px]">
          Impostazioni › Portale
        </Link>
        .
      </p>
    );
  }
  // Nero solo ciò che chiede attenzione (lettura non riuscita); il resto è grigio.
  return (
    <p className={cn("text-[14px] leading-5", stato.tipo === "non-riuscita" ? "text-ink" : "text-ink-2")} data-testid="portale-stato">
      {stato.testo}
    </p>
  );
}

/** Capsula fantasma larga quanto la vera (stessa misura di `UnderlineTabs`). */
const SkPill = ({ label }: { label: string }) => (
  <span aria-hidden className="inline-flex h-10 flex-none items-center rounded-[20px] bg-fill px-4 text-[14px] text-transparent">
    {label}
  </span>
);

/** LO skeleton della pagina: testata, capsule e corpo della vista aperta, con le stesse misure della vera. */
function Scheletro({ vista }: { vista: Vista }) {
  const sync = useSkSync();
  return (
    <div aria-busy="true" aria-label="Caricamento dei dati del Portale" style={sync}>
      <div className="flex min-h-12 items-center gap-3">
        <span className="mr-auto flex h-[38px] items-center">
          <SkBar text="Portale" h={30} style={{ fontSize: 32, letterSpacing: "-0.6px" }} />
        </span>
        <SkBlock className="h-12 w-[226px] rounded-[var(--radius)] max-md:hidden" />
      </div>
      <div className="mt-1 min-h-5 text-[14px] leading-5">
        <SkGhost>Lette dal Portale oggi alle 9:12</SkGhost>
      </div>
      <div className="mt-5 flex gap-2">
        {VISTE.map((v) => (
          <SkPill key={v.key} label={v.label} />
        ))}
      </div>
      {vista === "sedute" ? (
        <SeduteScheletro />
      ) : (
        <>
          <SkBlock className="mt-6 h-10 w-full rounded-full md:w-[300px]" />
          <DataBody>
            <section className="v2-section">
              <div className="flex min-h-6 items-center text-[18px] leading-6">
                <SkGhost>Teoria 12</SkGhost>
              </div>
              <SkList n={4} face="none" value={vista === "candidati"} shape={`portale-${vista}`} />
            </section>
          </DataBody>
        </>
      )}
    </div>
  );
}

const n = (x: number, uno: string, piu: string) => `${x} ${x === 1 ? uno : piu}`;

function raggruppa<T>(l: T[], k: (x: T) => string): [string, T[]][] {
  const m = new Map<string, T[]>();
  for (const x of l) {
    const c = k(x);
    if (!m.has(c)) m.set(c, []);
    m.get(c)!.push(x);
  }
  return [...m.entries()];
}

/* ------------------------------------------------------------------ Candidati */

type SceltaCandidati = "daPrenotare" | "prenotati";

function CandidatiVista({ data }: { data: CandidatiData }) {
  const [scelta, setScelta] = React.useState<SceltaCandidati>("daPrenotare");
  const somma = (l: GruppoView[]) => l.reduce((x, g) => x + g.candidati, 0);
  const tot = { daPrenotare: somma(data.daPrenotare), prenotati: somma(data.prenotati) };
  const perEsame = raggruppa(data[scelta], (g) => g.esame);
  return (
    <div>
      <SegmentedControl
        className="mt-6 w-full md:w-auto"
        value={scelta}
        onChange={setScelta}
        options={[
          { value: "daPrenotare", label: "Da prenotare", count: tot.daPrenotare },
          { value: "prenotati", label: "Prenotati nei 7 giorni", count: tot.prenotati },
        ]}
      />
      {!data.readAt ? (
        <VuotoPortale titolo="Ancora nessun candidato" testo="I candidati arrivano con la prossima lettura del Portale." />
      ) : (
        <Fade swapKey={scelta}>
          {perEsame.length ? (
            <DataBody>
              {perEsame.map(([esame, gruppi]) => (
                <DataSection key={esame} title={esame} n={somma(gruppi)}>
                  <DataList shape="portale-candidati">
                    {gruppi.map((g) => (
                      <DataRow key={g.id} title={g.patente} sub={g.dove} value={n(g.candidati, "candidato", "candidati")} strong />
                    ))}
                  </DataList>
                </DataSection>
              ))}
            </DataBody>
          ) : (
            <VuotoPortale titolo={scelta === "daPrenotare" ? "Nessun candidato da prenotare" : "Nessun candidato prenotato"} testo="Secondo l'ultima lettura del Portale." />
          )}
        </Fade>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ Pagamenti */

const WD = ["domenica", "lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato"];
const MO = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
const isoOggi = (delta = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + delta);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
function nomeGiorno(iso: string | null): string {
  if (!iso) return "Senza data";
  if (iso === isoOggi()) return "Oggi";
  if (iso === isoOggi(-1)) return "Ieri";
  const [y, m, d] = iso.split("-").map(Number);
  const w = WD[new Date(y, m - 1, d).getDay()];
  return `${w[0].toUpperCase()}${w.slice(1)} ${d} ${MO[m - 1]}`;
}

type SceltaPagamenti = PagamentoView["gruppo"];
const VUOTO_PAGAMENTI: Record<SceltaPagamenti, string> = {
  "da-usare": "Nessun pagamento da usare",
  usati: "Nessun pagamento già usato",
  altri: "Nessun pagamento in un altro stato",
};

function PagamentiVista({ data }: { data: PagamentiData }) {
  const [scelta, setScelta] = React.useState<SceltaPagamenti>("da-usare");
  const conta = (g: SceltaPagamenti) => data.pagamenti.filter((p) => p.gruppo === g).length;
  const altri = conta("altri");
  const lista = data.pagamenti.filter((p) => p.gruppo === scelta);
  return (
    <div>
      <SegmentedControl
        className="mt-6 w-full md:w-auto"
        value={scelta}
        onChange={setScelta}
        options={[
          { value: "da-usare" as const, label: "Da usare", count: conta("da-usare") },
          { value: "usati" as const, label: "Già usati", count: conta("usati") },
          ...(altri ? [{ value: "altri" as const, label: "Altri", count: altri }] : []),
        ]}
      />
      {!data.readAt ? (
        <VuotoPortale titolo="Ancora nessun pagamento" testo="I pagamenti arrivano con la prossima lettura del Portale." />
      ) : (
        <Fade swapKey={scelta}>
          {lista.length ? (
            <DataBody>
              {raggruppa(lista, (p) => p.giorno ?? "").map(([giorno, righe]) => (
                <DataSection key={giorno} title={nomeGiorno(giorno || null)}>
                  <DataList shape="portale-pagamenti">
                    {righe.map((p) => (
                      <DataRow key={p.id} title={p.titolo} sub={p.dettaglio} />
                    ))}
                  </DataList>
                </DataSection>
              ))}
              {data.incompleto ? <p className="text-[14px] leading-5 text-ink-2">Il Portale aveva altre pagine: qui ci sono le prime.</p> : null}
            </DataBody>
          ) : (
            <VuotoPortale titolo={VUOTO_PAGAMENTI[scelta]} testo="Secondo l'ultima lettura del Portale." />
          )}
        </Fade>
      )}
    </div>
  );
}
