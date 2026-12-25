"use client";

import * as React from "react";

import { Btn } from "@/components/agenda-v3/kit";
import { EmptyState } from "@/components/ui/v2/empty-state";
import { LessonItem, lessonDay } from "@/components/ui/v2/lesson-item";
import { roadApi, type RoadHistoryItem } from "@/lib/autoscuole/road/client";
import { cn } from "@/lib/utils";
import {
  historyKey,
  historyParams,
  loadHistory,
  loadInstructorOptions,
  loadStudentOptions,
  peek,
  warmSession,
  type HistoryFilters,
  type RoadOption,
} from "./road-cache";
import { filterChips, RoadFilters, type RoadFilter } from "./road-filters";
import { RoadActions, RoadChips, RoadGroup, RoadViewSkeleton, useRoad, useRoadReady } from "./road-frame";
import { toLngLat } from "./road-map";
import { roadBase } from "./road-nav";
import { mainArea, routeEnds, useRoadLines, useRoadLook, useRoadMarkers, type RoadLook } from "./road-stage";
import { groupLine, hhmm, km, RoadCarThumb, roadSessionName, romeYmd } from "./road-ui";
import { FADE, RoadError } from "./road-v2";
import { hasRoute } from "./RouteTile";

type Page = { items: RoadHistoryItem[]; nextCursor: string | null };

const PERIODS: RoadOption[] = [
  { value: "7", label: "Ultimi 7 giorni" },
  { value: "30", label: "Ultimi 30 giorni" },
  { value: "90", label: "Ultimi 3 mesi" },
  { value: "all", label: "Da sempre" },
];
const DEFAULT_DAYS = "30";

function filtersFrom(query: string): HistoryFilters {
  const sp = new URLSearchParams(query);
  const days = sp.get("days");
  return {
    days: days && PERIODS.some((p) => p.value === days) ? days : DEFAULT_DAYS,
    instructorId: sp.get("instructor") || null,
    studentId: sp.get("student") || null,
  };
}

/**
 * «Storico»: guide registrate con Road (chiuse), dalla più recente, 20 per
 * volta con «Carica altre». REG-716: i filtri stanno nell'URL (`instructor`,
 * `student`, `days`), così ci si arriva già filtrati (dalla scheda allievo,
 * dal dettaglio guida) e il ritorno li ritrova. Sulla mappa ci sono i percorsi
 * delle guide in elenco.
 */
export function RoadHistoryView({ active, query }: { active: boolean; query: string }) {
  const { locale, go, openSession, stage } = useRoad();
  const filters = React.useMemo(() => filtersFrom(query), [query]);
  const key = historyKey(filters);

  const clear = () => go(`${roadBase(locale)}?view=history`, { replace: true });
  const setFilter = (k: "instructor" | "student" | "days", value: string | null) => {
    const q = new URLSearchParams(query);
    q.set("view", "history");
    if (value == null || (k === "days" && value === DEFAULT_DAYS)) q.delete(k);
    else q.set(k, value);
    go(`${roadBase(locale)}?${q}`, { replace: true });
  };

  // cambiando filtro le righe di prima restano, sbiadite, finché arrivano le nuove
  const [shown, setShown] = React.useState<{ key: string; page: Page } | null>(() => {
    const page = peek<Page>(key);
    return page ? { key, page } : null;
  });
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [reloadTick, setReloadTick] = React.useState(0);
  const [hover, setHover] = React.useState<string | null>(null);

  React.useEffect(() => {
    let alive = true;
    const cached = peek<Page>(key);
    if (cached) setShown((cur) => (cur?.key === key ? cur : { key, page: cached }));
    setError(null);
    loadHistory(filters)
      // le pagine già aperte con «Carica altre» non si chiudono
      .then((page) => alive && setShown((cur) => (cur?.key === key && cur.page.items.length > page.items.length ? cur : { key, page })))
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : "Impossibile caricare lo storico."));
    return () => {
      alive = false;
    };
  }, [key, filters, reloadTick]);

  const page = shown?.page ?? null;
  const items = page?.items ?? null;
  const stale = shown !== null && shown.key !== key && !error;

  const loadMore = async () => {
    if (!page?.nextCursor || stale) return;
    setLoadingMore(true);
    try {
      const res = await roadApi.history({ ...historyParams(filters), cursor: page.nextCursor });
      setShown((cur) => (cur?.key === key ? { key, page: { items: [...cur.page.items, ...res.items], nextCursor: res.nextCursor } } : cur));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Impossibile caricare lo storico.");
    } finally {
      setLoadingMore(false);
    }
  };

  const [instructors, setInstructors] = React.useState<RoadOption[] | null>(() => peek<RoadOption[]>("opt:instructors") ?? null);
  const [students, setStudents] = React.useState<RoadOption[] | null>(() => peek<RoadOption[]>("opt:students") ?? null);
  const warmOptions = React.useCallback(() => {
    void loadInstructorOptions().then(setInstructors).catch(() => setInstructors([]));
    void loadStudentOptions().then(setStudents).catch(() => setStudents([]));
  }, []);
  // il nome del filtro acceso serve subito
  React.useEffect(() => {
    if (filters.instructorId || filters.studentId) warmOptions();
  }, [filters.instructorId, filters.studentId, warmOptions]);

  const ids = React.useMemo(() => (items ?? []).map((s) => s.id), [items]);
  /** Le guide per giorno: il giorno si scrive una volta sola. */
  const days = React.useMemo(() => {
    const out: Array<{ key: string; items: RoadHistoryItem[] }> = [];
    for (const s of items ?? []) {
      const day = romeYmd(s.startedAt);
      const cur = out[out.length - 1];
      if (cur?.key === day) cur.items.push(s);
      else out.push({ key: day, items: [s] });
    }
    return out;
  }, [items]);
  // gli allievi delle guide in elenco, in cima alla scelta prima di scrivere
  const suggested = React.useMemo(() => {
    const seen = new Map<string, string>();
    for (const s of items ?? []) {
      const st = s.lesson.student;
      if (st?.id && st.name && !seen.has(st.id)) seen.set(st.id, st.name);
    }
    return [...seen].slice(0, 6).map(([value, label]) => ({ value, label }));
  }, [items]);
  const totals =
    (filters.studentId || filters.instructorId) && items?.length && !page?.nextCursor
      ? { count: items.length, meters: items.reduce((a, s) => a + s.distanceMeters, 0), bad: items.reduce((a, s) => a + (s.markerBad ?? 0), 0) }
      : null;

  const defs: RoadFilter[] = [
    { key: "days", title: "Periodo", fallback: DEFAULT_DAYS, value: filters.days, options: PERIODS, onChange: (v) => setFilter("days", v) },
    {
      key: "instructor",
      title: "Istruttore",
      allLabel: "Tutti gli istruttori",
      value: filters.instructorId,
      options: instructors,
      placeholder: "Cerca un istruttore",
      onChange: (v) => setFilter("instructor", v),
    },
    {
      key: "student",
      title: "Allievo",
      allLabel: "Tutti gli allievi",
      value: filters.studentId,
      options: students,
      suggested,
      placeholder: "Cerca un allievo",
      onChange: (v) => setFilter("student", v),
    },
  ];
  const chips = filterChips(defs);
  useRoadReady("history", items !== null || error !== null);

  /* ── mappa: i percorsi delle guide in elenco ── */
  const routes = React.useMemo(
    () => (items ?? []).flatMap((s) => (s.thumb && hasRoute(s.thumb) ? [{ id: s.id, line: s.thumb.map(toLngLat) }] : [])),
    [items],
  );
  // lo sfondo resta fermo: sotto il mouse cambia solo la linea in primo piano
  const all = React.useMemo(() => routes.map((r) => r.line), [routes]);
  const one = routes.length === 1 ? routes[0].id : hover;
  const lines = React.useMemo(
    () => ({ ink: routes.filter((r) => r.id === one).map((r) => r.line), soft: all }),
    [routes, all, one],
  );
  const scene = `history:${shown?.key ?? ""}`;
  useRoadLines(stage, active, scene, lines);
  const markers = React.useMemo(() => {
    if (!active) return null;
    const line = routes.find((r) => r.id === one)?.line;
    return line ? routeEnds("h", line) : [];
  }, [active, routes, one]);
  useRoadMarkers(stage, markers);
  const look = React.useMemo<RoadLook | null>(
    () => (routes.length ? { scene, rev: String(routes.length), points: mainArea(routes.map((r) => r.line)).flat() } : null),
    [routes, scene],
  );
  useRoadLook(stage, active, look);

  return (
    <div data-testid="road-history">
      <RoadActions active={active}>
        <RoadFilters filters={defs} cta="Mostra le guide" onWarm={warmOptions} onClear={clear} />
      </RoadActions>
      <RoadChips items={chips} />

      {!items && error ? <RoadError message={error} onRetry={() => setReloadTick((t) => t + 1)} /> : null}
      {!items && !error ? <RoadViewSkeleton view="history" /> : null}

      {items ? (
        <div className={cn(FADE)}>
          <div className={cn("transition-opacity duration-200 ease-v2", stale && "opacity-40")}>
            {totals ? (
              <p className="pb-1 pt-2 text-[16px] leading-5 tabular-nums text-ink" data-testid="road-history-totals">
                {totals.count === 1 ? "1 guida" : `${totals.count} guide`} · {km(totals.meters)} km
                {totals.bad ? ` · ${totals.bad} da migliorare` : ""}
              </p>
            ) : null}
            {items.length === 0 ? (
              <EmptyState
                icon="agenda"
                title="Nessuna guida registrata"
                text={chips.length ? "Con questi filtri non ci sono guide." : "Le guide registrate con Road compaiono qui."}
                action={
                  chips.length ? (
                    <Btn variant="secondary" onClick={clear}>
                      Togli i filtri
                    </Btn>
                  ) : null
                }
              />
            ) : null}
            {days.map((d) => (
              <RoadGroup key={d.key} title={lessonDay(d.items[0].startedAt)}>
                {d.items.map((s) => (
                  <div key={s.id} onPointerEnter={() => setHover(s.id)} onPointerLeave={() => setHover((h) => (h === s.id ? null : h))}>
                    <LessonItem
                      testId="road-history-row"
                      at={s.startedAt}
                      route={s.thumb ? { thumb: s.thumb } : null}
                      tile={<RoadCarThumb color={s.lesson.carColor} />}
                      title={<span data-testid="road-history-student">{roadSessionName(s.lesson)}</span>}
                      sub={[
                        hhmm(s.startedAt),
                        s.lesson.group ? groupLine(s.lesson.group) : s.lesson.instructor?.name,
                        s.markerBad ? `${s.markerBad}\u00a0da\u00a0migliorare` : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                      state={s.surface === "yard" || s.distanceMeters < 50 ? null : `${km(s.distanceMeters)} km`}
                      onHover={() => warmSession(s.id)}
                      onClick={() => openSession(s.id, "history", ids)}
                    />
                  </div>
                ))}
              </RoadGroup>
            ))}
            {page?.nextCursor ? (
              <div className="flex justify-center pt-5">
                <Btn variant="secondary" loading={loadingMore} onClick={() => void loadMore()} className="!min-w-[160px]">
                  Carica altre
                </Btn>
              </div>
            ) : null}
            {error ? <p className="pt-4 text-center text-[14px] text-[#c13515]">{error}</p> : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
