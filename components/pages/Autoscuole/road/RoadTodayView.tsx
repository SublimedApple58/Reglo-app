"use client";

import * as React from "react";
import Link from "next/link";
import { useLocale } from "next-intl";

import type { RoadTodayItem } from "@/lib/autoscuole/road/client";
import { LessonItem, LessonTimeTile } from "@/components/ui/v2/lesson-item";
import { hasRoute } from "./RouteTile";
import { groupLine, hhmm, RoadStatusChip, roadSessionName, romeYmd, type RoadStatusKind } from "./road-ui";
import { loadToday, peek, TODAY_KEY } from "./road-cache";
import { LINK_SECONDARY_SM, RoadEmpty, RoadError } from "./road-v2";
import { RoadGroup, useRoadReady } from "./road-frame";

const POLL_MS = 30_000;

export function todayStatus(item: RoadTodayItem, now: number): RoadStatusKind {
  if (item.road?.status === "active") return "live";
  if (item.road?.status === "completed") return "done";
  if (item.road?.status === "abandoned") return "auto";
  return new Date(item.endsAt).getTime() < now ? "missed" : "todo";
}

/**
 * «Oggi»: le guide di oggi (singole e di gruppo) con lo stato Road di
 * ciascuna, a righe come nell'app e divise per parte del giorno; la riga con una guida registrata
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
  const parts = React.useMemo(() => {
    const hour = (iso: string) => Number(hhmm(iso).slice(0, 2));
    const all = items ?? [];
    return [
      { title: "Mattina", items: all.filter((i) => hour(i.startsAt) < 13) },
      { title: "Pomeriggio", items: all.filter((i) => hour(i.startsAt) >= 13 && hour(i.startsAt) < 18) },
      { title: "Sera", items: all.filter((i) => hour(i.startsAt) >= 18) },
    ].filter((p) => p.items.length);
  }, [items]);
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
          {parts.map((part) => (
            <RoadGroup key={part.title} title={part.title}>
              {part.items.map((it) => {
                const status = todayStatus(it, now);
                return (
                  <LessonItem
                    key={it.appointmentId}
                    testId="road-today-row"
                    at={it.startsAt}
                    route={it.road?.thumb ? { thumb: it.road.thumb } : null}
                    tile={<LessonTimeTile>{hhmm(it.startsAt)}</LessonTimeTile>}
                    title={it.group ? roadSessionName(it) : it.student?.name ?? "Allievo"}
                    sub={
                      <>
                        {/* l'inizio sta già nel quadratino, se non c'è la miniatura */}
                        {it.road?.thumb && hasRoute(it.road.thumb) ? `${hhmm(it.startsAt)}–${hhmm(it.endsAt)}` : `fino alle ${hhmm(it.endsAt)}`} · {it.instructor?.name ?? "Istruttore"}
                        {it.group ? <span data-testid="road-today-group"> · {groupLine(it.group)}</span> : it.vehicle ? ` · ${it.vehicle.name}` : null}
                      </>
                    }
                    state={<RoadStatusChip kind={status} />}
                    onClick={it.road ? () => onOpen(it.road!.id, ids) : undefined}
                  />
                );
              })}
            </RoadGroup>
          ))}
        </div>
      ) : null}
    </div>
  );
}
