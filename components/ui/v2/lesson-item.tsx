"use client";

/**
 * La riga di una guida, UNA per tutta la web app (Tiziano, 23/12/2026): come
 * nell'app dell'allievo, quadratino a sinistra (la miniatura del percorso Road
 * se c'è, altrimenti il giorno), titolo e una riga sotto, stato a destra.
 * Mai colonne di tabella. `LessonTile` da solo serve alle righe che si aprono
 * sul posto (`LessonRow` di Consorzio e vecchia scheda).
 */

import * as React from "react";

import { RouteTile, hasRoute } from "@/components/pages/Autoscuole/road/RouteTile";
import { SkBlock, SkGhost } from "@/components/ui/skeleton-v2";
import { cn } from "@/lib/utils";

export type LessonRoute = { thumb: Array<[number, number]>; thumbParts?: Array<Array<[number, number]>> | null };

const TILE = "size-14 shrink-0 rounded-[14px]";
const ROW = "-mx-3 flex min-h-20 w-[calc(100%+24px)] items-center gap-4 rounded-[14px] px-3 py-3 text-left";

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
    return <RouteTile track={route.thumb} parts={route.thumbParts ?? undefined} width={56} className="rounded-[14px]" />;
  }
  const d = new Date(at);
  return (
    <span className={cn(TILE, "flex flex-col items-center justify-center bg-[#f2f2f2]", off ? "text-ink-2" : "text-ink")}>
      <b className="text-[20px] font-semibold leading-[22px] tabular-nums">{d.getDate()}</b>
      <span className="text-[12px] leading-[14px] text-ink-2">{MONTH[d.getMonth()]}</span>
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
  testId?: string;
}) {
  // senza niente da aprire è una riga ferma, non un bottone morto
  const Tag = onClick ? "button" : "div";
  return (
    <Tag
      {...(onClick ? { type: "button" as const } : {})}
      data-testid={testId}
      data-route={route && hasRoute(route.thumb) ? "" : undefined}
      aria-current={on || undefined}
      onClick={onClick}
      className={cn(ROW, onClick && "cursor-pointer transition-colors duration-150 ease-v2", on ? "bg-[#f2f2f2]" : onClick && "hover:bg-[#f7f7f7]")}
    >
      {tile && !(route && hasRoute(route.thumb)) ? tile : <LessonTile at={at} route={route} off={off} />}
      <span className="min-w-0 flex-1">
        <span className={cn("block truncate text-[16px] leading-5", off ? "text-ink-2" : "text-ink")}>{title ?? lessonDay(at)}</span>
        {sub ? <span className="mt-0.5 block text-[14px] leading-[18px] tabular-nums text-ink-2 sm:truncate max-sm:line-clamp-2">{sub}</span> : null}
      </span>
      {state ? (
        <span className={cn("shrink-0 text-right text-[15px] leading-5 max-sm:max-w-[92px] max-sm:text-[14px] max-sm:leading-[18px]", todo ? "font-medium text-ink" : "text-ink-2")}>
          {state}
        </span>
      ) : null}
    </Tag>
  );
}

/** Quadratino con l'ora d'inizio. */
export function LessonTimeTile({ children }: { children: React.ReactNode }) {
  return <span className={cn(TILE, "grid place-items-center bg-[#f2f2f2] text-[16px] font-semibold tabular-nums text-ink")}>{children}</span>;
}

/** L'osso della riga: stesse misure. */
export function LessonItemSkeleton({ state = true }: { state?: boolean }) {
  return (
    <div className={ROW}>
      <SkBlock className={TILE} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[16px] leading-5">
          <SkGhost className="align-top">Mercoledì 4 novembre</SkGhost>
        </span>
        <span className="mt-0.5 block truncate text-[14px] leading-[18px]">
          <SkGhost className="align-top">10:00 – 11:00 · Nome Cognome</SkGhost>
        </span>
      </span>
      {state ? (
        <span className="shrink-0 text-[15px] leading-5">
          <SkGhost className="align-top">Presente</SkGhost>
        </span>
      ) : null}
    </div>
  );
}
