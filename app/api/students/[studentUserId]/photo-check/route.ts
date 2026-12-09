import { NextResponse } from "next/server";
import { z } from "zod";

import { prisma } from "@/db/prisma";
import { guardGestionaleRoute } from "@/lib/gestionale/route-guard";
import { resolveStudentAccess } from "@/lib/gestionale/student-access";

/**
 * Flusso unico (10/12/2026) — la foto dell'allievo è la fototessera: se è
 * adatta lo decide la segreteria guardandola, come il certificato anamnestico
 * (REG-962). Niente AI. Solo a modulo Gestionale acceso.
 *
 *   GET → { hasPhoto, status, verifiedAt, verifiedBy }   (allievo, segreteria, istruttori)
 *         status: "missing" | "review" | "verified" | "redo"
 *   PUT { verified: true }  → foto adatta (vale per l'immagine di adesso)
 *   PUT { verified: false } → toglie la spunta
 *   PUT { redo: true }      → chiede all'allievo di rifarla: nell'app la voce
 *                             «Foto e firma» torna da fare (`photo_redo`)
 *   solo la segreteria
 *
 * La spunta è legata all'immagine (`photoVerifiedKey` = chiave di `User.image`):
 * quando l'allievo cambia foto torna «In verifica» da sola.
 */
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ studentUserId: string }> };

const bodySchema = z.union([
  z.object({ verified: z.boolean() }).strict(),
  z.object({ redo: z.literal(true) }).strict(),
]);

async function view(companyId: string, studentId: string) {
  const [user, member] = await Promise.all([
    prisma.user.findUnique({ where: { id: studentId }, select: { image: true } }),
    prisma.companyMember.findUnique({
      where: { companyId_userId: { companyId, userId: studentId } },
      select: { photoVerifiedKey: true, photoVerifiedAt: true, photoVerifiedById: true, photoRedoKey: true },
    }),
  ]);
  const image = user?.image ?? null;
  const verified = Boolean(image && member?.photoVerifiedKey === image);
  const redo = Boolean(image && member?.photoRedoKey === image);
  const by =
    verified && member?.photoVerifiedById
      ? await prisma.user.findUnique({ where: { id: member.photoVerifiedById }, select: { name: true } })
      : null;
  return {
    image,
    body: {
      hasPhoto: Boolean(image),
      status: !image ? "missing" : redo ? "redo" : verified ? "verified" : "review",
      verifiedAt: verified ? (member?.photoVerifiedAt?.toISOString() ?? null) : null,
      verifiedBy: by?.name ?? null,
    },
  };
}

export async function GET(_request: Request, { params }: Params) {
  const { denied, context } = await guardGestionaleRoute();
  if (denied) return denied;
  const access = await resolveStudentAccess(context.membership, (await params).studentUserId);
  if (!access.ok) return access.response;
  const { body } = await view(context.membership.companyId, access.studentId);
  return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
}

export async function PUT(request: Request, { params }: Params) {
  const { denied, context } = await guardGestionaleRoute();
  if (denied) return denied;
  const access = await resolveStudentAccess(context.membership, (await params).studentUserId);
  if (!access.ok) return access.response;
  // La spunta è della segreteria: mai dell'allievo su sé stesso, mai dell'istruttore.
  if (!access.canWrite || access.isSelf) {
    return NextResponse.json({ error: "La guarda la segreteria" }, { status: 403 });
  }

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Dati non validi" }, { status: 400 });

  const companyId = context.membership.companyId;
  const { image } = await view(companyId, access.studentId);
  if (!image) return NextResponse.json({ error: "L'allievo non ha ancora una foto" }, { status: 409 });

  const data =
    "redo" in parsed.data
      ? { photoRedoKey: image, photoVerifiedKey: null, photoVerifiedAt: null, photoVerifiedById: null }
      : parsed.data.verified
        ? { photoVerifiedKey: image, photoVerifiedAt: new Date(), photoVerifiedById: context.membership.userId, photoRedoKey: null }
        : { photoVerifiedKey: null, photoVerifiedAt: null, photoVerifiedById: null };
  await prisma.companyMember.update({
    where: { companyId_userId: { companyId, userId: access.studentId } },
    data,
  });
  const { body } = await view(companyId, access.studentId);
  return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
}
