"use client";

/**
 * Cache dei dati dell'Agenda v3, in un modulo leggero (niente React, niente
 * modello) così la pagina può avviare le richieste PRIMA che arrivi il codice
 * dell'Agenda: `prefetchAgenda()` parte dal guscio delle schede.
 *
 * Tutto passa da GET in parallelo. Le server action di Next si mettono in fila
 * una dietro l'altra: al ricaricare ce n'erano sette e le disponibilità
 * arrivavano dopo 4 s (riscontro di Tiziano, 20/12/2026).
 * - `/api/autoscuole/agenda/bootstrap` (guide, allievi, istruttori, veicoli…);
 * - `/api/autoscuole/agenda/availability` (fasce degli istruttori; se il ruolo
 *   non la può leggere si torna alla server action di prima);
 * - `/api/autoscuole/settings` («Aspetto agenda», ordine colonne…).
 */

import type { AgendaBootstrapPayload } from "@/components/pages/Autoscuole/AutoscuoleAgendaPage";
import {
  getInstructorAvailabilityForAgenda,
  type AgendaAvailabilityRange,
} from "@/lib/actions/autoscuole.actions";
import type { getAutoscuolaSettings } from "@/lib/actions/autoscuole-settings.actions";

export type AvailabilityRow = {
  instructorId: string;
  instructorName: string;
  days: Record<string, AgendaAvailabilityRange[]>;
};
export type AgendaSettings = NonNullable<Awaited<ReturnType<typeof getAutoscuolaSettings>>["data"]>;
export type WeekData = { boot: AgendaBootstrapPayload; availability: AvailabilityRow[] };

export const ymd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

export const weeks = new Map<string, WeekData>();
const signatures = new Map<string, string>();
const inflight = new Map<string, Promise<WeekData>>();

/** Firma dei dati senza `meta` (che cambia a ogni risposta). */
const signature = (w: WeekData) => {
  const { meta: _meta, ...rest } = w.boot; // eslint-disable-line @typescript-eslint/no-unused-vars
  return JSON.stringify([rest, w.availability]);
};

const getJson = (url: string) =>
  fetch(url, { cache: "no-store" }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }));

async function fetchAvailability(from: Date, to: Date): Promise<AvailabilityRow[]> {
  const range = { from: ymd(from), to: ymd(to) };
  const r = await getJson(`/api/autoscuole/agenda/availability?${new URLSearchParams(range).toString()}`).catch(() => null);
  if (r?.body?.success && Array.isArray(r.body.data)) return r.body.data as AvailabilityRow[];
  // la GET è solo per il titolare: per gli altri ruoli resta la server action
  if (r?.status === 403) {
    const res = await getInstructorAvailabilityForAgenda(range);
    return res.success && res.data ? res.data : [];
  }
  return [];
}

async function fetchWeek(from: Date): Promise<WeekData> {
  const to = addDays(from, 7);
  const qs = new URLSearchParams({ from: from.toISOString(), to: to.toISOString(), limit: "500", officeNotes: "1" });
  const [boot, availability] = await Promise.all([
    getJson(`/api/autoscuole/agenda/bootstrap?${qs.toString()}`).then(({ body }) => {
      const p = body as { success?: boolean; data?: AgendaBootstrapPayload; message?: string } | null;
      if (!p?.success || !p.data) throw new Error(p?.message ?? "Impossibile caricare l'agenda.");
      return p.data;
    }),
    fetchAvailability(from, to),
  ]);
  return { boot, availability };
}

/** Carica (o riusa la richiesta in corso) e aggiorna la cache. */
export function loadWeek(from: Date, force = false): Promise<WeekData> {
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

/** Dopo un salvataggio: si tengono solo i dati della settimana `keep`. */
export function dropWeeksExcept(keep: string) {
  for (const k of [...weeks.keys()]) if (k !== keep) {
    weeks.delete(k);
    signatures.delete(k);
  }
}

export let settingsCache: AgendaSettings | null = null;
let settingsPromise: Promise<AgendaSettings | null> | null = null;
export function loadSettings() {
  settingsPromise ??= getJson("/api/autoscuole/settings")
    .then(({ body }) => (settingsCache = body?.success && body.data ? (body.data as AgendaSettings) : null))
    .catch(() => null);
  return settingsPromise;
}

const settingsListeners = new Set<(s: AgendaSettings) => void>();
export function onSettings(cb: (s: AgendaSettings) => void) {
  settingsListeners.add(cb);
  return () => void settingsListeners.delete(cb);
}
/** Dopo un salvataggio in «Aspetto»: l'Agenda prende le preferenze nuove senza ricaricare la pagina. */
export async function refreshSettings() {
  const r = await getJson("/api/autoscuole/settings").catch(() => null);
  if (!r?.body?.success || !r.body.data) return;
  settingsCache = r.body.data as AgendaSettings;
  settingsPromise = Promise.resolve(settingsCache);
  settingsListeners.forEach((cb) => cb(settingsCache!));
}

/* ── avvio anticipato ──────────────────────────────────────────────────── */

const FILTERS_KEY = "reglo-agenda-v3-filters";
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const mondayOf = (d: Date) => addDays(startOfDay(d), -((d.getDay() + 6) % 7));
const weekStartFor = (d: Date) => (d.getDay() === 0 ? addDays(startOfDay(d), 1) : mondayOf(d));

/**
 * La settimana che l'Agenda aprirà, calcolata come fa la pagina (`?date=`,
 * telefono = Giorno, «7 giorni da oggi» dai filtri salvati). Le richieste partono
 * subito e la pagina le ritrova in corso.
 */
export function prefetchAgenda() {
  if (typeof window === "undefined") return;
  try {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(new URLSearchParams(window.location.search).get("date") ?? "");
    const anchor = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : startOfDay(new Date());
    let rolling = false;
    try {
      rolling = (JSON.parse(window.localStorage.getItem(FILTERS_KEY) ?? "{}") as { weekMode?: string }).weekMode === "rolling";
    } catch {
      /* niente filtri salvati */
    }
    const day = window.innerWidth < 760;
    const from = day ? mondayOf(anchor) : rolling ? startOfDay(anchor) : weekStartFor(anchor);
    if (!weeks.has(ymd(from))) void loadWeek(from).catch(() => {});
    void loadSettings();
  } catch {
    /* il prefetch è solo un anticipo: la pagina carica comunque */
  }
}

/* ── zoom delle ore ────────────────────────────────────────────────────── */

/** Altezza di un'ora al 100%. */
export const HOUR_PX = 64;
/** I livelli dello zoom (px l'ora): compatto, normale, veicolo da 50 minuti in su, veicolo da 45. */
export const HOUR_LEVELS = [45, 64, 77, 86];
/** Il livello più vicino, a rapporto: salire e scendere si sentono uguali. */
export const nearestLevel = (px: number) => HOUR_LEVELS.reduce((a, b) => (Math.abs(Math.log(b / px)) < Math.abs(Math.log(a / px)) ? b : a));
/** Il livello dopo (`dir` 1) o prima (−1); agli estremi resta lì. */
export const nextLevel = (px: number, dir: 1 | -1) =>
  HOUR_LEVELS[Math.min(HOUR_LEVELS.length - 1, Math.max(0, HOUR_LEVELS.indexOf(nearestLevel(px)) + dir))];

/* ── impalcatura dell'ultima visita, per lo skeleton ───────────────────── */

/** Impalcatura della griglia: colonne, ore, altezza dell'ora e nomi (che danno la larghezza alle testate). */
export type AgendaLayout = { n: number; h0: number; h1: number; hh?: number; names?: string[] };
const LAYOUT_KEY = "reglo-agenda-v3-layout";
const DEFAULT_LAYOUT: AgendaLayout = { n: 4, h0: 7, h1: 21, hh: 64 };
export function rememberLayout(l: AgendaLayout) {
  try {
    if (l.n > 0) window.localStorage.setItem(LAYOUT_KEY, JSON.stringify(l));
  } catch {
    /* solo una comodità */
  }
}
export function lastLayout(): AgendaLayout {
  try {
    const p = JSON.parse(window.localStorage.getItem(LAYOUT_KEY) ?? "null") as Partial<AgendaLayout> | null;
    const ok = (v: unknown, lo: number, hi: number) => typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi;
    if (p && ok(p.n, 1, 40) && ok(p.h0, 0, 23) && ok(p.h1, 1, 24) && p.h1! > p.h0!)
      return {
        n: p.n!,
        h0: p.h0!,
        h1: p.h1!,
        hh: ok(p.hh, 24, 200) ? p.hh : 64,
        names: Array.isArray(p.names) ? p.names.filter((x): x is string => typeof x === "string").slice(0, 40) : undefined,
      };
  } catch {
    /* niente in memoria */
  }
  return DEFAULT_LAYOUT;
}

/* ── colonne della griglia (Grid.tsx e AgendaSkeleton.tsx) ─────────────── */

/** Larghezza minima di una colonna: Settimana, Giorno; e la colonna delle ore. */
export const CW_WEEK = 93;
export const CW_DAY = 184;
export const HCW = 52;
/** Settimana: il respiro fra un giorno e l'altro, col filo verticale in mezzo (`--dgap`). */
export const DAY_GAP = 20;
/** Il giorno per esteso è il titolo del gruppo in Settimana; con un istruttore solo la colonna è stretta. */
const DAY_NAMES = ["Domenica", "Lunedì", "Martedì", "Mercoledì", "Giovedì", "Venerdì", "Sabato"];
export const dayName = (d: Date, long = true) => (long ? DAY_NAMES[d.getDay()] : DAY_NAMES[d.getDay()].slice(0, 3));

/**
 * Colonne sempre intere dentro il contenitore: la larghezza minima cresce quanto
 * basta perché ce ne stiano un numero tondo. Arrotonda a 1/64 px (l'unità del
 * layout del browser), così la somma non sborda mai. `perDay` = istruttori per
 * giorno in Settimana: conta anche i respiri fra i giorni che stanno in vista.
 */
/** `total` (agenda Impegni, REG-1005): le colonne sono poche e riempiono la larghezza invece di lasciare un vuoto. */
export function fitColumns(view: HTMLElement, min: number, perDay = 0, total = 0) {
  const room = view.clientWidth - HCW;
  if (room <= 0) return;
  const gaps = (n: number) => (perDay > 0 ? Math.floor((n - 1) / perDay) * DAY_GAP : 0);
  let n = Math.max(1, Math.floor(room / min));
  while (n > 1 && n * min + gaps(n) > room) n -= 1;
  if (total > 0) n = Math.min(n, total);
  view.style.setProperty("--fit", `${Math.floor(((room - gaps(n)) / n) * 64) / 64}px`);
}
