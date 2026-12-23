"use client";

import * as React from "react";
import Link from "next/link";
import { useLocale } from "next-intl";

import type { RoadTodayItem } from "@/lib/autoscuole/road/client";
import { cn } from "@/lib/utils";
import { groupLine, hhmm, RoadCarThumb, km, RoadStatusChip, roadSessionName, romeYmd, type RoadStatusKind } from "./road-ui";
import { loadToday, peek, TODAY_KEY } from "./road-cache";
import { LINK_SECONDARY_SM, markerSummary, ROAD_ROW, ROAD_ROW_HOVER, RoadEmpty, RoadError } from "./road-v2";
import { RoadColumns, TODAY_COLS, TODAY_GRID, useRoadReady } from "./road-frame";

const POLL_MS = 30_000;

export function todayStatus(item: RoadTodayItem, now: number): RoadStatusKind {
  if (item.road?.status === "active") return "live";
  if (item.road?.status === "completed") return "done";
  if (item.road?.status === "abandoned") return "auto";
  return new Date(item.endsAt).getTime() < now ? "missed" : "todo";
}

/**
 * «Oggi»: le guide di oggi (singole e di gruppo) con lo stato Road di
 * ciascuna. Righe piatte a filo come Allievi; la riga con una guida registrata
 * apre il dettaglio. Si aggiorna ogni 30 s, solo con la scheda in vista.
 */
export function RoadTodayView({
  onOpen,
  active = true,
}: {
  onOpen: (sessionId: string, list: string[]) => void;
  active?: boolean;
}) {
  const locale = useLocale();
  const [items, setItems] = React.useState<RoadTodayItem[] | null>(() => peek<RoadTodayItem[]>(TODAY_KEY) ?? null);
  const [error, setError] = React.useState<string | null>(null);
  const [now, setNow] = React.useState(() => Date.now());

  const load = React.useCallback(async () => {
    try {
      const data = await loadToday();
      setItems(data);
      setNow(Date.now());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Impossibile caricare le guide di oggi.");
    }
  }, []);

  React.useEffect(() => {
    if (!active) return;
    void load();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [active, load]);

  useRoadReady("today", items !== null || error !== null);
  const ids = (items ?? []).flatMap((i) => (i.road ? [i.road.id] : []));
  const agendaHref = `/${locale}/user/autoscuole?tab=agenda&date=${romeYmd(new Date())}`;

  return (
    <div data-testid="road-today">
      {!items && error ? <RoadError message={error} onRetry={() => void load()} /> : null}
      {items && items.length === 0 ? (
        <RoadEmpty
          testId="road-today-empty"
          title="Oggi non ci sono guide"
          action={
            <Link
              href={agendaHref}
              className={LINK_SECONDARY_SM}
            >
              Apri l&apos;agenda di oggi
            </Link>
          }
        >
        </RoadEmpty>
      ) : null}

      {items && items.length ? (
        <div>
          <RoadColumns grid={TODAY_GRID} cols={TODAY_COLS} />
          {items.map((it) => {
            const status = todayStatus(it, now);
            const clickable = Boolean(it.road);
            const name = it.group ? roadSessionName(it) : it.student?.name ?? "Allievo";
            const sub = [`con ${it.instructor?.name ?? "istruttore"}`, it.vehicle?.name].filter(Boolean).join(" · ");
            const Row = clickable ? "button" : "div";
            return (
              <Row
                key={it.appointmentId}
                {...(clickable ? { type: "button" as const, onClick: () => onOpen(it.road!.id, ids) } : {})}
                data-testid="road-today-row"
                className={cn(ROAD_ROW, TODAY_GRID, "min-h-[76px] py-3", clickable && ROAD_ROW_HOVER)}
              >
                <span className="hidden text-[16px] tabular-nums text-[#222222] md:block">
                  {hhmm(it.startsAt)}–{hhmm(it.endsAt)}
                </span>
                <RoadCarThumb color={it.carColor} />
                <span className="min-w-0">
                  <span className="block truncate text-[16px] text-[#222222]">{name}</span>
                  <span className="block truncate text-[14px] text-[#6a6a6a] md:hidden">
                    <span className="tabular-nums">{hhmm(it.startsAt)} · </span>
                    {sub}
                  </span>
                  {it.group ? (
                    <span className="block truncate text-[14px] text-[#6a6a6a]" data-testid="road-today-group">
                      {groupLine(it.group)}
                    </span>
                  ) : null}
                  {it.road ? (
                    <span className="block truncate text-[14px] tabular-nums text-[#6a6a6a] md:hidden">
                      {[it.road.surface !== "yard" ? `${km(it.road.distanceMeters)} km` : null, markerSummary(it.road.markerCount, it.road.markerBad)]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  ) : null}
                </span>
                <span className="hidden truncate text-[16px] text-[#6a6a6a] md:block">{it.instructor?.name ?? ""}</span>
                <span className="hidden truncate text-[16px] text-[#6a6a6a] md:block">{it.vehicle?.name ?? ""}</span>
                <span className="justify-self-end md:justify-self-start">
                  <RoadStatusChip kind={status} />
                </span>
                <span className="hidden text-[16px] tabular-nums text-[#222222] md:block">
                  {/* REG-801: in piazzale non ci sono km. */}
                  {it.road && it.road.surface !== "yard" ? `${km(it.road.distanceMeters)} km` : ""}
                </span>
                <span className="hidden truncate text-[16px] text-[#6a6a6a] md:block">
                  {it.road?.markerCount ? markerSummary(it.road.markerCount, it.road.markerBad) : ""}
                </span>
              </Row>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
