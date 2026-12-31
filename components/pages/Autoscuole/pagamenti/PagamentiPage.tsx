"use client";

import * as React from "react";
import Link from "next/link";
import { useLocale } from "next-intl";

import { Button } from "@/components/ui/button";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Reveal, SkBlock, useSkSync } from "@/components/ui/skeleton-v2";
import type { StatoLettura } from "@/lib/portale/coda/stato-lettura";
import type { PagamentoView } from "@/lib/portale/reading/pagamenti-da-letture";
// file puro senza import di valori: si può usare dal browser (lib/portale/CLAUDE.md)
import { perTariffa } from "@/lib/portale/reading/pagamenti-da-letture";
import { cn } from "@/lib/utils";
import { companyAtom } from "@/atoms/company.store";
import { useAtomValue } from "jotai";

import { caricaPagamenti, datiPagamenti, type DatiPagamenti } from "./pagamenti-dati";

/**
 * REG-882 piano 024 — sezione «Pagamenti» del modulo Gestionale (anteprima approvata da Tiziano il 31/12,
 * `/tmp/hiro-anteprime/reg882/pagamenti/pagamenti.html`): i versamenti pagoPA letti dal Portale.
 * «Da usare» (PAGATA: pagati, non ancora abbinati a una pratica) per tariffa, «Già usati» (BRUCIATA) per giorno.
 * Lista a colonna singola (720), una sola CTA piena («Aggiorna dal Portale»), skeleton totale. Niente importi
 * né allievi: la lettura del Portale non li dà.
 */

type Dati = DatiPagamenti;
type Scelta = PagamentoView["gruppo"];

/** Ogni quanto si guarda se la lettura chiesta è arrivata (solo mentre la pagina è aperta). */
const GUARDA_OGNI_MS = 30_000;
/** Cambio di «Da usare / Già usati»: esce e rientra in 200 ms in tutto, solo la lista. */
const FADE_MS = 200;
const NON_LETTI: StatoLettura = { tipo: "non-riuscita", testo: "Non riesco a mostrare i dati ora: riprova tra poco." };
const VUOTI: Dati = { readAt: null, pagamenti: [], incompleto: false, stato: NON_LETTI };

/** Mette in coda la lettura dei pagamenti; `null` = niente coda (worker assente, credenziali o consenso mancanti). */
async function accoda(): Promise<string | null> {
  const res = await fetch("/api/autoscuole/portale/aggiorna?vista=pagamenti", { method: "POST", cache: "no-store" });
  if (!res.ok) throw new Error("aggiorna");
  const j = (await res.json()) as { data: { coda: boolean; id?: string } };
  return j.data.coda && j.data.id ? j.data.id : null;
}

async function finita(id: string) {
  const res = await fetch(`/api/autoscuole/portale/aggiorna/${id}`, { cache: "no-store" });
  if (!res.ok) return true;
  const j = (await res.json()) as { data: { finito: boolean } };
  return j.data.finito;
}

/* Cornice dell'anteprima: contenuto a 1040 centrato (1120 meno 40 per lato), la lista si ferma a 720. */
const CORNICE = "page-in-shell page-list pb-24 pt-6 max-md:pt-2";
const COLONNA = "mx-auto w-full max-w-[1040px]";

export function PagamentiPage() {
  const toast = useFeedbackToast();
  const companyId = useAtomValue(companyAtom)?.id ?? null;
  // presi in anticipo dalla barra: niente skeleton (resta solo come riserva)
  const [dati, setDati] = React.useState<Dati | null>(() => datiPagamenti(companyId));
  const [chiesta, setChiesta] = React.useState<string | null>(null);
  const [refreshing, setRefreshing] = React.useState(false);
  const [scelta, setScelta] = React.useState<Scelta>("da-usare");
  const alive = React.useRef(true);
  React.useEffect(() => {
    alive.current = true;
    return () => void (alive.current = false);
  }, []);

  React.useEffect(() => {
    if (!companyId) return;
    // se la barra li sta già chiedendo si aspetta quella risposta; altrimenti si riprendono freschi
    caricaPagamenti(companyId, !datiPagamenti(companyId))
      .then((d) => alive.current && setDati(d))
      .catch(() => alive.current && setDati((x) => x ?? VUOTI));
  }, [companyId]);

  // La lettura chiesta: la pagina guarda lo stato ogni 30 s finché resta aperta (chiuderla non ferma niente).
  React.useEffect(() => {
    if (!chiesta) return;
    const t = setInterval(async () => {
      try {
        if (!(await finita(chiesta))) return;
        if (!companyId) return;
        const d = await caricaPagamenti(companyId, true);
        if (!alive.current) return;
        setDati(d);
        setChiesta(null);
      } catch {
        /* si riguarda al giro dopo */
      }
    }, GUARDA_OGNI_MS);
    return () => clearInterval(t);
  }, [chiesta, companyId]);

  const aggiorna = async () => {
    setRefreshing(true);
    try {
      const id = await accoda();
      if (id) setChiesta(id);
      else if (companyId) {
        const d = await caricaPagamenti(companyId, true);
        if (alive.current) setDati(d);
      }
    } catch {
      toast.error({ description: "Il Portale non è raggiungibile ora." });
    } finally {
      if (alive.current) setRefreshing(false);
    }
  };

  const conta = (g: Scelta) => dati?.pagamenti.filter((p) => p.gruppo === g).length ?? 0;
  const altri = conta("altri");

  return (
    <div className={CORNICE} data-testid="pagamenti-pagina">
      <Reveal className={COLONNA} ready={Boolean(dati)} skeleton={<Scheletro />}>
        {dati ? (
          <>
            <div className="flex items-end justify-between gap-4 max-md:flex-col max-md:items-stretch">
              <div className="min-w-0">
                <h1 className="text-[32px] font-semibold leading-10 tracking-[-0.01em] text-ink max-md:text-[28px] max-md:leading-[34px]">Pagamenti</h1>
                <div className="mt-1.5 min-h-5">
                  {chiesta ? (
                    <p className="text-[14px] leading-5 text-ink-2" data-testid="pagamenti-chiesto">
                      Aggiornamento chiesto: i dati arrivano qui da soli, puoi chiudere.
                    </p>
                  ) : (
                    <RigaStato stato={dati.stato} />
                  )}
                </div>
              </div>
              <Button
                onClick={aggiorna}
                loading={refreshing}
                disabled={Boolean(chiesta)}
                className="h-12 gap-2 rounded-[12px] px-5 text-[16px] font-semibold tracking-normal has-[>svg]:px-5"
                data-testid="pagamenti-aggiorna"
              >
                <Refresh />
                Aggiorna dal Portale
              </Button>
            </div>

            <SegmentedControl
              // misure dell'anteprima approvata: etichette 14/500, 22 px di lato (solo qui, il componente resta com'è)
              className="mt-7 max-md:w-full [&_[role=tab]]:px-[22px] [&_[role=tab]]:text-[14px] [&_[role=tab]]:font-medium"
              value={scelta}
              onChange={setScelta}
              options={[
                { value: "da-usare" as const, label: "Da usare", count: conta("da-usare") },
                { value: "usati" as const, label: "Già usati", count: conta("usati") },
                ...(altri ? [{ value: "altri" as const, label: "Altri", count: altri }] : []),
              ]}
            />

            <Fade swapKey={dati.readAt ? scelta : "vuoto"}>
              {!dati.readAt ? (
                <Vuoto titolo="Ancora nessun pagamento" testo="Arrivano con la prossima lettura del Portale." />
              ) : (
                <Lista dati={dati} scelta={scelta} />
              )}
            </Fade>
          </>
        ) : null}
      </Reveal>
    </div>
  );
}

const VUOTO_SCELTA: Record<Scelta, string> = {
  "da-usare": "Nessun pagamento da usare",
  usati: "Nessun pagamento già usato",
  altri: "Nessun pagamento in un altro stato",
};

function Lista({ dati, scelta }: { dati: Dati; scelta: Scelta }) {
  const lista = dati.pagamenti.filter((p) => p.gruppo === scelta);
  if (!lista.length) return <Vuoto titolo={VUOTO_SCELTA[scelta]} testo="Secondo l'ultima lettura del Portale." />;
  return (
    <div className="max-w-[720px]" data-testid={`pagamenti-lista-${scelta}`}>
      {scelta === "da-usare"
        ? perTariffa(lista).map((g) => (
            <Gruppo key={g.codice || g.titolo} titolo={g.titolo} n={g.righe.length}>
              {g.righe.map((p) => (
                <Riga key={p.id} titolo={`Pagato ${nomeGiorno(p.giorno, true)}`} sub={p.richiesta} />
              ))}
            </Gruppo>
          ))
        : perGiorno(lista).map(([giorno, righe]) => (
            <Gruppo key={giorno} titolo={nomeGiorno(giorno || null)}>
              {righe.map((p) => (
                <Riga key={p.id} titolo={p.titolo} sub={p.dettaglio} />
              ))}
            </Gruppo>
          ))}
      {dati.incompleto ? <p className="mt-4 text-[14px] leading-5 text-ink-2">Il Portale aveva altre pagine: qui ci sono le prime.</p> : null}
    </div>
  );
}

/** Testata del gruppo: 14/600 grigia col filo sotto, il numero a destra (anteprima). */
function Gruppo({ titolo, n, children }: { titolo: string; n?: number; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mt-8 flex justify-between border-b border-line pb-2 text-[14px] font-semibold leading-5 text-ink-2">
        {titolo}
        {n !== undefined ? <span className="font-medium tabular-nums text-ink-3">{n}</span> : null}
      </h2>
      {children}
    </section>
  );
}

function Riga({ titolo, sub }: { titolo: string; sub: string }) {
  return (
    <div className="border-b border-line py-4">
      <p className="text-[16px] leading-[22px] text-ink">{titolo}</p>
      <p className="mt-0.5 truncate text-[14px] leading-5 text-ink-2">{sub}</p>
    </div>
  );
}

function Vuoto({ titolo, testo }: { titolo: string; testo: string }) {
  return (
    <div className="mt-[72px] flex max-w-[720px] flex-col items-center text-center" data-testid="pagamenti-vuoto">
      {/* eslint-disable-next-line @next/next/no-img-element -- PNG statico piccolo, come le icone della barra */}
      <img src="/images/nav/fatturazione-3d.png" alt="" width={96} height={96} draggable={false} className="h-24 w-24 object-contain" />
      <p className="mt-4 text-[18px] font-semibold leading-6 text-ink">{titolo}</p>
      <p className="mt-1 text-[14px] leading-5 text-ink-2">{testo}</p>
    </div>
  );
}

function RigaStato({ stato }: { stato: StatoLettura }) {
  const locale = useLocale();
  if (stato.tipo === "credenziali") {
    return (
      <p className="text-[14px] leading-5 text-ink" data-testid="pagamenti-stato">
        Il Portale non accetta le credenziali salvate: controllale in{" "}
        <Link href={`/${locale}/user/autoscuole?tab=settings&pane=portale`} className="underline underline-offset-[3px]">
          Impostazioni › Portale
        </Link>
        .
      </p>
    );
  }
  // nero solo ciò che chiede attenzione (lettura non riuscita); il resto è grigio
  return (
    <p className={cn("text-[14px] leading-5", stato.tipo === "non-riuscita" ? "text-ink" : "text-ink-2")} data-testid="pagamenti-stato">
      {stato.testo}
    </p>
  );
}

/** LO skeleton della sezione: testata, selettore e lista con le misure dell'anteprima. */
function Scheletro() {
  const sync = useSkSync();
  return (
    <div aria-busy="true" aria-label="Caricamento dei pagamenti" style={sync}>
      <div className="flex items-end justify-between gap-4 max-md:flex-col max-md:items-stretch">
        <div>
          <SkBlock className="h-10 w-[190px] rounded-[8px]" />
          <SkBlock className="mt-2.5 h-4 w-[220px] rounded-[8px]" />
        </div>
        <SkBlock className="h-12 w-[214px] rounded-[12px] max-md:w-full" />
      </div>
      <SkBlock className="mt-7 h-10 w-[230px] rounded-full max-md:w-full" />
      <div className="max-w-[720px]">
        {[3, 2].map((n, i) => (
          <section key={i}>
            <div className="mt-8 border-b border-line pb-2">
              <SkBlock className="h-3.5 rounded-[6px]" style={{ width: i ? 170 : 300 }} />
            </div>
            {Array.from({ length: n }, (_, j) => (
              <div key={j} className="border-b border-line py-4">
                <SkBlock className="h-4 rounded-[6px]" style={{ width: j % 2 ? 240 : 160 }} />
                <SkBlock className="mt-2 h-[13px] rounded-[6px]" style={{ width: 150 }} />
              </div>
            ))}
          </section>
        ))}
      </div>
    </div>
  );
}

/** Solo la lista sfuma al cambio di scelta: esce, cambia, rientra (mai tutta la pagina). */
function Fade({ swapKey, children }: { swapKey: string; children: React.ReactNode }) {
  const [current, setCurrent] = React.useState(swapKey);
  const [visible, setVisible] = React.useState(true);
  const frozen = React.useRef(children);
  if (swapKey === current) frozen.current = children;
  React.useEffect(() => {
    if (swapKey === current) return;
    setVisible(false);
    const t = window.setTimeout(() => {
      setCurrent(swapKey);
      setVisible(true);
    }, FADE_MS / 2);
    return () => window.clearTimeout(t);
  }, [swapKey, current]);
  return (
    <div style={{ opacity: visible ? 1 : 0, transition: `opacity ${FADE_MS / 2}ms cubic-bezier(0.2,0,0,1)` }}>
      {swapKey === current ? children : frozen.current}
    </div>
  );
}

const Refresh = () => (
  <svg width="18" height="18" className="size-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
    <path d="M20 11a8 8 0 1 0-2.3 5.7" />
    <path d="M20 5v6h-6" />
  </svg>
);

const WD = ["domenica", "lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato"];
const MO = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
const isoOggi = (delta = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + delta);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
/** «Oggi», «Ieri», «Martedì 29 dicembre»; `minuscolo` per stare dopo «Pagato». */
function nomeGiorno(iso: string | null, minuscolo = false): string {
  const s = (x: string) => (minuscolo ? x.toLowerCase() : x);
  if (!iso) return s("Senza data");
  if (iso === isoOggi()) return s("Oggi");
  if (iso === isoOggi(-1)) return s("Ieri");
  const [y, m, d] = iso.split("-").map(Number);
  const w = WD[new Date(y, m - 1, d).getDay()];
  return `${minuscolo ? w : w[0].toUpperCase() + w.slice(1)} ${d} ${MO[m - 1]}`;
}

function perGiorno(l: PagamentoView[]): [string, PagamentoView[]][] {
  const m = new Map<string, PagamentoView[]>();
  for (const p of l) {
    const k = p.giorno ?? "";
    if (!m.has(k)) m.set(k, []);
    m.get(k)!.push(p);
  }
  return [...m.entries()];
}
