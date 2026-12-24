import { prisma } from "@/db/prisma";
import { TODO_NOTIFICATION_KIND } from "@/lib/autoscuole/fascicolo/todo-notices";

/** Max notifications returned to the bell panel (scrollable, no separate page). */
const RECENT_LIMIT = 50;

/** One row as rendered by the owner bell/inbox panel. */
export type AutoscuolaNotificationItem = {
  id: string;
  kind: string;
  studentName: string | null;
  /** ISO string of the cancelled guide's start, or null. */
  startsAt: string | null;
  instructorName: string | null;
  lessonType: string | null;
  /** Payload extra per i kind consorzio (requestId, schoolName, vehicleName). */
  meta: Record<string, unknown> | null;
  read: boolean;
  /** «Da fare»: la cosa è stata fatta. La riga resta, con «Risolta». */
  resolved: boolean;
  studentId: string | null;
  appointmentId: string | null;
  /** ISO string of when the notification was created (i.e. the cancellation). */
  createdAt: string;
};

export type AutoscuolaNotificationsPayload = {
  items: AutoscuolaNotificationItem[];
  unreadCount: number;
};

/**
 * Recent notifications for a company + unread count (company-scoped read state).
 * `withTodo`: le cose da fare del Gestionale, solo per titolare e
 * istruttore-titolare a modulo acceso.
 */
export async function listAutoscuolaNotifications(
  companyId: string,
  { withTodo = false }: { withTodo?: boolean } = {},
): Promise<AutoscuolaNotificationsPayload> {
  const where = {
    companyId,
    hiddenAt: null,
    ...(withTodo ? {} : { kind: { not: TODO_NOTIFICATION_KIND } }),
  };
  const [rows, unreadCount] = await Promise.all([
    prisma.autoscuolaNotification.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: RECENT_LIMIT,
    }),
    prisma.autoscuolaNotification.count({
      where: { ...where, readAt: null },
    }),
  ]);

  return {
    unreadCount,
    items: rows.map((n) => ({
      id: n.id,
      kind: n.kind,
      studentName: n.studentName,
      startsAt: n.startsAt ? n.startsAt.toISOString() : null,
      instructorName: n.instructorName,
      lessonType: n.lessonType,
      meta: (n.meta ?? null) as Record<string, unknown> | null,
      read: n.readAt != null,
      resolved: n.resolvedAt != null,
      studentId: n.studentId,
      appointmentId: n.appointmentId,
      createdAt: n.createdAt.toISOString(),
    })),
  };
}

/**
 * Notifica in-app "Richiesta guida" per il CONSORZIO: un'autoscuola consorziata
 * chiede uno slot. Il click nella campanella apre l'agenda con il ghost sullo
 * slot richiesto (deep-link ?guideRequestId=…). Vedi docs/features/consorzio.md.
 */
export async function createConsortiumGuideRequestNotification(input: {
  companyId: string;
  requestId: string;
  studentName: string;
  schoolName: string;
  vehicleName: string | null;
  startsAt: Date;
}): Promise<void> {
  await prisma.autoscuolaNotification.create({
    data: {
      companyId: input.companyId,
      kind: "consortium_guide_request",
      studentName: input.studentName,
      startsAt: input.startsAt,
      meta: {
        requestId: input.requestId,
        schoolName: input.schoolName,
        vehicleName: input.vehicleName,
      },
    },
  });
}

/**
 * Risposta di un allievo su WhatsApp (REG-500) → campanella del titolare.
 *
 * Perché qui e non in una schermata nuova: la campanella è già il posto dove
 * l'autoscuola guarda quando "è successo qualcosa con un allievo" (ci arrivano
 * già le cancellazioni e le richieste del consorzio). Una inbox separata
 * sarebbe un secondo posto da ricordarsi di aprire — e quello che non si apre
 * non si legge, che è esattamente il problema da cui partiamo.
 *
 * Il testo sta in `meta.text`: `studentName` resta il nome per l'avatar.
 */
export async function createWhatsAppReplyNotification(input: {
  companyId: string;
  studentId: string | null;
  studentName: string | null;
  text: string;
  phone: string;
}): Promise<void> {
  await prisma.autoscuolaNotification.create({
    data: {
      companyId: input.companyId,
      kind: "whatsapp_reply",
      studentId: input.studentId,
      studentName: input.studentName,
      meta: {
        // Tagliato: la campanella mostra un estratto, non un thread.
        text: input.text.slice(0, 500),
        phone: input.phone,
      },
    },
  });
}

/**
 * Aggiorna la notifica "Richiesta guida" quando il consorzio accetta/rifiuta:
 * la riga in campanella cambia stato in "Guida accettata"/"Guida rifiutata"
 * (icona verde/rossa nel prototipo) invece di restare una richiesta pendente.
 * La marca anche come letta: l'esito è un'azione del titolare stesso, non un
 * nuovo evento da notificare. `startsAt` (solo accettata) riallinea l'orario
 * mostrato allo slot effettivo quando la richiesta è stata spostata.
 */
export async function resolveConsortiumGuideRequestNotification(input: {
  companyId: string;
  requestId: string;
  outcome: "accepted" | "rejected";
  startsAt?: Date;
}): Promise<void> {
  await prisma.autoscuolaNotification.updateMany({
    where: {
      companyId: input.companyId,
      kind: "consortium_guide_request",
      meta: { path: ["requestId"], equals: input.requestId },
    },
    data: {
      kind:
        input.outcome === "accepted"
          ? "consortium_guide_accepted"
          : "consortium_guide_rejected",
      ...(input.startsAt ? { startsAt: input.startsAt } : {}),
      readAt: new Date(),
    },
  });
}

/** Mark every currently-unread notification of a company as read (per-company). */
export async function markAutoscuolaNotificationsRead(
  companyId: string,
): Promise<void> {
  await prisma.autoscuolaNotification.updateMany({
    where: { companyId, readAt: null },
    data: { readAt: new Date() },
  });
}

/**
 * Delete all of a company's notifications (the bell "trash" action). Le cose
 * da fare ancora aperte si nascondono soltanto: cancellate, tornerebbero al
 * controllo dopo. Quando si risolvono spariscono davvero.
 */
export async function deleteAutoscuolaNotifications(
  companyId: string,
): Promise<void> {
  const now = new Date();
  await prisma.$transaction([
    prisma.autoscuolaNotification.updateMany({
      where: { companyId, dedupeKey: { not: null }, hiddenAt: null },
      data: { hiddenAt: now, readAt: now },
    }),
    prisma.autoscuolaNotification.deleteMany({ where: { companyId, dedupeKey: null } }),
  ]);
}

/**
 * Risposta del consorzio → campanella dell'**autoscuola richiedente**
 * (REG-429, Fase 9).
 *
 * Fino alla Fase 8 questo era un no-op dichiarato: la consorziata non aveva un
 * account, quindi la risposta non aveva dove arrivare. Ora ce l'ha, ed è la
 * stessa campanella che il titolare guarda già per le cancellazioni.
 *
 * Il destinatario è `ConsorzioSchool.linkedCompanyId`: se la scuola non è
 * collegata a nessuna Company la funzione non fa niente — non è un errore, è
 * un'anagrafica senza account.
 */
export async function notifyAffiliateOfGuideResponse(input: {
  schoolId: string;
  requestId: string;
  outcome: "accepted" | "rejected" | "proposed";
  studentName: string;
  consorzioName: string;
  startsAt: Date | null;
}): Promise<void> {
  const school = await prisma.consorzioSchool.findUnique({
    where: { id: input.schoolId },
    select: { linkedCompanyId: true },
  });
  if (!school?.linkedCompanyId) return;

  await prisma.autoscuolaNotification.create({
    data: {
      companyId: school.linkedCompanyId,
      kind:
        input.outcome === "accepted"
          ? "consortium_guide_accepted"
          : input.outcome === "rejected"
            ? "consortium_guide_rejected"
            : "consortium_guide_proposed",
      studentName: input.studentName,
      startsAt: input.startsAt,
      meta: {
        requestId: input.requestId,
        // La campanella mostra "chi" accanto all'allievo: per il consorzio è la
        // scuola, per la scuola è il consorzio. Stesso campo, stesso posto.
        schoolName: input.consorzioName,
      },
    },
  });
}
