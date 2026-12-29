import type { ReactNode } from "react";
import { Suspense } from "react";
import { AulaBase } from "@/components/aula-v2/base";
import { LessonProvider } from "@/components/aula-v2/lesson/LessonProvider";
import { aulaLessonHome } from "@/lib/aula/lesson-session";
import { requireLessonTeacher } from "@/lib/aula/lesson-http";
import { prisma } from "@/db/prisma";

// REG-978 piano 006: i componenti di Aula v2 costruiscono i collegamenti da qui.
// Lezioni v2 (piano aula/002, Fase 4): la lezione si legge qui, una volta, e resta viva fra le pagine di Aula.
async function lessonHome() {
  try {
    const teacher = await requireLessonTeacher();
    const [home, company] = await Promise.all([
      aulaLessonHome(teacher, new Date()),
      prisma.company.findUnique({ where: { id: teacher.companyId }, select: { name: true } }),
    ]);
    return { home, school: company?.name ?? "" };
  } catch {
    // Aula chiusa per chi entra (ruolo, servizio, Redis): le pagine lo dicono da sole, la lezione non c'è.
    return { home: null, school: "" };
  }
}

export default async function AulaLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const [{ locale }, { home, school }] = await Promise.all([params, lessonHome()]);
  const base = `/${locale}/aula`;
  return (
    <AulaBase base={base}>
      <Suspense fallback={children}>
        <LessonProvider base={base} school={school} initial={home}>
          {children}
        </LessonProvider>
      </Suspense>
    </AulaBase>
  );
}
