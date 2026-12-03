/**
 * REG-830 — il «Salva» unico del foglio guida dell'app istruttore.
 *
 * Una richiesta sola per presenza, nota, tipo di guida, pagellino e pagamento.
 * Non riscrive le regole: chiama in ordine le tre azioni che il web usa già
 * (`updateAutoscuolaAppointmentStatus`, `updateAutoscuolaAppointmentDetails`,
 * `setManualPaymentStatus`), così permessi, crediti e storico restano in un
 * posto solo. L'ordine conta: il pagellino si accetta solo su una guida
 * effettuata, quindi la presenza va per prima.
 *
 * Guida di un altro istruttore: si può salvare, ma solo con la conferma
 * esplicita (`confirmOtherInstructor`). Senza, la risposta porta
 * `code: OTHER_INSTRUCTOR_CONFIRM` e l'app mostra l'avviso. A salvataggio
 * fatto resta una riga `AutoscuolaAppointmentColleagueEdit` e parte la push
 * all'istruttore della guida. Vale solo per l'istruttore «puro»: titolare e
 * titolare-istruttore non hanno né avviso né notifica.
 */
import { after } from "next/server";
import { prisma } from "@/db/prisma";
import { requireServiceAccess } from "@/lib/service-access";
import { isInstructor } from "@/lib/autoscuole/roles";
import { notifyAutoscuolaUser } from "@/lib/autoscuole/notify";
import { staffDisplayNames } from "@/lib/autoscuole/staff-display-name";
import {
  setManualPaymentStatus,
  updateAutoscuolaAppointmentDetails,
  updateAutoscuolaAppointmentStatus,
} from "@/lib/actions/autoscuole.actions";
import {
  LESSON_EDITED_KIND,
  OTHER_INSTRUCTOR_CONFIRM_CODE,
  lessonEditedText,
  type LessonEditField,
} from "@/lib/autoscuole/lesson-sheet-text";

export type LessonSheetSaveInput = {
  appointmentId: string;
  status?: "checked_in" | "no_show";
  lessonTypes?: string[];
  notes?: string | null;
  evaluations?: Array<{ itemId: string; score?: number | null; notApplicable?: boolean }>;
  manualPaymentStatus?: "paid" | "unpaid";
  confirmOtherInstructor?: boolean;
};

type Fail = { success: false; message: string; code?: string; saved?: LessonEditField[] };

/** Presente = `checked_in` o già `completed`; assente = `no_show`. */
const outcomeOf = (status: string | null): "checked_in" | "no_show" | null => {
  const s = (status ?? "").trim().toLowerCase();
  if (s === "checked_in" || s === "completed") return "checked_in";
  if (s === "no_show") return "no_show";
  return null;
};

const typesKey = (list: string[] | null | undefined) =>
  [...(list ?? [])].map((t) => t.trim().toLowerCase()).filter(Boolean).sort().join("|");

/** Cosa cambia davvero rispetto alla guida com'è (puro, per i test). */
export function lessonSheetChanges(
  current: { status: string; notes: string | null; types: string[]; type: string | null; manualPaymentStatus: string | null },
  input: Omit<LessonSheetSaveInput, "appointmentId" | "confirmOtherInstructor">,
): LessonEditField[] {
  const out: LessonEditField[] = [];
  if (input.status && outcomeOf(current.status) !== input.status) out.push("presence");
  if (input.manualPaymentStatus && current.manualPaymentStatus !== input.manualPaymentStatus) out.push("payment");
  if (input.evaluations !== undefined) out.push("evaluation");
  if (input.notes !== undefined && (input.notes ?? "") !== (current.notes ?? "")) out.push("notes");
  if (input.lessonTypes !== undefined) {
    const now = current.types.length ? current.types : current.type ? [current.type] : [];
    if (typesKey(now) !== typesKey(input.lessonTypes)) out.push("types");
  }
  return out;
}

export async function saveLessonSheet(input: LessonSheetSaveInput) {
  const { membership } = await requireServiceAccess("AUTOSCUOLE");
  const appointment = await prisma.autoscuolaAppointment.findFirst({
    where: { id: input.appointmentId, companyId: membership.companyId },
    select: {
      id: true,
      status: true,
      notes: true,
      type: true,
      types: true,
      manualPaymentStatus: true,
      startsAt: true,
      instructorId: true,
      instructor: { select: { userId: true, name: true } },
      coInstructors: { select: { instructorId: true } },
      student: { select: { name: true } },
    },
  });
  if (!appointment) return { success: false, message: "Appuntamento non trovato." } satisfies Fail;

  // Guida di un collega? Conta solo per l'istruttore «puro».
  let other = false;
  if (isInstructor(membership.autoscuolaRole) && membership.role !== "admin") {
    const own = await prisma.autoscuolaInstructor.findFirst({
      where: { companyId: membership.companyId, userId: membership.userId, status: { not: "inactive" } },
      select: { id: true },
    });
    if (!own) return { success: false, message: "Profilo istruttore non trovato per questo account." } satisfies Fail;
    other =
      appointment.instructorId !== own.id &&
      !appointment.coInstructors.some((c) => c.instructorId === own.id);
  }
  if (other && !input.confirmOtherInstructor) {
    return {
      success: false,
      code: OTHER_INSTRUCTOR_CONFIRM_CODE,
      message: "Questa guida non l'hai fatta tu. Vuoi salvare lo stesso?",
      instructorName: appointment.instructor?.name ?? null,
    };
  }

  const changes = lessonSheetChanges(appointment, input);
  const saved: LessonEditField[] = [];
  const confirm = other ? { confirmOtherInstructor: true } : {};

  if (changes.includes("presence")) {
    const res = await updateAutoscuolaAppointmentStatus({
      appointmentId: appointment.id,
      status: input.status!,
      ...confirm,
    });
    if (!res.success) return { success: false, message: res.message ?? "Presenza non salvata.", saved } satisfies Fail;
    saved.push("presence");
  }

  const detailFields = changes.filter((f) => f === "evaluation" || f === "notes" || f === "types");
  if (detailFields.length) {
    const res = await updateAutoscuolaAppointmentDetails({
      appointmentId: appointment.id,
      ...(input.lessonTypes !== undefined ? { lessonTypes: input.lessonTypes } : {}),
      ...(input.notes !== undefined ? { notes: input.notes } : {}),
      ...(input.evaluations !== undefined ? { evaluations: input.evaluations } : {}),
      ...confirm,
    });
    if (!res.success) return { success: false, message: res.message ?? "Modifiche non salvate.", saved } satisfies Fail;
    saved.push(...detailFields);
  }

  let paymentEvent: unknown = null;
  if (changes.includes("payment")) {
    const res = await setManualPaymentStatus({ appointmentId: appointment.id, status: input.manualPaymentStatus! });
    if (!res.success) return { success: false, message: res.message ?? "Pagamento non salvato.", saved } satisfies Fail;
    paymentEvent = (res as { data?: { paymentEvent?: unknown } }).data?.paymentEvent ?? null;
    saved.push("payment");
  }

  if (other && saved.length && appointment.instructorId) {
    const edit = await prisma.autoscuolaAppointmentColleagueEdit.create({
      data: {
        companyId: membership.companyId,
        appointmentId: appointment.id,
        instructorId: appointment.instructorId,
        actorUserId: membership.userId,
        fields: saved,
        presence: saved.includes("presence") ? input.status ?? null : null,
      },
      select: { id: true },
    });
    scheduleColleagueEditNotice(edit.id);
  }

  const fresh = await prisma.autoscuolaAppointment.findUnique({
    where: { id: appointment.id },
    select: {
      status: true,
      notes: true,
      type: true,
      types: true,
      manualPaymentStatus: true,
      outcomeAt: true,
      outcomeByUserId: true,
    },
  });
  const names = await staffDisplayNames(membership.companyId, [fresh?.outcomeByUserId]);
  const outcomeBy = fresh?.outcomeByUserId ? { name: names.get(fresh.outcomeByUserId) ?? null } : null;
  return { success: true as const, data: { ...fresh, outcomeBy, saved, paymentEvent } };
}

/** Push all'istruttore della guida. Non lancia mai: il salvataggio è già fatto. */
export async function notifyColleagueEdit(editId: string): Promise<void> {
  try {
    const edit = await prisma.autoscuolaAppointmentColleagueEdit.findUnique({
      where: { id: editId },
      select: {
        id: true,
        companyId: true,
        fields: true,
        presence: true,
        actorUserId: true,
        createdAt: true,
        appointment: {
          select: {
            id: true,
            startsAt: true,
            student: { select: { id: true, name: true } },
            instructor: { select: { userId: true } },
          },
        },
      },
    });
    const recipient = edit?.appointment.instructor?.userId;
    if (!edit || !recipient || recipient === edit.actorUserId) return;
    const names = await staffDisplayNames(edit.companyId, [edit.actorUserId]);
    const actorName = (edit.actorUserId && names.get(edit.actorUserId)) || "Un collega";
    const studentName = edit.appointment.student?.name?.trim() || "un allievo";
    const text = lessonEditedText({
      actorName,
      studentName,
      startsAt: edit.appointment.startsAt,
      fields: edit.fields as LessonEditField[],
      presence: edit.presence === "no_show" ? "no_show" : edit.presence === "checked_in" ? "checked_in" : null,
    });
    await notifyAutoscuolaUser({
      companyId: edit.companyId,
      kind: LESSON_EDITED_KIND,
      audience: "instructor",
      recipient: { userId: recipient },
      // Solo App: è un avviso di servizio fra colleghi, senza riga nelle impostazioni.
      channels: ["push"],
      title: text.title,
      body: text.body,
      appointmentId: edit.appointment.id,
      data: {
        editId: edit.id,
        appointmentId: edit.appointment.id,
        startsAt: edit.appointment.startsAt.toISOString(),
        studentId: edit.appointment.student?.id ?? null,
        studentName,
        actorName,
        fields: edit.fields,
        presence: edit.presence,
      },
    });
  } catch (error) {
    console.error("[REG-830] avviso al collega non inviato", error);
  }
}

export function scheduleColleagueEditNotice(editId: string): void {
  try {
    after(() => notifyColleagueEdit(editId));
  } catch {
    void notifyColleagueEdit(editId);
  }
}
