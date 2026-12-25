"use client";

/**
 * Road v2 (piano 005) — cache dei dati delle viste, per la fluidità.
 *
 * - `peek(key)`: l'ultimo dato arrivato per quella chiave (o `undefined`).
 *   Una vista che si apre con il dato già in mano lo mostra subito, senza
 *   skeleton, e intanto lo rinfresca.
 * - `load(key, fetcher)`: una sola richiesta in volo per chiave; il risultato
 *   resta in cache (lo stesso oggetto, se non è cambiato niente). Gli errori non restano: la volta dopo si riprova.
 * - `prefetchRoad()`: all'apertura di Road, in parallelo e a pagina ferma,
 *   partono le GET delle altre schede (Oggi, Storico e Punti critici predefiniti, Percorsi).
 *
 * La cache vive nel modulo: cambia solo con il ricaricamento della pagina o
 * con `forget` (dopo una scrittura).
 */

import { roadApi } from "@/lib/autoscuole/road/client";
import { getAutoscuolaInstructors, getAutoscuolaStudentsList, getAutoscuolaVehicles } from "@/lib/actions/autoscuole.actions";

const store = new Map<string, unknown>();
const inflight = new Map<string, Promise<unknown>>();

export function peek<T>(key: string): T | undefined {
  return store.get(key) as T | undefined;
}

export function load<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
  const running = inflight.get(key) as Promise<T> | undefined;
  if (running) return running;
  const p = fetcher()
    .then((v) => {
      // se non è cambiato niente resta l'oggetto di prima: né l'elenco né la mappa si ridisegnano
      const was = store.get(key) as T | undefined;
      if (was !== undefined && JSON.stringify(was) === JSON.stringify(v)) return was;
      store.set(key, v);
      return v;
    })
    .finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

export function remember<T>(key: string, value: T): T {
  store.set(key, value);
  return value;
}

export function forget(prefix: string) {
  for (const k of [...store.keys()]) if (k.startsWith(prefix)) store.delete(k);
}

/* ── chiavi e caricatori condivisi ──────────────────────────────────────── */

export const TODAY_KEY = "today";
export const LIVE_KEY = "live";
export const sessionKey = (id: string) => `session:${id}`;
export const ROUTES_KEY = "routes:all";
export const HISTORY_PAGE = 20;

export type HistoryFilters = { days: string; instructorId: string | null; studentId: string | null };

export const historyKey = (f: HistoryFilters) => `history:${f.days}:${f.instructorId ?? ""}:${f.studentId ?? ""}`;

export function historyParams(f: HistoryFilters) {
  return {
    from: f.days === "all" ? null : new Date(Date.now() - Number(f.days) * 86_400_000).toISOString(),
    instructorId: f.instructorId,
    studentId: f.studentId,
    limit: HISTORY_PAGE,
  };
}

/** Di quanto l'orologio del server è avanti sul nostro: il «segnale perso» si conta col suo. */
let skew = 0;
export const serverNow = () => Date.now() + skew;
export const loadLive = () =>
  load(LIVE_KEY, async () => {
    const d = await roadApi.live();
    skew = new Date(d.now).getTime() - Date.now();
    return d;
  });
export const loadSession = (id: string) => load(sessionKey(id), () => roadApi.session(id));
/** Il dettaglio di una guida, chiesto in anticipo (mouse sulla riga, guida prima e dopo). */
export const warmSession = (id: string | undefined) => {
  if (id && !peek(sessionKey(id))) void loadSession(id).catch(() => undefined);
};

/* punti critici */
export type HotspotFilters = { days: string; instructorId: string | null; license: string | null; kind: string | null };
export const DEFAULT_HOTSPOT_FILTERS: HotspotFilters = { days: "90", instructorId: null, license: null, kind: null };
export const hotspotsKey = (f: HotspotFilters) => `hotspots:${[f.days, f.instructorId, f.license, f.kind].map((x) => x ?? "").join(":")}`;
export const hotspotParams = (f: HotspotFilters) => ({
  from: new Date(Date.now() - Number(f.days) * 86_400_000).toISOString(),
  instructorId: f.instructorId,
  license: f.license,
  kind: f.kind,
});
export const loadHotspots = (f: HotspotFilters) => load(hotspotsKey(f), () => roadApi.hotspots(hotspotParams(f)));

export const loadToday = () => load(TODAY_KEY, () => roadApi.today());
export const loadRoutes = () => load(ROUTES_KEY, () => roadApi.examRoutes(undefined, { archived: true }));
export const loadHistory = (f: HistoryFilters) => load(historyKey(f), () => roadApi.history(historyParams(f)));

/* ── scelte dei filtri (istruttori, allievi, patenti) ────────────────────── */

export type RoadOption = { value: string; label: string };

export const loadInstructorOptions = () =>
  load<RoadOption[]>("opt:instructors", async () => {
    const res = await getAutoscuolaInstructors();
    return res.success && res.data ? res.data.map((i) => ({ value: i.id, label: i.name })) : [];
  });

export const loadStudentOptions = () =>
  load<RoadOption[]>("opt:students", async () => {
    const res = await getAutoscuolaStudentsList();
    return res.success
      ? [...res.data].sort((a, b) => a.name.localeCompare(b.name, "it")).map((s) => ({ value: s.id, label: s.name }))
      : [];
  });

/** Patenti dalle categorie dei veicoli (filtro dei punti critici). */
export const loadLicenseOptions = () =>
  load<RoadOption[]>("opt:licenses", async () => {
    const res = await getAutoscuolaVehicles();
    if (!res.success || !res.data) return [];
    const cats = [...new Set(res.data.map((v) => v.licenseCategory).filter(Boolean) as string[])].sort();
    return cats.map((c) => ({ value: c, label: `Patente ${c}` }));
  });

let prefetched = false;
/** Le GET delle schede di Road, avviate presto e in parallelo (una volta per pagina). */
export function prefetchRoad() {
  if (prefetched || typeof window === "undefined") return;
  prefetched = true;
  void loadLive().catch(() => undefined);
  void loadToday().catch(() => undefined);
  void loadHotspots(DEFAULT_HOTSPOT_FILTERS).catch(() => undefined);
  void loadRoutes().catch(() => undefined);
  void loadHistory({ days: "30", instructorId: null, studentId: null }).catch(() => undefined);
}
