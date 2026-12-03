import type { RoadPoint } from "@/lib/autoscuole/road/geo";
import { roadSessionMode } from "@/lib/autoscuole/road/road-exam";

/**
 * REG-836 — Road si chiude da sola (segnalazione Robatto, 3/12/2026: il GPS
 * aveva registrato anche il rientro a casa dell'istruttrice).
 *
 * Decisioni di Tiziano:
 * - la sessione si chiude a **fine prevista + 15 minuti**; la fine prevista è
 *   la più tarda tra la fine prenotata e l'avvio reale + la durata prenotata
 *   (una guida partita in ritardo non viene tagliata);
 * - «Continua 15 min» sposta la scadenza di 15 minuti;
 * - in agenda resta la fine PRENOTATA (una dimenticanza non allunga le ore);
 * - vale per guide singole e di gruppo, esami esclusi.
 *
 * Qui solo regole pure (niente DB, niente Next): le usano il servizio, il job
 * di manutenzione e i test.
 */

export const ROAD_AUTO_END_MARGIN_MIN = 15;
export const ROAD_AUTO_END_EXTEND_MIN = 15;
/** Senza `from` (vedi `extendRoadAutoEnd`) «Continua» conta solo da 20 minuti prima della scadenza. */
export const ROAD_AUTO_END_EXTEND_WINDOW_MIN = 20;
/** Un «Continua» partito un attimo prima della scadenza vale ancora. */
export const ROAD_AUTO_END_GRACE_MS = 60_000;

const MIN = 60_000;

/** Stati di una guida ancora da fare o in corso (quelli che Road può chiudere). */
export const ROAD_OPEN_LESSON_STATUSES = ["scheduled", "confirmed", "checked_in"];

/** Gli esami non hanno una durata affidabile: restano alla chiusura a mano. */
export const roadAutoEnds = (mode: unknown) => roadSessionMode(mode) !== "exam";

type Times = { startsAt: Date; endsAt: Date | null };

const bookedEnd = (a: Times) => a.endsAt ?? new Date(a.startsAt.getTime() + 60 * MIN);

/** Fine prevista: la più tarda tra la fine prenotata e l'avvio reale + la durata prenotata. */
export function roadExpectedEnd(appointment: Times, startedAt: Date): Date {
  const end = bookedEnd(appointment).getTime();
  const duration = Math.max(0, end - appointment.startsAt.getTime());
  return new Date(Math.max(end, startedAt.getTime() + duration));
}

/** Quando la sessione si chiude da sola: fine prevista + 15 min, o la scadenza spostata da «Continua». */
export function roadAutoEndAt(session: { startedAt: Date; autoEndAt?: Date | null }, appointment: Times): Date {
  const base = roadExpectedEnd(appointment, session.startedAt).getTime() + ROAD_AUTO_END_MARGIN_MIN * MIN;
  return new Date(Math.max(base, session.autoEndAt?.getTime() ?? 0));
}

/**
 * «Continua 15 min». `closed` = scadenza già passata (la guida si chiude).
 * `unchanged` = richiesta ripetuta: l'app manda la scadenza che vedeva (`from`)
 * e, se nel frattempo è già stata spostata, non si sposta due volte. Senza
 * `from` conta solo negli ultimi 20 minuti prima della scadenza.
 */
export function extendRoadAutoEnd(
  current: Date,
  now: Date,
  from?: Date | null,
): { autoEndAt: Date; outcome: "extended" | "unchanged" | "closed" } {
  const left = current.getTime() - now.getTime();
  if (left < -ROAD_AUTO_END_GRACE_MS) return { autoEndAt: current, outcome: "closed" };
  const repeated = from ? from.getTime() !== current.getTime() : left > ROAD_AUTO_END_EXTEND_WINDOW_MIN * MIN;
  if (repeated) return { autoEndAt: current, outcome: "unchanged" };
  return { autoEndAt: new Date(current.getTime() + ROAD_AUTO_END_EXTEND_MIN * MIN), outcome: "extended" };
}

/** I punti fino alla scadenza si tengono; `over` = ce n'erano anche dopo (il telefono deve spegnere il GPS). */
export function splitPointsAt(points: RoadPoint[], cutoff: Date): { keep: RoadPoint[]; over: boolean } {
  const t = cutoff.getTime();
  const keep = points.filter((p) => p[0] <= t);
  return { keep, over: keep.length < points.length };
}
