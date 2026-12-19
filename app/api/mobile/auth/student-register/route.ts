import { NextResponse } from "next/server";
import { prisma } from "@/db/prisma";
import { isEntryClosedByMaintenance, MAINTENANCE_PUBLIC_MESSAGE } from "@/lib/maintenance";
import { toStoredPhone } from "@/lib/phone-e164";
import { whatsAppConsentFields } from "@/lib/autoscuole/whatsapp-consent";
import { studentRegisterSchema } from "@/lib/validators";
import { userNameFieldsFromFull } from "@/lib/user-name";
import { hash } from "@/lib/encrypt";
import { releaseEmailIfOrphaned } from "@/lib/account-deletion";
import { issueMobileToken } from "@/lib/mobile-auth";
import { isAulaEnabled, normalizeCompanyServices } from "@/lib/services";
import { formatError } from "@/lib/utils";
import { getSignedAssetUrl } from "@/lib/storage/r2";
import { resolveSignupInviteCode } from "@/lib/autoscuole/signup-invite";
import { validateStudentPhone } from "@/lib/autoscuole/student-onboarding";
import { clientIp, hitRateLimit } from "@/lib/auth/rate-limit";
import { decideSignupPhase } from "@/lib/autoscuole/signup-start-phase";
import { signupLicenseChoice } from "@/lib/autoscuole/signup-flow";
import { ensureActivePath, updateOpenPath } from "@/lib/autoscuole/license-path-writes";
import { isGestionaleEnabledInLimits } from "@/lib/autoscuole/gestionale";
import { DOSSIER_GATE_PENDING } from "@/lib/autoscuole/fascicolo/gate";
import {
  resolveStudentAvailabilityInput,
  saveStudentAvailability,
  snoozeStudentAvailability,
} from "@/lib/autoscuole/student-availability-store";

export async function POST(request: Request) {
  try {
    const payload = await request.json();
    // REG-812: un messaggio solo, in italiano (prima uscivano tutti insieme e in inglese).
    const checked = studentRegisterSchema.safeParse(payload);
    if (!checked.success) {
      return NextResponse.json(
        { success: false, message: checked.error.issues[0]?.message ?? "Controlla i dati inseriti." },
        { status: 400 },
      );
    }
    const parsed = checked.data;

    if (!(await hitRateLimit(`signup:ip:${clientIp(request)}`, 20, 15 * 60))) {
      return NextResponse.json(
        { success: false, message: "Troppi tentativi. Riprova tra qualche minuto." },
        { status: 429 },
      );
    }

    // Stessa regola dell'onboarding (REG-802): con +39 almeno 9 cifre.
    const phoneCheck = validateStudentPhone(parsed.phone);
    if (!phoneCheck.ok) {
      return NextResponse.json({ success: false, message: phoneCheck.message }, { status: 400 });
    }

    // Shared field: company, instructor (REG-451) or location (REG-706) code.
    // Lookup company → instructor → location: an instructor code assigns the
    // student to that instructor (active + autonomousMode only), a location
    // code gives the student that location (only with «Disponibilità per
    // luogo» on). Anything else: same generic "invalid code" error.
    const invite = await resolveSignupInviteCode(parsed.schoolCode);
    const company = invite
      ? await prisma.company.findUnique({ where: { id: invite.companyId } })
      : null;
    const assignedInstructorId = company ? invite?.assignedInstructorId ?? null : null;
    const signupLocationId = company ? invite?.locationId ?? null : null;

    if (!company) {
      return NextResponse.json(
        { success: false, message: "Questo codice non esiste. Controlla di averlo scritto bene." },
        { status: 404 },
      );
    }

    // REG-773: autoscuola in manutenzione per tutti → niente iscrizioni nuove.
    if (isEntryClosedByMaintenance(company.maintenanceScope)) {
      return NextResponse.json(
        { success: false, message: MAINTENANCE_PUBLIC_MESSAGE },
        { status: 403 },
      );
    }

    // Check if the company has the AUTOSCUOLE service active
    const autoscuoleService = await prisma.companyService.findFirst({
      where: { companyId: company.id, serviceKey: "AUTOSCUOLE", status: "ACTIVE" },
    });

    if (!autoscuoleService) {
      return NextResponse.json(
        { success: false, message: "Questa autoscuola non è attiva." },
        { status: 403 },
      );
    }

    // Check if email is already taken. An orphaned account (deleted from the
    // Directory, no memberships left) gets anonymized so the address is free.
    const emailFree = await releaseEmailIfOrphaned(parsed.email);
    if (!emailFree) {
      return NextResponse.json(
        { success: false, message: "Esiste già un account con questa email." },
        { status: 409 },
      );
    }

    const passwordHash = await hash(parsed.password);

    const result = await prisma.$transaction(async (tx) => {
      // Resolve the phase + quiz seat state INSIDE the transaction so that
      // a concurrent registration on the same autoscuola cannot race past the
      // quizSeats limit (we read the live counter atomically with the create).
      const limits = (autoscuoleService.limits ?? null) as Record<string, unknown> | null;
      const seatsConsumed = await tx.companyMember.count({
        where: {
          companyId: company.id,
          role: "member",
          quizSeatGrantedAt: { not: null },
        },
      });
      // REG-815: la fase di partenza la sceglie l'autoscuola (In attesa / Teoria / Foglio rosa).
      // REG-866: con il modulo Gestionale acceso chi si registra aspetta
      // sempre l'approvazione del fascicolo, qualunque sia l'impostazione: la
      // fase scelta dall'autoscuola si applica all'approvazione, non qui.
      const gated = isGestionaleEnabledInLimits(limits);
      const decision = gated
        ? { studentPhase: "AWAITING" as const, grantSeat: false }
        : decideSignupPhase(limits, seatsConsumed);

      // REG-424 — license path mode. "fixed_default": the school assigns the
      // license centrally, so seed the company default now (the mobile REG-410
      // gate then never shows — needsLicensePath needs a NULL license — and the
      // owner changes it by hand if needed). "student_choice" (default): leave it
      // NULL so the gate prompts the student to pick it themselves.
      const rawLimits = limits;
      const licensePathMode =
        rawLimits?.licensePathMode === "fixed_default" ? "fixed_default" : "student_choice";
      const seededLicense =
        licensePathMode === "fixed_default"
          ? {
              licenseCategory:
                (rawLimits?.defaultLicenseCategory as string | undefined) ?? "B",
              transmission:
                (rawLimits?.defaultTransmission as string | undefined) ?? "manual",
            }
          : {};

      const user = await tx.user.create({
        data: {
          // REG-966: due parole → anche nome e cognome; altrimenti solo `name`.
          ...userNameFieldsFromFull(parsed.name),
          email: parsed.email.toLowerCase(),
          phone: toStoredPhone(parsed.phone),
          password: passwordHash,
          role: "user",
          activeCompanyId: company.id,
          // REG-802: la registrazione chiede già nome, email e cellulare, quindi
          // il profilo è completo: niente «primo accesso normale» dopo.
          profileCompletedAt: new Date(),
          // REG-819: la data di nascita arriva dal percorso unico dell'app nuova.
          ...(parsed.birthDate ? { birthDate: new Date(`${parsed.birthDate}T00:00:00.000Z`) } : {}),
          ...whatsAppConsentFields(parsed.whatsappConsent, "app_registrazione"),
        },
      });

      await tx.companyMember.create({
        data: {
          companyId: company.id,
          userId: user.id,
          role: "member",
          autoscuolaRole: "STUDENT",
          // Signup via instructor invite code → student lands directly in
          // that instructor's group.
          assignedInstructorId,
          // Signup via location code (REG-706) → that location is the
          // student's principal one…
          ...(signupLocationId ? { defaultLocationId: signupLocationId } : {}),
          studentPhase: decision.studentPhase,
          quizSeatGrantedAt: decision.grantSeat ? new Date() : null,
          ...(gated ? { dossierGate: DOSSIER_GATE_PENDING } : {}),
          // We classify the phase explicitly here (auto-assigned by the
          // system following titolare-configured rules), so the "Conferma
          // fase" badge in the titolare dashboard does NOT trigger.
          phaseClassifiedAt: new Date(),
          // Self sign-up: mark it so the mobile license-path gate (REG-410) can
          // prompt this student to pick their own percorso patente at first
          // access — but only in "student_choice" mode, where licenseCategory /
          // transmission stay NULL (NULL is what drives the gate). In
          // "fixed_default" (REG-424) the school default is seeded below, so
          // needsLicensePath is false and the gate never shows.
          selfRegistered: true,
          ...seededLicense,
        },
      });

      // …and the only one in their list (invariant: principal ∈ locations).
      if (signupLocationId) {
        await tx.companyMemberLocation.create({
          data: { companyId: company.id, userId: user.id, locationId: signupLocationId },
        });
      }

      // Come sempre: la pratica nasce con l'allievo. Con il modulo «Gestionale»
      // acceso (REG-847) qui sotto si collega al percorso aperto e diventa
      // `incomplete`; a modulo spento resta com'era.
      await tx.autoscuolaCase.create({
        data: {
          studentId: user.id,
          companyId: company.id,
          status: "iscritto",
        },
      });

      // REG-819: patente e cambio scelti nel percorso unico, dalla stessa
      // porta di `PATCH /api/autoscuole/me/license-path` (percorso aperto +
      // specchio sull'allievo). Solo se l'autoscuola lascia la scelta.
      const license = signupLicenseChoice(limits, parsed);
      if (license) {
        await updateOpenPath(tx, { companyId: company.id, studentId: user.id, ...license });
      } else if (isGestionaleEnabledInLimits(limits)) {
        // REG-847, solo modulo acceso: percorso aperto (dallo specchio appena
        // scritto) che si prende la pratica qui sopra. Con la scelta della
        // patente lo fa gia' `updateOpenPath`.
        await ensureActivePath(tx, { companyId: company.id, studentId: user.id });
      }

      return { user, studentPhase: decision.studentPhase };
    });

    // REG-819: disponibilità (o «Configura in seguito») dal percorso unico.
    // Come nel Primo accesso un errore qui non blocca la registrazione: quello
    // che manca lo richiede l'onboarding al primo `/me`.
    try {
      if (parsed.availability) {
        const resolved = await resolveStudentAvailabilityInput(company.id, parsed.availability);
        if (resolved.ok) await saveStudentAvailability(company.id, result.user.id, resolved.ranges);
      } else if (parsed.availabilityLater && result.studentPhase !== "PRATICA") {
        await snoozeStudentAvailability(company.id, result.user.id);
      }
    } catch (error) {
      console.error("[student-register] availability", error);
    }

    const tokenRes = await issueMobileToken({
      userId: result.user.id,
      companyId: company.id,
    });

    let logoUrl: string | null = null;
    if (company.logoKey) {
      try {
        logoUrl = await getSignedAssetUrl(company.logoKey);
      } catch {
        logoUrl = null;
      }
    }

    const services = await prisma.companyService.findMany({
      where: { companyId: company.id },
    });

    return NextResponse.json({
      success: true,
      data: {
        token: tokenRes.token,
        expiresAt: tokenRes.expiresAt,
        user: {
          id: result.user.id,
          name: result.user.name,
          email: result.user.email,
          phone: result.user.phone ?? null,
          role: result.user.role,
        },
        activeCompanyId: company.id,
        autoscuolaRole: "STUDENT",
        instructorId: null,
        companies: [
          {
            id: company.id,
            name: company.name,
            logoKey: company.logoKey,
            logoUrl,
            role: "member",
            autoscuolaRole: "STUDENT",
            services,
            aulaEnabled: isAulaEnabled(normalizeCompanyServices(services)),
          },
        ],
      },
    });
  } catch (error) {
    return NextResponse.json(
      { success: false, message: formatError(error) },
      { status: 400 },
    );
  }
}
