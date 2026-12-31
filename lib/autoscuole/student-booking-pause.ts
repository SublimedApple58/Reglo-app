import { prisma } from "@/db/prisma";
import { isBookingBlockActive, isBookingBlockExpired } from "@/lib/autoscuole/booking-block";
import { releaseExpiredManualBlocks } from "@/lib/autoscuole/booking-block-expiry";
import { getCachedCompanyServiceLimits } from "@/lib/autoscuole/cached-service";
import {
  getStudentUnpaidTotals,
  readAutoBlockSettings,
  reconcileUnpaidAutoBlock,
} from "@/lib/autoscuole/unpaid-auto-block";

/**
 * REG-1007 — la pausa delle prenotazioni di un allievo, in un posto solo: la
 * stessa regola dà `BOOKING_SUSPENDED` / `UNPAID_THRESHOLD` alla conferma
 * (`ensureStudentCanBookFromApp`, Passaguida «accetta») e svuota le liste delle
 * offerte (posti liberati, Passaguida, recupero della casella). Così l'allievo
 * in pausa non vede guide che poi gli verrebbero rifiutate.
 *
 * Passi, come prima nella conferma:
 * 1. pausa a tempo scaduta (REG-442) → si rilascia;
 * 2. pausa per debito accesa → si riallinea la riga col debito di adesso
 *    (può accendere o spegnere la pausa, e scrive sul DB);
 * 3. altrimenti vale il blocco salvato.
 *
 * NON è una server action: lo `studentId` arriva da chi la chiama.
 */
export type StudentBookingPauseState = {
  bookingBlocked: boolean;
  bookingBlockReason: string | null;
  bookingBlockUntil: Date | null;
  unpaidBlockClearedAtCount: number | null;
  unpaidBlockClearedAtMinutes: number | null;
  /** Esente dal blocco per pagamenti (titolare). Assente = non esente. */
  unpaidAutoBlockExempt?: boolean;
};

export const STUDENT_BOOKING_PAUSE_SELECT = {
  bookingBlocked: true,
  bookingBlockReason: true,
  bookingBlockUntil: true,
  unpaidBlockClearedAtCount: true,
  unpaidBlockClearedAtMinutes: true,
  unpaidAutoBlockExempt: true,
} as const;

export type StudentBookingPause = {
  paused: boolean;
  /** `manual` = pausa della segreteria, `unpaid_threshold` = pausa per debito. */
  reason: "manual" | "unpaid_threshold" | null;
};

const NOT_PAUSED: StudentBookingPause = { paused: false, reason: null };

export async function resolveStudentBookingPause({
  companyId,
  studentId,
  member,
  limits,
}: {
  companyId: string;
  studentId: string;
  /** La riga dell'allievo, se il chiamante l'ha già letta (con `STUDENT_BOOKING_PAUSE_SELECT`). `null` = non è un allievo. */
  member?: StudentBookingPauseState | null;
  /** `CompanyService.limits`, se il chiamante li ha già letti. */
  limits?: Record<string, unknown>;
}): Promise<StudentBookingPause> {
  const row =
    member !== undefined
      ? member
      : await prisma.companyMember.findFirst({
          where: { companyId, userId: studentId, autoscuolaRole: "STUDENT" },
          select: STUDENT_BOOKING_PAUSE_SELECT,
        });
  if (!row) return NOT_PAUSED;

  const blockExpired = isBookingBlockExpired(row);
  if (blockExpired) {
    await releaseExpiredManualBlocks({ companyId, userId: studentId });
  }
  const storedReason = blockExpired ? null : ((row.bookingBlockReason as StudentBookingPause["reason"]) ?? null);
  let paused = isBookingBlockActive(row);
  let reason: StudentBookingPause["reason"] = paused ? storedReason ?? "manual" : null;

  const autoBlockSettings = readAutoBlockSettings(limits ?? (await getCachedCompanyServiceLimits(companyId)));
  if (autoBlockSettings.enabled) {
    const unpaid = await getStudentUnpaidTotals(companyId, studentId);
    const reconciled = await reconcileUnpaidAutoBlock({
      companyId,
      userId: studentId,
      state: {
        bookingBlocked: blockExpired ? false : row.bookingBlocked,
        bookingBlockReason: storedReason,
        unpaidBlockClearedAtCount: row.unpaidBlockClearedAtCount ?? null,
        unpaidBlockClearedAtMinutes: row.unpaidBlockClearedAtMinutes ?? null,
        unpaidAutoBlockExempt: row.unpaidAutoBlockExempt ?? false,
      },
      unpaid,
      settings: autoBlockSettings,
    });
    paused = reconciled.bookingBlocked;
    reason = paused ? ((reconciled.bookingBlockReason as StudentBookingPause["reason"]) ?? "manual") : null;
  }
  return paused ? { paused, reason } : NOT_PAUSED;
}

/** Il `code` del rifiuto alla conferma, per una pausa attiva. */
export const studentBookingPauseCode = (pause: StudentBookingPause) =>
  pause.reason === "unpaid_threshold" ? ("UNPAID_THRESHOLD" as const) : ("BOOKING_SUSPENDED" as const);
