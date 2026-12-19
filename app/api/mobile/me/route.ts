import { NextResponse } from "next/server";
import { isAulaEnabled, normalizeCompanyServices } from "@/lib/services";
import { parseBearerToken, getMobileToken } from "@/lib/mobile-auth";
import { prisma } from "@/db/prisma";
import { getSignedAssetUrl } from "@/lib/storage/r2";
import { getOrCreateInstructorForUser } from "@/lib/autoscuole/instructors";
import { isInstructor } from "@/lib/autoscuole/roles";
import { resolveCoverPhotoUrls } from "@/lib/autoscuole/location-cover";
import { describeMemberMaintenance } from "@/lib/maintenance";
import { getStudentOnboarding } from "@/lib/autoscuole/student-availability-store";
import { ensureQuizCode } from "@/lib/sala-quiz/quiz-code";

export async function GET(request: Request) {
  const token = parseBearerToken(request.headers.get("authorization"));
  if (!token) {
    return NextResponse.json(
      { success: false, message: "Token mancante." },
      { status: 401 },
    );
  }

  const mobileToken = await getMobileToken(token);
  if (!mobileToken) {
    return NextResponse.json(
      { success: false, message: "Token non valido." },
      { status: 401 },
    );
  }

  const [user, memberships] = await Promise.all([
    prisma.user.findUnique({ where: { id: mobileToken.userId } }),
    prisma.companyMember.findMany({
      where: { userId: mobileToken.userId },
      include: { company: { include: { services: true } } },
      orderBy: { createdAt: "asc" },
    }),
  ]);
  if (!user) {
    return NextResponse.json(
      { success: false, message: "Utente non trovato." },
      { status: 404 },
    );
  }

  // REG-639: copertina di Disponibilità (sede del membro, se no sede principale).
  const coverUrls = await resolveCoverPhotoUrls(
    memberships.map((m) => ({ companyId: m.companyId, defaultLocationId: m.defaultLocationId })),
  );

  const companies = await Promise.all(
    memberships.map(async (entry) => {
      let logoUrl: string | null = null;
      if (entry.company.logoKey) {
        try {
          logoUrl = await getSignedAssetUrl(entry.company.logoKey);
        } catch {
          logoUrl = null;
        }
      }

      return {
        id: entry.company.id,
        name: entry.company.name,
        logoKey: entry.company.logoKey,
        logoUrl,
        coverPhotoUrl: coverUrls.get(entry.companyId) ?? null,
        role: entry.role,
        autoscuolaRole: entry.autoscuolaRole,
        services: entry.company.services,
        // REG-773: stato della manutenzione e se blocca QUESTO membro. `/me`
        // resta aperto anche in manutenzione: è da qui che l'app sa di dover
        // mostrare la schermata dedicata.
        maintenance: describeMemberMaintenance(entry.company, entry.autoscuolaRole),
        // Piano 010: Reglo Aula accesa per l'autoscuola (l'allievo vede «Entra in aula»).
        aulaEnabled: isAulaEnabled(normalizeCompanyServices(entry.company.services)),
      };
    }),
  );

  const activeMembership = memberships.find(
    (entry) => entry.companyId === user.activeCompanyId,
  );

  let instructorId: string | null = null;
  if (user.activeCompanyId && isInstructor(activeMembership?.autoscuolaRole)) {
    const instructor = await getOrCreateInstructorForUser({
      companyId: user.activeCompanyId,
      userId: user.id,
      name: user.name ?? user.email.split("@")[0] ?? "Istruttore",
    });
    instructorId = instructor.id;
  }

  // REG-802: cosa manca all'allievo (primo accesso normale, cellulare,
  // disponibilità). Le app vecchie ignorano il campo.
  const onboarding = await getStudentOnboarding(user, activeMembership).catch((error) => {
    console.error("[me] onboarding", error);
    return null;
  });

  // REG-975: codice quiz personale per la sala quiz, solo per l'allievo con il
  // posto quiz nell'autoscuola attiva (creato alla prima lettura). Le app vecchie
  // ignorano il campo.
  const quizCode =
    user.activeCompanyId && activeMembership?.autoscuolaRole === "STUDENT"
      ? await ensureQuizCode(user.activeCompanyId, user.id).catch((error) => {
          console.error("[me] quizCode", error);
          return null;
        })
      : null;

  let photoUrl: string | null = null;
  if (user.image) {
    try {
      photoUrl = await getSignedAssetUrl(user.image);
    } catch {
      photoUrl = null;
    }
  }
  let signatureUrl: string | null = null;
  if (user.signatureKey) {
    try {
      signatureUrl = await getSignedAssetUrl(user.signatureKey);
    } catch {
      signatureUrl = null;
    }
  }

  return NextResponse.json({
    success: true,
    data: {
      user: {
        id: user.id,
        name: user.name,
        // REG-966: nome e cognome separati (fonte del nome, lib/user-name.ts).
        firstName: user.firstName ?? null,
        lastName: user.lastName ?? null,
        email: user.email,
        phone: user.phone ?? null,
        role: user.role,
        photoUrl,
        signatureUrl,
      },
      activeCompanyId: user.activeCompanyId,
      autoscuolaRole: activeMembership?.autoscuolaRole ?? null,
      instructorId,
      companies,
      maintenance:
        companies.find((entry) => entry.id === user.activeCompanyId)?.maintenance ?? null,
      onboarding,
      quizCode,
    },
  });
}
