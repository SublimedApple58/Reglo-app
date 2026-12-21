import "server-only";

import { prisma } from "@/db/prisma";
import { romeToday } from "@/lib/autoscuole/document-reading";
import { restrictionCodesOf } from "@/lib/autoscuole/medical-certificate";
import { getComune, getStatoEstero } from "@/lib/geo/italian-places";
import { getPortaleConfig } from "@/lib/portale/config";
import { hasActivePortaleConsent } from "@/lib/portale/consent";

import { buildDrivingLessons, lessonsApply, type DoneLesson, type LessonKind } from "@/lib/portale/driving-lessons/build";
import { buildExamBooking } from "@/lib/portale/exam-booking/build";
import type { PortalePreview } from "@/lib/portale/preview";
import { parsePortaleSnapshot } from "@/lib/portale/snapshot";

import { buildExamRequest } from "./build";

const day = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);

// Le guide stanno in UTC: data e ora come le vede l'autoscuola.
const ROME = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Rome",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const rome = (d: Date) => {
  const p = Object.fromEntries(ROME.formatToParts(d).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
};
const romeIso = (d: Date | null | undefined) => {
  if (!d) return null;
  const r = rome(d);
  return `${r.date}T${r.time}`;
};
const LESSON_KINDS: LessonKind[] = ["extraurbano", "autostrada", "notturna"];

export type PortalePreviews = {
  /** Richiesta d'esame, esercitazioni (solo B), prenotazione: nell'ordine della pratica. */
  previews: PortalePreview[];
};

const IDENTITY_LABELS: Record<string, string> = {
  identity_card: "Carta d'identità",
  paper_identity_card: "Carta d'identità",
  passport: "Passaporto",
  driving_license: "Patente",
};

/**
 * La richiesta d'esame dell'allievo come andrà sul Portale (REG-882, piano 014).
 * Sola lettura: legge fascicolo, pratica del percorso attivo, codici
 * dell'autoscuola e stato del collegamento. Null = nessuna pratica aperta.
 */
export async function loadPortalePreviews(companyId: string, studentId: string): Promise<PortalePreviews | null> {
  const [member, user, config, consent, credential, identity, obtained] = await Promise.all([
    prisma.companyMember.findFirst({
      where: { companyId, userId: studentId, autoscuolaRole: "STUDENT" },
      select: { activeLicensePathId: true },
    }),
    prisma.user.findUnique({
      where: { id: studentId },
      select: {
        firstName: true,
        lastName: true,
        taxCode: true,
        sex: true,
        birthDate: true,
        birthMunicipalityCode: true,
        birthProvince: true,
        birthCountry: true,
        birthForeignPlace: true,
        residenceProvince: true,
        residenceMunicipalityCode: true,
        residenceStreetType: true,
        residenceStreet: true,
        residenceNumber: true,
        residencePostalCode: true,
        image: true,
        signatureKey: true,
      },
    }),
    getPortaleConfig(companyId),
    hasActivePortaleConsent(companyId),
    prisma.portaleCredential.findUnique({ where: { companyId }, select: { hasPin: true, snapshot: true } }),
    prisma.autoscuolaDocument.findFirst({
      where: { companyId, studentId, kind: "identity", holder: "student" },
      select: { documentType: true, number: true, expiresAt: true },
      orderBy: { updatedAt: "desc" },
    }),
    prisma.autoscuolaLicensePath.findMany({
      where: { companyId, studentId, status: "obtained" },
      select: { licenseCategory: true, licenseNumber: true },
      orderBy: { obtainedAt: "asc" },
    }),
  ]);
  if (!member || !user) return null;

  // La pratica del percorso attivo; senza percorso attivo, l'ultima aperta.
  const kase = await prisma.autoscuolaCase.findFirst({
    where: member.activeLicensePathId
      ? { companyId, licensePathId: member.activeLicensePathId }
      : { companyId, studentId, status: { not: "closed" } },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      category: true,
      enrolledAt: true,
      medicalProtocol: true,
      medicalVisitAt: true,
      medicalExpiresAt: true,
      medicalRestrictions: true,
      marcaOperativa: true,
      ministryStatus: true,
      pinkSheetIssuedAt: true,
      pinkSheetExpiresAt: true,
      pinkSheetStatino: true,
      theoryExamAt: true,
      drivingExamAt: true,
      licensePath: { select: { licenseCategory: true, transmission: true } },
    },
  });
  if (!kase) return null;

  const birthDate = day(user.birthDate);
  const comuneNascita = user.birthMunicipalityCode ? getComune(user.birthMunicipalityCode, { data: birthDate }) ?? getComune(user.birthMunicipalityCode) : null;
  const comuneResidenza = user.residenceMunicipalityCode ? getComune(user.residenceMunicipalityCode) : null;

  const today = romeToday();
  const portale = { consent, configured: Boolean(credential), hasPin: credential?.hasPin ?? false };
  const category = kase.licensePath?.licenseCategory ?? kase.category;
  const pinkSheet = kase.pinkSheetIssuedAt
    ? { issuedAt: day(kase.pinkSheetIssuedAt), expiresAt: day(kase.pinkSheetExpiresAt), statino: kase.pinkSheetStatino }
    : null;

  // Guide fatte dopo il foglio rosa, coi tipi delle ore obbligatorie.
  const lessonRows = kase.pinkSheetIssuedAt
    ? await prisma.autoscuolaAppointment.findMany({
        where: {
          companyId,
          studentId,
          status: "completed",
          startsAt: { gte: kase.pinkSheetIssuedAt },
          OR: [{ type: { in: LESSON_KINDS } }, { types: { hasSome: LESSON_KINDS } }],
        },
        orderBy: { startsAt: "asc" },
        select: {
          id: true,
          type: true,
          types: true,
          startsAt: true,
          endsAt: true,
          vehicle: { select: { plate: true } },
          instructor: { select: { name: true, firstName: true, lastName: true } },
        },
      })
    : [];
  const lessons: DoneLesson[] = lessonRows.map((a) => {
    const kind = (LESSON_KINDS.find((k) => a.types.includes(k)) ?? a.type) as LessonKind;
    const start = rome(a.startsAt);
    return {
      id: a.id,
      kind,
      date: start.date,
      startTime: start.time,
      minutes: a.endsAt ? Math.round((a.endsAt.getTime() - a.startsAt.getTime()) / 60000) : 60,
      plate: a.vehicle?.plate ?? null,
      instructor: a.instructor,
    };
  });
  const lessonsDone = Object.fromEntries(LESSON_KINDS.map((k) => [k, lessons.filter((l) => l.kind === k).length])) as Record<
    LessonKind,
    number
  >;

  const request = buildExamRequest({
    today,
    student: {
      firstName: user.firstName,
      lastName: user.lastName,
      taxCode: user.taxCode,
      sex: user.sex,
      birthDate,
      birthPlace: user.birthCountry
        ? { kind: "abroad", country: getStatoEstero(user.birthCountry)?.nome ?? user.birthCountry, locality: user.birthForeignPlace }
        : user.birthMunicipalityCode
          ? {
              kind: "italy",
              municipality: comuneNascita?.nome ?? null,
              province: user.birthProvince ?? comuneNascita?.provincia.sigla ?? null,
            }
          : null,
      residence: {
        province: user.residenceProvince ?? comuneResidenza?.provincia.sigla ?? null,
        municipality: comuneResidenza?.nome ?? null,
        streetType: user.residenceStreetType,
        street: user.residenceStreet,
        number: user.residenceNumber,
        postalCode: user.residencePostalCode,
      },
      hasPhoto: Boolean(user.image),
      hasSignature: Boolean(user.signatureKey),
    },
    practice: {
      caseId: kase.id,
      category,
      transmission: kase.licensePath?.transmission ?? null,
      enrolledAt: day(kase.enrolledAt),
      medicalProtocol: kase.medicalProtocol,
      medicalVisitAt: day(kase.medicalVisitAt),
      medicalExpiresAt: day(kase.medicalExpiresAt),
      medicalRestrictionCodes: restrictionCodesOf(kase.medicalRestrictions),
      marcaOperativa: kase.marcaOperativa,
      ministryStatus: kase.ministryStatus,
    },
    previousLicenses: obtained
      .filter((l) => l.licenseCategory)
      .map((l) => ({ category: l.licenseCategory as string, number: l.licenseNumber })),
    identity: identity
      ? {
          label: IDENTITY_LABELS[identity.documentType ?? ""] ?? "Documento d'identità",
          number: identity.number,
          expiresAt: day(identity.expiresAt),
        }
      : null,
    codes: config,
    portale,
  });

  const previews: PortalePreview[] = [request];
  if (lessonsApply(category)) {
    previews.push(
      buildDrivingLessons({
        today,
        caseId: kase.id,
        category,
        marcaOperativa: kase.marcaOperativa,
        pinkSheet,
        lessons,
        codes: config,
        portale,
      }),
    );
  }
  previews.push(
    buildExamBooking({
      today,
      caseId: kase.id,
      category,
      student: { firstName: user.firstName, lastName: user.lastName, taxCode: user.taxCode },
      marcaOperativa: kase.marcaOperativa,
      ministryStatus: kase.ministryStatus,
      pinkSheet,
      theoryExamAt: romeIso(kase.theoryExamAt),
      drivingExamAt: romeIso(kase.drivingExamAt),
      lessonsDone,
      offices: (parsePortaleSnapshot(credential?.snapshot)?.offices ?? []).map((o) => o.name),
      portale,
    }),
  );
  return { previews };
}
