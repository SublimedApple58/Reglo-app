"use client";

/**
 * REG-882 piano 023 — ciò che il Portale dice dell'allievo, per la scheda. GET avviata all'apertura
 * (solo col Gestionale, in parallelo agli altri dati), in cache per allievo: riaprire la scheda non ricarica.
 * `undefined` = in arrivo, `null` = niente da dire (la scheda resta com'è).
 */
import * as React from "react";

import type { PortaleAllievo } from "@/lib/portale/vista-allievo";

const cache = new Map<string, PortaleAllievo | null>();
const inflight = new Map<string, Promise<PortaleAllievo | null>>();
const subs = new Map<string, Set<(v: PortaleAllievo | null) => void>>();

export function loadPortaleVista(studentId: string, force = false): Promise<PortaleAllievo | null> {
  if (!force && cache.has(studentId)) return Promise.resolve(cache.get(studentId)!);
  const going = inflight.get(studentId);
  if (going && !force) return going;
  const p = fetch(`/api/students/${studentId}/portale-vista`, { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : { vista: null }))
    .then((j: { vista: PortaleAllievo | null }) => j.vista ?? null)
    .catch(() => null)
    .then((v) => {
      cache.set(studentId, v);
      inflight.delete(studentId);
      subs.get(studentId)?.forEach((f) => f(v));
      return v;
    });
  inflight.set(studentId, p);
  return p;
}

export function usePortaleVista(studentId: string, enabled: boolean): { vista: PortaleAllievo | null | undefined; reload: () => Promise<PortaleAllievo | null> } {
  const [vista, setVista] = React.useState<PortaleAllievo | null | undefined>(() => (enabled ? cache.get(studentId) : null));
  React.useEffect(() => {
    if (!enabled) return setVista(null);
    setVista(cache.get(studentId));
    const set = subs.get(studentId) ?? new Set();
    set.add(setVista);
    subs.set(studentId, set);
    void loadPortaleVista(studentId, cache.has(studentId));
    return () => void set.delete(setVista);
  }, [studentId, enabled]);
  const reload = React.useCallback(() => loadPortaleVista(studentId, true), [studentId]);
  return { vista: enabled ? vista : null, reload };
}

/**
 * «Aggiorna dal Portale» della pratica: mette in coda la lettura (urgente) e aspetta la fine
 * (stato ogni 1,5 s, al massimo 5 minuti), poi rilegge la vista. Senza worker (`coda: false`) rilegge subito.
 */
export async function aggiornaPraticaDalPortale(studentId: string, caseId: string): Promise<"fatta" | "errore"> {
  const r = await fetch("/api/autoscuole/portale/pratica", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ caseId }) }).catch(() => null);
  if (!r?.ok) return "errore";
  const j = (await r.json().catch(() => null)) as { coda?: boolean; id?: string } | null;
  if (j?.coda && j.id) {
    const fine = Date.now() + 5 * 60_000;
    // la vista dice «in lettura» appena l'operazione è in coda
    void loadPortaleVista(studentId, true);
    while (Date.now() < fine) {
      await new Promise((ok) => setTimeout(ok, 1500));
      const s = (await fetch(`/api/autoscuole/portale/aggiorna/${j.id}`, { cache: "no-store" })
        .then((x) => (x.ok ? x.json() : null))
        .catch(() => null)) as { data?: { finito?: boolean } } | null;
      if (s?.data?.finito) break;
    }
  }
  await loadPortaleVista(studentId, true);
  return "fatta";
}
