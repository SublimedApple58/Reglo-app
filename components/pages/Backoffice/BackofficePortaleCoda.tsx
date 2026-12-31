"use client";

import React from "react";

import { Button } from "@/components/ui/button";
import { LoadingDots } from "@/components/ui/loading-dots";
import {
  chiudiPortaleEscalation,
  getPortaleCodaBackoffice,
  getPortaleEscalationBackoffice,
  setPortaleInterruttore,
  type CodaBackoffice,
  type EscalationBackoffice,
} from "@/lib/actions/backoffice-portale.actions";
import { cn } from "@/lib/utils";

/**
 * REG-882 (piano 018 §5, fase 5) — coda del Portale dell'Automobilista e interruttore generale a mano.
 * Solo backoffice interno, dentro la pagina «Autoscuole» (nessuna pagina o voce nuova). Una frase per lo
 * stato, UN bottone (pausa ↔ riapri, con conferma per la pausa), poi le autoscuole con operazioni in coda.
 * Compare solo se la coda ha qualcosa da dire: operazioni attive, ferme nelle ultime 24 ore, una pausa o
 * escalation del bot da guardare (piano 020 fase 5, anteprima approvata da Hiro il 31/12: «Da guardare»).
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
  const [esc, setEsc] = React.useState<{ aperte: EscalationBackoffice[]; chiuse: EscalationBackoffice[] } | null>(null);
  const [conferma, setConferma] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [errore, setErrore] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    const [r, e] = await Promise.all([getPortaleCodaBackoffice(), getPortaleEscalationBackoffice()]);
    if (r.success) setData(r.data);
    if (e.success) setEsc(e.data);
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
  const aperte = esc?.aperte ?? [];
  const vuota = !data.autoscuole.length && !data.totali.ferme24h && sw.stato === "chiuso" && !aperte.length;
  if (vuota) return null;

  return (
    <section data-testid="backoffice-portale-coda" className="animate-in fade-in rounded-2xl border border-border bg-white p-5 shadow-[var(--shadow-card)] duration-200">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
        <div className="min-w-0 flex-1">
          <h2 className="text-[18px] font-semibold leading-6 text-[#222222]">Portale dell&apos;Automobilista</h2>
          <p className={cn("mt-1 text-[14px] leading-5", inPausa ? "text-[#222222]" : "text-[#6a6a6a]")} data-testid="backoffice-portale-stato">
            {frase(sw)}
          </p>
          <p className="mt-1 text-[14px] leading-5 text-[#6a6a6a]">
            {data.totali.inCoda} in coda · {data.totali.daVerificare} da verificare · {data.totali.ferme24h} ferme nelle ultime 24 ore
          </p>
          {errore ? <p className="mt-1 text-[14px] leading-5 text-[#222222]">{errore}</p> : null}
        </div>
        <div className="flex min-h-11 items-center gap-2 [&>button]:flex-1 [&>button]:whitespace-nowrap sm:[&>button]:flex-none">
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

      {aperte.length ? (
        <div className="mt-7" data-testid="backoffice-portale-escalation">
          <div className="flex items-baseline gap-2">
            <h3 className="text-[16px] font-semibold leading-5 text-[#222222]">Da guardare</h3>
            <span className="text-[14px] leading-5 text-[#6a6a6a]">{aperte.length === 1 ? "1 escalation del bot" : `${aperte.length} escalation del bot`}</span>
          </div>
          <div className="mt-2 border-t border-[#ebebeb]">
            {aperte.map((e) => (
              <RigaEscalation key={e.id} e={e} onChiusa={load} />
            ))}
          </div>
        </div>
      ) : null}
      {esc?.chiuse.length ? (
        <p className="mt-3 text-[14px] leading-5 text-[#6a6a6a]">
          Ultima chiusa: {esc.chiuse[0].cosa} · {esc.chiuse[0].chiusa}
          {esc.chiuse[0].nota ? ` · «${esc.chiuse[0].nota}»` : ""}
        </p>
      ) : null}
    </section>
  );
}

/** Una escalation da guardare: motivo in italiano normale, testo della pagina a richiesta, «Chiudi» con una nota. */
function RigaEscalation({ e, onChiusa }: { e: EscalationBackoffice; onChiusa: () => Promise<void> }) {
  const [testo, setTesto] = React.useState(false);
  const [chiudi, setChiudi] = React.useState(false);
  const [nota, setNota] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [errore, setErrore] = React.useState<string | null>(null);

  const conferma = async () => {
    setBusy(true);
    setErrore(null);
    const r = await chiudiPortaleEscalation(e.id, nota);
    if (!r.success) {
      setErrore(r.message ?? "Non riuscito.");
      setBusy(false);
      return;
    }
    await onChiusa();
  };

  return (
    <div className="grid gap-x-6 gap-y-1 border-b border-[#ebebeb] py-4 last:border-b-0 sm:grid-cols-[minmax(0,1fr)_auto]" data-testid="backoffice-escalation-riga">
      <div className="order-1 min-w-0 sm:order-none">
        <div className="flex flex-col sm:flex-row sm:items-baseline sm:gap-2">
          <span className="text-[16px] font-medium leading-5 text-[#222222]">{e.autoscuola}</span>
          <span className="text-[14px] leading-5 text-[#6a6a6a]">
            {e.cosa} · {e.quando}
          </span>
        </div>
        <p className="mt-0.5 text-[14px] leading-5 text-[#222222]">{e.motivo}</p>
        <p className="mt-0.5 [overflow-wrap:anywhere] text-[13px] leading-[18px] text-[#6a6a6a]">
          {[e.esito, e.percorso, e.titolo ? `«${e.titolo}»` : null].filter(Boolean).join(" · ")}
        </p>
        {e.testo || e.passi.length ? (
          <button type="button" className="mt-2 min-h-11 text-left text-[14px] font-medium leading-5 text-[#222222] underline underline-offset-[3px] sm:min-h-0" onClick={() => setTesto((v) => !v)}>
            {testo ? "Nascondi il testo della pagina" : "Mostra il testo della pagina"}
          </button>
        ) : null}
      </div>
      {!chiudi ? (
        <div className="order-3 mt-2 sm:order-none sm:mt-0">
          <Button variant="secondary" className="h-11 w-full whitespace-nowrap sm:w-auto" onClick={() => setChiudi(true)} data-testid="backoffice-escalation-chiudi">
            Chiudi
          </Button>
        </div>
      ) : (
        <div className="hidden sm:block" />
      )}
      {testo ? (
        <pre
          className="order-2 col-span-full mt-2 max-h-[220px] overflow-auto whitespace-pre-wrap break-words rounded-xl bg-[#f7f7f7] px-4 py-3.5 text-[13px] leading-[19px] text-[#3f3f3f] sm:order-none"
          style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace' }}
        >
          {[e.testo ?? "", e.passi.length ? `\nUltimi passi:\n${e.passi.join("\n")}` : ""].join("").trim()}
        </pre>
      ) : null}
      {chiudi ? (
        <div className="order-4 col-span-full mt-2 flex flex-col gap-2 sm:order-none sm:flex-row">
          <input
            value={nota}
            onChange={(ev) => setNota(ev.target.value)}
            maxLength={500}
            placeholder="Nota (facoltativa): cosa abbiamo sistemato"
            className="h-11 w-full min-w-0 shrink-0 rounded-xl sm:w-auto sm:flex-1 border border-[#dddddd] bg-white px-3.5 text-[14px] text-[#222222] outline-none focus:border-[#222222]"
          />
          <div className="flex gap-2 [&>button]:flex-1 sm:[&>button]:flex-none">
            <Button variant="secondary" className="h-11 whitespace-nowrap" onClick={() => setChiudi(false)} disabled={busy}>
              Annulla
            </Button>
            <Button className="h-11 min-w-[168px] whitespace-nowrap bg-[#222222] text-white hover:bg-black" onClick={() => void conferma()} disabled={busy} data-testid="backoffice-escalation-conferma">
              {busy ? <LoadingDots /> : "Chiudi l'escalation"}
            </Button>
          </div>
          {errore ? <p className="text-[14px] leading-5 text-[#222222]">{errore}</p> : null}
        </div>
      ) : null}
    </div>
  );
}
