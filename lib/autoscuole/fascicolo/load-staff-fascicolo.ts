import "server-only";

import { prisma } from "@/db/prisma";
import { contractView, loadPublishedContract } from "@/lib/autoscuole/enrollment/contract-templates";
import { presignDocumentView } from "@/lib/storage/document-files";
import { getSignedAssetUrl } from "@/lib/storage/r2";

import { assembleStaffFascicolo, fetchFascicoloRows, reviewerIdsOf, type FascicoloCompany } from "./staff-rows";
import type { StaffFascicolo } from "./staff-view";
import { buildFascicoloTodo, type FascicoloTodo } from "./todo";

/**
 * REG-865 — tutto il fascicolo di un allievo per la segreteria, in una lettura
 * sola: anagrafica, documenti con le immagini (URL firmati di 5 minuti),
 * certificato medico, foto e firma, contratto, genitore. Chi chiama ha già
 * controllato modulo «Gestionale», ruolo e che l'allievo sia dell'autoscuola.
 */
export async function loadStaffFascicolo(
  company: FascicoloCompany,
  studentId: string,
  now: Date = new Date(),
): Promise<StaffFascicolo | null> {
  const [bundle, contract] = await Promise.all([
    fetchFascicoloRows(company, [studentId]),
    loadPublishedContract(company.id),
  ]);
  const rows = bundle.students.get(studentId);
  if (!rows) return null;

  // Immagini: i documenti stanno nel bucket privato (URL firmati brevi), foto
  // profilo e firma dove le mette l'app.
  const documentKeys = rows.documents.flatMap((d) => [d.frontKey, d.backKey]).filter((k): k is string => Boolean(k));
  const assetKeys = [rows.user.image, rows.user.signatureKey].filter((k): k is string => Boolean(k));
  const urls = new Map<string, string | null>();
  await Promise.all([
    ...documentKeys.map(async (key) => urls.set(key, await presignDocumentView(key).catch(() => null))),
    ...assetKeys.map(async (key) => urls.set(key, await getSignedAssetUrl(key).catch(() => null))),
  ]);

  const reviewerIds = reviewerIdsOf(rows);
  const reviewers = reviewerIds.length
    ? await prisma.user.findMany({ where: { id: { in: reviewerIds } }, select: { id: true, name: true } })
    : [];

  return assembleStaffFascicolo(studentId, rows, bundle, {
    now,
    imageUrl: (key) => urls.get(key) ?? null,
    reviewerName: (id) => {
      const name = id ? reviewers.find((r) => r.id === id)?.name : null;
      return name && name !== "NO_NAME" ? name.split(" ")[0] : null;
    },
    contractDocs: (contractView(contract)?.docs ?? []).map((d) => ({ title: d.title, body: d.body })),
  });
}

/**
 * REG-965 — chi ha il fascicolo tutto a posto e può ricevere il via: niente da
 * confermare, niente che manca, niente rimandato. Stessa regola della scheda
 * (`StaffFascicolo.ready`), letta per più allievi insieme e senza immagini.
 */
export async function loadGoReadiness(
  company: FascicoloCompany,
  studentIds: string[],
  now: Date = new Date(),
): Promise<Map<string, boolean>> {
  const out = new Map<string, boolean>();
  if (!studentIds.length) return out;
  const bundle = await fetchFascicoloRows(company, studentIds);
  for (const [studentId, rows] of bundle.students.entries()) {
    out.set(studentId, assembleStaffFascicolo(studentId, rows, bundle, { now }).ready);
  }
  return out;
}

/**
 * REG-981 — «Blocca app» solo se all'allievo manca o è rimandato qualcosa
 * (decisione di Tiziano, 17/12/2026): stessa regola della scheda.
 */
export async function hasSomethingOutstanding(company: FascicoloCompany, studentId: string, now: Date = new Date()): Promise<boolean> {
  const bundle = await fetchFascicoloRows(company, [studentId]);
  const rows = bundle.students.get(studentId);
  if (!rows) return false;
  const view = assembleStaffFascicolo(studentId, rows, bundle, { now });
  return view.missing.length > 0 || view.sentBack.length > 0;
}

/**
 * REG-868 — «Da fare oggi»: tutti gli allievi in corso dell'autoscuola, letti
 * con le stesse query della scheda (una decina in tutto, qualunque sia il
 * numero di allievi), senza immagini.
 */
export async function loadFascicoloTodo(company: FascicoloCompany, now: Date = new Date()): Promise<FascicoloTodo> {
  const bundle = await fetchFascicoloRows(company);
  return buildFascicoloTodo(
    [...bundle.students.entries()].map(([studentId, rows]) => ({
      view: assembleStaffFascicolo(studentId, rows, bundle, { now }),
      ...splitName(rows.user),
      pinkSheetExpiresAt: rows.currentCase?.pinkSheetExpiresAt?.toISOString().slice(0, 10) ?? null,
      medicalExpiresAt: rows.currentCase?.medicalExpiresAt?.toISOString().slice(0, 10) ?? null,
      documents: rows.documents
        .filter((d) => d.holder === "student" && (d.kind === "identity" || d.kind === "residence_permit"))
        .map((d) => ({ kind: d.kind, documentType: d.documentType, expiresAt: d.expiresAt?.toISOString().slice(0, 10) ?? null })),
    })),
    now,
  );
}

/** Nome e cognome per l'avatar: quelli del fascicolo, altrimenti dal nome mostrato. */
function splitName(user: { name: string; firstName: string | null; lastName: string | null }) {
  if (user.firstName || user.lastName) return { firstName: user.firstName ?? "", lastName: user.lastName ?? "" };
  const words = (user.name === "NO_NAME" ? "" : user.name).trim().split(/\s+/).filter(Boolean);
  return { firstName: words[0] ?? "", lastName: words.slice(1).join(" ") };
}
