import { NextResponse } from "next/server";
import { z } from "zod";

import { signAsStudent, studentContractState } from "@/lib/autoscuole/enrollment/student-contract-service";
import { guardGestionaleRoute } from "@/lib/gestionale/route-guard";
import { resolveStudentAccess } from "@/lib/gestionale/student-access";
import { syncTodoAfterChange } from "@/lib/autoscuole/fascicolo/todo-notifications";

/**
 * REG-858 — «Contratto e privacy» dell'allievo (T-1.16). Niente codice SMS
 * (decisione del 9/12): casella di conferma e registro firme di REG-861.
 *
 *   GET  → { contract: { pages, docs } | null, signed, signedAt, minor, guardian }
 *   POST { accept: true, device? } → firma l'allievo stesso; { ok, signedAt }.
 *
 * La segreteria legge (GET) ma non firma al posto dell'allievo.
 */
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ studentUserId: string }> };
const noStore = { "Cache-Control": "no-store" };

const bodySchema = z.object({ accept: z.literal(true), device: z.string().max(200).optional() });

export async function GET(_request: Request, { params }: Params) {
  const { denied, context } = await guardGestionaleRoute();
  if (denied) return denied;
  const access = await resolveStudentAccess(context.membership, (await params).studentUserId);
  if (!access.ok) return access.response;
  const state = await studentContractState(context.membership.companyId, access.studentId);
  return NextResponse.json(state, { headers: noStore });
}

export async function POST(request: Request, { params }: Params) {
  const { denied, context } = await guardGestionaleRoute();
  if (denied) return denied;
  const access = await resolveStudentAccess(context.membership, (await params).studentUserId);
  if (!access.ok) return access.response;
  syncTodoAfterChange(context.membership.companyId);
  if (!access.isSelf) return NextResponse.json({ error: "Firma solo l'allievo." }, { status: 403 });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Spunta la casella per firmare." }, { status: 400 });

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || null;
  const ua = request.headers.get("user-agent");
  const userAgent = [ua, parsed.data.device ? `app: ${parsed.data.device}` : null].filter(Boolean).join(" | ") || null;
  const result = await signAsStudent({
    companyId: context.membership.companyId,
    studentId: access.studentId,
    ip,
    userAgent,
  });
  if (!result.ok) return NextResponse.json({ error: result.error, code: result.code }, { status: result.status });
  return NextResponse.json({ ok: true, signedAt: result.signedAt }, { headers: noStore });
}
