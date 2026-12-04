import { haversineMeters } from "@/lib/autoscuole/road/geo";

/**
 * REG-834 — la via di un punto scelto col mirino, dalle segnalazioni che una
 * via ce l'hanno già (quella del telefono al momento della segnalazione, la
 * stessa delle righe della lista). Niente chiamate esterne:
 * 1. una segnalazione entro `NEAR_M` dal punto (la più vicina);
 * 2. altrimenti, se si sa quando l'auto è passata lì, una segnalazione della
 *    stessa guida fatta a pochi secondi di distanza e non lontana (la più
 *    vicina nel tempo): sulla stessa strada, un minuto prima o dopo.
 * Null = nessuna; chi chiama decide il ripiego (Places, `street-at.ts`).
 * Puro: lo usano il dettaglio web (segnalazioni della guida) e il server
 * (segnalazioni dell'autoscuola attorno al punto).
 */

export const NEAR_M = 40;
export const NEAR_TIME_MS = 90_000;
export const NEAR_TIME_MAX_M = 400;

export type StreetSource = { lat: number; lng: number; street: string | null; recordedAtMs?: number | null };

export function streetFromMarkers(
  markers: readonly StreetSource[],
  at: { lat: number; lng: number; atMs?: number | null },
): string | null {
  let best: { street: string; d: number } | null = null;
  for (const m of markers) {
    const street = m.street?.trim();
    if (!street) continue;
    const d = haversineMeters(at.lat, at.lng, m.lat, m.lng);
    if (d <= NEAR_M && (!best || d < best.d)) best = { street, d };
  }
  if (best) return best.street;
  if (at.atMs == null) return null;
  let byTime: { street: string; dt: number } | null = null;
  for (const m of markers) {
    const street = m.street?.trim();
    if (!street || m.recordedAtMs == null) continue;
    const dt = Math.abs(m.recordedAtMs - at.atMs);
    if (dt > NEAR_TIME_MS || haversineMeters(at.lat, at.lng, m.lat, m.lng) > NEAR_TIME_MAX_M) continue;
    if (!byTime || dt < byTime.dt) byTime = { street, dt };
  }
  return byTime?.street ?? null;
}
