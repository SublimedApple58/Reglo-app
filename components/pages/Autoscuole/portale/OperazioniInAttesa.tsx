"use client";

import React from "react";

import { RowLink, SectionHead } from "@/components/pages/Autoscuole/instructors-v2/shared";
import { FADE, SettingRow } from "@/components/pages/Autoscuole/settings-v2/atoms";
import { LoadingDots } from "@/components/ui/loading-dots";
import type { OperazioneVista } from "@/lib/portale/coda/web";

/**
 * REG-882 (piano 018 §5, fase 5) — «Operazioni in attesa» nella scheda Portale delle impostazioni. Compare
 * solo se c'è qualcosa: nessuno skeleton al primo carico (la sezione non esiste finché non arriva), poi entra
 * in dissolvenza. Una colonna: cosa e per chi, la riga di stato, «Annulla» se si può. Una riga che chiede
 * di fare qualcosa (credenziali) è nera e porta alla modifica delle credenziali.
 */
const POLL_MS = 30_000;

export function OperazioniInAttesa({ onAggiornaCredenziali }: { onAggiornaCredenziali: () => void }) {
  const [ops, setOps] = React.useState<OperazioneVista[] | null>(null);
  const [annullando, setAnnullando] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    const res = await fetch("/api/autoscuole/portale/operazioni", { cache: "no-store" }).catch(() => null);
    const body = res?.ok ? await res.json().catch(() => null) : null;
    if (body?.data) setOps(body.data.operazioni);
  }, []);

  React.useEffect(() => {
    void load();
    const t = window.setInterval(() => void load(), POLL_MS);
    return () => window.clearInterval(t);
  }, [load]);

  const annulla = async (id: string) => {
    setAnnullando(id);
    await fetch(`/api/autoscuole/portale/operazioni/${id}/annulla`, { method: "POST" }).catch(() => null);
    await load();
    setAnnullando(null);
  };

  const visibili = (ops ?? []).filter((o) => o.riga.tipo !== "nessuna");
  if (!visibili.length) return null;

  return (
    <div className={`mt-12 ${FADE}`} data-testid="portale-operazioni">
      <SectionHead title={`Operazioni in attesa (${visibili.length})`} />
      {visibili.map((o) => {
        const r = o.riga;
        return (
          <SettingRow
            key={o.id}
            testId="portale-operazione"
            title={o.perChi ? `${o.cosa} di ${o.perChi}` : o.cosa}
            sub={
              r.tipo === "in-corso" ? (
                <span className="inline-flex h-[18px] items-center text-[#6a6a6a]" aria-label="In corso">
                  <LoadingDots className="min-h-0 gap-1 [&>span]:size-[6px]" />
                </span>
              ) : r.tipo === "azione" ? (
                <span className="text-[#222222]">{r.testo}</span>
              ) : r.tipo === "calma" ? (
                r.testo
              ) : null
            }
            right={
              r.tipo === "azione" ? (
                <RowLink onClick={onAggiornaCredenziali}>{r.cta.label}</RowLink>
              ) : o.annullabile ? (
                <RowLink onClick={() => void annulla(o.id)} busy={annullando === o.id}>
                  Annulla
                </RowLink>
              ) : undefined
            }
          />
        );
      })}
    </div>
  );
}
