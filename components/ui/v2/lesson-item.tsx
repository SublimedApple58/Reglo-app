"use client";

/**
 * La riga di una guida, UNA per tutta la web app (Tiziano, 23/12/2026): come
 * nell'app dell'allievo, quadratino a sinistra (la miniatura del percorso Road
 * se c'è, altrimenti il giorno), titolo e una riga sotto, stato a destra.
 * È una `DataRow` come tutte le altre liste: stesso passo, stesso filo, stessa lastra.
 * Mai colonne di tabella. `LessonTile` da solo serve alle righe che si aprono
 * sul posto (`LessonRow` di Consorzio e vecchia scheda).
 */

import * as React from "react";

import { RouteTile, hasRoute } from "@/components/pages/Autoscuole/road/RouteTile";
import { DataRow } from "@/components/ui/v2/data";
import { cn } from "@/lib/utils";

export type LessonRoute = { thumb: Array<[number, number]>; thumbParts?: Array<Array<[number, number]>> | null };

const TILE = "size-12 shrink-0 rounded-[12px]";

const MONTH = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"];
const WEEKDAY = ["Domenica", "Lunedì", "Martedì", "Mercoledì", "Giovedì", "Venerdì", "Sabato"];
const MONTH_LONG = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];

/** «Mercoledì 4 novembre» (con l'anno se non è quello in corso). */
export function lessonDay(at: string | Date) {
  const d = new Date(at);
  const year = d.getFullYear() !== new Date().getFullYear() ? ` ${d.getFullYear()}` : "";
  return `${WEEKDAY[d.getDay()]} ${d.getDate()} ${MONTH_LONG[d.getMonth()]}${year}`;
}

export function LessonTile({ at, route, off }: { at: string | Date; route?: LessonRoute | null; off?: boolean }) {
  if (route && hasRoute(route.thumb)) {
    return <RouteTile track={route.thumb} parts={route.thumbParts ?? undefined} width={48} className="rounded-[12px]" />;
  }
  const d = new Date(at);
  return (
    <span className={cn(TILE, "flex flex-col items-center justify-center bg-[#f2f2f2]", off ? "text-ink-2" : "text-ink")}>
      <b className="text-[18px] font-semibold leading-5 tabular-nums">{d.getDate()}</b>
      <span className="text-[12px] leading-[13px] text-ink-2">{MONTH[d.getMonth()]}</span>
    </span>
  );
}

export function LessonItem({
  at,
  title,
  sub,
  route,
  state,
  todo,
  off,
  on,
  onClick,
  onHover,
  testId = "lesson-item",
  tile,
}: {
  at: string | Date;
  /** Al posto del giorno, quando il giorno è già scritto sopra (es. l'ora in Road › Oggi). */
  tile?: React.ReactNode;
  /** Di solito il giorno (`lessonDay`), che è anche il valore di partenza. */
  title?: React.ReactNode;
  sub?: React.ReactNode;
  route?: LessonRoute | null;
  state?: React.ReactNode;
  /** Lo stato è una cosa da fare: nero. */
  todo?: boolean;
  /** Guida che non c'è stata (annullata, assente): grigia. */
  off?: boolean;
  /** Riga aperta nel pannello. */
  on?: boolean;
  onClick?: () => void;
  onHover?: () => void;
  testId?: string;
}) {
  const onRoad = Boolean(route && hasRoute(route.thumb));
  return (
    <DataRow
      testId={testId}
      route={onRoad}
      face={tile && !onRoad ? tile : <LessonTile at={at} route={route} off={off} />}
      title={off ? <span className="text-ink-2">{title ?? lessonDay(at)}</span> : title ?? lessonDay(at)}
      sub={sub}
      wrap="phone"
      value={state || undefined}
      strong={todo}
      chevron={false}
      on={on}
      // senza niente da aprire è una riga ferma, non un bottone morto
      onClick={onClick}
      onHover={onHover}
    />
  );
}

/** Quadratino con l'ora d'inizio. */
export function LessonTimeTile({ children }: { children: React.ReactNode }) {
  return <span className={cn(TILE, "grid place-items-center bg-[#f2f2f2] text-[15px] font-semibold tabular-nums text-ink")}>{children}</span>;
}
