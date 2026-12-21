import "server-only";

import { prisma } from "@/db/prisma";
import {
  EMPTY_PORTALE_CONFIG,
  validatePortaleConfig,
  type PortaleConfigInput,
  type PortaleConfigView,
} from "@/lib/portale/config-rules";

/** Codici dell'autoscuola per il Portale (REG-882, piano 014). */
export async function getPortaleConfig(companyId: string): Promise<PortaleConfigView> {
  const row = await prisma.portaleConfig.findUnique({ where: { companyId } });
  if (!row) return EMPTY_PORTALE_CONFIG;
  return {
    officeCode: row.officeCode,
    operatorCode: row.operatorCode,
    ciaProvince: row.ciaProvince,
    ciaCode: row.ciaCode,
    paymentMode: row.paymentMode === "pagopa" ? "pagopa" : "decurtazione",
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function savePortaleConfig(companyId: string, userId: string, input: PortaleConfigInput) {
  const checked = validatePortaleConfig(input);
  if (!checked.ok) return checked;
  const data = { ...checked.value, updatedById: userId };
  await prisma.portaleConfig.upsert({ where: { companyId }, create: { companyId, ...data }, update: data });
  return { ok: true as const, value: await getPortaleConfig(companyId) };
}
