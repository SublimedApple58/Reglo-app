"use server";

import { formatError } from "@/lib/utils";
import { requireAulaOwner } from "@/lib/aula/access";
import {
  keepTheoryLesson,
  restoreTheoryLesson,
  saveTheoryLesson,
} from "@/lib/autoscuole/quiz-theory-company";

/**
 * REG-978 piano 006, fase 3 — la modifica delle lezioni di Reglo si fa da
 * Aula, sul tema: «Salva» (nasce o si aggiorna la copia dell'autoscuola),
 * «Ripristina l'originale», «Tieni la mia». Solo il titolare, con Aula accesa;
 * il modulo Teoria non serve. Logica in `lib/autoscuole/quiz-theory-company.ts`.
 */

async function run<T>(fn: () => Promise<T>) {
  try {
    return { success: true as const, data: await fn() };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

export async function saveAulaTheoryLesson(input: { topicId: string; blocks: unknown[] }) {
  return run(async () => {
    const { membership } = await requireAulaOwner();
    return saveTheoryLesson(membership.companyId, membership.userId, input);
  });
}

export async function restoreAulaTheoryLesson(input: { topicId: string }) {
  return run(async () => {
    const { membership } = await requireAulaOwner();
    return restoreTheoryLesson(membership.companyId, input);
  });
}

export async function keepAulaTheoryLesson(input: { topicId: string }) {
  return run(async () => {
    const { membership } = await requireAulaOwner();
    return keepTheoryLesson(membership.companyId, input);
  });
}
