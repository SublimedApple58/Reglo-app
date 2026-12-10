import { NextResponse } from "next/server";
import { ACTIVE_COMPANY_REQUIRED, NO_COMPANY_FOUND } from "@/lib/company-context";
import { COMPANY_MAINTENANCE } from "@/lib/maintenance";
import { prisma } from "@/db/prisma";
import { getCachedCompanyServiceLimits } from "@/lib/autoscuole/cached-service";
import { documentSettings } from "@/lib/autoscuole/documents";
import { dossierGateOf } from "@/lib/autoscuole/fascicolo/gate";
import { isGestionaleEnabled } from "@/lib/autoscuole/gestionale";
import { loadAppDossier } from "@/lib/autoscuole/student-checks/load-app-dossier";
import { requireServiceAccess } from "@/lib/service-access";
import { formatError } from "@/lib/utils";

/** Senza sessione né token: 401, come le altre route dell'app. */
const AUTH_ERRORS = new Set(["USER_NOT_AUTHENTICATED", NO_COMPANY_FOUND]);
/**
 * Richiesta non servibile così com'è: 400 col messaggio di sempre (l'app
 * riconosce la manutenzione dal messaggio).
 */
const REQUEST_ERRORS = new Set([ACTIVE_COMPANY_REQUIRED, COMPANY_MAINTENANCE, "SERVICE_NOT_ACTIVE"]);

function fascicoloErrorStatus(error: unknown): 400 | 401 | 500 {
  if (!(error instanceof Error)) return 500;
  if (AUTH_ERRORS.has(error.message)) return 401;
  if (error.name === "ZodError" || REQUEST_ERRORS.has(error.message)) return 400;
  return 500;
}

/**
 * REG-862 / REG-877 — il fascicolo dell'allievo per l'app: card «Il tuo
 * fascicolo» in home e schermata con le voci (`loadAppDossier`: tutte le voci
 * che hanno già i dati sul server).
 *
 *   GET → { enabled: false }                       modulo «Gestionale» spento
 *       → { enabled: true, done, total, complete, items }
 *
 * A modulo spento risponde subito, senza toccare il DB oltre alla cache delle
 * impostazioni: per le altre autoscuole l'app non mostra niente.
 * Solo lettura: lo stato della pratica (`applyCaseReadiness`) non si scrive da qui.
 */
export async function GET() {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (membership.autoscuolaRole !== "STUDENT") {
      return NextResponse.json(
        { success: false, message: "Endpoint disponibile solo per gli allievi." },
        { status: 403 },
      );
    }
    if (!(await isGestionaleEnabled(membership.companyId))) {
      return NextResponse.json({ success: true, data: { enabled: false } });
    }
    // REG-965: i nomi dei documenti in più, per quelli rimandati indietro
    // (dalla cache delle impostazioni: nessuna lettura in più).
    const limits = await getCachedCompanyServiceLimits(membership.companyId).catch(() => null);
    const extraLabels = Object.fromEntries(
      documentSettings((limits as Record<string, unknown> | null)?.gestionaleDocuments).extra.map((extra) => [
        `other:${extra.key}`,
        extra.label,
      ]),
    );

    const [dossier, member] = await Promise.all([
      loadAppDossier({
        companyId: membership.companyId,
        studentId: membership.userId,
        licenseCategory: membership.licenseCategory ?? null,
        extraLabels,
      }),
      prisma.companyMember.findFirst({
        where: { companyId: membership.companyId, userId: membership.userId },
        select: { dossierGate: true, dossierApprovedAt: true },
      }),
    ]);
    // REG-866: `pending_review` = la segreteria non ha ancora approvato il
    // fascicolo, l'app non fa entrare nella home. Separato dalla fase.
    const data = {
      ...dossier,
      gate: dossierGateOf(member),
      approvedAt: member?.dossierApprovedAt?.toISOString() ?? null,
    };

    return NextResponse.json({ success: true, data });
  } catch (error) {
    const status = fascicoloErrorStatus(error);
    if (status === 500) {
      console.error("[fascicolo] errore inatteso", error);
      return NextResponse.json({ success: false, message: "Errore interno." }, { status });
    }
    return NextResponse.json({ success: false, message: formatError(error) }, { status });
  }
}
