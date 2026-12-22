import "server-only";

import { prisma } from "@/db/prisma";
import type { PortalePreview } from "@/lib/portale/preview";

import { portaleSubmitOrigin } from "./target";
import { sendLine, sentLabel, submissionView, type PortaleSubmissionView } from "./view";

export type PortalePreviewWithSubmission = PortalePreview & {
  submission: PortaleSubmissionView | null;
  sendLine: { lead: string; rest: string } | null;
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
    prisma.user.findUnique({ where: { id: studentId }, select: { firstName: true } }),
  ]);
  const names = new Map(users.map((u) => [u.id, u.name && u.name !== "NO_NAME" ? u.name : null]));

  return previews.map((p) => {
    const row = latest.get(p.kind);
    const submission = row
      ? submissionView({ ...row, confirmedByName: row.confirmedById ? (names.get(row.confirmedById) ?? null) : null }, p, student?.firstName ?? null)
      : null;
    const sentHere = submission?.status === "sent";
    const canSend = Boolean(target) && p.ready && !p.sent && !sentHere && !(submission && ["pending", "unknown"].includes(submission.status));
    return {
      ...p,
      sent: p.sent ?? (sentHere && submission ? { label: sentLabel(submission) } : null),
      send: canSend ? { enabled: true, reason: "" } : p.send,
      sendLine: canSend ? sendLine(p.kind, paymentMode) : null,
      submission,
    };
  });
}
