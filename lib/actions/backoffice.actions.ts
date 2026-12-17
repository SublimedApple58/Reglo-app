"use server";

import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/db/prisma";
import {
  AUTOSCUOLE_CACHE_SEGMENTS,
  invalidateAutoscuoleCache,
} from "@/lib/autoscuole/cache";
import { formatError } from "@/lib/utils";
import { requireGlobalAdmin } from "@/lib/auth-guard";
import { signIn } from "@/auth";
import { isRedirectError } from "next/dist/client/components/redirect-error";
import { signImpersonationGrant } from "@/lib/impersonation-grant";
import { normalizeCompanyServices, type ServiceKey } from "@/lib/services";
import { isGestionaleEnabledInLimits } from "@/lib/autoscuole/gestionale";
import { backofficeCompanyLimitsSchema } from "@/lib/backoffice/company-limits-schema";
import { applyGestionaleSwitchOn, withGestionaleSince } from "@/lib/autoscuole/gestionale-switch-on";
import { getTwilioClient, VOICE_WEBHOOK_BASE_URL } from "@/lib/twilio";
import { telnyxFetch, TELNYX_WEBHOOK_BASE_URL } from "@/lib/telnyx";
import { getBackofficeIdentity } from "@/lib/backoffice-auth";
import {
  listCompanyMaintenanceEvents,
  setCompanyMaintenance,
} from "@/lib/autoscuole/maintenance";
import { MAINTENANCE_SCOPES, type MaintenanceScope } from "@/lib/maintenance";

const updateCompanyServiceSchema = z.object({
  companyId: z.string().min(1),
  serviceKey: z.enum(["AUTOSCUOLE"]),
  status: z.enum(["active", "disabled"]),
  limits: backofficeCompanyLimitsSchema.optional(),
});

const assignAutoscuolaVoiceLineSchema = z.object({
  companyId: z.string().uuid(),
  displayNumber: z.string().trim().min(5),
  twilioNumber: z.string().trim().min(5),
  // For SIP mode (e.g. Messagenet) there is no Twilio SID — auto-generated as "sip:{number}"
  twilioPhoneSid: z.string().trim().min(1).optional(),
  routingMode: z.enum(["twilio", "sip", "telnyx"]).default("telnyx"),
});

const unassignAutoscuolaVoiceLineSchema = z.object({
  companyId: z.string().uuid(),
});

export type BackofficeCompany = {
  id: string;
  name: string;
  createdAt: string;
  services: ReturnType<typeof normalizeCompanyServices>;
  androidStudents: number;
  iosStudents: number;
  /** REG-773: null = account attivo. */
  maintenanceScope: MaintenanceScope | null;
  maintenanceSince: string | null;
};

export async function getBackofficeCompanies() {
  try {
    await requireGlobalAdmin();

    const [companies, platformCounts] = await Promise.all([
      prisma.company.findMany({
        include: { services: true },
        orderBy: { createdAt: "desc" },
      }),
      prisma.companyInvite.groupBy({
        by: ["companyId", "platform"],
        where: { role: "member" },
        _count: { id: true },
      }),
    ]);

    const platformMap = new Map<string, { android: number; ios: number }>();
    for (const row of platformCounts) {
      const entry = platformMap.get(row.companyId) ?? { android: 0, ios: 0 };
      if (row.platform === "android") entry.android = row._count.id;
      if (row.platform === "ios") entry.ios = row._count.id;
      platformMap.set(row.companyId, entry);
    }

    return {
      success: true,
      data: companies.map((company) => {
        const counts = platformMap.get(company.id) ?? { android: 0, ios: 0 };
        return {
          id: company.id,
          name: company.name,
          createdAt: company.createdAt.toISOString(),
          services: normalizeCompanyServices(company.services),
          androidStudents: counts.android,
          iosStudents: counts.ios,
          maintenanceScope: company.maintenanceScope ?? null,
          maintenanceSince: company.maintenanceSince?.toISOString() ?? null,
        };
      }) satisfies BackofficeCompany[],
    };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

export async function updateCompanyService(input: z.infer<typeof updateCompanyServiceSchema>) {
  try {
    await requireGlobalAdmin();
    const payload = updateCompanyServiceSchema.parse(input);

    const status = payload.status === "active" ? "ACTIVE" : "DISABLED";

    const serviceKey = payload.serviceKey as ServiceKey;
    // REG-872: salvataggio del servizio e scritture dell'accensione del
    // Gestionale (conversione delle pratiche, REG-847) in UNA transazione: se
    // la conversione fallisce non resta né il modulo acceso né le pratiche a
    // metà. Gira a ogni salvataggio col modulo acceso (rieseguibile), così
    // copre anche chi l'aveva acceso prima. Se fallisce, risalvare la riprova.
    await prisma.$transaction(
      async (tx) => {
        const existing = await tx.companyService.findFirst({
          where: { companyId: payload.companyId, serviceKey },
        });
        const previous = (existing?.limits as Record<string, unknown> | null) ?? null;
        const requested = (payload.limits ?? previous ?? {}) as Record<string, unknown>;
        const gestionaleOn =
          serviceKey === "AUTOSCUOLE" && isGestionaleEnabledInLimits(requested);
        // `gestionaleSince` lo decide il server (prima accensione), non il form.
        const limits =
          serviceKey === "AUTOSCUOLE" ? withGestionaleSince(previous, requested, gestionaleOn) : requested;

        if (existing) {
          await tx.companyService.update({
            where: { id: existing.id },
            data: { status, limits: limits as Prisma.InputJsonValue },
          });
        } else {
          await tx.companyService.create({
            data: {
              companyId: payload.companyId,
              serviceKey,
              status,
              limits: limits as Prisma.InputJsonValue,
            },
          });
        }

        if (gestionaleOn) await applyGestionaleSwitchOn(tx, payload.companyId);
      },
      { timeout: 30_000, maxWait: 10_000 },
    );

    // I limits AUTOSCUOLE stanno dietro la cache Redis SETTINGS (TTL 5 min):
    // senza invalidazione un flag acceso qui (es. "Consorzio") si vedrebbe
    // solo al prossimo giro di cache. Vedi docs/architecture/performance-playbook.md.
    // Dopo il commit: prima la cache rileggerebbe i valori vecchi.
    if (serviceKey === "AUTOSCUOLE") {
      await invalidateAutoscuoleCache({
        companyId: payload.companyId,
        segments: [AUTOSCUOLE_CACHE_SEGMENTS.SETTINGS],
      });
    }

    return { success: true };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

export async function assignAutoscuolaVoiceLine(
  input: z.infer<typeof assignAutoscuolaVoiceLineSchema>,
) {
  try {
    await requireGlobalAdmin();
    const payload = assignAutoscuolaVoiceLineSchema.parse(input);
    // For SIP mode (Messagenet/third-party) there is no Twilio SID.
    // Use a synthetic "sip:{number}" identifier so the unique constraint is satisfied.
    const effectiveSid = payload.twilioPhoneSid || `sip:${payload.twilioNumber}`;

    const line = await prisma.autoscuolaVoiceLine.upsert({
      where: { twilioPhoneSid: effectiveSid },
      update: {
        companyId: payload.companyId,
        displayNumber: payload.displayNumber,
        twilioNumber: payload.twilioNumber,
        status: "ready",
        routingMode: payload.routingMode,
      },
      create: {
        companyId: payload.companyId,
        displayNumber: payload.displayNumber,
        twilioNumber: payload.twilioNumber,
        twilioPhoneSid: effectiveSid,
        status: "ready",
        routingMode: payload.routingMode,
      },
    });

    const existingService = await prisma.companyService.findFirst({
      where: { companyId: payload.companyId, serviceKey: "AUTOSCUOLE" },
      select: { id: true, limits: true },
    });
    const currentLimits = (existingService?.limits ?? {}) as Record<string, unknown>;
    const nextLimits = {
      ...currentLimits,
      voiceFeatureEnabled: true,
      voiceProvisioningStatus: "ready",
      voiceLineRef: line.id,
      voiceDisplayNumber: payload.displayNumber,
    };

    if (existingService) {
      await prisma.companyService.update({
        where: { id: existingService.id },
        data: { limits: nextLimits, status: "ACTIVE" },
      });
    } else {
      await prisma.companyService.create({
        data: {
          companyId: payload.companyId,
          serviceKey: "AUTOSCUOLE",
          status: "ACTIVE",
          limits: nextLimits,
        },
      });
    }

    return { success: true, data: { lineId: line.id } };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

export async function unassignAutoscuolaVoiceLine(
  input: z.infer<typeof unassignAutoscuolaVoiceLineSchema>,
) {
  try {
    await requireGlobalAdmin();
    const payload = unassignAutoscuolaVoiceLineSchema.parse(input);

    const existingService = await prisma.companyService.findFirst({
      where: { companyId: payload.companyId, serviceKey: "AUTOSCUOLE" },
      select: { id: true, limits: true },
    });
    if (!existingService) {
      return { success: true };
    }

    const currentLimits = (existingService.limits ?? {}) as Record<string, unknown>;
    const lineId =
      typeof currentLimits.voiceLineRef === "string" ? currentLimits.voiceLineRef : null;

    if (lineId) {
      await prisma.autoscuolaVoiceLine.updateMany({
        where: { id: lineId, companyId: payload.companyId },
        data: { status: "inactive" },
      });
    }

    const nextLimits = {
      ...currentLimits,
      voiceFeatureEnabled: false,
      voiceProvisioningStatus: "not_started",
      voiceLineRef: null,
      voiceAssistantEnabled: false,
      voiceBookingEnabled: false,
    };

    await prisma.companyService.update({
      where: { id: existingService.id },
      data: { limits: nextLimits },
    });

    return { success: true };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

// ─── Auto-provision: buy Telnyx local number (pending regulatory approval) ───

const provisionAutoscuolaVoiceLineSchema = z.object({
  companyId: z.string().uuid(),
});

export async function provisionAutoscuolaVoiceLine(
  input: z.infer<typeof provisionAutoscuolaVoiceLineSchema>,
) {
  try {
    await requireGlobalAdmin();
    const { companyId } = provisionAutoscuolaVoiceLineSchema.parse(input);

    // Check the company doesn't already have a ready or pending voice line
    const existingService = await prisma.companyService.findFirst({
      where: { companyId, serviceKey: "AUTOSCUOLE" },
      select: { limits: true },
    });
    const currentLimits = (existingService?.limits ?? {}) as Record<string, unknown>;
    if (currentLimits.voiceProvisioningStatus === "ready") {
      return { success: false, message: "Questa autoscuola ha già una linea vocale attiva." };
    }
    if (currentLimits.voiceProvisioningStatus === "pending_approval") {
      return { success: false, message: "C'è già un numero in attesa di approvazione per questa autoscuola." };
    }

    // 1. Search for available Italian local numbers on Telnyx
    const searchRes = await telnyxFetch(
      "/available_phone_numbers?filter[country_code]=IT&filter[phone_number_type]=local&filter[limit]=3",
    );
    if (!searchRes.ok) {
      const err = await searchRes.text();
      return { success: false, message: `Ricerca numeri Telnyx fallita: ${err}` };
    }
    const { data: candidates } = await searchRes.json();

    if (!candidates?.length) {
      return { success: false, message: "Nessun numero locale italiano disponibile su Telnyx." };
    }

    // 2. Buy the first available number
    const telnyxAppId = process.env.TELNYX_TEXML_APP_ID;
    const requirementGroupId = process.env.TELNYX_IT_REQUIREMENT_GROUP_ID;

    let purchased: { phone_number: string; id: string; orderId: string } | null = null;
    let lastError = "";

    for (const candidate of candidates) {
      try {
        const orderRes = await telnyxFetch("/number_orders", {
          method: "POST",
          body: JSON.stringify({
            phone_numbers: [{ phone_number: candidate.phone_number }],
            connection_id: telnyxAppId,
            messaging_profile_id: null,
            ...(requirementGroupId ? { requirement_group_id: requirementGroupId } : {}),
          }),
        });
        if (!orderRes.ok) {
          lastError = await orderRes.text();
          continue;
        }
        const { data: order } = await orderRes.json();
        const phoneNumbers = order?.phone_numbers ?? [];
        if (phoneNumbers.length > 0) {
          purchased = {
            phone_number: phoneNumbers[0].phone_number,
            id: phoneNumbers[0].id ?? order.id ?? "",
            orderId: order.id ?? "",
          };
          break;
        }
        lastError = "Order returned no phone numbers";
      } catch (e: unknown) {
        lastError = e instanceof Error ? e.message : String(e);
      }
    }

    if (!purchased) {
      return {
        success: false,
        message: `Acquisto Telnyx fallito. Numeri provati: ${candidates.length}. Errore: ${lastError}`,
      };
    }

    // 3. Format display number: +390212345678 → +39 02 12345678
    const raw = purchased.phone_number;
    const withoutPrefix = raw.replace(/^\+39/, "");
    const displayNumber =
      withoutPrefix.length >= 6
        ? `+39 ${withoutPrefix.slice(0, 3)} ${withoutPrefix.slice(3)}`
        : raw;

    // 4. Save as pending_approval — Italian numbers require regulatory approval on Telnyx
    await prisma.companyService.updateMany({
      where: { companyId, serviceKey: "AUTOSCUOLE" },
      data: {
        limits: {
          ...currentLimits,
          voiceProvisioningStatus: "pending_approval",
          voiceDisplayNumber: displayNumber,
          voicePendingOrderId: purchased.orderId,
          voicePendingPhoneNumber: purchased.phone_number,
          voicePendingPhoneSid: purchased.id,
        } as Prisma.JsonObject,
      },
    });

    return {
      success: true,
      data: {
        phoneNumber: purchased.phone_number,
        displayNumber,
        status: "pending_approval" as const,
      },
    };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

// ─── Check Telnyx number approval status + finalize if ready ─────────────────

const checkVoiceLineStatusSchema = z.object({
  companyId: z.string().uuid(),
});

export async function checkVoiceLineStatus(
  input: z.infer<typeof checkVoiceLineStatusSchema>,
) {
  try {
    await requireGlobalAdmin();
    const { companyId } = checkVoiceLineStatusSchema.parse(input);

    const existingService = await prisma.companyService.findFirst({
      where: { companyId, serviceKey: "AUTOSCUOLE" },
      select: { limits: true },
    });
    const currentLimits = (existingService?.limits ?? {}) as Record<string, unknown>;

    if (currentLimits.voiceProvisioningStatus !== "pending_approval") {
      return { success: false, message: "Nessun numero in attesa di approvazione." };
    }

    const phoneSid = currentLimits.voicePendingPhoneSid as string | undefined;
    const phoneNumber = currentLimits.voicePendingPhoneNumber as string | undefined;

    if (!phoneSid || !phoneNumber) {
      return { success: false, message: "Dati del numero pendente mancanti. Usa l'assegnazione manuale." };
    }

    // Check number status on Telnyx
    const res = await telnyxFetch(`/phone_numbers/${phoneSid}`);
    if (!res.ok) {
      const err = await res.text();
      return { success: false, message: `Errore Telnyx: ${err}` };
    }
    const { data: numberData } = await res.json();
    const telnyxStatus = numberData?.status as string | undefined;

    // Telnyx number statuses: "active", "pending", "deleted", etc.
    if (telnyxStatus !== "active") {
      return {
        success: true,
        data: {
          status: "still_pending" as const,
          telnyxStatus: telnyxStatus ?? "unknown",
          phoneNumber,
          displayNumber: currentLimits.voiceDisplayNumber as string,
        },
      };
    }

    // Number is active — finalize: create voice line + update limits
    const displayNumber = (currentLimits.voiceDisplayNumber as string) ?? phoneNumber;
    const result = await assignAutoscuolaVoiceLine({
      companyId,
      displayNumber,
      twilioNumber: phoneNumber,
      twilioPhoneSid: phoneSid,
      routingMode: "telnyx",
    });

    if (!result.success) {
      return result;
    }

    // Clean up pending fields
    const freshService = await prisma.companyService.findFirst({
      where: { companyId, serviceKey: "AUTOSCUOLE" },
      select: { limits: true },
    });
    const freshLimits = (freshService?.limits ?? {}) as Record<string, unknown>;
    delete freshLimits.voicePendingOrderId;
    delete freshLimits.voicePendingPhoneNumber;
    delete freshLimits.voicePendingPhoneSid;
    await prisma.companyService.updateMany({
      where: { companyId, serviceKey: "AUTOSCUOLE" },
      data: { limits: freshLimits as Prisma.JsonObject },
    });

    return {
      success: true,
      data: {
        status: "activated" as const,
        lineId: result.data!.lineId,
        phoneNumber,
        displayNumber,
      },
    };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

export async function getCompanyStudentPlatforms(companyId: string) {
  try {
    await requireGlobalAdmin();
    const invites = await prisma.companyInvite.findMany({
      where: { companyId, role: "member" },
      select: {
        id: true,
        email: true,
        platform: true,
        status: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
    });
    return { success: true as const, data: invites };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

// ---------------------------------------------------------------------------
// Student-phase / quiz-seats — backoffice helpers
// ---------------------------------------------------------------------------

/**
 * Returns the live count of quiz seats currently consumed by the autoscuola.
 * A seat is "consumed" when a member has a non-null `quizSeatGrantedAt`.
 * Once granted, it is burnt for life and the counter only grows.
 */
export async function getQuizSeatsUsage(companyId: string) {
  try {
    await requireGlobalAdmin();
    const used = await prisma.companyMember.count({
      where: {
        companyId,
        role: "member",
        quizSeatGrantedAt: { not: null },
      },
    });
    return { success: true as const, data: { used } };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

export type TeoriaAffectedStudent = {
  /**
   * Stable identifier of the affected student within this company.
   * It is the user's UUID (CompanyMember has a composite PK on
   * `(companyId, userId)`, so userId uniquely identifies the member here).
   */
  id: string;
  name: string | null;
  email: string;
  phase: "TEORIA" | "AWAITING";
  quizSeatGrantedAt: string | null;
  createdAt: string;
};

/**
 * Returns the list of students that would be affected if the autoscuola
 * disabled the TEORIA phase: every member currently in TEORIA or AWAITING.
 */
export async function getTeoriaAffectedStudents(companyId: string) {
  try {
    await requireGlobalAdmin();
    const members = await prisma.companyMember.findMany({
      where: {
        companyId,
        role: "member",
        studentPhase: { in: ["TEORIA", "AWAITING"] },
      },
      select: {
        userId: true,
        studentPhase: true,
        quizSeatGrantedAt: true,
        createdAt: true,
        user: { select: { name: true, email: true } },
      },
      orderBy: { createdAt: "asc" },
    });

    const data: TeoriaAffectedStudent[] = members.map((m) => ({
      id: m.userId,
      name: m.user?.name ?? null,
      email: m.user?.email ?? "",
      phase: m.studentPhase as "TEORIA" | "AWAITING",
      quizSeatGrantedAt: m.quizSeatGrantedAt?.toISOString() ?? null,
      createdAt: m.createdAt.toISOString(),
    }));
    return { success: true as const, data };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

const deactivateTeoriaWithResolutionSchema = z.object({
  companyId: z.string().uuid(),
  resolutions: z.array(
    z.object({
      // Member identifier in the dialog payload — equals the user's UUID,
      // matching `TeoriaAffectedStudent.id` returned by getTeoriaAffectedStudents.
      memberId: z.string().uuid(),
      action: z.enum(["move_to_pratica", "keep_in_teoria"]),
    }),
  ),
});

/**
 * Applies a batch resolution when the global admin is about to deactivate
 * TEORIA on an autoscuola that still has students in TEORIA or AWAITING.
 *
 * Per the product decision: the seat (quizSeatGrantedAt) is burnt for life
 * and is never revoked here — only the phase moves. AWAITING students
 * "moved to PRATICA" simply leave the awaiting state. Students "kept in
 * TEORIA" remain there even though the company-wide phase is disabled
 * (edge-case grandfathering).
 *
 * NOTE: this only mutates students. The caller (UI) is then responsible
 * for calling `updateCompanyService` to persist `phasesEnabled` without
 * 'TEORIA'.
 */
export async function deactivateTeoriaWithResolution(
  input: z.infer<typeof deactivateTeoriaWithResolutionSchema>,
) {
  try {
    await requireGlobalAdmin();
    const payload = deactivateTeoriaWithResolutionSchema.parse(input);

    const toMoveUserIds = payload.resolutions
      .filter((r) => r.action === "move_to_pratica")
      .map((r) => r.memberId);

    if (toMoveUserIds.length > 0) {
      await prisma.companyMember.updateMany({
        where: {
          companyId: payload.companyId,
          userId: { in: toMoveUserIds },
        },
        data: {
          studentPhase: "PRATICA",
          phaseClassifiedAt: new Date(),
        },
      });
    }

    return { success: true as const, data: { moved: toMoveUserIds.length } };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

export async function getVoiceLineDisplayNumber(lineId: string) {
  try {
    await requireGlobalAdmin();
    const line = await prisma.autoscuolaVoiceLine.findUnique({
      where: { id: lineId },
      select: { displayNumber: true },
    });
    return { success: true as const, displayNumber: line?.displayNumber ?? null };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

export async function deleteCompany(companyId: string) {
  try {
    await requireGlobalAdmin();

    const company = await prisma.company.findUnique({
      where: { id: companyId },
      select: { id: true, name: true },
    });

    if (!company) {
      return { success: false as const, message: "Company non trovata." };
    }

    await prisma.company.delete({ where: { id: companyId } });

    return { success: true as const, data: { name: company.name } };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

/**
 * "Accedi come titolare": logga l'operatore backoffice nella web app COME l'owner
 * reale dell'autoscuola (nessun account nuovo → invisibile). Conia un grant firmato
 * a scadenza breve e lo consuma col provider NextAuth `impersonation`. Da qui si esce
 * col logout normale dell'app.
 */
export async function impersonateCompany(companyId: string) {
  try {
    await requireGlobalAdmin();

    // Preferisci il vero OWNER; fallback a un qualsiasi admin (es. INSTRUCTOR_OWNER).
    const owner =
      (await prisma.companyMember.findFirst({
        where: { companyId, role: "admin", autoscuolaRole: "OWNER" },
        orderBy: { createdAt: "asc" },
        include: { user: { select: { id: true } } },
      })) ??
      (await prisma.companyMember.findFirst({
        where: { companyId, role: "admin" },
        orderBy: { createdAt: "asc" },
        include: { user: { select: { id: true } } },
      }));

    if (!owner?.user) {
      return { success: false as const, message: "Nessun titolare per questa autoscuola." };
    }

    const grant = signImpersonationGrant({ targetUserId: owner.user.id, companyId });

    // signIn imposta il cookie di sessione e REDIRIGE (lancia isRedirectError) → il
    // return sotto è irraggiungibile in caso di successo.
    await signIn("impersonation", { token: grant, redirectTo: "/user/autoscuole" });
    return { success: true as const };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    return { success: false as const, message: formatError(error) };
  }
}

// ── REG-773 — Modalità manutenzione ────────────────────────────────────────

const setMaintenanceSchema = z.object({
  companyId: z.string().uuid(),
  /** null = sblocca. */
  scope: z.enum(MAINTENANCE_SCOPES as [MaintenanceScope, ...MaintenanceScope[]]).nullable(),
});

/**
 * Accende, cambia ambito o SBLOCCA la manutenzione di un'autoscuola. Lo
 * sblocco esiste solo qui: il titolare non può farlo.
 */
export async function setBackofficeCompanyMaintenance(
  input: z.infer<typeof setMaintenanceSchema>,
) {
  try {
    await requireGlobalAdmin();
    const payload = setMaintenanceSchema.parse(input);
    const identity = await getBackofficeIdentity();
    const result = await setCompanyMaintenance({
      companyId: payload.companyId,
      scope: payload.scope,
      actor: {
        kind: "backoffice",
        adminId: identity?.kind === "personal" ? identity.adminId : null,
        label: identity?.name?.trim() || identity?.email || "Backoffice",
      },
    });
    return { success: true as const, data: { changed: result.changed, ...result.state } };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

export async function getBackofficeCompanyMaintenanceEvents(companyId: string) {
  try {
    await requireGlobalAdmin();
    const id = z.string().uuid().parse(companyId);
    return { success: true as const, data: await listCompanyMaintenanceEvents(id) };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}
