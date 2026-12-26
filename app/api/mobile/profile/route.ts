import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/db/prisma";
import { toStoredPhone } from "@/lib/phone-e164";
import { parseBearerToken, getMobileToken } from "@/lib/mobile-auth";
import { dossierActiveFor } from "@/lib/autoscuole/fascicolo/existing-students";
import { loadExistingStudentsPolicy } from "@/lib/autoscuole/fascicolo/existing-students-server";
import { syncInstructorName } from "@/lib/sync-instructor-name";
import { composeUserName, userNameFields, userNameFieldsFromFull } from "@/lib/user-name";
import { formatError } from "@/lib/utils";

/**
 * REG-966 — nome e cognome in un solo posto (`lib/user-name.ts`).
 * L'app nuova manda `firstName` + `lastName`; le vecchie mandano `name` tutto
 * insieme (anche quando cambiano solo il cellulare). A modulo Gestionale
 * acceso il nome dell'ALLIEVO lo cambia solo la segreteria: un nome diverso
 * da quello salvato è rifiutato, uno uguale passa (vecchie app che salvano il
 * telefono).
 *
 * REG-872 (criticità D):
 * - il blocco vale solo per gli allievi con il fascicolo attivo: mai per lo
 *   staff, né per un già iscritto se l'autoscuola ha scelto di non disturbarli;
 * - nome rifiutato e cellulare cambiato insieme (le app vecchie li mandano
 *   sempre insieme): il cellulare si salva lo stesso e il 403 lo dice.
 */
const updateProfileSchema = z
  .object({
    name: z.string().trim().min(3).optional(),
    firstName: z.string().trim().min(1, "Scrivi il tuo nome.").max(80).optional(),
    lastName: z.string().trim().min(1, "Scrivi il tuo cognome.").max(80).optional(),
    phone: z.string().optional(),
  })
  .refine((v) => (v.firstName === undefined) === (v.lastName === undefined), {
    message: "Scrivi nome e cognome.",
  });

const NAME_LOCKED_MESSAGE = "Il nome lo cambia la segreteria: chiedi lì.";
const NAME_LOCKED_PHONE_SAVED_MESSAGE = "Il cellulare è salvato. Il nome lo cambia la segreteria: chiedi lì.";

/** Il nome è della segreteria? Solo per un allievo con il fascicolo attivo (modulo Gestionale acceso). */
async function nameLockedFor(userId: string, companyId: string | null): Promise<boolean> {
  if (!companyId) return false;
  const policy = await loadExistingStudentsPolicy(companyId);
  if (!policy) return false;
  const member = await prisma.companyMember.findFirst({
    where: { companyId, userId },
    select: { autoscuolaRole: true, createdAt: true, dossierActivatedAt: true },
  });
  return member?.autoscuolaRole === "STUDENT" && dossierActiveFor(member, policy);
}

export async function PATCH(request: Request) {
  try {
    const token = parseBearerToken(request.headers.get("authorization"));
    if (!token) {
      return NextResponse.json(
        { success: false, message: "Token mancante." },
        { status: 401 },
      );
    }

    const mobileToken = await getMobileToken(token);
    if (!mobileToken) {
      return NextResponse.json(
        { success: false, message: "Token non valido." },
        { status: 401 },
      );
    }

    const payload = updateProfileSchema.parse(await request.json());
    const phone = payload.phone !== undefined ? toStoredPhone(payload.phone) : undefined;

    const current = await prisma.user.findUnique({
      where: { id: mobileToken.userId },
      select: { name: true, firstName: true, lastName: true, phone: true, activeCompanyId: true },
    });
    if (!current) {
      return NextResponse.json({ success: false, message: "Utente non trovato." }, { status: 404 });
    }

    const nameFields =
      payload.firstName !== undefined && payload.lastName !== undefined
        ? userNameFields(payload.firstName, payload.lastName)
        : payload.name !== undefined
          ? userNameFieldsFromFull(payload.name)
          : null;
    const currentName = composeUserName(current.firstName, current.lastName) || current.name.trim();
    const nameChanges = nameFields !== null && nameFields.name !== currentName;

    if (nameChanges && (await nameLockedFor(mobileToken.userId, current.activeCompanyId))) {
      // Il nome no, il cellulare sì: non si perde il cambio arrivato insieme.
      const phoneChanges = phone !== undefined && phone !== current.phone;
      if (phoneChanges) {
        await prisma.user.update({ where: { id: mobileToken.userId }, data: { phone } });
      }
      return NextResponse.json(
        {
          success: false,
          message: phoneChanges ? NAME_LOCKED_PHONE_SAVED_MESSAGE : NAME_LOCKED_MESSAGE,
          code: "name_locked",
          ...(phoneChanges ? { phoneSaved: true } : {}),
        },
        { status: 403 },
      );
    }

    const user = await prisma.user.update({
      where: { id: mobileToken.userId },
      data: { ...(nameChanges ? nameFields : {}), ...(phone !== undefined ? { phone } : {}) },
      select: {
        id: true,
        name: true,
        firstName: true,
        lastName: true,
        email: true,
        role: true,
        phone: true,
      },
    });

    // `name` derivato + copia dell'istruttore (liste e selettori istruttori).
    if (nameChanges) await syncInstructorName(mobileToken.userId, user.name);

    return NextResponse.json({ success: true, data: user });
  } catch (error) {
    return NextResponse.json(
      { success: false, message: formatError(error) },
      { status: 400 },
    );
  }
}
