"use server";

import { formatError } from "@/lib/utils";
import { requireServiceAccess } from "@/lib/service-access";
import { isOwner } from "@/lib/autoscuole/roles";
import { isTheoryEnabled, normalizeCompanyServices } from "@/lib/services";
import {
  keepTheoryLesson,
  restoreTheoryLesson,
  saveTheoryLesson,
  theoryLessonEditor,
  theoryLessonsForCompany,
} from "@/lib/autoscuole/quiz-theory-company";

// Impostazioni › Lezioni di teoria (REG-978 fase 9): il titolare riscrive i
// temi con le parole dell'autoscuola. Logica in
// `lib/autoscuole/quiz-theory-company.ts`. Piano: plans/quiz/004-teoria-lezioni.md.

async function requireOwnerWithTheory() {
  const context = await requireServiceAccess("AUTOSCUOLE");
  if (!isOwner(context.membership.autoscuolaRole)) throw new Error("Operazione non consentita.");
  if (!isTheoryEnabled(normalizeCompanyServices(context.company.services))) throw new Error("Il modulo Teoria non è attivo.");
  return context;
}

async function run<T>(fn: () => Promise<T>) {
  try {
    return { success: true as const, data: await fn() };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

export async function getTheoryLessons() {
  return run(async () => {
    const { membership } = await requireOwnerWithTheory();
    return theoryLessonsForCompany(membership.companyId);
  });
}

export async function getTheoryLessonEditor(topicId: string) {
  return run(async () => {
    const { membership } = await requireOwnerWithTheory();
    return theoryLessonEditor(membership.companyId, topicId);
  });
}

export async function saveTheoryLessonCopy(input: { topicId: string; blocks: unknown[] }) {
  return run(async () => {
    const { membership } = await requireOwnerWithTheory();
    return saveTheoryLesson(membership.companyId, membership.userId, input);
  });
}

export async function restoreTheoryLessonOriginal(input: { topicId: string }) {
  return run(async () => {
    const { membership } = await requireOwnerWithTheory();
    return restoreTheoryLesson(membership.companyId, input);
  });
}

export async function keepTheoryLessonCopy(input: { topicId: string }) {
  return run(async () => {
    const { membership } = await requireOwnerWithTheory();
    return keepTheoryLesson(membership.companyId, input);
  });
}
