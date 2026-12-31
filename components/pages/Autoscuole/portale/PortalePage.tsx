"use client";

import * as React from "react";
import Link from "next/link";
import { useLocale } from "next-intl";

import { Button } from "@/components/ui/button";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Reveal, SkBar } from "@/components/ui/skeleton-v2";
import { UnderlineTabs } from "@/components/ui/underline-tabs";
import type { StatoLettura } from "@/lib/portale/coda/stato-lettura";
import type { CandidatiData, GruppoView } from "@/lib/portale/reading/candidati-da-letture";
import type { PagamentiData, PagamentoView } from "@/lib/portale/reading/pagamenti-da-letture";
import type { SeduteData } from "@/lib/portale/reading/sedute-view";
import { cn } from "@/lib/utils";

import { Fade, Refresh, SeduteScheletro, SeduteVista, VuotoPortale } from "./SeduteEsamePage";

/**
 * REG-882 piano 021 — le pagine di dati del Portale nella sezione «Motorizzazione» (`/motorizzazione[/candidati|/pagamenti]`;
 * i vecchi `?tab=sedute&vista=` rimandano qui):
 * «Sedute d'esame» (tavola B), «Candidati» (gruppi DA PRENOTARE / PRENOTATI) e «Pagamenti» (I miei pagamenti).
 * Anteprima approvata da Hiro il 31/12: `/tmp/hiro-anteprime/reg882/dati/pagine-portale.html`.
 *
 * - Testata comune: titolo della vista, riga calma con lo stato dell'ultima lettura, una sola CTA
 *   «Aggiorna dal Portale» (accoda le letture di quella vista e non fa aspettare).
 * - Capsule di sottosezione sempre montate; le tre viste restano montate e i dati partono insieme
 *   (GET in parallelo), così passare da una all'altra non mostra caricamenti.
 * - Skeleton totale per vista finché i suoi dati non arrivano, poi una sola dissolvenza.
 */

export type Vista = "sedute" | "candidati" | "pagamenti";
type Dati = { sedute: SeduteData; candidati: CandidatiData; pagamenti: PagamentiData };
type ConStato<T> = T & { stato?: StatoLettura };

const VISTE: { key: Vista; label: string; titolo: string; url: string }[] = [
  { key: "sedute", label: "Sedute d'esame", titolo: "Sedute d'esame", url: "/api/autoscuole/portale/sedute" },
  { key: "candidati", label: "Candidati", titolo: "Candidati", url: "/api/autoscuole/portale/candidati" },
  { key: "pagamenti", label: "Pagamenti", titolo: "Pagamenti", url: "/api/autoscuole/portale/pagamenti" },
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

/** Indirizzo pulito della vista: la base è il percorso fino a `/motorizzazione`. */
const indirizzo = (v: Vista) => {
  const base = window.location.pathname.replace(/(\/motorizzazione)(\/.*)?$/, "$1");
  return v === "sedute" ? base : `${base}/${v}`;
};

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

  const corrente = VISTE.find((v) => v.key === vista)!;
  const stato = (dati[vista] as ConStato<object> | undefined)?.stato;
  const chiesta = Boolean(chieste[vista]);

  return (
    <div className="mx-auto w-full max-w-[1120px] px-4 pb-8 md:px-10" data-testid="portale-pagine">
      <div className="flex flex-col gap-3 pt-6 md:flex-row md:items-end md:justify-between md:gap-4 md:pt-3">
        <div className="min-w-0">
          <Fade swapKey={vista}>
            <h1 className="text-[28px] font-semibold tracking-[-0.01em] text-[#222] md:text-[32px]">{corrente.titolo}</h1>
          </Fade>
          <div className="mt-1.5 min-h-5">
            {chiesta ? (
              <p className="text-[14px] leading-5 text-[#6a6a6a]" data-testid="sedute-aggiornamento-chiesto">
                Aggiornamento chiesto: i dati arrivano qui da soli, puoi chiudere.
              </p>
            ) : stato ? (
              <Fade swapKey={`${vista}|${stato.testo}`}>
                <RigaStato stato={stato} />
              </Fade>
            ) : (
              <SkBar w={300} h={14} className="mt-[3px]" />
            )}
          </div>
        </div>
        <Button variant="brand" onClick={aggiorna} loading={refreshing} disabled={chiesta} className="min-w-0 w-full md:w-auto" data-testid="portale-aggiorna">
          <Refresh />
          Aggiorna dal Portale
        </Button>
      </div>

      <UnderlineTabs
        className="mt-6"
        ariaLabel="Dati dal Portale"
        testId="portale-viste"
        items={VISTE.map((v) => ({ key: v.key, label: v.label, testId: `portale-vista-${v.key}` }))}
        value={vista}
        onChange={(k) => scegli(k)}
      />

      {VISTE.map((v) => (
        <div key={v.key} hidden={v.key !== vista} data-testid={`portale-corpo-${v.key}`}>
          <Reveal ready={Boolean(dati[v.key])} skeleton={<Scheletro vista={v.key} />}>
            {v.key === "sedute" && dati.sedute ? <SeduteVista data={dati.sedute} /> : null}
            {v.key === "candidati" && dati.candidati ? <CandidatiVista data={dati.candidati} stato={(dati.candidati as ConStato<CandidatiData>).stato} /> : null}
            {v.key === "pagamenti" && dati.pagamenti ? <PagamentiVista data={dati.pagamenti} stato={(dati.pagamenti as ConStato<PagamentiData>).stato} /> : null}
          </Reveal>
        </div>
      ))}
    </div>
  );
}

function RigaStato({ stato }: { stato: StatoLettura }) {
  const locale = useLocale();
  if (stato.tipo === "credenziali") {
    return (
      <p className="text-[14px] leading-5 text-[#222]" data-testid="portale-stato">
        Il Portale non accetta le credenziali salvate: controllale in{" "}
        <Link href={`/${locale}/user/autoscuole?tab=settings&pane=portale`} className="underline underline-offset-[3px]">
          Impostazioni › Portale
        </Link>
        .
      </p>
    );
  }
  return (
    <p className={cn("text-[14px] leading-5", stato.tipo === "non-riuscita" ? "text-[#222]" : "text-[#6a6a6a]")} data-testid="portale-stato">
      {stato.testo}
    </p>
  );
}

function Scheletro({ vista }: { vista: Vista }) {
  if (vista === "sedute") return <SeduteScheletro />;
  return (
    <div>
      <div className="mt-4 h-10 w-[290px] rounded-full bg-[#f2f2f2]" />
      <div className="mt-7 max-w-[720px]">
        <SkBar w={260} h={22} />
        <SkBar w={380} h={13} className="mt-2.5" />
        <SkBar w={70} h={13} className="mt-9" />
        <div className="mt-2 border-b border-[#ebebeb]" />
        {[150, 120, 170, 140].map((w) => (
          <div key={w} className="flex items-center justify-between border-b border-[#ebebeb] py-[18px]">
            <div>
              <SkBar w={w} h={16} />
              <SkBar w={w + 90} h={13} className="mt-2" />
            </div>
            {vista === "candidati" ? <SkBar w={90} h={16} /> : null}
          </div>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ righe comuni */

function Testa({ totale, sotto }: { totale: string; sotto: string }) {
  return (
    <>
      <p className="text-[22px] font-semibold leading-7 text-[#222]">{totale}</p>
      <p className="mt-1 text-[14px] leading-5 text-[#6a6a6a]">{sotto}</p>
    </>
  );
}

const Gruppo = ({ children }: { children: React.ReactNode }) => (
  <p className="mt-6 border-b border-[#ebebeb] pb-1.5 text-[14px] font-semibold text-[#6a6a6a]">{children}</p>
);

function Riga({ titolo, sotto, destra }: { titolo: string; sotto: string; destra?: string }) {
  return (
    <div className={cn("grid items-center gap-5 border-b border-[#ebebeb] py-4 md:py-[18px]", destra ? "grid-cols-[1fr_auto]" : "grid-cols-1")}>
      <div className="min-w-0">
        <div className="text-[16px] leading-5 text-[#222]">{titolo}</div>
        <div className="mt-[3px] truncate text-[14px] leading-[18px] text-[#6a6a6a]">{sotto}</div>
      </div>
      {destra ? <div className="text-right text-[16px] font-semibold leading-5 text-[#222]">{destra}</div> : null}
    </div>
  );
}

/** «Dati letti oggi alle 9:18.» quando l'ultima lettura non è riuscita e si mostrano i dati di prima. */
const lettiPrima = (stato?: StatoLettura) => (stato && stato.tipo !== "letta" && stato.letti ? `Dati letti ${stato.letti}. ` : "");

/* ------------------------------------------------------------------ Candidati */

type SceltaCandidati = "daPrenotare" | "prenotati";
const n = (x: number, uno: string, piu: string) => `${x} ${x === 1 ? uno : piu}`;

function CandidatiVista({ data, stato }: { data: CandidatiData; stato?: StatoLettura }) {
  const [scelta, setScelta] = React.useState<SceltaCandidati>("daPrenotare");
  const somma = (l: GruppoView[]) => l.reduce((x, g) => x + g.candidati, 0);
  const tot = { daPrenotare: somma(data.daPrenotare), prenotati: somma(data.prenotati) };
  const lista = data[scelta];
  const perEsame = raggruppa(lista, (g) => g.esame);
  return (
    <div>
      <SegmentedControl
        className="mt-4 w-full md:w-auto"
        value={scelta}
        onChange={setScelta}
        options={[
          { value: "daPrenotare", label: "Da prenotare", count: tot.daPrenotare },
          { value: "prenotati", label: "Prenotati", count: tot.prenotati },
        ]}
      />
      {!data.readAt ? (
        <VuotoPortale titolo="Ancora nessun candidato" testo="I candidati arrivano con la prossima lettura del Portale." />
      ) : (
        <Fade swapKey={scelta} className="mt-6 max-w-[720px] md:mt-7">
          <Testa
            totale={
              scelta === "daPrenotare"
                ? tot.daPrenotare
                  ? `${n(tot.daPrenotare, "candidato", "candidati")} da prenotare`
                  : "Nessun candidato da prenotare"
                : tot.prenotati
                  ? `${n(tot.prenotati, "candidato prenotato", "candidati prenotati")}`
                  : "Nessun candidato prenotato"
            }
            sotto={
              lettiPrima(stato) +
              (scelta === "daPrenotare" ? "Come li conta il Portale, per esame e patente." : "In seduta nei prossimi 7 giorni, per esame e patente.")
            }
          />
          {perEsame.map(([esame, gruppi]) => (
            <React.Fragment key={esame}>
              <Gruppo>{esame}</Gruppo>
              {gruppi.map((g) => (
                <Riga key={g.id} titolo={g.patente} sotto={g.dove} destra={n(g.candidati, "candidato", "candidati")} />
              ))}
            </React.Fragment>
          ))}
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

function raggruppa<T>(l: T[], k: (x: T) => string): [string, T[]][] {
  const m = new Map<string, T[]>();
  for (const x of l) {
    const c = k(x);
    if (!m.has(c)) m.set(c, []);
    m.get(c)!.push(x);
  }
  return [...m.entries()];
}

type SceltaPagamenti = PagamentoView["gruppo"];
const TESTI: Record<SceltaPagamenti, { uno: string; piu: string; nessuno: string; sotto: string }> = {
  "da-usare": { uno: "pagamento da usare", piu: "pagamenti da usare", nessuno: "Nessun pagamento da usare", sotto: "Pagati sul Portale negli ultimi 7 giorni e non ancora abbinati a una pratica." },
  usati: { uno: "pagamento già usato", piu: "pagamenti già usati", nessuno: "Nessun pagamento già usato", sotto: "Già abbinati a una pratica sul Portale." },
  altri: { uno: "pagamento in un altro stato", piu: "pagamenti in un altro stato", nessuno: "Nessun pagamento in un altro stato", sotto: "Lo stato del Portale è scritto nella riga." },
};

function PagamentiVista({ data, stato }: { data: PagamentiData; stato?: StatoLettura }) {
  const [scelta, setScelta] = React.useState<SceltaPagamenti>("da-usare");
  const conta = (g: SceltaPagamenti) => data.pagamenti.filter((p) => p.gruppo === g).length;
  const altri = conta("altri");
  const lista = data.pagamenti.filter((p) => p.gruppo === scelta);
  const t = TESTI[scelta];
  const sotto = lettiPrima(stato) + t.sotto + (data.incompleto ? " Il Portale aveva altre pagine: qui ci sono le prime." : "");
  return (
    <div>
      <SegmentedControl
        className="mt-4 w-full md:w-auto"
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
        <Fade swapKey={scelta} className="mt-6 max-w-[720px] md:mt-7">
          <Testa totale={lista.length ? n(lista.length, t.uno, t.piu) : t.nessuno} sotto={sotto} />
          {raggruppa(lista, (p) => p.giorno ?? "").map(([giorno, righe]) => (
            <React.Fragment key={giorno}>
              <Gruppo>{nomeGiorno(giorno || null)}</Gruppo>
              {righe.map((p) => (
                <Riga key={p.id} titolo={p.titolo} sotto={p.dettaglio} />
              ))}
            </React.Fragment>
          ))}
        </Fade>
      )}
    </div>
  );
}
