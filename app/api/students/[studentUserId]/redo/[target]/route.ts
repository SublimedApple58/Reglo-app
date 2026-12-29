import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";

import { prisma } from "@/db/prisma";
import {
  MISSING_SNAPSHOT,
  REDO_NOTE_MAX,
  REDO_REASONS_MAX,
  isRedoTarget,
  redoAppTarget,
  redoMessage,
  redoReasonsFor,
  resolveRedoReasons,
} from "@/lib/autoscuole/fascicolo/redo";
import { redoContentOf } from "@/lib/autoscuole/fascicolo/redo-content";
import { withdrawLiveRedos } from "@/lib/autoscuole/fascicolo/redo-withdraw";
import { fetchFascicoloRows } from "@/lib/autoscuole/fascicolo/staff-rows";
import { PUSH_ONLY, notifyAutoscuolaUser } from "@/lib/autoscuole/notify";
import { firstNameOf } from "@/lib/autoscuole/student-checks/load-app-dossier";
import { guardGestionaleRoute } from "@/lib/gestionale/route-guard";
import { resolveStudentAccess } from "@/lib/gestionale/student-access";
import { syncTodoAfterChange } from "@/lib/autoscuole/fascicolo/todo-notifications";

/**
 * REG-865 — «Chiedi di rifare»: la segreteria rimanda indietro una voce del
 * fascicolo (foto, firma, documento, certificato medico) con motivi rapidi e
 * una nota. Solo a modulo Gestionale acceso; solo titolare e admin, mai
 * l'allievo su di sé né l'istruttore.
 *
 *   PUT    { reasons?: string[], note?: string }  → rimanda la voce (sostituisce una richiesta già aperta)
 *   DELETE                                         → la segreteria ci ha ripensato
 *
 * Piano gestionale/012: per un già iscritto «non disturbarli» col fascicolo non
 * attivato si chiede anche ciò che manca («da caricare», solo nota facoltativa):
 * la richiesta nasce con l'impronta vuota e si chiude quando la voce arriva.
 * Agli altri le voci che mancano le chiede già il fascicolo (409 come prima).
 *
 * L'allievo riceve una push con il motivo. Non c'è una chiamata per «rimandare
 * la voce rifatta»: la richiesta si chiude da sola quando il contenuto cambia
 * (`lib/autoscuole/fascicolo/redo.ts`).
 */
export const dynamic = "force-dynamic";

const bodySchema = z
  .object({
    reasons: z.array(z.string().trim().min(1).max(40)).max(REDO_REASONS_MAX).optional(),
    note: z.string().trim().max(REDO_NOTE_MAX).nullable().optional(),
  })
  .strict();

type Params = { params: Promise<{ studentUserId: string; target: string }> };

async function schoolAccess({ params }: Params) {
  const { denied, context } = await guardGestionaleRoute();
  if (denied) return { response: denied };
  const { studentUserId, target: rawTarget } = await params;
  const access = await resolveStudentAccess(context.membership, studentUserId);
  if (!access.ok) return { response: access.response };
  if (!access.canWrite || access.isSelf) {
    return { response: NextResponse.json({ error: "Lo chiede la segreteria" }, { status: 403 }) };
  }
  const target = decodeURIComponent(rawTarget);
  if (!isRedoTarget(target)) {
    return { response: NextResponse.json({ error: "Voce sconosciuta" }, { status: 404 }) };
  }
  syncTodoAfterChange(context.membership.companyId);
  return { context, studentId: access.studentId, target };
}

export async function PUT(request: Request, params: Params) {
  const access = await schoolAccess(params);
  if ("response" in access) return access.response;
  const { context, studentId, target } = access;
  const companyId = context.membership.companyId;

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Dati non validi" }, { status: 400 });
  const codes = [...new Set(parsed.data.reasons ?? [])];
  const note = parsed.data.note?.trim() || null;
  const known = redoReasonsFor(target).map((r) => r.code);
  if (codes.some((code) => !known.includes(code))) {
    return NextResponse.json({ error: "Motivo non valido per questa voce" }, { status: 400 });
  }

  // Il contenuto di adesso: senza niente di caricato non c'è niente da rifare.
  const bundle = await fetchFascicoloRows(context.company, [studentId]);
  const rows = bundle.students.get(studentId);
  if (!rows) return NextResponse.json({ error: "Allievo non trovato" }, { status: 404 });
  if (target.startsWith("other:") && !bundle.settings.extra.some((extra) => `other:${extra.key}` === target)) {
    return NextResponse.json({ error: "Voce sconosciuta" }, { status: 404 });
  }
  const content = redoContentOf({
    studentId,
    user: rows.user,
    documents: rows.documents.filter((d) => d.holder === "student"),
    currentCase: rows.currentCase,
  })(target);
  // Piano 012: la voce vuota si chiede «da caricare» solo a chi il fascicolo non lo ha tutto.
  const kind = content?.snapshot ? "redo" : "missing";
  if (kind === "missing" && rows.member.dossierActive !== false) {
    return NextResponse.json(
      { error: "L'allievo non ha ancora caricato questa voce", code: "nothing_to_redo" },
      { status: 409 },
    );
  }
  if (kind === "missing" && codes.length) {
    return NextResponse.json({ error: "Per una voce da caricare basta la nota" }, { status: 400 });
  }
  if (kind === "redo" && !codes.length && !note) {
    return NextResponse.json({ error: "Scegli un motivo o scrivi una nota" }, { status: 400 });
  }

  const now = new Date();
  // L'id si decide qui: è lo stesso nella push e nell'elenco notifiche dell'app.
  const redoId = randomUUID();
  await prisma.$transaction([
    prisma.autoscuolaDossierRedo.updateMany({
      where: { companyId, studentId, target, closedAt: null },
      data: { closedAt: now },
    }),
    prisma.autoscuolaDossierRedo.create({
      data: {
        id: redoId,
        companyId,
        studentId,
        target,
        reasons: codes,
        note,
        snapshot: content?.snapshot ?? MISSING_SNAPSHOT,
        requestedById: context.membership.userId,
        requestedAt: now,
      },
    }),
  ]);

  const reasons = resolveRedoReasons(target, codes);
  const otherLabel = bundle.settings.extra.find((extra) => `other:${extra.key}` === target)?.label ?? null;
  const message = redoMessage(target, reasons, note, otherLabel, kind);
  const app = redoAppTarget(target);
  // Non lancia mai e rispetta manutenzione e invii spenti (staging).
  await notifyAutoscuolaUser({
    companyId,
    kind: "fascicolo_redo",
    audience: "student",
    recipient: { userId: studentId },
    supports: PUSH_ONLY,
    channels: PUSH_ONLY,
    title: kind === "missing" ? "Una cosa da caricare" : "Una cosa da rifare",
    body: message,
    // `redoId` e `message` servono all'elenco notifiche dell'app (REG-965):
    // stessa riga di `GET /api/autoscuole/notifications`, id `fascicolo_redo_<redoId>`.
    data: {
      redoId,
      // Piano 012: `data.kind` è già il tipo della push (`fascicolo_redo`).
      requestKind: kind,
      item: app?.item ?? null,
      field: app?.field ?? null,
      target,
      message,
      requestedAt: now.toISOString(),
    },
  });

  const requester = await prisma.user.findUnique({ where: { id: context.membership.userId }, select: { name: true } });
  return NextResponse.json(
    {
      redo: {
        target,
        kind,
        reasons,
        note,
        message,
        requestedAt: now.toISOString(),
        requestedBy: firstNameOf(requester?.name) || null,
      },
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function DELETE(_request: Request, params: Params) {
  const access = await schoolAccess(params);
  if ("response" in access) return access.response;
  const { context, studentId, target } = access;
  // Si ritira solo se è ancora viva: una voce già confermata resta nel fascicolo.
  await withdrawLiveRedos({ company: context.company, studentId, targets: [target] });
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
