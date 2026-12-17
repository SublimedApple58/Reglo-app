import type { Prisma, PrismaClient } from "@prisma/client";

import { convertCompanyCases } from "./case-conversion";
import { GESTIONALE_SINCE_FALLBACK } from "./fascicolo/existing-students";

/**
 * REG-872 — cosa succede quando il modulo «Gestionale» viene salvato acceso
 * dal backoffice. Un punto solo, dentro la stessa transazione del salvataggio
 * (se qualcosa fallisce non resta niente a metà: né il modulo acceso né le
 * pratiche mezze convertite).
 *
 * Gira a ogni salvataggio col modulo acceso: tutto quello che sta qui deve
 * essere rieseguibile.
 *
 * Da aggiungere qui, se Tiziano li approva (piano reg-872, facoltativi):
 * - G: stato della pratica ricavato dal foglio rosa (dentro `convertCompanyCases`);
 * - I: foto profilo dei già iscritti considerate già viste;
 * - il riepilogo prima di salvare legge gli stessi numeri.
 */
type Db = Prisma.TransactionClient | PrismaClient;

export async function applyGestionaleSwitchOn(db: Db, companyId: string) {
  // REG-847: pratiche collegate ai percorsi, stati nuovi.
  const cases = await convertCompanyCases(db, companyId);
  return { cases };
}

/**
 * I `limits` da salvare per le chiavi del modulo che decide il server:
 * - `gestionaleSince` (quando è stato acceso la prima volta) si scrive una
 *   volta sola, alla prima accensione, e poi non cambia più, nemmeno se il
 *   modulo si spegne e si riaccende. Quello che manda il form non conta.
 *   Un'autoscuola accesa prima del REG-872 (acceso già salvato, data assente)
 *   riceve la data di ripiego (8/12), non quella del salvataggio: chi è
 *   entrato nel frattempo non diventa «già iscritto».
 *
 * `previous` = limits salvati prima, `next` = quelli mandati dal form.
 */
export function withGestionaleSince(
  previous: Record<string, unknown> | null | undefined,
  next: Record<string, unknown>,
  enabled: boolean,
  now: Date = new Date(),
): Record<string, unknown> {
  const saved = typeof previous?.gestionaleSince === "string" ? previous.gestionaleSince : null;
  const { gestionaleSince: _ignored, ...rest } = next;
  void _ignored;
  if (saved) return { ...rest, gestionaleSince: saved };
  if (!enabled) return rest;
  const wasOn = previous?.gestionaleEnabled === true;
  return { ...rest, gestionaleSince: (wasOn ? GESTIONALE_SINCE_FALLBACK : now).toISOString() };
}
