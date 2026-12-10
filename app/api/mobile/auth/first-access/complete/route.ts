import { NextResponse } from "next/server";

import { prisma } from "@/db/prisma";
import {
  completeFirstAccess,
  FIRST_ACCESS_RATE_LIMIT_MESSAGE,
  readActivationToken,
} from "@/lib/auth/first-access";
import { clientIp, hitRateLimit } from "@/lib/auth/rate-limit";
import { applyFirstAccessGate } from "@/lib/autoscuole/fascicolo/first-access-gate";
import { buildMobileAuthPayload } from "@/lib/mobile-auth-payload";
import { firstAccessCompleteSchema } from "@/lib/validators";
import {
  getStudentAvailabilityStepMode,
  resolveStudentAvailabilityInput,
  saveStudentAvailability,
  snoozeStudentAvailability,
} from "@/lib/autoscuole/student-availability-store";

/** «Primo accesso», ultimo passo: salva i dati, attiva l'account e apre la sessione. */
export async function POST(request: Request) {
  if (!(await hitRateLimit(`first-access-complete:ip:${clientIp(request)}`, 20, 15 * 60))) {
    return NextResponse.json(
      { success: false, message: FIRST_ACCESS_RATE_LIMIT_MESSAGE },
      { status: 429 },
    );
  }

  const parsed = firstAccessCompleteSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? "Dati non validi.";
    return NextResponse.json({ success: false, message }, { status: 400 });
  }

  const userId = readActivationToken(parsed.data.activationToken);
  if (!userId) {
    return NextResponse.json(
      { success: false, message: "Sessione scaduta. Ricomincia dal tuo numero di telefono." },
      { status: 401 },
    );
  }

  const { activationToken: _token, availability, availabilityLater, ...details } = parsed.data;
  const result = await completeFirstAccess(userId, details);
  if (!result.ok) {
    return NextResponse.json({ success: false, message: result.message }, { status: 409 });
  }

  // REG-965 (solo a modulo Gestionale acceso): chi è creato dalla segreteria
  // entra subito solo se il fascicolo l'ha caricato tutto lei; altrimenti
  // aspetta la conferma come chi si registra dall'app. Un errore qui non
  // blocca l'attivazione.
  try {
    await applyFirstAccessGate(userId);
  } catch (error) {
    console.error("[first-access] cancello del fascicolo", error);
  }

  const user = await prisma.user.findUnique({ where: { id: userId } });

  // REG-802: le disponibilità dello step prima del riepilogo, nell'autoscuola
  // dell'allievo. Un errore qui non blocca l'attivazione: senza disponibilità
  // l'app le richiede con l'onboarding al primo `/me`.
  if (user && (availability || availabilityLater)) {
    const member = await prisma.companyMember.findFirst({
      where: {
        userId,
        autoscuolaRole: "STUDENT",
        ...(user.activeCompanyId ? { companyId: user.activeCompanyId } : {}),
      },
      orderBy: { createdAt: "asc" },
      select: {
        companyId: true,
        userId: true,
        studentPhase: true,
        activeLicensePathId: true,
        availabilityPromptSnoozedUntil: true,
      },
    });
    if (member) {
      try {
        if (availability) {
          const resolved = await resolveStudentAvailabilityInput(member.companyId, availability);
          if (resolved.ok) await saveStudentAvailability(member.companyId, userId, resolved.ranges);
        } else if ((await getStudentAvailabilityStepMode(member)) === "optional") {
          // REG-819: «Configura in seguito». In fase guide non si rimanda.
          await snoozeStudentAvailability(member.companyId, userId);
        }
      } catch (error) {
        console.error("[first-access] availability", error);
      }
    }
  }

  const data = user ? await buildMobileAuthPayload(user) : null;
  if (!data) {
    return NextResponse.json(
      { success: false, message: "Account attivato. Accedi con il tuo numero e la nuova password." },
      { status: 403 },
    );
  }
  return NextResponse.json({ success: true, data });
}
