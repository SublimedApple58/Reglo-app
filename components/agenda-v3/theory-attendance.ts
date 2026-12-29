"use client";

/**
 * REG-1004 — presenti delle lezioni teoriche nell'agenda v3 (creazione e pannello).
 * Elenco per la scelta: prima chi è già spuntato (all'apertura), poi gli allievi in fase
 * Teoria, poi gli altri; i patentati in fondo. Dentro ogni gruppo in ordine di nome.
 */

import type { TheoryLessonAttendance } from "@/lib/autoscuole/theory-attendance";
import { licensePathPhrase } from "@/lib/autoscuole/license";
import { formatStudentName, type StudentNameOrder } from "@/lib/autoscuole/student-name-order";
import type { Boot } from "./panel-kit";

export type PickStudent = { id: string; name: string; sub?: string };

const rank = (phase: string | null | undefined) => (phase === "TEORIA" ? 0 : phase === "PATENTATO" ? 2 : 1);

export function theoryStudentList(
  boot: Boot,
  nameOrder: StudentNameOrder,
  selectedAtOpen: string[],
  fromQuiz: Set<string> = new Set(),
): PickStudent[] {
  const first = new Set(selectedAtOpen);
  return boot.students
    .map((st) => ({
      id: st.id,
      name: formatStudentName(st, nameOrder),
      sub: fromQuiz.has(st.id) ? "Dal quiz in aula" : licensePathPhrase(st.licenseCategory, st.transmission) || undefined,
      r: first.has(st.id) ? -1 : rank(st.studentPhase),
    }))
    .sort((a, b) => a.r - b.r || a.name.localeCompare(b.name, "it"))
    .map(({ r: _r, ...x }) => x);
}

export const presentLabel = (ids: string[], nameOf: (id: string) => string) =>
  ids.length === 0 ? null : ids.length <= 2 ? ids.map(nameOf).join(", ") : `${nameOf(ids[0])} e altri ${ids.length - 1}`;

/* Presenti di una lezione: una GET per blocco, tenuta in cache (riaprendo ci sono già). */
const cache = new Map<string, { data?: TheoryLessonAttendance | null; inflight?: Promise<TheoryLessonAttendance | null> }>();

export function loadTheoryAttendance(blockId: string, force = false): Promise<TheoryLessonAttendance | null> {
  const e = cache.get(blockId) ?? {};
  cache.set(blockId, e);
  if (e.inflight && !force) return e.inflight;
  if (e.data !== undefined && !force) return Promise.resolve(e.data);
  e.inflight = fetch(`/api/autoscuole/theory-lessons/${blockId}/attendance`, { cache: "no-store" })
    .then((r) => r.json().catch(() => null))
    .then((r: { success?: boolean; data?: TheoryLessonAttendance } | null) => (e.data = r?.success && r.data ? r.data : null))
    .catch(() => (e.data = null))
    .finally(() => {
      e.inflight = undefined;
    });
  return e.inflight;
}

export const cachedTheoryAttendance = (blockId: string) => cache.get(blockId)?.data;
export const setTheoryAttendance = (blockId: string, data: TheoryLessonAttendance | null) => cache.set(blockId, { data });

export type RollGroups = { inRoom: string[]; going: string[]; others: string[] };

/** I gruppi all'apertura (puro): chi è nel registro, chi ha detto «ci sarò», gli altri nell'ordine dato. */
export function rollGroups(att: TheoryLessonAttendance, list: PickStudent[]): RollGroups {
  const inRoom = att.rows.map((r) => r.studentId);
  const inSet = new Set(inRoom);
  const going = att.going.map((g) => g.studentId).filter((id) => !inSet.has(id));
  const taken = new Set([...inRoom, ...going]);
  return { inRoom, going, others: list.map((x) => x.id).filter((id) => !taken.has(id)) };
}
