import "server-only";

import { prisma } from "@/db/prisma";
import { currentTemplate } from "@/lib/autoscuole/enrollment";
import { withBaseFallback } from "@/lib/autoscuole/enrollment/base-contract";
import { contractPagesLabel } from "@/lib/autoscuole/enrollment/guardian-page";

/**
 * Contratto e informativa in vigore di un'autoscuola (le ultime versioni
 * pubblicate). Li leggono la pagina del genitore (REG-861) e il passo
 * «Contratto e privacy» dell'app (REG-858): stesso testo, stesso registro.
 * Senza testi suoi valgono quelli base di Reglo (10/12, `base-contract.ts`,
 * `id` null): il contratto c'è sempre.
 */
export async function loadPublishedContract(companyId: string) {
  const templates = await prisma.autoscuolaContractTemplate.findMany({
    where: { companyId, kind: { in: ["contract", "privacy"] }, publishedAt: { not: null } },
    select: { id: true, kind: true, version: true, title: true, body: true, publishedAt: true },
  });
  const contract = withBaseFallback("contract", currentTemplate(templates, "contract"));
  const privacy = withBaseFallback("privacy", currentTemplate(templates, "privacy"));
  return { contract, privacy };
}

export type ContractView = {
  /** «2 pagine» */
  pages: string;
  docs: { kind: "contract" | "privacy"; title: string; body: string }[];
};

/** Quello che si legge prima di firmare; null finché il contratto non è pubblicato. */
export function contractView(t: Awaited<ReturnType<typeof loadPublishedContract>>): ContractView | null {
  if (!t.contract) return null;
  const docs = [t.contract, t.privacy]
    .filter((d): d is NonNullable<typeof d> => d !== null)
    .map((d) => ({ kind: d.kind as "contract" | "privacy", title: d.title, body: d.body }));
  return { pages: contractPagesLabel(docs.map((d) => d.body)), docs };
}
