import { NextResponse } from "next/server";
import { ACTIVE_COMPANY_REQUIRED, NO_COMPANY_FOUND } from "@/lib/company-context";
import { COMPANY_MAINTENANCE } from "@/lib/maintenance";
import { prisma } from "@/db/prisma";
import { getCachedCompanyServiceLimits } from "@/lib/autoscuole/cached-service";
import { documentSettings } from "@/lib/autoscuole/documents";
import {
  signedOnPaperFor,
  dossierActiveFor,
  effectiveDossierGate,
  existingStudentsPolicy,
} from "@/lib/autoscuole/fascicolo/existing-students";
import { dossierAccessStatus, dossierOutstanding, requestsOnlyDossier } from "@/lib/autoscuole/fascicolo/access";
import { dossierGateOf } from "@/lib/autoscuole/fascicolo/gate";
import { isGestionaleEnabledInLimits } from "@/lib/autoscuole/gestionale";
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
 *   GET → { enabled: false }                       modulo «Gestionale» spento,
 *                                                  oppure allievo già iscritto
 *                                                  all'accensione con la scelta
 *                                                  «non disturbarli» (REG-872)
 *       → { enabled: true, done, total, complete, items, extraDocuments,
 *           gate, approvedAt, access, outstanding }
 *
 * REG-981 — il via anche a fascicolo incompleto e la revoca:
 *   access      = { status: "waiting_go" | "inside" | "revoked",
 *                   revokedAt, revokedBy (nome di battesimo), revokeNote }
 *   outstanding = { any, todo, redo, waiting }: cosa resta da fare
 *                 all'allievo (le voci in verifica non ci sono).
 * Contratto completo: `plans/gestionale/reg-981-contratto-api.md`.
 *
 * Piano gestionale/012 — richieste singole ai già iscritti «non disturbarli».
 * Solo per le app che lo dichiarano (`?supports=requests`): con almeno una
 * richiesta aperta la risposta è `scope: "requests"`, con dentro SOLO le voci
 * richieste, cancello aperto e `access.status: "inside"`. Alle app di oggi
 * resta `{ enabled: false }`. Con `supports=requests` la risposta piena ha
 * `scope: "full"`. Contratto: `plans/gestionale/012-fascicolo-richieste-singole.md`.
 *
 * A modulo spento risponde subito, senza toccare il DB oltre alla cache delle
 * impostazioni: per le altre autoscuole l'app non mostra niente.
 * Solo lettura: lo stato della pratica (`applyCaseReadiness`) non si scrive da qui.
 */
/** Cosa sa mostrare l'app: `?supports=requests` (piano 012), come le notifiche (REG-965). */
function supportsOf(request?: Request): Set<string> {
  if (!request?.url) return new Set();
  const raw = new URL(request.url).searchParams.get("supports") ?? "";
  return new Set(raw.split(",").map((v) => v.trim()).filter(Boolean));
}

export async function GET(request?: Request) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (membership.autoscuolaRole !== "STUDENT") {
      return NextResponse.json(
        { success: false, message: "Endpoint disponibile solo per gli allievi." },
        { status: 403 },
      );
    }
    // Dalla cache delle impostazioni: interruttore, scelta sui già iscritti
    // (REG-872) e nomi dei documenti in più (REG-965).
    const limits = (await getCachedCompanyServiceLimits(membership.companyId)) as Record<string, unknown> | null;
    if (!isGestionaleEnabledInLimits(limits)) {
      return NextResponse.json({ success: true, data: { enabled: false } });
    }
    const member = await prisma.companyMember.findFirst({
      where: { companyId: membership.companyId, userId: membership.userId },
      select: {
        dossierGate: true,
        dossierApprovedAt: true,
        dossierRevokedAt: true,
        dossierRevokedById: true,
        dossierRevokeNote: true,
        dossierActivatedAt: true,
        createdAt: true,
      },
    });
    const supportsRequests = supportsOf(request).has("requests");
    // REG-872: già iscritto all'accensione e l'autoscuola ha scelto di non
    // disturbarlo → per l'app il fascicolo non c'è, come a modulo spento.
    const policy = existingStudentsPolicy(limits);
    const extraLabels = Object.fromEntries(
      documentSettings(limits?.gestionaleDocuments).extra.map((extra) => [`other:${extra.key}`, extra.label]),
    );
    if (member && !dossierActiveFor(member, policy)) {
      // Piano 012: le richieste singole, solo alle app che le sanno mostrare.
      const open = supportsRequests
        ? await prisma.autoscuolaDossierRedo.count({
            where: { companyId: membership.companyId, studentId: membership.userId, closedAt: null },
          })
        : 0;
      if (!open) return NextResponse.json({ success: true, data: { enabled: false } });
      const full = await loadAppDossier({
        companyId: membership.companyId,
        studentId: membership.userId,
        licenseCategory: membership.licenseCategory ?? null,
        extraLabels,
        signedOnPaper: signedOnPaperFor(member, policy),
      });
      const only = requestsOnlyDossier(full);
      if (!only) return NextResponse.json({ success: true, data: { enabled: false } });
      return NextResponse.json({
        success: true,
        data: {
          ...only,
          scope: "requests",
          gate: "approved",
          approvedAt: null,
          access: { status: "inside", revokedAt: null, revokedBy: null, revokeNote: null },
          outstanding: { ...dossierOutstanding(only), waiting: [] },
        },
      });
    }

    const dossier = await loadAppDossier({
      companyId: membership.companyId,
      studentId: membership.userId,
      licenseCategory: membership.licenseCategory ?? null,
      extraLabels,
      signedOnPaper: member ? signedOnPaperFor(member, policy) : false,
    });
    // REG-866: `pending_review` = la segreteria non ha ancora approvato il
    // fascicolo, l'app non fa entrare nella home. Separato dalla fase.
    // REG-872: per un già iscritto conta la scelta dell'autoscuola.
    const gate = dossierGateOf(member ? { dossierGate: effectiveDossierGate(member, policy) } : null);
    // REG-981: la revoca vale solo col cancello chiuso (al via si svuota).
    const status = dossierAccessStatus({ dossierGate: gate, dossierRevokedAt: member?.dossierRevokedAt ?? null });
    const revoker =
      status === "revoked" && member?.dossierRevokedById
        ? await prisma.user.findUnique({ where: { id: member.dossierRevokedById }, select: { firstName: true } })
        : null;
    const data = {
      ...dossier,
      ...(supportsRequests ? { scope: "full" as const } : {}),
      gate,
      approvedAt: member?.dossierApprovedAt?.toISOString() ?? null,
      access: {
        status,
        revokedAt: status === "revoked" ? (member?.dossierRevokedAt?.toISOString() ?? null) : null,
        revokedBy: revoker?.firstName?.trim() || null,
        revokeNote: status === "revoked" ? (member?.dossierRevokeNote ?? null) : null,
      },
      outstanding: dossierOutstanding(dossier),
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
