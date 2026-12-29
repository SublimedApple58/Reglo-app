"use client";

import * as React from "react";

/**
 * Colori degli istruttori (Impostazioni → Aspetto) per i volti: una GET per
 * autoscuola all'avvio della shell, ricordata nel browser così dal primo
 * fotogramma il volto ha già il suo colore. Chiave: id istruttore e id utente.
 */
type Row = { id: string; userId: string | null; color: string | null };

let rows: Row[] = [];
let byId = new Map<string, string>();
let loadedFor: string | null = null;
const listeners = new Set<() => void>();
const storageKey = (companyId: string) => `reglo:istruttori-colori:${companyId}`;

function apply(next: Row[]) {
  rows = next;
  byId = new Map(next.flatMap((r) => (r.color ? [[`i:${r.id}`, r.color] as const, ...(r.userId ? [[`u:${r.userId}`, r.color] as const] : [])] : [])));
  listeners.forEach((fn) => fn());
}
function remember() {
  try {
    if (loadedFor) window.localStorage.setItem(storageKey(loadedFor), JSON.stringify(rows));
  } catch {
    // senza memoria il colore arriva con la GET
  }
}

export function loadInstructorColors(companyId: string) {
  if (loadedFor === companyId) return;
  loadedFor = companyId;
  let cached: Row[] = [];
  try {
    cached = JSON.parse(window.localStorage.getItem(storageKey(companyId)) ?? "[]") as Row[];
  } catch {
    cached = [];
  }
  apply(cached);
  void fetch("/api/autoscuole/instructors/colors", { cache: "no-store" })
    .then((r) => r.json())
    .then((r: { success?: boolean; data?: Row[] }) => {
      if (!r.success || !r.data || loadedFor !== companyId) return;
      if (JSON.stringify(r.data) === JSON.stringify(rows)) return;
      apply(r.data);
      remember();
    })
    .catch(() => undefined);
}

/** Dopo un salvataggio in «Aspetto»: i volti cambiano subito in tutta la pagina. */
export function setInstructorColor(id: string, color: string | null) {
  const old = rows.find((r) => r.id === id);
  apply([...rows.filter((r) => r.id !== id), { id, userId: old?.userId ?? null, color }]);
  remember();
}

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};

export function useInstructorColor(instructorId?: string | null, userId?: string | null) {
  return React.useSyncExternalStore(
    subscribe,
    () => (instructorId ? byId.get(`i:${instructorId}`) : undefined) ?? (userId ? byId.get(`u:${userId}`) : undefined) ?? null,
    () => null,
  );
}
