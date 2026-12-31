import { prisma } from "@/db/prisma";
import { readCountUnit, type CountUnit, type UnpaidTotals } from "@/lib/autoscuole/lesson-credit-unit";
import { getAutoscuolaPaymentConfig } from "@/lib/autoscuole/payments";
import { parseBlockThresholdMinutes } from "@/lib/autoscuole/unpaid-block-threshold";
import { lessonMinutes } from "@/lib/autoscuole/weekly-limit";
import {
  isCompanyManualMode,
  isLessonUnpaid,
  unpaidLessonCandidatesWhere,
  UNPAID_LESSON_SELECT,
} from "@/lib/autoscuole/lesson-unpaid";

/**
 * Auto-block prenotazioni per debito allievo.
 *
 * Il blocco automatico scrive sullo STESSO campo booleano `bookingBlocked` del
 * blocco manuale del titolare (unificazione). Per non entrare in conflitto con
 * l'azione del titolare, ogni blocco porta un'origine (`bookingBlockReason`):
 *
 *   - "manual"           → blocco deciso dal titolare. L'automatismo non lo
 *                          tocca MAI (né sblocca, né riclassifica).
 *   - "unpaid_threshold" → blocco deciso dall'automatismo per soglia superata.
 *                          L'automatismo può sbloccarlo da solo quando l'allievo
 *                          scende sotto soglia.
 *   - null               → non bloccato. (Un blocco legacy con `bookingBlocked`
 *                          true e reason null è trattato come manuale: vedi sotto.)
 *
 * Anti-conflitto: se il titolare sblocca manualmente un allievo bloccato
 * dall'automatismo, non vogliamo che l'automatismo lo riblocchi subito per lo
 * stesso debito residuo. Lo sblocco manuale registra un "watermark"
 * (`unpaidBlockClearedAtCount`) = numero di guide non pagate al momento dello
 * sblocco. L'automatismo riblocca solo se il debito supera quel livello (nuovo
 * incremento) oppure se prima scende sotto soglia e poi risale (il watermark
 * viene azzerato quando si scende sotto soglia).
 *
 * REG-840 — guide o tempo. L'unità è quella unica dell'autoscuola
 * («Le guide si contano», `limits.lessonCreditUnit`): a guide il debito è il
 * numero di guide da pagare, a tempo la somma dei loro minuti. Si tengono due
 * soglie (`autoBookingBlockThreshold` in guide, `autoBookingBlockThresholdMinutes`
 * in minuti) e due watermark (`unpaidBlockClearedAtCount` e
 * `unpaidBlockClearedAtMinutes`), scritti sempre insieme: cambiare unità non
 * riblocca chi il titolare ha sbloccato a mano. Watermark solo in guide (sblocchi
 * di prima di REG-840) a tempo: vale quello, finché non c'è quello in minuti.
 */

export const DEFAULT_AUTO_BOOKING_BLOCK_ENABLED = false;
export const DEFAULT_AUTO_BOOKING_BLOCK_THRESHOLD = 3;

export type BookingBlockReason = "manual" | "unpaid_threshold";

export type AutoBlockSettings = {
  enabled: boolean;
  /** REG-840: unità dell'autoscuola. Assente = guide (chiamanti e test storici). */
  unit?: CountUnit;
  /** Guide da pagare non saldate che fanno scattare il blocco (le raggiunge). */
  threshold: number;
  /** Lo stesso, a tempo: minuti da pagare. Assente = `threshold` × 60. */
  thresholdMinutes?: number;
};

export type { UnpaidTotals };

export type MemberBlockState = {
  bookingBlocked: boolean;
  bookingBlockReason: BookingBlockReason | null;
  unpaidBlockClearedAtCount: number | null;
  /** REG-840: il debito in minuti al momento dello sblocco manuale. */
  unpaidBlockClearedAtMinutes: number | null;
  /**
   * Allievo esente dal blocco per pagamenti (`CompanyMember.unpaidAutoBlockExempt`,
   * deciso dal titolare: amici, familiari). Solo lettura per la macchina a stati:
   * non viene mai scritto da `reconcileUnpaidAutoBlock`. Assente = non esente.
   */
  unpaidAutoBlockExempt?: boolean;
};

export type AutoBlockDecision =
  | { changed: false }
  | ({ changed: true } & MemberBlockState);

/** Legge le impostazioni auto-block dal JSON `limits` del CompanyService. */
export function readAutoBlockSettings(
  limits: Record<string, unknown> | null | undefined,
): AutoBlockSettings {
  const enabled = (limits?.autoBookingBlockEnabled ?? false) === true;
  const rawThreshold = limits?.autoBookingBlockThreshold;
  const threshold =
    typeof rawThreshold === "number" && rawThreshold >= 1
      ? rawThreshold
      : DEFAULT_AUTO_BOOKING_BLOCK_THRESHOLD;
  return {
    enabled,
    unit: readCountUnit(limits),
    threshold,
    thresholdMinutes: parseBlockThresholdMinutes(limits?.autoBookingBlockThresholdMinutes) ?? threshold * 60,
  };
}

const CLEARED: Pick<MemberBlockState, "unpaidBlockClearedAtCount" | "unpaidBlockClearedAtMinutes"> = {
  unpaidBlockClearedAtCount: null,
  unpaidBlockClearedAtMinutes: null,
};

const hasWatermark = (state: MemberBlockState) =>
  state.unpaidBlockClearedAtCount != null || state.unpaidBlockClearedAtMinutes != null;

/**
 * Lo sblocco manuale vale ancora? Sì finché il debito non supera il livello a
 * cui il titolare aveva sbloccato, nell'unità di adesso; se manca quel valore
 * (sblocco di prima di REG-840), si usa l'altro.
 */
function withinManualUnlock(state: MemberBlockState, unpaid: UnpaidTotals, unit: CountUnit): boolean {
  const byCount = state.unpaidBlockClearedAtCount != null ? unpaid.count <= state.unpaidBlockClearedAtCount : null;
  const byMinutes =
    state.unpaidBlockClearedAtMinutes != null ? unpaid.minutes <= state.unpaidBlockClearedAtMinutes : null;
  return (unit === "minutes" ? byMinutes ?? byCount : byCount ?? byMinutes) ?? false;
}

/** Numero da solo = guide (chiamanti storici); i minuti contano solo a tempo. */
const toTotals = (unpaid: number | UnpaidTotals): UnpaidTotals =>
  typeof unpaid === "number" ? { count: unpaid, minutes: 0 } : unpaid;

/**
 * Macchina a stati pura: dato lo stato corrente del membro, il numero attuale di
 * guide non pagate e le impostazioni dell'azienda, restituisce lo stato
 * successivo (o "nessun cambiamento"). Non tocca mai un blocco manuale del
 * titolare. Nessun side-effect: testabile in isolamento.
 */
export function resolveUnpaidAutoBlock(
  state: MemberBlockState,
  unpaidInput: number | UnpaidTotals,
  settings: AutoBlockSettings,
): AutoBlockDecision {
  const unpaid = toTotals(unpaidInput);
  const unit = settings.unit ?? "lessons";
  // Blocco manuale del titolare (o legacy: bloccato senza reason) → intoccabile.
  if (state.bookingBlockReason === "manual") return { changed: false };
  if (state.bookingBlocked && state.bookingBlockReason == null) {
    return { changed: false };
  }

  // Feature spenta, o allievo esente → l'automatismo rilascia solo i blocchi
  // che ha messo lui e ripulisce eventuali watermark residui. I blocchi manuali
  // sono già esclusi. L'esente non viene mai bloccato per debito.
  if (!settings.enabled || state.unpaidAutoBlockExempt) {
    if (state.bookingBlockReason === "unpaid_threshold") {
      return {
        changed: true,
        bookingBlocked: false,
        bookingBlockReason: null,
        ...CLEARED,
      };
    }
    if (hasWatermark(state)) {
      return {
        changed: true,
        bookingBlocked: state.bookingBlocked,
        bookingBlockReason: state.bookingBlockReason,
        ...CLEARED,
      };
    }
    return { changed: false };
  }

  const overThreshold =
    unit === "minutes"
      ? unpaid.minutes >= (settings.thresholdMinutes ?? settings.threshold * 60)
      : unpaid.count >= settings.threshold;

  // Già bloccato dall'automatismo per soglia.
  if (state.bookingBlockReason === "unpaid_threshold") {
    if (!overThreshold) {
      // Debito sceso sotto soglia → l'automatismo sblocca il proprio blocco.
      return {
        changed: true,
        bookingBlocked: false,
        bookingBlockReason: null,
        ...CLEARED,
      };
    }
    return { changed: false };
  }

  // Da qui in poi lo studente NON è bloccato (reason null, bookingBlocked false).
  if (!overThreshold) {
    // Sotto soglia: niente da bloccare e un eventuale watermark è ormai stantìo.
    if (hasWatermark(state)) {
      return {
        changed: true,
        bookingBlocked: false,
        bookingBlockReason: null,
        ...CLEARED,
      };
    }
    return { changed: false };
  }

  // Sopra soglia e non bloccato: rispetta lo sblocco manuale del titolare finché
  // il debito non supera il livello a cui aveva sbloccato.
  if (withinManualUnlock(state, unpaid, unit)) {
    return { changed: false };
  }

  // Nuovo superamento soglia (o incremento oltre il livello dismesso) → blocca.
  return {
    changed: true,
    bookingBlocked: true,
    bookingBlockReason: "unpaid_threshold",
    ...CLEARED,
  };
}

// Predicato e pre-filtro vivono in un modulo puro (REG-634), importabile anche
// dai client component: qui li ri-esportiamo per i chiamanti storici.
export { isCompanyManualMode, isLessonUnpaid };

/** Il debito di un singolo allievo: guide da pagare e loro minuti. */
export async function getStudentUnpaidTotals(
  companyId: string,
  studentId: string,
): Promise<UnpaidTotals> {
  const totals = await getStudentsUnpaidTotals(companyId, [studentId]);
  return totals.get(studentId) ?? { count: 0, minutes: 0 };
}

/**
 * Applica la macchina a stati e persiste il cambiamento sul CompanyMember quando
 * necessario. Restituisce lo stato (aggiornato o invariato) così il chiamante
 * può usarlo subito senza rileggere il DB.
 */
export async function reconcileUnpaidAutoBlock(params: {
  companyId: string;
  userId: string;
  state: MemberBlockState;
  unpaid: UnpaidTotals;
  settings: AutoBlockSettings;
}): Promise<MemberBlockState> {
  const decision = resolveUnpaidAutoBlock(
    params.state,
    params.unpaid,
    params.settings,
  );
  if (!decision.changed) return params.state;
  const next = {
    bookingBlocked: decision.bookingBlocked,
    bookingBlockReason: decision.bookingBlockReason,
    unpaidBlockClearedAtCount: decision.unpaidBlockClearedAtCount,
    unpaidBlockClearedAtMinutes: decision.unpaidBlockClearedAtMinutes,
  } satisfies MemberBlockState;
  await prisma.companyMember.updateMany({
    where: {
      companyId: params.companyId,
      userId: params.userId,
      autoscuolaRole: "STUDENT",
    },
    data: next,
  });
  return { ...next, unpaidAutoBlockExempt: params.state.unpaidAutoBlockExempt };
}

/**
 * Conta le guide da pagare di N allievi con una sola lettura. È l'unico
 * conteggio del debito lato server: lo usano la prenotazione da app, la lista
 * Allievi e lo sblocco (anche in bulk, REG-442, per il watermark).
 *
 * Legge solo le guide candidate (`unpaidLessonCandidatesWhere`), non tutto lo
 * storico, e senza `take`: un tetto senza ordinamento faceva sparire guide a
 * caso e scendere il debito sotto soglia (REG-634). La regola finale resta
 * `isLessonUnpaid`, applicata riga per riga.
 */
export async function getStudentsUnpaidTotals(
  companyId: string,
  studentIds: string[],
): Promise<Map<string, UnpaidTotals>> {
  const totals = new Map<string, UnpaidTotals>(studentIds.map((id) => [id, { count: 0, minutes: 0 }]));
  if (!studentIds.length) return totals;
  const config = await getAutoscuolaPaymentConfig({ companyId });
  const manualMode = isCompanyManualMode(config);
  const lessons = await prisma.autoscuolaAppointment.findMany({
    where: {
      companyId,
      studentId: { in: studentIds },
      ...unpaidLessonCandidatesWhere(manualMode),
    },
    select: { studentId: true, startsAt: true, endsAt: true, ...UNPAID_LESSON_SELECT },
  });
  for (const lesson of lessons) {
    if (!lesson.studentId) continue;
    const current = totals.get(lesson.studentId);
    if (!current) continue;
    if (!isLessonUnpaid(lesson, manualMode)) continue;
    current.count += 1;
    current.minutes += lessonMinutes(lesson.startsAt, lesson.endsAt);
  }
  return totals;
}

