"use server";

import { z } from "zod";

import { formatError } from "@/lib/utils";
import { requireServiceAccess } from "@/lib/service-access";
import { isOwner } from "@/lib/autoscuole/roles";
import {
  AUTOSCUOLE_CACHE_SEGMENTS,
  invalidateAutoscuoleCache,
} from "@/lib/autoscuole/cache";
import {
  createLocation,
  listLocationsForCompany,
  softDeleteLocation,
  updateLocation,
  upsertDefaultLocation,
  LocationAuthzError,
} from "@/lib/autoscuole/locations";
import { LICENSE_CATEGORIES, TRANSMISSIONS } from "@/lib/autoscuole/license";
import { coverPhotoUrl } from "@/lib/autoscuole/location-cover";
import { ROLE_FORBIDDEN_MESSAGE, isStaffMember } from "@/lib/autoscuole/access";

/**
 * Tipi di patente serviti dal luogo (REG-409). Lista chiusa: il picker mostra
 * il sottoinsieme giusto per autoscuola/consorzio, ma l'action accetta ogni
 * categoria nota così un consorzio non viene bloccato dal picker dell'altro.
 */
const licenseCategoriesSchema = z
  .array(z.enum(LICENSE_CATEGORIES))
  .max(LICENSE_CATEGORIES.length)
  .optional();

/**
 * Cambio per patente (REG-725): `{ "B": "automatic" }`. Patente assente =
 * entrambi. Le chiavi fuori da `licenseCategories` vengono scartate dal
 * servizio, che è l'unico punto di scrittura.
 */
const licenseTransmissionsSchema = z
  .record(z.enum(LICENSE_CATEGORIES), z.enum(TRANSMISSIONS))
  .optional();

const locationCoreSchema = z.object({
  name: z.string().min(2).max(80),
  isPrecise: z.boolean(),
  address: z.string().max(255).nullable().optional(),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
  placeId: z.string().max(255).nullable().optional(),
  licenseCategories: licenseCategoriesSchema,
  licenseTransmissions: licenseTransmissionsSchema,
});

const createSchema = locationCoreSchema;
const updateSchema = locationCoreSchema.partial().extend({
  id: z.string().uuid(),
});
const deleteSchema = z.object({ id: z.string().uuid() });

const updateDefaultSchema = z.object({
  name: z.string().min(2).max(80).optional(),
  isPrecise: z.boolean(),
  address: z.string().max(255).nullable().optional(),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
  placeId: z.string().max(255).nullable().optional(),
  licenseCategories: licenseCategoriesSchema,
  licenseTransmissions: licenseTransmissionsSchema,
});

async function invalidate(companyId: string) {
  await invalidateAutoscuoleCache({
    companyId,
    segments: [
      AUTOSCUOLE_CACHE_SEGMENTS.SETTINGS,
      AUTOSCUOLE_CACHE_SEGMENTS.AGENDA,
    ],
  });
}

export async function getAutoscuolaLocations() {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const locations = await listLocationsForCompany(membership.companyId);
    // REG-639: la copertina della sede esce già come URL (pubblico R2, non scade).
    const data = await Promise.all(
      // Decimal di Prisma → numero: come server action React accetta solo oggetti
      // semplici (in dev erano i «2 Issues» della pagina Allievi). Il JSON della
      // GET passa da stringa a numero: il mobile accetta già `number | string`.
      locations.map(async (l) => ({
        ...l,
        latitude: l.latitude == null ? null : Number(l.latitude),
        longitude: l.longitude == null ? null : Number(l.longitude),
        coverPhotoUrl: await coverPhotoUrl(l.coverPhotoKey),
      })),
    );
    return { success: true, data };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

export async function createAutoscuolaLocation(input: z.infer<typeof createSchema>) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!isStaffMember(membership)) {
      return { success: false, message: ROLE_FORBIDDEN_MESSAGE };
    }
    const parsed = createSchema.parse(input);
    const location = await createLocation({
      companyId: membership.companyId,
      createdByUserId: membership.userId,
      name: parsed.name,
      isPrecise: parsed.isPrecise,
      address: parsed.address ?? null,
      latitude: parsed.latitude ?? null,
      longitude: parsed.longitude ?? null,
      placeId: parsed.placeId ?? null,
      licenseCategories: parsed.licenseCategories,
      licenseTransmissions: parsed.licenseTransmissions,
    });
    await invalidate(membership.companyId);
    return { success: true, data: location };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

export async function updateAutoscuolaLocation(input: z.infer<typeof updateSchema>) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const parsed = updateSchema.parse(input);
    const location = await updateLocation({
      id: parsed.id,
      actor: {
        userId: membership.userId,
        autoscuolaRole: membership.autoscuolaRole,
      },
      name: parsed.name,
      isPrecise: parsed.isPrecise,
      address: parsed.address,
      latitude: parsed.latitude,
      longitude: parsed.longitude,
      placeId: parsed.placeId,
      licenseCategories: parsed.licenseCategories,
      licenseTransmissions: parsed.licenseTransmissions,
    });
    await invalidate(membership.companyId);
    return { success: true, data: location };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

export async function deleteAutoscuolaLocation(input: z.infer<typeof deleteSchema>) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const parsed = deleteSchema.parse(input);
    await softDeleteLocation(parsed.id, {
      userId: membership.userId,
      autoscuolaRole: membership.autoscuolaRole,
    });
    await invalidate(membership.companyId);
    return { success: true };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

export async function updateDefaultAutoscuolaLocation(
  input: z.infer<typeof updateDefaultSchema>,
) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!isOwner(membership.autoscuolaRole)) {
      throw new LocationAuthzError(
        "Solo il titolare può modificare la sede dell'autoscuola.",
      );
    }
    const parsed = updateDefaultSchema.parse(input);
    const location = await upsertDefaultLocation({
      companyId: membership.companyId,
      name: parsed.name,
      isPrecise: parsed.isPrecise,
      address: parsed.address ?? null,
      latitude: parsed.latitude ?? null,
      longitude: parsed.longitude ?? null,
      placeId: parsed.placeId ?? null,
      licenseCategories: parsed.licenseCategories,
      licenseTransmissions: parsed.licenseTransmissions,
    });
    await invalidate(membership.companyId);
    return { success: true, data: location };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}
