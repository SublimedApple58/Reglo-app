/**
 * REG-840 — soglia del blocco per debiti a tempo (minuti da pagare). Modulo puro:
 * lo usano il backend (`unpaid-auto-block.ts`, impostazioni) e la pagina
 * Impostazioni. La soglia in guide resta `autoBookingBlockThreshold` (1–50).
 */
export const AUTO_BOOKING_BLOCK_MINUTES_MIN = 30;
export const AUTO_BOOKING_BLOCK_MINUTES_MAX = 3000;

/** Soglia in minuti valida (30–3000) o null. */
export function parseBlockThresholdMinutes(value: unknown): number | null {
  return typeof value === "number" &&
    Number.isInteger(value) &&
    value >= AUTO_BOOKING_BLOCK_MINUTES_MIN &&
    value <= AUTO_BOOKING_BLOCK_MINUTES_MAX
    ? value
    : null;
}
