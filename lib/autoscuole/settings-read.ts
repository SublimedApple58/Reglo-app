"use client";

import type { SettingsRead, SettingsReadResult } from "@/lib/autoscuole/settings-reads.server";

const inFlight = new Map<SettingsRead, Promise<unknown>>();

/**
 * Lettura delle Impostazioni via GET, in parallelo con le altre. Due riquadri che
 * chiedono la stessa cosa nello stesso momento fanno una richiesta sola; finita
 * quella, la volta dopo si rilegge (nessuna cache). Le date arrivano come testo ISO.
 */
export function readSettings<K extends SettingsRead>(what: K): Promise<SettingsReadResult<K>> {
  const running = inFlight.get(what);
  if (running) return running as Promise<SettingsReadResult<K>>;
  const run = fetch(`/api/autoscuole/settings-read/${what}`, { cache: "no-store" })
    .then((res) => res.json())
    .catch(() => ({ success: false, message: "Errore di rete." }))
    .finally(() => inFlight.delete(what));
  inFlight.set(what, run);
  return run as Promise<SettingsReadResult<K>>;
}
