import { prisma } from "@/db/prisma";

/**
 * REG-830: il nome con cui l'app mostra una persona dello staff. Per un
 * istruttore è quello del suo profilo istruttore (lo stesso delle righe delle
 * guide), non quello dell'account; per gli altri resta il nome dell'account.
 */
export async function staffDisplayNames(
  companyId: string,
  userIds: Array<string | null | undefined>,
): Promise<Map<string, string>> {
  const ids = [...new Set(userIds.filter((id): id is string => Boolean(id)))];
  const out = new Map<string, string>();
  if (!ids.length) return out;
  const [users, instructors] = await Promise.all([
    prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }),
    prisma.autoscuolaInstructor.findMany({
      where: { companyId, userId: { in: ids } },
      select: { userId: true, name: true },
    }),
  ]);
  for (const u of users) if (u.name?.trim()) out.set(u.id, u.name.trim());
  for (const i of instructors) if (i.userId && i.name?.trim()) out.set(i.userId, i.name.trim());
  return out;
}
