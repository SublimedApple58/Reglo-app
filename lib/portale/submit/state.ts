import "server-only";

import { rigaPerInvii } from "@/lib/portale/coda/web";
import type { RigaDiStato } from "@/lib/portale/coda/vista";
import { prisma } from "@/db/prisma";
import type { PortalePreview } from "@/lib/portale/preview";

import { previewHash } from "./hash";
import { portaleSubmitOrigin } from "./target";
import { sendLine, sentLabel, submissionView, type PortaleSubmissionView } from "./view";

export type PortalePreviewWithSubmission = PortalePreview & {
  submission: (PortaleSubmissionView & { paid: string | null; hasReceipt: boolean; coda: { id: string; riga: RigaDiStato } | null }) | null;
  sendLine: { lead: string; rest: string } | null;
  /** «Giulia Ferri», per la domanda di conferma. */
  studentName: string | null;
};

/**
 * Aggiunge alle anteprime l'ultimo invio di ogni pratica e accende «Invia»
 * SOLO se c'è il Portale finto in locale (`portaleSubmitOrigin`). Un invio
 * `void` (verificato: non era arrivato) è come nessun invio.
 */
export async function withSubmissions(
  companyId: string,
  studentId: string,
  previews: PortalePreview[],
  paymentMode: string | null,
): Promise<PortalePreviewWithSubmission[]> {
  const target = portaleSubmitOrigin();
  const rows = await prisma.portaleSubmission.findMany({
    where: { companyId, studentId, status: { not: "void" } },
    orderBy: { startedAt: "desc" },
  });
  const latest = new Map<string, (typeof rows)[number]>();
  for (const r of rows) if (!latest.has(r.kind)) latest.set(r.kind, r);
  const userIds = [...new Set([...latest.values()].map((r) => r.confirmedById).filter((x): x is string => Boolean(x)))];
  const [users, student] = await Promise.all([
    userIds.length ? prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } }) : [],
    prisma.user.findUnique({ where: { id: studentId }, select: { firstName: true, lastName: true } }),
  ]);
  const cap = (v: string | null | undefined) => (v ? v.toLowerCase().replace(/(^|[\s'-])\S/g, (c) => c.toUpperCase()) : "");
  const studentName = [cap(student?.firstName), cap(student?.lastName)].filter(Boolean).join(" ") || null;
  const names = new Map(users.map((u) => [u.id, u.name && u.name !== "NO_NAME" ? u.name : null]));
  // Piano 018 fase 5: se l'invio aspetta nella coda del Portale, la sua riga di stato.
  // La riga della coda è un di più: se non si legge, la pratica si mostra come prima (mai un 500).
  const inCoda = await rigaPerInvii(companyId, [...latest.values()].map((r) => r.id)).catch(() => new Map<string, never>());

  return previews.map((p) => {
    let row = latest.get(p.kind);
    // Un rifiuto o un fermo valgono finché i dati della pratica non cambiano.
    if (row && (row.status === "rejected" || row.status === "stopped") && row.dataHash !== previewHash(p)) row = undefined;
    const view = row
      ? submissionView({ ...row, confirmedByName: row.confirmedById ? (names.get(row.confirmedById) ?? null) : null }, p, student?.firstName ?? null)
      : null;
    const paid = p.kind === "exam_request" ? (paymentMode === "pagopa" ? "pagoPA" : "€ 26,20 dal credito") : null;
    const submission = view && row ? { ...view, paid, hasReceipt: Boolean(row.receiptKey), coda: inCoda.get(row.id) ?? null } : null;
    const sentHere = submission?.status === "sent";
    const canSend = Boolean(target) && p.ready && !p.sent && !sentHere && !(submission && ["pending", "unknown"].includes(submission.status));
    return {
      ...p,
      sent: p.sent ?? (sentHere && submission ? { label: sentLabel(submission) } : null),
      send: canSend ? { enabled: true, reason: "" } : p.send,
      sendLine: canSend ? sendLine(p.kind, paymentMode) : null,
      submission,
      studentName,
    };
  });
}
