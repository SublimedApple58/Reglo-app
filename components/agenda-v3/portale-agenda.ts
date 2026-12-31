"use client";

/**
 * REG-882 piano 023, fase 3 — ciò che l'agenda sa dal Portale (`GET /api/autoscuole/portale/agenda`): le
 * «Sedute del Portale» di «Nuovo esame» e gli esami del Portale non in agenda («N in sospeso»). Avviata
 * all'apertura dell'agenda (solo col Gestionale), in cache: «Nuovo esame» ha le sedute già pronte e non
 * aspetta niente. Dopo una modifica all'agenda si rilegge (un esame creato esce dai sospesi).
 * `null` = niente dal Portale (modulo spento o GET non riuscita): l'agenda resta com'è.
 */
import * as React from "react";

import type { PortaleAgenda } from "@/lib/portale/agenda-db";

let cache: PortaleAgenda | null | undefined;
let inflight: Promise<PortaleAgenda | null> | null = null;
const subs = new Set<(v: PortaleAgenda | null) => void>();

export function loadPortaleAgenda(force = false): Promise<PortaleAgenda | null> {
  if (!force && cache !== undefined) return Promise.resolve(cache);
  if (inflight && !force) return inflight;
  const p = fetch("/api/autoscuole/portale/agenda", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : { data: null }))
    .then((j: { data: PortaleAgenda | null }) => j.data ?? null)
    .catch(() => null)
    .then((v) => {
      cache = v;
      if (inflight === p) inflight = null;
      subs.forEach((f) => f(v));
      return v;
    });
  inflight = p;
  return p;
}

/** Dati del Portale per l'agenda. `enabled` = Gestionale acceso (altrimenti nessuna GET). */
export function usePortaleAgenda(enabled: boolean): PortaleAgenda | null {
  const [v, setV] = React.useState<PortaleAgenda | null>(() => (enabled ? cache ?? null : null));
  React.useEffect(() => {
    if (!enabled) return setV(null);
    subs.add(setV);
    if (cache !== undefined) setV(cache);
    void loadPortaleAgenda();
    return () => void subs.delete(setV);
  }, [enabled]);
  return enabled ? v : null;
}
