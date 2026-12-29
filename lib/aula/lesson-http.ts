import "server-only";

import { NextResponse } from "next/server";
import { ZodError, type ZodTypeAny, type z } from "zod";
import { requireAulaTeacher } from "@/lib/aula/access";
import { isOwner } from "@/lib/autoscuole/roles";
import { LessonError, type AulaTeacher } from "@/lib/aula/lesson-session";
import { mark, stepTimingHeader, withStepTiming } from "@/lib/aula/step-timing";

/**
 * Lezioni v2 — involucro comune delle route `/api/aula/lesson/*` della console di Aula: accesso del docente,
 * corpo validato con Zod, errori sempre con `code` (spec 009 §7). Dati da GET in parallelo, non server action.
 */

const FIXED: Record<string, number> = {
  USER_NOT_AUTHENTICATED: 401,
  AULA_NOT_ENABLED: 403,
  SERVICE_NOT_ACTIVE: 403,
  FORBIDDEN: 403,
  REDIS_UNAVAILABLE: 503,
  AULA_CODE_EXHAUSTED: 503,
};

export function lessonErrorResponse(error: unknown) {
  if (error instanceof LessonError) {
    return NextResponse.json(
      { success: false, code: error.code, message: error.code, ...error.extra },
      { status: error.status },
    );
  }
  if (error instanceof ZodError) {
    return NextResponse.json({ success: false, code: "INVALID_INPUT", message: "INVALID_INPUT" }, { status: 400 });
  }
  const message = error instanceof Error ? error.message : String(error);
  const status = FIXED[message];
  if (status) {
    // In Aula «servizio spento» e «Aula non attiva» sono la stessa cosa per la console.
    const code = message === "SERVICE_NOT_ACTIVE" ? "AULA_DISABLED" : message === "AULA_NOT_ENABLED" ? "AULA_DISABLED" : message;
    return NextResponse.json({ success: false, code, message: code }, { status });
  }
  console.error("[aula-lesson]", error);
  return NextResponse.json({ success: false, code: "INTERNAL", message: "INTERNAL" }, { status: 500 });
}

export async function requireLessonTeacher(): Promise<AulaTeacher> {
  const { membership } = await requireAulaTeacher();
  return {
    userId: membership.userId,
    companyId: membership.companyId,
    isOwner: membership.role === "admin" || isOwner(membership.autoscuolaRole),
  };
}

export async function readJson<S extends ZodTypeAny>(request: Request, schema: S): Promise<z.output<S>> {
  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  return schema.parse(body);
}

/** Esegue la route col docente; ogni risposta `{ success: true, data }`, ogni errore con `code`. */
export async function lessonRoute<T>(run: (teacher: AulaTeacher) => Promise<T>, opts: { log?: string } = {}) {
  return withStepTiming(async () => {
    try {
      const teacher = await requireLessonTeacher();
      mark("auth");
      const data = await run(teacher);
      const timing = stepTimingHeader();
      if (opts.log) console.log(`[aula-timing] ${opts.log} ${timing}`);
      return NextResponse.json(
        { success: true, data },
        { headers: { "Cache-Control": "no-store", "Server-Timing": timing } },
      );
    } catch (error) {
      if (opts.log) console.log(`[aula-timing] ${opts.log} errore ${stepTimingHeader()}`);
      return lessonErrorResponse(error);
    }
  });
}
