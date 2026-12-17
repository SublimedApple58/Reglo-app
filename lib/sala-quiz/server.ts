import "server-only";

import crypto from "crypto";
import { cookies } from "next/headers";
import { prisma } from "@/db/prisma";
import { findCurrentCase } from "@/lib/autoscuole/cases";
import { AppBlockedError, isStudentAppBlocked } from "@/lib/autoscuole/fascicolo/app-block";
import { hitRateLimit, isRateLimited } from "@/lib/auth/rate-limit";
import { normalizeQuizCode } from "@/lib/sala-quiz/quiz-code";
import { getServiceLimits, normalizeCompanyServices, isServiceActive } from "@/lib/services";
import type { QuizActor } from "@/lib/autoscuole/quiz-service";

/**
 * Sala quiz (REG-975): una postazione è un PC dell'autoscuola legato per
 * sempre all'autoscuola. Due cookie httpOnly, mai leggibili dalla pagina:
 *
 * - `reglo_sala_postazione`: token della postazione (1 anno, rinnovato).
 * - `reglo_sala_allievo`: token dell'allievo collegato (scade per
 *   inattività dopo {@link STUDENT_IDLE_MS}, comunque dopo {@link STUDENT_MAX_MS}).
 *
 * In DB solo gli hash. I token aprono SOLO le API `/api/sala-quiz/*`.
 * Vedi docs/features/sala-quiz.md.
 */

export const STATION_COOKIE = "reglo_sala_postazione";
export const STUDENT_COOKIE = "reglo_sala_allievo";
const STATION_MAX_AGE_S = 365 * 24 * 60 * 60;
export const STUDENT_IDLE_MS = 10 * 60 * 1000;
export const STUDENT_MAX_MS = 4 * 60 * 60 * 1000;
export const PAIRING_CODE_TTL_MS = 15 * 60 * 1000;
const ACTIVITY_WRITE_THROTTLE_MS = 30 * 1000;
const STATION_SEEN_THROTTLE_MS = 60 * 60 * 1000;

export class SalaQuizError extends Error {
  constructor(
    public code:
      | "NO_STATION"
      | "INACTIVE"
      | "NOT_LINKED"
      | "INVALID"
      | "RATE_LIMITED"
      | "NOT_FOUND"
      | "NO_QUIZ",
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

const sha256 = (value: string) => crypto.createHash("sha256").update(value).digest("hex");
const newToken = () => crypto.randomBytes(32).toString("hex");
export const generateSixDigits = () => crypto.randomInt(0, 1_000_000).toString().padStart(6, "0");

/**
 * Solo in sviluppo locale (`next dev`): con `SALA_QUIZ_DEV_CODE=123456` il
 * codice per collegare una postazione è sempre quello. Serve a e2e e catture; in produzione
 * `NODE_ENV` è sempre «production» e la variabile è ignorata.
 */
function devFixedCode(): string | null {
  if (process.env.NODE_ENV !== "development") return null;
  const code = process.env.SALA_QUIZ_DEV_CODE;
  return code && /^\d{6}$/.test(code) ? code : null;
}

const cookieBase = {
  httpOnly: true,
  sameSite: "strict" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
};

// ── Modulo Teoria ─────────────────────────────────────────────────────────────

type CompanyForSala = {
  id: string;
  name: string;
  maintenanceScope: string | null;
  services: Parameters<typeof normalizeCompanyServices>[0];
};

/**
 * La sala quiz esiste solo con il modulo Teoria acceso (servizio AUTOSCUOLE
 * attivo e `TEORIA` fra le fasi) e l'autoscuola non in manutenzione per gli
 * allievi.
 */
export function isSalaQuizAvailable(company: CompanyForSala) {
  if (company.maintenanceScope === "EVERYONE") return false;
  const services = normalizeCompanyServices(company.services);
  if (!isServiceActive(services, "AUTOSCUOLE", true)) return false;
  const phases = getServiceLimits(services, "AUTOSCUOLE").phasesEnabled;
  return Array.isArray(phases) && phases.includes("TEORIA");
}

// ── Postazione ────────────────────────────────────────────────────────────────

export async function resolveStation() {
  const jar = await cookies();
  const token = jar.get(STATION_COOKIE)?.value;
  if (!token) return null;
  const station = await prisma.quizStation.findUnique({
    where: { tokenHash: sha256(token) },
    include: {
      company: {
        select: { id: true, name: true, maintenanceScope: true, services: true },
      },
    },
  });
  if (!station || station.revokedAt) return null;

  const now = Date.now();
  if (!station.lastSeenAt || now - station.lastSeenAt.getTime() > STATION_SEEN_THROTTLE_MS) {
    await prisma.quizStation.update({
      where: { id: station.id },
      data: { lastSeenAt: new Date(now) },
    });
    // Rinnova il cookie: una postazione usata non scade mai.
    jar.set(STATION_COOKIE, token, { ...cookieBase, maxAge: STATION_MAX_AGE_S });
  }
  return station;
}

export type ResolvedStation = NonNullable<Awaited<ReturnType<typeof resolveStation>>>;

export async function requireStation(): Promise<ResolvedStation> {
  const station = await resolveStation();
  if (!station) {
    throw new SalaQuizError("NO_STATION", "Questa postazione non è collegata.", 401);
  }
  if (!isSalaQuizAvailable(station.company)) {
    throw new SalaQuizError("INACTIVE", "La sala quiz non è attiva.", 403);
  }
  return station;
}

/** Collega il PC all'autoscuola col codice delle impostazioni. */
export async function pairStation(rawCode: string, rawName: string) {
  const code = rawCode.replace(/\D/g, "");
  if (code.length !== 6) throw new SalaQuizError("INVALID", "Il codice ha 6 cifre.");

  const pairing = await prisma.quizStationPairingCode.findUnique({
    where: { codeHash: sha256(code) },
    include: {
      company: {
        select: { id: true, name: true, maintenanceScope: true, services: true },
      },
    },
  });
  if (!pairing || pairing.usedAt || pairing.expiresAt.getTime() < Date.now()) {
    throw new SalaQuizError("INVALID", "Codice non valido o scaduto.");
  }
  if (!isSalaQuizAvailable(pairing.company)) {
    throw new SalaQuizError("INACTIVE", "La sala quiz non è attiva.", 403);
  }

  const name =
    rawName.trim().slice(0, 40) ||
    `Postazione ${
      (await prisma.quizStation.count({ where: { companyId: pairing.companyId, revokedAt: null } })) + 1
    }`;

  const token = newToken();
  const station = await prisma.$transaction(async (tx) => {
    const used = await tx.quizStationPairingCode.updateMany({
      where: { id: pairing.id, usedAt: null },
      data: { usedAt: new Date() },
    });
    if (used.count !== 1) throw new SalaQuizError("INVALID", "Codice non valido o scaduto.");
    return tx.quizStation.create({
      data: {
        companyId: pairing.companyId,
        name,
        tokenHash: sha256(token),
        createdById: pairing.createdById,
        lastSeenAt: new Date(),
      },
    });
  });

  const jar = await cookies();
  jar.set(STATION_COOKIE, token, { ...cookieBase, maxAge: STATION_MAX_AGE_S });
  jar.delete(STUDENT_COOKIE);
  return { id: station.id, name: station.name, companyName: pairing.company.name };
}

/** Codice a 6 cifre per collegare una postazione (impostazioni «Sala quiz»). */
export async function createPairingCode(companyId: string, createdById: string) {
  // Un codice valido alla volta per autoscuola: i precedenti si bruciano.
  await prisma.quizStationPairingCode.updateMany({
    where: { companyId, usedAt: null },
    data: { usedAt: new Date() },
  });
  // Pulizia dei codici vecchi (di tutte le autoscuole): restano poche righe.
  await prisma.quizStationPairingCode.deleteMany({
    where: { expiresAt: { lt: new Date(Date.now() - 24 * 60 * 60 * 1000) } },
  });

  const fixed = devFixedCode();
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = fixed && attempt === 0 ? fixed : generateSixDigits();
    const expiresAt = new Date(Date.now() + PAIRING_CODE_TTL_MS);
    try {
      if (fixed && attempt === 0) {
        await prisma.quizStationPairingCode.deleteMany({ where: { codeHash: sha256(code) } });
      }
      await prisma.quizStationPairingCode.create({
        data: { companyId, codeHash: sha256(code), createdById, expiresAt },
      });
      return { code, expiresAt };
    } catch {
      // Collisione col codice di un'altra autoscuola: se ne prova un altro.
    }
  }
  throw new Error("Non siamo riusciti a creare il codice. Riprova.");
}

// ── Allievo collegato ─────────────────────────────────────────────────────────

export async function resolveStudentSession(station: ResolvedStation) {
  const jar = await cookies();
  const token = jar.get(STUDENT_COOKIE)?.value;
  if (!token) return null;
  const session = await prisma.quizStationSession.findUnique({
    where: { tokenHash: sha256(token) },
    include: { student: { select: { id: true, name: true, firstName: true, lastName: true } } },
  });
  const now = Date.now();
  const valid =
    session &&
    session.stationId === station.id &&
    !session.endedAt &&
    session.expiresAt.getTime() > now &&
    now - session.lastActivityAt.getTime() < STUDENT_IDLE_MS;
  if (!valid) {
    if (session && !session.endedAt) {
      await prisma.quizStationSession.update({
        where: { id: session.id },
        data: { endedAt: new Date(now) },
      });
    }
    jar.delete(STUDENT_COOKIE);
    return null;
  }

  // Ancora allievo dell'autoscuola con i quiz attivi? (può cambiare a sessione aperta)
  const member = await prisma.companyMember.findFirst({
    where: {
      companyId: station.companyId,
      userId: session.studentId,
      autoscuolaRole: "STUDENT",
      quizSeatGrantedAt: { not: null },
    },
    select: { userId: true },
  });
  if (!member) {
    await endStudentSession();
    return null;
  }

  if (now - session.lastActivityAt.getTime() > ACTIVITY_WRITE_THROTTLE_MS) {
    await prisma.quizStationSession.update({
      where: { id: session.id },
      data: { lastActivityAt: new Date(now) },
    });
  }
  return session;
}

export async function endStudentSession() {
  const jar = await cookies();
  const token = jar.get(STUDENT_COOKIE)?.value;
  if (token) {
    await prisma.quizStationSession.updateMany({
      where: { tokenHash: sha256(token), endedAt: null },
      data: { endedAt: new Date() },
    });
  }
  jar.delete(STUDENT_COOKIE);
}

/**
 * Attore dei quiz: l'allievo collegato o l'anonimo di questa postazione.
 * `expectLinked` (header `x-sala-allievo: 1`): la pagina crede di avere un
 * allievo collegato. Se la sessione è scaduta si risponde NOT_LINKED, invece di
 * passare in silenzio all'anonimo (le risposte finirebbero fuori dal profilo).
 */
export async function resolveActor(opts: { expectLinked?: boolean } = {}): Promise<{
  station: ResolvedStation;
  actor: QuizActor;
  session: Awaited<ReturnType<typeof resolveStudentSession>>;
}> {
  const station = await requireStation();
  const session = await resolveStudentSession(station);
  if (opts.expectLinked && !session) {
    throw new SalaQuizError("NOT_LINKED", "Sei uscito dal tuo profilo.", 401);
  }
  return {
    station,
    session,
    actor: {
      companyId: station.companyId,
      studentId: session?.studentId ?? null,
      stationId: station.id,
    },
  };
}

/** Quello che la sala quiz sa dell'allievo collegato (niente dati in più). */
export async function describeStudent(companyId: string, studentId: string) {
  const [user, currentCase] = await Promise.all([
    prisma.user.findUnique({
      where: { id: studentId },
      select: { name: true, firstName: true, lastName: true },
    }),
    findCurrentCase(prisma, { companyId, studentId }, { theoryExamAt: true }),
  ]);
  const full = user?.name && user.name !== "NO_NAME" ? user.name : "";
  const firstName = user?.firstName?.trim() || full.split(" ")[0] || "";
  const initials = (
    (user?.firstName?.[0] ?? full.split(" ")[0]?.[0] ?? "") +
    (user?.lastName?.[0] ?? full.split(" ")[1]?.[0] ?? "")
  ).toUpperCase();
  const examAt = currentCase?.theoryExamAt ?? null;
  return {
    name: full || firstName,
    firstName,
    initials,
    theoryExamAt: examAt && examAt.getTime() > Date.now() ? examAt.toISOString() : null,
  };
}

// ── Collegare il profilo: codice quiz personale ─────────────────────────────

/** Codici sbagliati ammessi ogni 15 minuti, per postazione e per IP. */
const QUIZ_CODE_FAILS_PER_STATION = 10;
const QUIZ_CODE_FAILS_PER_IP = 20;
const QUIZ_CODE_WINDOW_S = 15 * 60;

/**
 * L'allievo scrive il suo codice quiz (6 caratteri, maiuscole e minuscole
 * indifferenti) ed entra subito. Solo allievi di QUESTA autoscuola con il
 * posto quiz. Contano solo i tentativi sbagliati: una sala piena di allievi
 * che entrano non blocca la postazione.
 */
export async function loginWithQuizCode(station: ResolvedStation, rawCode: string, ip: string) {
  const stationKey = `sala-quiz:code-fail:station:${station.id}`;
  const ipKey = `sala-quiz:code-fail:ip:${ip}`;
  if (
    (await isRateLimited(stationKey, QUIZ_CODE_FAILS_PER_STATION)) ||
    (await isRateLimited(ipKey, QUIZ_CODE_FAILS_PER_IP))
  ) {
    throw new SalaQuizError("RATE_LIMITED", "Troppi codici sbagliati. Riprova fra qualche minuto.", 429);
  }

  const code = normalizeQuizCode(rawCode);
  const member = code
    ? await prisma.companyMember.findUnique({
        where: { companyId_quizCode: { companyId: station.companyId, quizCode: code } },
        select: { userId: true, autoscuolaRole: true, quizSeatGrantedAt: true },
      })
    : null;
  if (!member || member.autoscuolaRole !== "STUDENT") {
    await hitRateLimit(stationKey, QUIZ_CODE_FAILS_PER_STATION, QUIZ_CODE_WINDOW_S);
    await hitRateLimit(ipKey, QUIZ_CODE_FAILS_PER_IP, QUIZ_CODE_WINDOW_S);
    throw new SalaQuizError("INVALID", "Codice non valido. Controllalo e riprova.");
  }
  if (!member.quizSeatGrantedAt) {
    throw new SalaQuizError(
      "NO_QUIZ",
      "Non hai ancora i quiz attivi: chiedi in segreteria. Intanto puoi allenarti senza collegarti.",
      403,
    );
  }
  // REG-981: app bloccata dalla segreteria, niente quiz neanche in sala.
  if (await isStudentAppBlocked(station.companyId, member.userId)) throw new AppBlockedError();

  // Una persona per postazione: chiude chi era rimasto collegato.
  await prisma.quizStationSession.updateMany({
    where: { stationId: station.id, endedAt: null },
    data: { endedAt: new Date() },
  });

  const token = newToken();
  const now = Date.now();
  await prisma.quizStationSession.create({
    data: {
      stationId: station.id,
      studentId: member.userId,
      tokenHash: sha256(token),
      lastActivityAt: new Date(now),
      expiresAt: new Date(now + STUDENT_MAX_MS),
    },
  });
  const jar = await cookies();
  jar.set(STUDENT_COOKIE, token, { ...cookieBase, maxAge: Math.round(STUDENT_MAX_MS / 1000) });
  return describeStudent(station.companyId, member.userId);
}
