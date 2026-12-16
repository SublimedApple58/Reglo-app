import "server-only";

import crypto from "crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/db/prisma";
import { QUIZ_CODE_ALPHABET, QUIZ_CODE_LENGTH } from "./quiz-code-format";

export { normalizeQuizCode } from "./quiz-code-format";

/**
 * Codice quiz personale (REG-975): 6 caratteri fra lettere e numeri, senza
 * quelli che si confondono (0/O, 1/I/L). Uno per allievo e per autoscuola
 * (`CompanyMember.quizCode`, unico nell'autoscuola). Si scrive sul PC della sala
 * quiz per collegare il profilo. Maiuscole e minuscole sono indifferenti.
 *
 * Si crea alla prima lettura (tab Quiz del titolare, `/api/mobile/me`), solo per
 * un allievo con il posto quiz. Il titolare lo rigenera: chi era collegato con
 * quello vecchio esce subito. Vedi docs/features/sala-quiz.md.
 */

function generateQuizCode() {
  let code = "";
  for (let i = 0; i < QUIZ_CODE_LENGTH; i++) {
    code += QUIZ_CODE_ALPHABET[crypto.randomInt(0, QUIZ_CODE_ALPHABET.length)];
  }
  return code;
}

const isUniqueViolation = (e: unknown) =>
  e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

async function writeNewCode(companyId: string, userId: string, onlyIfMissing: boolean) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const code = generateQuizCode();
    try {
      const res = await prisma.companyMember.updateMany({
        where: { companyId, userId, ...(onlyIfMissing ? { quizCode: null } : {}) },
        data: { quizCode: code },
      });
      return res.count === 1 ? code : null;
    } catch (e) {
      if (!isUniqueViolation(e)) throw e;
    }
  }
  throw new Error("Impossibile creare il codice quiz.");
}

/**
 * Il codice dell'allievo, creato se manca. `null` se non è un allievo di
 * questa autoscuola con il posto quiz.
 */
export async function ensureQuizCode(companyId: string, userId: string): Promise<string | null> {
  const member = await prisma.companyMember.findUnique({
    where: { companyId_userId: { companyId, userId } },
    select: { autoscuolaRole: true, quizSeatGrantedAt: true, quizCode: true },
  });
  if (!member || member.autoscuolaRole !== "STUDENT" || !member.quizSeatGrantedAt) return null;
  if (member.quizCode) return member.quizCode;
  const created = await writeNewCode(companyId, userId, true);
  if (created) return created;
  // Creato in parallelo da un'altra richiesta.
  const again = await prisma.companyMember.findUnique({
    where: { companyId_userId: { companyId, userId } },
    select: { quizCode: true },
  });
  return again?.quizCode ?? null;
}

/** Codice nuovo: quello vecchio non vale più e chi era collegato esce. */
export async function regenerateQuizCode(companyId: string, userId: string): Promise<string> {
  const code = await writeNewCode(companyId, userId, false);
  if (!code) throw new Error("Allievo non trovato.");
  await prisma.quizStationSession.updateMany({
    where: { studentId: userId, endedAt: null, station: { companyId } },
    data: { endedAt: new Date() },
  });
  return code;
}

