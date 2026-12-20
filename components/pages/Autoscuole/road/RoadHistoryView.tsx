"use client";

import * as React from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { Btn, IcoChev } from "@/components/agenda-v3/kit";
import { NameAvatar } from "@/components/ui/name-avatar";
import { roadApi, type RoadHistoryItem } from "@/lib/autoscuole/road/client";
import { cn } from "@/lib/utils";
import { durationMin, groupLine, hhmm, km, shortDay, roadSessionName } from "./road-ui";
import {
  historyKey,
  historyParams,
  loadHistory,
  loadInstructorOptions,
  loadStudentOptions,
  peek,
  type HistoryFilters,
  type RoadOption,
} from "./road-cache";
import {
  FADE,
  FilterButton,
  markerSummary,
  ROAD_ROW,
  ROAD_ROW_HOVER,
  RoadEmpty,
  RoadError,
  RoadFiltersSheet,
  RoadToolbar,
  RowsSkeleton,
} from "./road-v2";

type Page = { items: RoadHistoryItem[]; nextCursor: string | null };

const PERIODS: RoadOption[] = [
  { value: "7", label: "7 giorni" },
  { value: "30", label: "30 giorni" },
  { value: "90", label: "3 mesi" },
  { value: "all", label: "Da sempre" },
];
const PERIOD_TEXT: Record<string, string> = {
  "7": "Ultimi 7 giorni",
  "30": "Ultimi 30 giorni",
  "90": "Ultimi 3 mesi",
  all: "Da sempre",
};
const DEFAULT_DAYS = "30";

/** Colonne: giorno · allievo · durata · km · segnalazioni · ›. */
const GRID =
  "grid grid-cols-[40px_minmax(0,1fr)_16px] items-center gap-x-4 md:grid-cols-[88px_40px_minmax(0,1.3fr)_64px_80px_minmax(0,1fr)_16px]";

function filtersFrom(sp: URLSearchParams | ReturnType<typeof useSearchParams>): HistoryFilters {
  const days = sp.get("days");
  return {
    days: days && PERIOD_TEXT[days] ? days : DEFAULT_DAYS,
    instructorId: sp.get("instructor") || null,
    studentId: sp.get("student") || null,
  };
}

/**
 * «Storico»: guide registrate con Road (chiuse), dalla più recente, 20 per
 * volta con «Carica altre». REG-716: i filtri stanno nell'URL (`instructor`,
 * `student`, `days`), così ci si arriva già filtrati (dalla scheda allievo,
 * dal dettaglio guida) e il ritorno li ritrova. UI v2: i filtri stanno nel
 * foglio «Filtri» (periodo a segmentato, istruttore e allievo nella loro vista
 * di scelta con la ricerca), i numeri nella barra della vista.
 */
export function RoadHistoryView({
  onOpen,
  active = true,
}: {
  onOpen: (sessionId: string, list: string[]) => void;
  active?: boolean;
}) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  // Con la scheda nascosta l'URL è di un'altra scheda: i filtri restano quelli di prima.
  const urlFilters = filtersFrom(searchParams);
  const urlKey = historyKey(urlFilters);
  const [filters, setFilters] = React.useState<HistoryFilters>(urlFilters);
  React.useEffect(() => {
    if (active) setFilters((cur) => (historyKey(cur) === urlKey ? cur : filtersFrom(new URLSearchParams(window.location.search))));
  }, [active, urlKey]);
  const key = historyKey(filters);

  const setFilter = (k: "instructor" | "student" | "days", value: string | null) => {
    const q = new URLSearchParams(window.location.search);
    const isDefault = k === "days" ? value === DEFAULT_DAYS : value == null;
    if (isDefault || value == null) q.delete(k);
    else q.set(k, value);
    router.replace(`${pathname}?${q}`, { scroll: false });
  };

  const [page, setPage] = React.useState<Page | null>(() => peek<Page>(key) ?? null);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [reloadTick, setReloadTick] = React.useState(0);

  React.useEffect(() => {
    let alive = true;
    // dato già in mano per questi filtri: si mostra subito e si rinfresca sotto
    setPage(peek<Page>(key) ?? null);
    setError(null);
    loadHistory(filters)
      .then((res) => alive && setPage(res))
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : "Impossibile caricare lo storico."));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, reloadTick]);

  const loadMore = async () => {
    if (!page?.nextCursor) return;
    setLoadingMore(true);
    try {
      const res = await roadApi.history({ ...historyParams(filters), cursor: page.nextCursor });
      setPage((cur) => ({ items: [...(cur?.items ?? []), ...res.items], nextCursor: res.nextCursor }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Impossibile caricare lo storico.");
    } finally {
      setLoadingMore(false);
    }
  };

  // ── foglio dei filtri ──
  const [sheet, setSheet] = React.useState(false);
  const [instructors, setInstructors] = React.useState<RoadOption[] | null>(() => peek<RoadOption[]>("opt:instructors") ?? null);
  const [students, setStudents] = React.useState<RoadOption[] | null>(() => peek<RoadOption[]>("opt:students") ?? null);
  const warmOptions = React.useCallback(() => {
    void loadInstructorOptions().then(setInstructors).catch(() => setInstructors([]));
    void loadStudentOptions().then(setStudents).catch(() => setStudents([]));
  }, []);
  // il nome del filtro attivo nella barra serve subito, anche a foglio chiuso
  React.useEffect(() => {
    if (filters.instructorId || filters.studentId) warmOptions();
  }, [filters.instructorId, filters.studentId, warmOptions]);

  const items = page?.items ?? null;
  const ids = React.useMemo(() => (items ?? []).map((s) => s.id), [items]);
  const filtered = Boolean(filters.studentId || filters.instructorId);
  const totals = React.useMemo(() => {
    if (!items?.length) return null;
    return {
      count: items.length,
      meters: items.reduce((a, s) => a + s.distanceMeters, 0),
      bad: items.reduce((a, s) => a + (s.markerBad ?? 0), 0),
    };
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
  const nActive = (filters.days !== DEFAULT_DAYS ? 1 : 0) + (filters.instructorId ? 1 : 0) + (filters.studentId ? 1 : 0);
  const nameOf = (list: RoadOption[] | null, id: string | null) => (id ? list?.find((o) => o.value === id)?.label ?? null : null);

  const summary = [
    PERIOD_TEXT[filters.days],
    nameOf(instructors, filters.instructorId),
    nameOf(students, filters.studentId),
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div data-testid="road-history">
      <RoadToolbar
        left={
          <>
            {summary}
            {filtered && totals && !page?.nextCursor ? (
              <span data-testid="road-history-totals">
                {" · "}
                {totals.count === 1 ? "1 guida" : `${totals.count} guide`} · {km(totals.meters)} km
                {totals.bad ? ` · ${totals.bad} da migliorare` : ""}
              </span>
            ) : null}
          </>
        }
        right={
          <FilterButton
            count={nActive}
            onHover={warmOptions}
            onClick={() => {
              warmOptions();
              setSheet(true);
            }}
          />
        }
      />

      {!items && error ? <RoadError message={error} onRetry={() => setReloadTick((t) => t + 1)} /> : null}
      {!items && !error ? (
        <div className="border-t border-[#ebebeb]">
          <RowsSkeleton />
        </div>
      ) : null}
      {items && items.length === 0 ? (
        <RoadEmpty
          title="Nessuna guida registrata"
          action={
            nActive ? (
              <Btn
                variant="outline"
                onClick={() => router.replace(`${pathname}?view=history`, { scroll: false })}
              >
                Togli i filtri
              </Btn>
            ) : null
          }
        >
          {nActive ? "Con questi filtri non ci sono guide registrate con Road." : "Le guide registrate con Road compaiono qui."}
        </RoadEmpty>
      ) : null}

      {items && items.length ? (
        <div key={key} className={cn("border-t border-[#ebebeb]", FADE)}>
          {items.map((s) => {
            const name = roadSessionName(s.lesson);
            const yard = s.surface === "yard";
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => onOpen(s.id, ids)}
                data-testid="road-history-row"
                className={cn(ROAD_ROW, ROAD_ROW_HOVER, GRID, "min-h-[76px] py-3")}
              >
                <span className="hidden text-[16px] text-[#222222] md:block">
                  {shortDay(s.startedAt)}
                  <small className="block text-[14px] tabular-nums text-[#6a6a6a]">
                    {hhmm(s.startedAt)}
                    {s.endedAt ? `–${hhmm(s.endedAt)}` : ""}
                  </small>
                </span>
                <NameAvatar name={name} size={40} />
                <span className="min-w-0">
                  <span className="block truncate text-[16px] text-[#222222]" data-testid="road-history-student">
                    {name}
                  </span>
                  <span className="block truncate text-[14px] text-[#6a6a6a]">
                    {[`con ${s.lesson.instructor?.name ?? "istruttore"}`, s.lesson.group ? groupLine(s.lesson.group) : s.lesson.vehicle?.name]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                  {/* A 390 px giorno, km e segnalazioni vanno in una riga sotto il nome. */}
                  <span className="block truncate text-[14px] tabular-nums text-[#6a6a6a] md:hidden">
                    {[`${shortDay(s.startedAt)} · ${hhmm(s.startedAt)}`, yard ? null : `${km(s.distanceMeters)} km`, markerSummary(s.markerCount, s.markerBad)]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
                <span className="hidden text-[14px] tabular-nums text-[#6a6a6a] md:block">{durationMin(s.durationSec)} min</span>
                <span className="hidden text-[16px] tabular-nums text-[#222222] md:block">{yard ? "" : `${km(s.distanceMeters)} km`}</span>
                <span className="hidden truncate text-[14px] text-[#6a6a6a] md:block">{markerSummary(s.markerCount, s.markerBad)}</span>
                <IcoChev size={16} />
              </button>
            );
          })}
        </div>
      ) : null}

      {page?.nextCursor ? (
        <div className="flex justify-center pt-6">
          <Btn variant="outline" loading={loadingMore} onClick={() => void loadMore()} className="!min-w-[160px]">
            Carica altre
          </Btn>
        </div>
      ) : null}
      {items && error ? <p className="pt-4 text-center text-[14px] text-[#c13515]">{error}</p> : null}

      <RoadFiltersSheet
        open={sheet}
        onClose={() => setSheet(false)}
        active={nActive}
        onClear={() => router.replace(`${pathname}?view=history`, { scroll: false })}
        cta="Mostra le guide"
        filters={[
          {
            kind: "segmented",
            key: "days",
            title: "Periodo",
            value: filters.days,
            options: PERIODS,
            onChange: (v) => setFilter("days", v),
          },
          {
            kind: "pick",
            key: "instructor",
            title: "Istruttore",
            allLabel: "Tutti gli istruttori",
            value: filters.instructorId,
            options: instructors,
            onChange: (v) => setFilter("instructor", v),
            placeholder: "Cerca un istruttore",
          },
          {
            kind: "pick",
            key: "student",
            title: "Allievo",
            allLabel: "Tutti gli allievi",
            value: filters.studentId,
            options: students,
            suggested,
            onChange: (v) => setFilter("student", v),
            placeholder: "Cerca un allievo",
          },
        ]}
      />
    </div>
  );
}
