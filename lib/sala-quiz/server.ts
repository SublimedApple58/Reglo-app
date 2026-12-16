import "server-only";

import crypto from "crypto";
import { after } from "next/server";
import { cookies } from "next/headers";
import { prisma } from "@/db/prisma";
import { sendDynamicEmail } from "@/email";
import { compare, hash } from "@/lib/encrypt";
import { normalizeToE164 } from "@/lib/phone-e164";
import { sendAutoscuolaPushToUsers } from "@/lib/autoscuole/push";
import { findCurrentCase } from "@/lib/autoscuole/cases";
import { isUndeliverableEmail } from "@/lib/users/placeholder-email";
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
export const LOGIN_CODE_TTL_MS = 5 * 60 * 1000;
const LOGIN_CODE_MAX_ATTEMPTS = 5;
const LOGIN_CODE_COOLDOWN_MS = 30 * 1000;
const LOGIN_CODES_PER_STUDENT_WINDOW = 5;
const LOGIN_CODES_PER_STATION_WINDOW = 20;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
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
      | "NO_QUIZ"
      | "NO_CHANNEL",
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
 * Solo in sviluppo locale (`next dev`): con `SALA_QUIZ_DEV_CODE=123456` i codici
 * sono quello e non parte nessun invio. Serve a e2e e catture; in produzione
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

// ── Collegare il profilo: telefono (o email) + codice sul telefono ───────────

function maskPhone(e164: string) {
  const digits = e164.replace(/^\+39/, "").replace(/\D/g, "");
  if (digits.length < 6) return "•••";
  return `${digits.slice(0, 3)} ••• •• ${digits.slice(-2)}`;
}

function maskEmail(email: string) {
  const [local, domain] = email.split("@");
  if (!domain) return "•••";
  return `${local.slice(0, 1)}•••@${domain}`;
}

/** L'allievo di QUESTA autoscuola che corrisponde a «telefono o email». */
async function findStudent(companyId: string, rawIdentifier: string) {
  const identifier = rawIdentifier.trim();
  if (identifier.includes("@")) {
    const member = await prisma.companyMember.findFirst({
      where: {
        companyId,
        autoscuolaRole: "STUDENT",
        user: { email: { equals: identifier, mode: "insensitive" } },
      },
      select: {
        quizSeatGrantedAt: true,
        user: { select: { id: true, email: true, loginPhone: true, phone: true } },
      },
    });
    return member ? { ...member, matched: "email" as const } : null;
  }

  const normalized = normalizeToE164(identifier);
  if (!normalized.ok) return null;
  const e164 = normalized.e164;
  // `loginPhone` è unico ed E.164; `phone` è un recapito scritto in mille modi:
  // si confronta normalizzato, fra gli allievi di questa autoscuola.
  const members = await prisma.companyMember.findMany({
    where: {
      companyId,
      autoscuolaRole: "STUDENT",
      user: { OR: [{ loginPhone: e164 }, { phone: { not: null } }] },
    },
    select: {
      quizSeatGrantedAt: true,
      user: { select: { id: true, email: true, loginPhone: true, phone: true } },
    },
  });
  const match =
    members.find((m) => m.user.loginPhone === e164) ??
    members.find((m) => {
      const n = normalizeToE164(m.user.phone);
      return n.ok && n.e164 === e164;
    });
  return match ? { ...match, matched: "phone" as const, e164 } : null;
}

export async function requestLoginCode(station: ResolvedStation, rawIdentifier: string) {
  const student = await findStudent(station.companyId, rawIdentifier);
  if (!student) {
    throw new SalaQuizError(
      "NOT_FOUND",
      rawIdentifier.includes("@")
        ? "Non troviamo un allievo con questa email."
        : "Non troviamo un allievo con questo numero.",
      404,
    );
  }
  if (!student.quizSeatGrantedAt) {
    throw new SalaQuizError(
      "NO_QUIZ",
      "Non hai ancora i quiz attivi: chiedi in segreteria. Intanto puoi allenarti senza collegarti.",
      403,
    );
  }

  const studentId = student.user.id;
  const now = Date.now();
  const windowStart = new Date(now - LOGIN_WINDOW_MS);
  const [recentForStudent, recentForStation] = await Promise.all([
    prisma.quizStationLoginCode.findMany({
      where: { studentId, createdAt: { gt: windowStart } },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    }),
    prisma.quizStationLoginCode.count({
      where: { stationId: station.id, createdAt: { gt: windowStart } },
    }),
  ]);
  if (
    recentForStudent.length >= LOGIN_CODES_PER_STUDENT_WINDOW ||
    recentForStation >= LOGIN_CODES_PER_STATION_WINDOW
  ) {
    throw new SalaQuizError(
      "RATE_LIMITED",
      "Troppi codici in poco tempo. Riprova fra qualche minuto.",
      429,
    );
  }
  if (recentForStudent[0] && now - recentForStudent[0].createdAt.getTime() < LOGIN_CODE_COOLDOWN_MS) {
    const wait = Math.ceil(
      (LOGIN_CODE_COOLDOWN_MS - (now - recentForStudent[0].createdAt.getTime())) / 1000,
    );
    throw new SalaQuizError("RATE_LIMITED", `Puoi chiedere un altro codice fra ${wait} secondi.`, 429);
  }

  const fixed = devFixedCode();
  const code = fixed ?? generateSixDigits();
  const expiresAt = new Date(now + LOGIN_CODE_TTL_MS);

  // Solo l'ultimo codice vale.
  await prisma.quizStationLoginCode.updateMany({
    where: { stationId: station.id, studentId, usedAt: null },
    data: { usedAt: new Date(now) },
  });
  await prisma.quizStationLoginCode.create({
    data: { stationId: station.id, studentId, codeHash: await hash(code), expiresAt },
  });

  const email = isUndeliverableEmail(student.user.email) ? null : student.user.email;
  let toApp = false;
  if (!fixed) {
    const push = await sendAutoscuolaPushToUsers({
      companyId: station.companyId,
      userIds: [studentId],
      title: "Sala quiz",
      body: `Il tuo codice è ${code.slice(0, 3)} ${code.slice(3)}. Scade fra 5 minuti.`,
      // Niente `kind`: l'app mostra il banner e non apre niente al tocco.
      data: {},
    }).catch(() => null);
    toApp = (push?.sent ?? 0) > 0;
    if (email) {
      after(async () => {
        try {
          await sendDynamicEmail({
            to: email,
            subject: `${code} è il tuo codice per la sala quiz`,
            heading: "Collegati alla sala quiz",
            body: `Inserisci questo codice sulla postazione «${station.name}» di ${station.company.name}:`,
            highlight: { label: "Il tuo codice", value: code, mono: true },
            bodyAfter: "Il codice scade fra 5 minuti.",
            footerNote: "Se non sei tu alla postazione, ignora questa email: senza il codice nessuno entra nel tuo profilo.",
          });
        } catch (err) {
          console.error("[sala-quiz] email non inviata", err);
        }
      });
    }
    if (!toApp && !email) {
      throw new SalaQuizError(
        "NO_CHANNEL",
        "Non riusciamo a mandarti il codice: apri l'app Reglo sul telefono, attiva le notifiche e riprova.",
        409,
      );
    }
  } else {
    toApp = true;
  }

  return {
    toApp,
    toEmail: Boolean(email) && !fixed,
    destination:
      student.matched === "phone" && "e164" in student
        ? maskPhone(student.e164)
        : email
          ? maskEmail(email)
          : null,
    expiresInSec: Math.round(LOGIN_CODE_TTL_MS / 1000),
  };
}

export async function verifyLoginCode(
  station: ResolvedStation,
  rawIdentifier: string,
  rawCode: string,
) {
  const code = rawCode.replace(/\D/g, "");
  const invalid = new SalaQuizError("INVALID", "Codice non valido o scaduto.");
  if (code.length !== 6) throw invalid;
  const student = await findStudent(station.companyId, rawIdentifier);
  if (!student || !student.quizSeatGrantedAt) throw invalid;

  const pending = await prisma.quizStationLoginCode.findFirst({
    where: {
      stationId: station.id,
      studentId: student.user.id,
      usedAt: null,
      expiresAt: { gt: new Date() },
    },
    orderBy: { createdAt: "desc" },
  });
  if (!pending || pending.attempts >= LOGIN_CODE_MAX_ATTEMPTS) throw invalid;

  const ok = await compare(code, pending.codeHash);
  if (!ok) {
    const attempts = pending.attempts + 1;
    await prisma.quizStationLoginCode.update({
      where: { id: pending.id },
      data: {
        attempts,
        ...(attempts >= LOGIN_CODE_MAX_ATTEMPTS ? { usedAt: new Date() } : {}),
      },
    });
    throw invalid;
  }

  const burned = await prisma.quizStationLoginCode.updateMany({
    where: { id: pending.id, usedAt: null },
    data: { usedAt: new Date() },
  });
  if (burned.count !== 1) throw invalid;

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
      studentId: student.user.id,
      tokenHash: sha256(token),
      lastActivityAt: new Date(now),
      expiresAt: new Date(now + STUDENT_MAX_MS),
    },
  });
  const jar = await cookies();
  jar.set(STUDENT_COOKIE, token, { ...cookieBase, maxAge: Math.round(STUDENT_MAX_MS / 1000) });
  return describeStudent(station.companyId, student.user.id);
}
