"use client";

/**
 * Dati dell'Agenda v3: le stesse fonti dell'Agenda di oggi (vedi `agenda-cache.ts`,
 * dove stanno cache e richieste, avviabili prima del codice della pagina).
 *
 * Fluidità: ogni settimana vista resta in memoria e le due vicine si caricano
 * in anticipo, così frecce e «Oggi» non aspettano mai la rete. I rinfreschi
 * (ritorno sulla scheda, ogni minuto) sono silenziosi e non toccano lo stato
 * se i dati non sono cambiati: niente ridisegno di tutte le colonne.
 * Al primo caricamento la settimana si mostra insieme alle impostazioni
 * («Aspetto agenda»), così i colori dei blocchi non cambiano sotto gli occhi.
 */

import * as React from "react";
import {
  addDays,
  dropWeeksExcept,
  loadSettings,
  loadWeek,
  onSettings,
  settingsCache,
  weeks,
  ymd,
  type AgendaSettings,
  type WeekData,
} from "./agenda-cache";

export type { AgendaSettings, AvailabilityRow, WeekData } from "./agenda-cache";

const REFRESH_MS = 60_000;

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
    return Promise.all([loadWeek(f, force), settingsCache ? null : loadSettings()])
      .then(([w, st]) => {
        if (st) setSettings((prev) => prev ?? st);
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

  React.useEffect(() => onSettings(setSettings), []);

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
    dropWeeksExcept(k);
    await refresh(true);
  }, [refresh]);

  return { week, settings, error, outsideIds, refresh, reloadAfterChange };
}

