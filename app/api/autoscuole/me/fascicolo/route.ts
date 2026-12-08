import { NextResponse } from "next/server";
import { prisma } from "@/db/prisma";
import { ACTIVE_COMPANY_REQUIRED, NO_COMPANY_FOUND } from "@/lib/company-context";
import { COMPANY_MAINTENANCE } from "@/lib/maintenance";
import { findCurrentCase } from "@/lib/autoscuole/cases";
import { isGestionaleEnabled } from "@/lib/autoscuole/gestionale";
import { buildAppDossier, romeDay } from "@/lib/autoscuole/student-checks/app-dossier";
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
 * fascicolo» in home e schermata con le voci (`buildAppDossier`).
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

    const [user, currentCase] = await Promise.all([
      prisma.user.findUnique({
        where: { id: membership.userId },
        select: { name: true, birthDate: true, image: true, signatureKey: true },
      }),
      findCurrentCase(
        prisma,
        { companyId: membership.companyId, studentId: membership.userId },
        {
          medicalProtocol: true,
          medicalVisitAt: true,
          medicalDoctorType: true,
          medicalExpiresAt: true,
        },
      ),
    ]);

    const doctorType = currentCase?.medicalDoctorType;
    const data = buildAppDossier({
      dossier: {
        // Nome e cognome separati, codice fiscale, sesso, luogo, residenza,
        // documenti e genitore arrivano con REG-845 e seguenti (T-1.3, T-1.4,
        // T-1.6): fino ad allora quelle voci restano da fare.
        birthDate: user?.birthDate ? user.birthDate.toISOString().slice(0, 10) : null,
        licenseCategory: membership.licenseCategory ?? null,
        medical: currentCase
          ? {
              protocol: currentCase.medicalProtocol,
              visitAt: currentCase.medicalVisitAt ? romeDay(currentCase.medicalVisitAt) : null,
              doctorType: doctorType === "monocratic" || doctorType === "commission" ? doctorType : null,
              expiresAt: currentCase.medicalExpiresAt ? romeDay(currentCase.medicalExpiresAt) : null,
            }
          : null,
      },
      hasPhoto: Boolean(user?.image),
      hasSignature: Boolean(user?.signatureKey),
      displayName: user?.name && user.name !== "NO_NAME" ? user.name : null,
      today: romeDay(new Date()),
    });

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
