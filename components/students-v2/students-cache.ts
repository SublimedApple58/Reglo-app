"use client";

/**
 * Allievi v2 — dati della lista: una GET (`/api/autoscuole/students/bootstrap`)
 * e «Da fare oggi» (`/api/autoscuole/fascicolo-todo`), in parallelo.
 *
 * La cache vive nel modulo, una per autoscuola: tornando sulla scheda Allievi la
 * lista è già lì (niente skeleton) e si aggiorna sotto senza toccare lo schermo
 * se non cambia niente. `prefetchStudents()` parte dal guscio delle schede,
 * insieme al codice della pagina.
 */

import * as React from "react";

import type { FascicoloTodo } from "@/lib/autoscuole/fascicolo/todo";
import type { StudentsBoot } from "./model";

type Entry<T> = { data: T | null; sig: string | null; inflight: Promise<T | null> | null };

const boots = new Map<string, Entry<StudentsBoot>>();
const todos = new Map<string, Entry<FascicoloTodo>>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

const entry = <T,>(map: Map<string, Entry<T>>, key: string) => {
  let e = map.get(key);
  if (!e) {
    e = { data: null, sig: null, inflight: null };
    map.set(key, e);
  }
  return e;
};

async function getJson<T>(url: string, pick: (body: unknown) => T | null): Promise<T | null> {
  const r = await fetch(url, { cache: "no-store" });
  const body: unknown = await r.json().catch(() => null);
  return r.ok ? pick(body) : null;
}

function load<T>(map: Map<string, Entry<T>>, key: string, url: string, pick: (b: unknown) => T | null, force: boolean) {
  const e = entry(map, key);
  // dopo un salvataggio una richiesta partita prima porterebbe i dati vecchi
  if (e.inflight && !force) return e.inflight;
  const p = getJson(url, pick)
    .catch(() => null)
    .then((data) => {
      if (data) {
        const sig = JSON.stringify(data);
        if (sig !== e.sig) {
          e.data = data;
          e.sig = sig;
          emit();
        }
      }
      return e.data;
    })
    .finally(() => {
      if (e.inflight === p) e.inflight = null;
    });
  e.inflight = p;
  return p;
}

const pickBoot = (b: unknown) => {
  const body = b as { success?: boolean; data?: StudentsBoot } | null;
  return body?.success && body.data ? body.data : null;
};
const pickTodo = (b: unknown) => (b as { todo?: FascicoloTodo } | null)?.todo ?? null;

// la consorziata senza Reglo legge i suoi allievi dal consorzio (vista ridotta)
export const loadBoot = (companyId: string, force = false, affiliate = false) =>
  load(boots, companyId, affiliate ? "/api/autoscuole/students/affiliate" : "/api/autoscuole/students/bootstrap", pickBoot, force);
export const loadTodo = (companyId: string, force = false) =>
  load(todos, companyId, "/api/autoscuole/fascicolo-todo", pickTodo, force);

/** Dal guscio delle schede: i dati partono insieme al codice della pagina. */
export function prefetchStudents(companyId: string | null | undefined, gestionale: boolean, affiliate = false) {
  if (typeof window === "undefined" || !companyId) return;
  if (!boots.get(companyId)?.inflight) void loadBoot(companyId, false, affiliate);
  if (gestionale && !todos.get(companyId)?.inflight) void loadTodo(companyId);
}

/** Modifica locale dopo un salvataggio andato bene (la risposta del server è già arrivata). */
export function patchBoot(companyId: string, fn: (b: StudentsBoot) => StudentsBoot) {
  const e = boots.get(companyId);
  if (!e?.data) return;
  e.data = fn(e.data);
  e.sig = JSON.stringify(e.data);
  emit();
}

function useCacheTick() {
  const [, setTick] = React.useState(0);
  React.useEffect(() => {
    const l = () => setTick((t) => t + 1);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
}

/**
 * Dati della lista per l'autoscuola attiva. Al montaggio rilegge sempre (la
 * cache si mostra subito); `failed` solo se non c'è niente da mostrare.
 */
export function useStudentsData(companyId: string | null, gestionale: boolean, affiliate = false) {
  useCacheTick();
  const [failed, setFailed] = React.useState(false);
  const [todoFailed, setTodoFailed] = React.useState(false);
  React.useEffect(() => {
    if (!companyId) return;
    void loadBoot(companyId, false, affiliate).then((d) => setFailed(!d));
    if (gestionale) void loadTodo(companyId).then((d) => setTodoFailed(!d));
  }, [companyId, gestionale, affiliate]);
  const boot = companyId ? boots.get(companyId)?.data ?? null : null;
  const todo = companyId && gestionale ? todos.get(companyId)?.data ?? null : null;
  const reload = React.useCallback(() => {
    if (!companyId) return;
    void loadBoot(companyId, true, affiliate).then((d) => setFailed(!d));
  }, [companyId, affiliate]);
  const reloadTodo = React.useCallback(() => {
    if (!companyId || !gestionale) return;
    void loadTodo(companyId, true).then((d) => setTodoFailed(!d));
  }, [companyId, gestionale]);
  return { boot, todo, failed: failed && !boot, todoFailed: todoFailed && !todo, reload, reloadTodo };
}

/* ── fasi dell'ultima visita, per lo skeleton (niente salti all'arrivo dei dati) ── */

export type TabStub = { v: string; label: string; right?: boolean };
const TABS_KEY = "reglo-students-v2-tabs";
export function rememberTabs(tabs: TabStub[]) {
  try {
    window.localStorage.setItem(TABS_KEY, JSON.stringify(tabs.map(({ v, label, right }) => ({ v, label, right }))));
  } catch {
    /* solo una comodità */
  }
}
export function lastTabs(): TabStub[] {
  try {
    const raw = JSON.parse(window.localStorage.getItem(TABS_KEY) ?? "null") as unknown;
    if (Array.isArray(raw)) {
      const list = raw.filter(
        (t): t is TabStub => !!t && typeof (t as TabStub).v === "string" && typeof (t as TabStub).label === "string",
      );
      if (list.length) return list.slice(0, 8);
    }
  } catch {
    /* niente in memoria */
  }
  return [{ v: "pratica", label: "Pratica" }];
}

/* La card in cima c'era all'ultima visita? Lo skeleton la disegna solo se sì: all'arrivo non si sposta niente. */
const LEAD_KEY = "reglo-students-v2-lead";
export function rememberLead(has: boolean) {
  try {
    window.localStorage.setItem(LEAD_KEY, has ? "1" : "0");
  } catch {
    /* solo una comodità */
  }
}
export function lastLead(): boolean {
  try {
    return window.localStorage.getItem(LEAD_KEY) === "1";
  } catch {
    return false;
  }
}

/* Le capsule-filtro (pronti, da pagare) dell'ultima visita, per disegnarle anche nello skeleton. */
const QUICK_KEY = "reglo-students-v2-quick";
export function rememberQuick(labels: string[]) {
  try {
    window.localStorage.setItem(QUICK_KEY, JSON.stringify(labels));
  } catch {
    /* solo una comodità */
  }
}
export function lastQuick(): string[] {
  try {
    const raw = JSON.parse(window.localStorage.getItem(QUICK_KEY) ?? "[]") as unknown;
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string").slice(0, 2) : [];
  } catch {
    return [];
  }
}
