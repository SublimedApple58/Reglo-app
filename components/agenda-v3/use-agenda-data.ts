"use client";

/**
 * Dati dell'Agenda v3: la stessa rotta dell'Agenda di oggi
 * (`/api/autoscuole/agenda/bootstrap`, condivisa col mobile) e lo stesso
 * elenco «fuori disponibilità». Fase 3: solo lettura per toolbar e Filtri; la
 * fase 4 ci aggiunge prefetch delle settimane vicine e i rinfreschi.
 * Una settimana già vista resta in memoria: tornandoci la griglia non aspetta.
 */

import * as React from "react";
import type { AgendaBootstrapPayload } from "@/components/pages/Autoscuole/AutoscuoleAgendaPage";

const url = (from: Date, to: Date) =>
  `/api/autoscuole/agenda/bootstrap?${new URLSearchParams({
    from: from.toISOString(),
    to: to.toISOString(),
    limit: "500",
    officeNotes: "1",
  }).toString()}`;

const cache = new Map<string, AgendaBootstrapPayload>();

export function useAgendaData(from: Date, to: Date) {
  const key = `${from.toISOString()}|${to.toISOString()}`;
  const [data, setData] = React.useState<AgendaBootstrapPayload | null>(() => cache.get(key) ?? null);
  const [error, setError] = React.useState<string | null>(null);
  const [outOfAvailability, setOut] = React.useState<number>(0);

  React.useEffect(() => {
    let alive = true;
    const hit = cache.get(key);
    if (hit) setData(hit);
    fetch(url(from, to), { cache: "no-store" })
      .then((r) => r.json().catch(() => null))
      .then((p: { success?: boolean; data?: AgendaBootstrapPayload; message?: string } | null) => {
        if (!alive) return;
        if (!p?.success || !p.data) {
          setError(p?.message ?? "Impossibile caricare l'agenda.");
          return;
        }
        cache.set(key, p.data);
        setData(p.data);
        setError(null);
      })
      .catch(() => alive && setError("Impossibile caricare l'agenda."));
    return () => {
      alive = false;
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  React.useEffect(() => {
    fetch("/api/autoscuole/appointments/out-of-availability", { cache: "no-store" })
      .then((r) => r.json().catch(() => null))
      .then((p) => {
        if (p?.success && Array.isArray(p.data)) setOut(p.data.length);
      })
      .catch(() => {});
  }, []);

  return { data, error, outOfAvailability };
}
