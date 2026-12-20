"use client";

/**
 * Allievi v2, scheda allievo — dati del profilo (`GET /api/autoscuole/students/:id/profile`),
 * in cache per allievo.
 *
 * Fluidità: il caricamento parte già al passaggio del mouse sulla riga e al
 * tocco, prima della transizione; tornando su un allievo già aperto la scheda è
 * subito piena e si riallinea sotto senza toccare lo schermo se non cambia niente.
 */

import * as React from "react";

import type { StudentProfile } from "./profile-model";

type Entry = { data: StudentProfile | null; sig: string | null; inflight: Promise<StudentProfile | null> | null; failed: boolean };

const profiles = new Map<string, Entry>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

const entry = (id: string) => {
  let e = profiles.get(id);
  if (!e) {
    e = { data: null, sig: null, inflight: null, failed: false };
    profiles.set(id, e);
  }
  return e;
};

export function loadProfile(id: string, force = false): Promise<StudentProfile | null> {
  const e = entry(id);
  if (e.inflight && !force) return e.inflight;
  const p = fetch(`/api/autoscuole/students/${id}/profile`, { cache: "no-store" })
    .then(async (r) => {
      const body = (await r.json().catch(() => null)) as { success?: boolean; data?: StudentProfile } | null;
      return r.ok && body?.success && body.data ? body.data : null;
    })
    .catch(() => null)
    .then((data) => {
      if (data) {
        const sig = JSON.stringify(data);
        e.failed = false;
        if (sig !== e.sig) {
          e.data = data;
          e.sig = sig;
        }
      } else if (!e.data) {
        e.failed = true;
      }
      emit();
      return e.data;
    })
    .finally(() => {
      if (e.inflight === p) e.inflight = null;
    });
  e.inflight = p;
  return p;
}

/** Al passaggio sulla riga: una volta sola finché i dati sono freschi. */
export function prefetchProfile(id: string) {
  const e = profiles.get(id);
  if (e?.inflight || e?.data) return;
  void loadProfile(id);
}

/** Modifica locale dopo un salvataggio andato bene. */
export function patchProfile(id: string, fn: (p: StudentProfile) => StudentProfile) {
  const e = profiles.get(id);
  if (!e?.data) return;
  e.data = fn(e.data);
  e.sig = JSON.stringify(e.data);
  emit();
}

export function useStudentProfile(id: string | null) {
  const [, setTick] = React.useState(0);
  React.useEffect(() => {
    const l = () => setTick((t) => t + 1);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
  // ogni apertura rilegge: la cache si mostra subito, il nuovo arriva sotto
  React.useEffect(() => {
    if (id) void loadProfile(id, Boolean(profiles.get(id)?.data));
  }, [id]);
  const e = id ? profiles.get(id) : undefined;
  const reload = React.useCallback(() => (id ? loadProfile(id, true) : Promise.resolve(null)), [id]);
  return { profile: e?.data ?? null, failed: Boolean(e?.failed && !e.data), reload };
}
