import { NextResponse } from "next/server";
import { prisma } from "@/db/prisma";
import { findCurrentCase } from "@/lib/autoscuole/cases";
import { getCachedCompanyServiceLimits } from "@/lib/autoscuole/cached-service";
import { requireServiceAccess } from "@/lib/service-access";
import { formatError } from "@/lib/utils";
import { resolveSignupStartPhase } from "@/lib/autoscuole/signup-start-phase";
import { loadStudentExamsOverview } from "@/lib/autoscuole/student-exams";

export async function GET() {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");

    if (membership.autoscuolaRole !== "STUDENT") {
      return NextResponse.json(
        { success: false, message: "Endpoint disponibile solo per gli allievi." },
        { status: 403 },
      );
    }

    // `membership` already comes from getActiveCompanyContext (which selects every
    // CompanyMember scalar), so the per-student fields below — studentPhase,
    // quizSeatGrantedAt, licenseCategory, transmission — are already in hand. No
    // need to re-query CompanyMember. The two remaining reads (service config +
    // latest case) are independent → one parallel wave instead of two awaits.
    const [limits, latestCase, licensePaths, exams] = await Promise.all([
      // Per-company configuration: which phases are active and whether
      // auto-assign on signup is enabled. Read through the Redis SETTINGS cache
      // (5min TTL) — same limits object slots/booking already share — instead of
      // a raw companyService.findFirst on every /me call.
      getCachedCompanyServiceLimits(membership.companyId),
      // REG-847: la pratica del percorso aperto (una per percorso), non la
      // piu' recente in assoluto.
      findCurrentCase(
        prisma,
        { companyId: membership.companyId, studentId: membership.userId },
        { theoryExamAt: true, drivingExamAt: true, pinkSheetIssuedAt: true, pinkSheetExpiresAt: true },
      ),
      // REG-458 — TUTTI i percorsi patente dell'allievo, non solo quelli
      // conseguiti. I conseguiti servono a non raccontargli che sta
      // ricominciando da capo; la lista intera serve a "Le tue guide", che
      // altrimenti gli mostra le guide della patente precedente mescolate a
      // quelle nuove (bug del 2026-10-09).
      prisma.autoscuolaLicensePath.findMany({
        where: {
          companyId: membership.companyId,
          studentId: membership.userId,
        },
        select: {
          id: true,
          licenseCategory: true,
          transmission: true,
          status: true,
          startedAt: true,
          obtainedAt: true,
          closedAt: true,
        },
        orderBy: { startedAt: "asc" },
      }),
      // REG-1005: il prossimo esame per tipo (ora, sede, accompagnatore) e
      // gli esiti, letti dall'agenda.
      loadStudentExamsOverview(membership.companyId, membership.userId),
    ]);
    const phasesEnabled: ("TEORIA" | "PRATICA")[] = Array.isArray(limits.phasesEnabled)
      ? limits.phasesEnabled.filter(
          (p): p is "TEORIA" | "PRATICA" => p === "TEORIA" || p === "PRATICA",
        )
      : ["PRATICA"];
    // REG-815: derivato dalla fase di partenza (l'app conosce solo questo campo).
    const autoAssignQuizOnSignup =
      resolveSignupStartPhase(limits as Record<string, unknown>) === "TEORIA";

    const phase = membership.studentPhase ?? "PRATICA";
    const hasQuizAccess = Boolean(membership.quizSeatGrantedAt);
    const theoryExamAt = latestCase?.theoryExamAt ?? null;
    const drivingExamAt = latestCase?.drivingExamAt ?? null;

    // REG-410: a student who signed up in autonomy must pick their own license
    // path at first access. The mobile app shows a blocking gate while this is
    // true; it clears once they set the license via PATCH .../me/license-path.
    // Staff-created and every pre-existing student have selfRegistered=false and
    // are never gated.
    const needsLicensePath =
      membership.selfRegistered === true && !membership.licenseCategory;

    return NextResponse.json({
      success: true,
      data: {
        phase,
        hasQuizAccess,
        phasesEnabled,
        autoAssignQuizOnSignup,
        theoryExamAt: theoryExamAt ? theoryExamAt.toISOString() : null,
        drivingExamAt: drivingExamAt ? drivingExamAt.toISOString() : null,
        /// REG-1005: oggetti completi (null se non c'è un esame in agenda).
        nextTheoryExam: exams.nextTheoryExam,
        nextDrivingExam: exams.nextDrivingExam,
        /// REG-1005 (D5): l'allievo vede i propri esiti, col tentativo.
        examResults: exams.examResults,
        pinkSheetIssuedAt: latestCase?.pinkSheetIssuedAt?.toISOString() ?? null,
        pinkSheetExpiresAt: latestCase?.pinkSheetExpiresAt?.toISOString() ?? null,
        licenseCategory: membership.licenseCategory ?? null,
        transmission: membership.transmission ?? null,
        needsLicensePath,
        /// Dalla più recente. Vuoto per chi è al primo percorso, cioè quasi
        /// tutti. Resta derivato dai percorsi: la 2.3.0 gia' sul campo legge
        /// questo, e non deve accorgersi di niente.
        obtainedLicenses: licensePaths
          .filter((path) => path.status === "obtained")
          .slice()
          .sort(
            (a, b) =>
              ((b.obtainedAt ?? b.closedAt)?.getTime() ?? 0) -
              ((a.obtainedAt ?? a.closedAt)?.getTime() ?? 0),
          )
          .map((path) => ({
            licenseCategory: path.licenseCategory,
            obtainedAt: (path.obtainedAt ?? path.closedAt)?.toISOString() ?? null,
          })),
        /// Tutti i percorsi, dal piu' vecchio: serve a capire a quale percorso
        /// appartiene una guida, che non ha una colonna per dirlo.
        licensePaths: licensePaths.map((path) => ({
          id: path.id,
          licenseCategory: path.licenseCategory,
          transmission: path.transmission,
          status: path.status,
          startedAt: path.startedAt.toISOString(),
          closedAt: path.closedAt?.toISOString() ?? null,
          obtainedAt: path.obtainedAt?.toISOString() ?? null,
        })),
      },
    });
  } catch (error) {
    return NextResponse.json(
      { success: false, message: formatError(error) },
      { status: 400 },
    );
  }
}
