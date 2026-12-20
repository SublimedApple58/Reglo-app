"use client";

import * as React from "react";

/**
 * Cache della GET `/api/autoscuole/instructors/overview` (email e malattie/ferie
 * di tutti gli istruttori). Parte presto (`prefetchInstructorsOverview`, anche
 * dall'apertura delle Impostazioni) e la condividono lista, scheda e schede
 * Malattia/Ferie: un solo giro di rete, niente skeleton tra una vista e l'altra.
 */

export type AbsenceKind = "sick_leave" | "ferie";
type Block = { id: string; instructorId: string; startsAt: string; endsAt: string; reason: AbsenceKind };
export type Overview = { emails: Record<string, string | null>; blocks: Block[] };

/** Periodo = blocchi giornalieri contigui (come le schede di prima). */
export type AbsencePeriod = {
  ids: string[];
  kind: AbsenceKind;
  start: string;
  end: string;
  /** Orario d'inizio del primo giorno (mezza giornata), null = giornata intera. */
  time: string | null;
};

let data: Overview | null = null;
let inflight: Promise<Overview | null> | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

export function prefetchInstructorsOverview(force = false): Promise<Overview | null> {
  if (inflight) return inflight;
  if (data && !force) return Promise.resolve(data);
  inflight = fetch("/api/autoscuole/instructors/overview", { cache: "no-store" })
    .then((r) => r.json())
    .then((res) => {
      if (res?.success && res.data) {
        data = res.data as Overview;
        notify();
      }
      return data;
    })
    .catch(() => data)
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

export const refreshInstructorsOverview = () => prefetchInstructorsOverview(true);

export function useInstructorsOverview(): Overview | null {
  const [, bump] = React.useReducer((n: number) => n + 1, 0);
  React.useEffect(() => {
    listeners.add(bump);
    void prefetchInstructorsOverview();
    return () => {
      listeners.delete(bump);
    };
  }, []);
  return data;
}

const pad2 = (n: number) => String(n).padStart(2, "0");
export const ymd = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

export function periodsOf(overview: Overview | null, instructorId: string, kind?: AbsenceKind): AbsencePeriod[] {
  if (!overview) return [];
  const blocks = overview.blocks
    .filter((b) => b.instructorId === instructorId && (!kind || b.reason === kind))
    .map((b) => {
      const s = new Date(b.startsAt);
      const minutes = s.getHours() * 60 + s.getMinutes();
      return { id: b.id, kind: b.reason, iso: ymd(s), time: minutes > 0 ? `${pad2(s.getHours())}:${pad2(s.getMinutes())}` : null };
    })
    .sort((a, b) => a.iso.localeCompare(b.iso));
  const out: AbsencePeriod[] = [];
  for (const b of blocks) {
    const last = out[out.length - 1];
    if (last && last.kind === b.kind) {
      const next = new Date(last.end + "T00:00:00");
      next.setDate(next.getDate() + 1);
      if (ymd(next) === b.iso) {
        last.end = b.iso;
        last.ids.push(b.id);
        continue;
      }
    }
    out.push({ ids: [b.id], kind: b.kind, start: b.iso, end: b.iso, time: b.time });
  }
  return out;
}

const MONTHS = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
const parts = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return { y, m: m - 1, d };
};
export const dayMonth = (iso: string) => {
  const p = parts(iso);
  return `${p.d} ${MONTHS[p.m]}`;
};
const daysBetween = (a: string, b: string) =>
  Math.round((new Date(b + "T00:00:00").getTime() - new Date(a + "T00:00:00").getTime()) / 86_400_000) + 1;

/** «Oggi, 20 dicembre» · «7 – 9 gennaio» · «30 dicembre – 2 gennaio». */
export function periodTitle(p: { start: string; end: string }, todayIso = ymd(new Date())): string {
  if (p.start === p.end) return p.start === todayIso ? `Oggi, ${dayMonth(p.start)}` : dayMonth(p.start);
  const a = parts(p.start);
  const b = parts(p.end);
  if (a.m === b.m && a.y === b.y) return `${a.d} – ${b.d} ${MONTHS[b.m]}`;
  return `${dayMonth(p.start)} – ${dayMonth(p.end)}`;
}

/** «Giornata intera» · «Dalle 14:00 del 7 gennaio · 3 giorni». */
export function periodDetail(p: { start: string; end: string; time: string | null }): string {
  const n = daysBetween(p.start, p.end);
  const head = p.time ? `Dalle ${p.time}${n > 1 ? ` del ${dayMonth(p.start)}` : ""}` : "Giornata intera";
  return n > 1 ? `${head} · ${n} giorni` : head;
}

/** Riga della lista: l'assenza in corso o la prossima. */
export function nextAbsenceLabel(overview: Overview | null, instructorId: string, todayIso = ymd(new Date())): string {
  const next = periodsOf(overview, instructorId).find((p) => p.end >= todayIso);
  if (!next) return "";
  const what = next.kind === "ferie" ? "Ferie" : "Malattia";
  if (next.start <= todayIso) {
    if (next.end === todayIso) return `${what} oggi`;
    return `${what} fino al ${dayMonth(next.end)}`;
  }
  if (next.start === next.end) return `${what} il ${dayMonth(next.start)}`;
  return `${what} dal ${dayMonth(next.start)} al ${dayMonth(next.end)}`;
}
