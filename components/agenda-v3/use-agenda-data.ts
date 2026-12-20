"use client";

/**
 * Dati dell'Agenda v3: le stesse fonti dell'Agenda di oggi, senza cambiarle.
 * - `/api/autoscuole/agenda/bootstrap` (guide, allievi, istruttori, veicoli,
 *   festivi, note del giorno, blocchi), condivisa col mobile;
 * - `getInstructorAvailabilityForAgenda` (fasce di disponibilità);
 * - `getAutoscuolaSettings` (colori di «Aspetto agenda», ordine colonne…);
 * - `/api/autoscuole/appointments/out-of-availability` (avviso in toolbar).
 *
 * Fluidità: ogni settimana vista resta in memoria e le due vicine si caricano
 * in anticipo, così frecce e «Oggi» non aspettano mai la rete. I rinfreschi
 * (ritorno sulla scheda, ogni minuto) sono silenziosi e non toccano lo stato
 * se i dati non sono cambiati: niente ridisegno di tutte le colonne.
 */

import * as React from "react";
import type { AgendaBootstrapPayload } from "@/components/pages/Autoscuole/AutoscuoleAgendaPage";
import {
  getInstructorAvailabilityForAgenda,
  type AgendaAvailabilityRange,
} from "@/lib/actions/autoscuole.actions";
import { getAutoscuolaSettings } from "@/lib/actions/autoscuole-settings.actions";

export type AvailabilityRow = {
  instructorId: string;
  instructorName: string;
  days: Record<string, AgendaAvailabilityRange[]>;
};
export type AgendaSettings = NonNullable<Awaited<ReturnType<typeof getAutoscuolaSettings>>["data"]>;
export type WeekData = { boot: AgendaBootstrapPayload; availability: AvailabilityRow[] };

const REFRESH_MS = 60_000;

const ymd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

const weeks = new Map<string, WeekData>();
const signatures = new Map<string, string>();
const inflight = new Map<string, Promise<WeekData>>();

/** Firma dei dati senza `meta` (che cambia a ogni risposta). */
const signature = (w: WeekData) => {
  const { meta: _meta, ...rest } = w.boot; // eslint-disable-line @typescript-eslint/no-unused-vars
  return JSON.stringify([rest, w.availability]);
};

async function fetchWeek(from: Date): Promise<WeekData> {
  const to = addDays(from, 7);
  const qs = new URLSearchParams({
    from: from.toISOString(),
    to: to.toISOString(),
    limit: "500",
    officeNotes: "1",
  });
  const [boot, avail] = await Promise.all([
    fetch(`/api/autoscuole/agenda/bootstrap?${qs.toString()}`, { cache: "no-store" })
      .then((r) => r.json().catch(() => null))
      .then((p: { success?: boolean; data?: AgendaBootstrapPayload; message?: string } | null) => {
        if (!p?.success || !p.data) throw new Error(p?.message ?? "Impossibile caricare l'agenda.");
        return p.data;
      }),
    getInstructorAvailabilityForAgenda({ from: ymd(from), to: ymd(to) }).then((r) =>
      r.success && r.data ? r.data : [],
    ),
  ]);
  return { boot, availability: avail };
}

/** Carica (o riusa la richiesta in corso) e aggiorna la cache. */
function loadWeek(from: Date, force = false): Promise<WeekData> {
  const key = ymd(from);
  const running = inflight.get(key);
  // dopo un salvataggio una richiesta partita prima porterebbe i dati vecchi
  if (running && !force) return running;
  const p = fetchWeek(from)
    .then((w) => {
      const sig = signature(w);
      if (signatures.get(key) !== sig) {
        weeks.set(key, w);
        signatures.set(key, sig);
      }
      return weeks.get(key)!;
    })
    .finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

let settingsCache: AgendaSettings | null = null;
let settingsPromise: Promise<AgendaSettings | null> | null = null;
function loadSettings() {
  settingsPromise ??= getAutoscuolaSettings()
    .then((r) => (settingsCache = r.success && r.data ? r.data : null))
    .catch(() => null);
  return settingsPromise;
}

/** La settimana che parte da `from` (mezzanotte locale), sempre 7 giorni. */
export function useAgendaWeek(from: Date) {
  const key = ymd(from);
  const [week, setWeek] = React.useState<WeekData | null>(() => weeks.get(key) ?? null);
  const [settings, setSettings] = React.useState<AgendaSettings | null>(settingsCache);
  const [error, setError] = React.useState<string | null>(null);
  const [outsideIds, setOut] = React.useState<Set<string>>(() => new Set());
  const fromRef = React.useRef(from);
  fromRef.current = from;

  const refresh = React.useCallback((force = false) => {
    const f = fromRef.current;
    const k = ymd(f);
    return loadWeek(f, force)
      .then((w) => {
        if (ymd(fromRef.current) !== k) return;
        setWeek((prev) => (prev === w ? prev : w));
        setError(null);
      })
      .catch((e: Error) => {
        if (ymd(fromRef.current) === k && !weeks.has(k)) setError(e.message);
      });
  }, []);

  React.useEffect(() => {
    // la settimana in memoria si mostra subito; poi si verifica in silenzio
    const hit = weeks.get(key);
    setWeek(hit ?? null);
    void refresh().then(() => {
      // le vicine si preparano dopo, per non rubare banda alla settimana in vista
      const f = fromRef.current;
      for (const n of [7, -7]) {
        const near = addDays(f, n);
        if (!weeks.has(ymd(near))) void loadWeek(near).catch(() => {});
      }
    });
  }, [key, refresh]);

  React.useEffect(() => {
    if (!settingsCache) void loadSettings().then((s) => s && setSettings(s));
    const loadOut = () =>
      fetch("/api/autoscuole/appointments/out-of-availability", { cache: "no-store" })
        .then((r) => r.json().catch(() => null))
        .then((p) => {
          if (!p?.success || !Array.isArray(p.data)) return;
          const ids = (p.data as Array<{ id: string }>).map((x) => x.id);
          setOut((prev) => (prev.size === ids.length && ids.every((id) => prev.has(id)) ? prev : new Set(ids)));
        })
        .catch(() => {});
    void loadOut();
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      void refresh();
      void loadOut();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    const t = window.setInterval(onVisible, REFRESH_MS);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
      window.clearInterval(t);
    };
  }, [refresh]);

  /** Dopo un salvataggio: settimana in vista riletta subito, le altre in memoria alla prossima visita. */
  const reloadAfterChange = React.useCallback(async () => {
    const k = ymd(fromRef.current);
    for (const key of [...weeks.keys()]) if (key !== k) {
      weeks.delete(key);
      signatures.delete(key);
    }
    await refresh(true);
  }, [refresh]);

  return { week, settings, error, outsideIds, refresh, reloadAfterChange };
}

