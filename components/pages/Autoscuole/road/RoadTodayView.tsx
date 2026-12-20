"use client";

import * as React from "react";
import Link from "next/link";
import { useLocale } from "next-intl";

import { IcoChev } from "@/components/agenda-v3/kit";
import { NameAvatar } from "@/components/ui/name-avatar";
import type { RoadTodayItem } from "@/lib/autoscuole/road/client";
import { cn } from "@/lib/utils";
import { groupLine, hhmm, km, RoadStatusChip, roadSessionName, romeYmd, type RoadStatusKind } from "./road-ui";
import { loadToday, peek, TODAY_KEY } from "./road-cache";
import { FADE, markerSummary, ROAD_ROW, ROAD_ROW_HOVER, RoadEmpty, RoadError, RoadToolbar, RowsSkeleton } from "./road-v2";

const POLL_MS = 30_000;

export function todayStatus(item: RoadTodayItem, now: number): RoadStatusKind {
  if (item.road?.status === "active") return "live";
  if (item.road?.status === "completed") return "done";
  if (item.road?.status === "abandoned") return "auto";
  return new Date(item.endsAt).getTime() < now ? "missed" : "todo";
}

/** Colonne della riga: ora · allievo · stato · km · segnalazioni · ›. */
const GRID =
  "grid grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-x-4 md:grid-cols-[56px_40px_minmax(0,1.3fr)_150px_80px_minmax(0,1fr)_16px]";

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

  const done = items?.filter((i) => i.road).length ?? 0;
  const ids = (items ?? []).flatMap((i) => (i.road ? [i.road.id] : []));
  const agendaHref = `/${locale}/user/autoscuole?tab=agenda&date=${romeYmd(new Date())}`;

  return (
    <div data-testid="road-today">
      <RoadToolbar
        left={
          items && items.length ? (
            <>
              {items.length === 1 ? "1 guida" : `${items.length} guide`}
              {done ? ` · ${done} registrate con Road` : ""}
            </>
          ) : null
        }
        right={
          items && items.length ? (
            <Link
              href={agendaHref}
              className="inline-flex h-12 items-center rounded-[var(--radius)] px-3 text-[16px] font-medium text-[#222222] underline decoration-[#dddddd] underline-offset-[3px] transition-colors duration-200 hover:decoration-[#222222]"
            >
              Apri l&apos;agenda
            </Link>
          ) : null
        }
      />

      {!items && error ? <RoadError message={error} onRetry={() => void load()} /> : null}
      {!items && !error ? (
        <div className="border-t border-[#ebebeb]">
          <RowsSkeleton />
        </div>
      ) : null}

      {items && items.length === 0 ? (
        <RoadEmpty
          testId="road-today-empty"
          title="Oggi non ci sono guide"
          action={
            <Link
              href={agendaHref}
              className="inline-flex h-12 items-center rounded-[var(--radius)] bg-white px-5 text-[16px] font-semibold text-[#222222] shadow-[inset_0_0_0_1px_#dddddd] transition-shadow duration-200 hover:shadow-[inset_0_0_0_1px_#222222]"
            >
              Apri l&apos;agenda di oggi
            </Link>
          }
        >
          Qui compaiono le guide di oggi con lo stato di Road.
        </RoadEmpty>
      ) : null}

      {items && items.length ? (
        <div className={cn("border-t border-[#ebebeb]", FADE)}>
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
                className={cn(ROAD_ROW, GRID, "min-h-[76px] py-3", clickable && ROAD_ROW_HOVER)}
              >
                <span className="hidden text-[16px] tabular-nums text-[#222222] md:block">
                  {hhmm(it.startsAt)}
                  <small className="block text-[14px] text-[#6a6a6a]">{hhmm(it.endsAt)}</small>
                </span>
                <NameAvatar name={name} size={40} />
                <span className="min-w-0">
                  <span className="block truncate text-[16px] text-[#222222]">{name}</span>
                  <span className="block truncate text-[14px] text-[#6a6a6a]">
                    <span className="tabular-nums md:hidden">{hhmm(it.startsAt)} · </span>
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
                <span className="justify-self-end md:justify-self-start">
                  <RoadStatusChip kind={status} />
                </span>
                <span className="hidden text-[16px] tabular-nums text-[#222222] md:block">
                  {/* REG-801: in piazzale non ci sono km. */}
                  {it.road && it.road.surface !== "yard" ? `${km(it.road.distanceMeters)} km` : ""}
                </span>
                <span className="hidden truncate text-[14px] text-[#6a6a6a] md:block">
                  {it.road ? markerSummary(it.road.markerCount, it.road.markerBad) : ""}
                </span>
                <span className="hidden md:block">{clickable ? <IcoChev size={16} /> : null}</span>
              </Row>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
