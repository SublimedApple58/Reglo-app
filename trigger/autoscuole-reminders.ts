import { schedules } from "@trigger.dev/sdk/v3";
import { getPrisma } from "@/trigger/prisma";
import {
  processAutoscuolaAutoCheckin,
  processAutoscuolaAutoCompleteCheckedIn,
  processAutoscuolaAutoPendingReview,
  processAutoscuolaConfiguredAppointmentReminders,
  processAutoscuolaDayBeforeReminders,
  processAutoscuolaMorningReminders,
  processAutoscuolaAppointmentReminders,
  processAutoscuolaCaseDeadlines,
  processAutoscuolaPenaltyCharges,
  processAutoscuolaLessonSettlement,
  processAutoscuolaPaymentRetries,
  processAutoscuolaInvoiceFinalization,
} from "@/lib/autoscuole/communications";
import { cleanupAutoscuolaVoiceRetention } from "@/lib/autoscuole/voice";
import { processAutoscuolaTheoryReminders } from "@/lib/autoscuole/theory-reminders";
import { processTheoryLessonReminders } from "@/lib/autoscuole/theory-lesson-reminders";
import { processExamReadyNudge } from "@/lib/autoscuole/exam-ready-nudge";
import { processAutoscuolaCreationNotices } from "@/lib/autoscuole/creation-notice-queue";

export const autoscuoleReminders = schedules.task({
  id: "autoscuole-reminders",
  cron: "*/1 * * * *",
  run: async () => {
    const prisma = await getPrisma();
    const now = new Date();
    const errors: string[] = [];
    const safe = async (name: string, fn: () => Promise<unknown>) => {
      try {
        await fn();
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error(`[reminders] ${name} failed: ${msg}`);
        errors.push(name);
      }
    };
    await safe("autoComplete", () => processAutoscuolaAutoCompleteCheckedIn({ prisma }));
    await safe("autoCheckin", () => processAutoscuolaAutoCheckin({ prisma }));
    await safe("autoPendingReview", () => processAutoscuolaAutoPendingReview({ prisma }));
    await safe("penaltyCharges", () => processAutoscuolaPenaltyCharges({ prisma }));
    await safe("lessonSettlement", () => processAutoscuolaLessonSettlement({ prisma }));
    await safe("paymentRetries", () => processAutoscuolaPaymentRetries({ prisma }));
    await safe("invoiceFinalization", () => processAutoscuolaInvoiceFinalization({ prisma }));
    await safe("configuredReminders", () => processAutoscuolaConfiguredAppointmentReminders({ prisma }));
    await safe("morningReminders", () => processAutoscuolaMorningReminders({ prisma, now }));
    await safe("dayBeforeReminders", () => processAutoscuolaDayBeforeReminders({ prisma, now }));
    await safe("appointmentReminders", () => processAutoscuolaAppointmentReminders({ prisma }));
    // REG-758: «guida fissata», raggruppata per allievo.
    await safe("creationNotices", () => processAutoscuolaCreationNotices({ prisma, now }));
    await safe("caseDeadlines", () => processAutoscuolaCaseDeadlines({ prisma }));
    await safe("theoryReminders", () => processAutoscuolaTheoryReminders({ prisma, now }));
    // Lezioni v2: spenti (`THEORY_V2_REMINDERS = false`), scrivono la prova a secco nei log.
    await safe("theoryLessonReminders", () => processTheoryLessonReminders({ prisma, now }));
    await safe("examReadyNudge", () => processExamReadyNudge({ prisma, now }));
    if (now.getUTCMinutes() === 0) {
      await safe("voiceRetention", () => cleanupAutoscuolaVoiceRetention({ prisma, now }));
    }
    return { ok: errors.length === 0, errors };
  },
});
