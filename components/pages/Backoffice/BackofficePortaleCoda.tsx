"use client";

import React from "react";

import { Button } from "@/components/ui/button";
import { LoadingDots } from "@/components/ui/loading-dots";
import { getPortaleCodaBackoffice, setPortaleInterruttore, type CodaBackoffice } from "@/lib/actions/backoffice-portale.actions";
import { cn } from "@/lib/utils";

/**
 * REG-882 (piano 018 §5, fase 5) — coda del Portale dell'Automobilista e interruttore generale a mano.
 * Solo backoffice interno, dentro la pagina «Autoscuole» (nessuna pagina o voce nuova). Una frase per lo
 * stato, UN bottone (pausa ↔ riapri, con conferma per la pausa), poi le autoscuole con operazioni in coda.
 * Compare solo se la coda ha qualcosa da dire: operazioni attive, ferme nelle ultime 24 ore o una pausa.
 */
const POLL_MS = 30_000;

function frase(sw: CodaBackoffice["interruttore"]) {
  if (sw.stato === "pausa" && sw.manuale) return `In pausa, messa a mano${sw.aMano ? ` ${sw.aMano.replace(/^alle /, "dalle ")}` : ""}. Riparte solo con «Riapri».`;
  if (sw.stato === "pausa") return `In pausa ${sw.finoAOra ? `fino ${sw.finoAOra}` : "fino al prossimo controllo"}: ${sw.motivo ?? "il Portale non risponde per nessuna autoscuola"}.`;
  if (sw.stato === "riapertura") return `In riapertura: ${sw.riaperte.length} di ${Math.max(sw.colpite.length, sw.riaperte.length)} autoscuole di nuovo al lavoro.`;
  return "La coda lavora per tutti.";
}

export function BackofficePortaleCoda() {
  const [data, setData] = React.useState<CodaBackoffice | null>(null);
  const [conferma, setConferma] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [errore, setErrore] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    const r = await getPortaleCodaBackoffice();
    if (r.success) setData(r.data);
  }, []);

  React.useEffect(() => {
    void load();
    const t = window.setInterval(() => void load(), POLL_MS);
    return () => window.clearInterval(t);
  }, [load]);

  const cambia = async (azione: "pausa" | "riapri") => {
    setBusy(true);
    setErrore(null);
    const r = await setPortaleInterruttore(azione);
    if (!r.success) setErrore(r.message ?? "Non riuscito.");
    await load();
    setBusy(false);
    setConferma(false);
  };

  if (!data) return null;
  const sw = data.interruttore;
  const inPausa = sw.stato === "pausa";
  const vuota = !data.autoscuole.length && !data.totali.ferme24h && sw.stato === "chiuso";
  if (vuota) return null;

  return (
    <section data-testid="backoffice-portale-coda" className="animate-in fade-in rounded-2xl border border-border bg-white p-5 shadow-[var(--shadow-card)] duration-200">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 flex-1 basis-[260px]">
          <h2 className="text-[18px] font-semibold leading-6 text-[#222222]">Portale dell&apos;Automobilista</h2>
          <p className={cn("mt-1 text-[14px] leading-5", inPausa ? "text-[#222222]" : "text-[#6a6a6a]")} data-testid="backoffice-portale-stato">
            {frase(sw)}
          </p>
          <p className="mt-1 text-[14px] leading-5 text-[#6a6a6a]">
            {data.totali.inCoda} in coda · {data.totali.daVerificare} da verificare · {data.totali.ferme24h} ferme nelle ultime 24 ore
          </p>
          {errore ? <p className="mt-1 text-[14px] leading-5 text-[#222222]">{errore}</p> : null}
        </div>
        <div className="flex min-h-11 items-center gap-2">
          {inPausa || sw.stato === "riapertura" ? (
            sw.stato === "pausa" ? (
              <Button className="h-11 min-w-[112px]" onClick={() => void cambia("riapri")} disabled={busy} data-testid="backoffice-portale-riapri">
                {busy ? <LoadingDots /> : "Riapri"}
              </Button>
            ) : null
          ) : conferma ? (
            <>
              <Button variant="secondary" className="h-11" onClick={() => setConferma(false)} disabled={busy}>
                Annulla
              </Button>
              <Button className="h-11 min-w-[176px]" onClick={() => void cambia("pausa")} disabled={busy} data-testid="backoffice-portale-pausa-conferma">
                {busy ? <LoadingDots /> : "Ferma per tutti"}
              </Button>
            </>
          ) : (
            <Button variant="secondary" className="h-11" onClick={() => setConferma(true)} data-testid="backoffice-portale-pausa">
              Metti in pausa
            </Button>
          )}
        </div>
      </div>

      {data.autoscuole.length ? (
        <div className="mt-5 border-t border-[#ebebeb]">
          {data.autoscuole.map((a) => (
            <div key={a.companyId} className="border-b border-[#ebebeb] py-4 last:border-b-0">
              <div className="text-[16px] font-medium leading-5 text-[#222222]">{a.nome}</div>
              {a.operazioni.map((o) => (
                <div key={o.id} className="mt-1.5 flex flex-wrap gap-x-2 text-[14px] leading-5 text-[#6a6a6a]">
                  <span className="text-[#222222]">{o.cosa}</span>
                  <span>{o.riga ?? (o.stato === "in-corso" ? "in corso" : o.prossimo ? `prossimo tentativo ${o.prossimo}` : "pronta")}</span>
                </div>
              ))}
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}
