"use client";

import * as React from "react";
import { useAtomValue } from "jotai";

import { companyAtom } from "@/atoms/company.store";
import { NameAvatar } from "@/components/ui/name-avatar";
import { SkGhost, SkList } from "@/components/ui/skeleton-v2";
import { DataRow } from "@/components/ui/v2/data";
import { EmptyState } from "@/components/ui/v2/empty-state";
import { LessonItem } from "@/components/ui/v2/lesson-item";
import { CUSTOM_KIND_PREFIX, parseRoadCustomMarkers, ROAD_BASE_MARKERS } from "@/lib/autoscuole/road/catalog";
import { roadApi, type RoadExamRoute, type RoadHotspot, type RoadHotspotDetail, type RoadHotspots } from "@/lib/autoscuole/road/client";
import { roadMarkerSymbol } from "@/lib/autoscuole/road/symbols";
import { getServiceLimits } from "@/lib/services";
import { cn } from "@/lib/utils";
import { IcoPrev } from "@/components/agenda-v3/kit";
import {
  DEFAULT_HOTSPOT_FILTERS,
  hotspotParams,
  hotspotsKey,
  load,
  loadHotspots,
  loadInstructorOptions,
  loadLicenseOptions,
  loadRoutes,
  peek,
  ROUTES_KEY,
  warmSession,
  type HotspotFilters,
  type RoadOption,
} from "./road-cache";
import { filterChips, RoadFilters, type RoadFilter } from "./road-filters";
import { RoadActions, RoadChips, RoadFadeStack, RoadGroup, RoadLink, RoadNums, RoadPane, RoadViewSkeleton, useRoad, useRoadReady } from "./road-frame";
import { toLngLat } from "./road-map";
import { roadBase, routeEditorHref, studentHref } from "./road-nav";
import { markerHtml, useRoadLines, useRoadLook, useRoadMarkers, type RoadLook, type RoadMarkerItem } from "./road-stage";
import { hhmm, shortDay, SymbolTile } from "./road-ui";
import { FADE, RoadError } from "./road-v2";

const PERIODS: RoadOption[] = [
  { value: "30", label: "Ultimi 30 giorni" },
  { value: "90", label: "Ultimi 3 mesi" },
  { value: "365", label: "Ultimo anno" },
];
const NO_LINES: [number, number][][] = [];

const nErrors = (n: number) => (n === 1 ? "1 errore" : `${n} errori`);
const nStudents = (n: number) => (n === 1 ? "1 allievo" : `${n} allievi`);

type Detail = { data: RoadHotspotDetail | null; error: string | null };

/**
 * «Punti critici» (REG-644): dove gli allievi dell'autoscuola sbagliano più
 * spesso (API REG-643). Sulla mappa ogni punto è il cartello del suo errore col
 * numero di volte; sotto, tratteggiati, i percorsi d'esame. Il punto aperto sta
 * nell'URL (`?point=`): il ritorno da una guida e i link dagli altri posti di
 * Road riaprono proprio quello.
 */
export function RoadHotspotsView({ active, query }: { active: boolean; query: string }) {
  const { locale, go, stage } = useRoad();
  const company = useAtomValue(companyAtom);
  // Le voci personalizzate stanno nei limits grezzi (`roadCustomMarkers`), non tipizzati in ServiceLimits.
  const rawCustom = (getServiceLimits(company?.services ?? null, "AUTOSCUOLE") as Record<string, unknown>).roadCustomMarkers;
  const kinds = React.useMemo<RoadOption[]>(
    () => [
      ...ROAD_BASE_MARKERS.filter((m) => m.key !== "altro").map((m) => ({ value: m.key, label: m.label })),
      ...parseRoadCustomMarkers(rawCustom).map((c) => ({ value: `${CUSTOM_KIND_PREFIX}${c.id}`, label: c.label })),
      { value: "altro", label: "Altro" },
    ],
    [rawCustom],
  );

  const point = new URLSearchParams(query).get("point");
  const setPoint = React.useCallback(
    (p: string | null) => go(`${roadBase(locale)}?view=hotspots${p ? `&point=${encodeURIComponent(p)}` : ""}`, { replace: true }),
    [go, locale],
  );

  /* ── dati ── */
  const [filters, setFilters] = React.useState<HotspotFilters>(DEFAULT_HOTSPOT_FILTERS);
  const key = hotspotsKey(filters);
  const [shown, setShown] = React.useState<{ key: string; data: RoadHotspots } | null>(() => {
    const data = peek<RoadHotspots>(key);
    return data ? { key, data } : null;
  });
  const [error, setError] = React.useState<string | null>(null);
  const [tick, setTick] = React.useState(0);
  React.useEffect(() => {
    let alive = true;
    const cached = peek<RoadHotspots>(key);
    if (cached) setShown({ key, data: cached });
    setError(null);
    loadHotspots(filters)
      .then((data) => alive && setShown({ key, data }))
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : "Impossibile caricare i punti critici."));
    return () => {
      alive = false;
    };
  }, [key, filters, tick]);
  // cambiando i filtri il punto aperto si chiude
  const patch = (p: Partial<HotspotFilters>) => {
    setFilters((cur) => ({ ...cur, ...p }));
    if (point) setPoint(null);
  };

  const [routes, setRoutes] = React.useState<RoadExamRoute[]>(() => peek<RoadExamRoute[]>(ROUTES_KEY)?.filter((r) => !r.archivedAt) ?? []);
  const [instructors, setInstructors] = React.useState<RoadOption[] | null>(() => peek<RoadOption[]>("opt:instructors") ?? null);
  const [licenses, setLicenses] = React.useState<RoadOption[] | null>(() => peek<RoadOption[]>("opt:licenses") ?? null);
  React.useEffect(() => {
    if (!active) return;
    let alive = true;
    const cached = peek<RoadExamRoute[]>(ROUTES_KEY);
    if (cached) setRoutes(cached.filter((x) => !x.archivedAt));
    else loadRoutes().then((r) => alive && setRoutes(r.filter((x) => !x.archivedAt))).catch(() => undefined);
    // la patente compare nei filtri solo se ce n'è più d'una: serve saperlo subito
    void loadLicenseOptions().then((l) => alive && setLicenses(l)).catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [active]);
  const warmOptions = React.useCallback(() => {
    void loadInstructorOptions().then(setInstructors).catch(() => setInstructors([]));
  }, []);

  const [details, setDetails] = React.useState<Record<string, Detail>>({});
  React.useEffect(() => {
    if (!point) return;
    let alive = true;
    const id = `${point}|${key}`;
    load(`point:${id}`, () => roadApi.hotspot(point, hotspotParams(filters)))
      .then((data) => alive && setDetails((d) => ({ ...d, [point]: { data, error: null } })))
      .catch((e: unknown) => alive && setDetails((d) => ({ ...d, [point]: { data: null, error: e instanceof Error ? e.message : "Punto non trovato." } })));
    return () => {
      alive = false;
    };
  }, [point, key, filters]);

  const hotspots = shown?.data.hotspots ?? null;
  const stale = shown !== null && shown.key !== key && !error;
  const current = hotspots?.find((h) => h.key === point) ?? null;
  useRoadReady("hotspots", hotspots !== null || error !== null);

  // un punto si ricorda anche mentre il suo pannello sfuma
  const known = React.useRef(new Map<string, RoadHotspot>());
  for (const h of hotspots ?? []) known.current.set(h.key, h);

  /* ── mappa ── */
  const [hover, setHover] = React.useState<string | null>(null);
  const dash = React.useMemo(() => routes.map((r) => r.path.map(toLngLat)), [routes]);
  const extents = details[point ?? ""]?.data?.extents;
  // R7: nel punto aperto, i tratti delle segnalazioni «zona» di ogni guida
  const extent = React.useMemo(() => (current && extents?.length ? extents.map((e) => e.line.map(toLngLat)) : NO_LINES), [current, extents]);
  const lines = React.useMemo(() => ({ dash, extent }), [dash, extent]);
  useRoadLines(stage, active, extent.length ? `hotspots:${point}` : "hotspots", lines);

  const markers = React.useMemo<RoadMarkerItem[] | null>(
    () =>
      active
        ? (hotspots ?? []).map((h, i) => ({
            key: h.key,
            at: toLngLat(h),
            html: markerHtml.hotspot(roadMarkerSymbol(h.kind), h.errors, h.street ?? h.label, `${nErrors(h.errors)} · ${nStudents(h.students)}`),
            cls: { sel: h.key === point, hov: h.key === hover },
            z: h.key === point ? 900 : h.key === hover ? 899 : 500 - Math.min(i, 400),
            onClick: () => setPoint(h.key === point ? null : h.key),
          }))
        : null,
    [active, hotspots, point, hover, setPoint],
  );
  useRoadMarkers(stage, markers);

  const look = React.useMemo<RoadLook | null>(() => {
    if (current) return { scene: `hotspot:${current.key}`, points: [toLngLat(current)], zoom: 16.2, pitch: 55, bearing: -24 };
    if (!hotspots) return null;
    const points = hotspots.length ? hotspots.map((h) => toLngLat(h)) : dash.flat();
    return points.length
      ? { scene: `hotspots:${shown?.key}`, rev: hotspots.length ? "p" : `r${dash.length}`, points, zoom: 16.1, pad: { top: 120, right: 90, bottom: 100, left: 70 } }
      : null;
  }, [current, hotspots, dash, shown?.key]);
  useRoadLook(stage, active, look);

  const clear = () => {
    setFilters(DEFAULT_HOTSPOT_FILTERS);
    if (point) setPoint(null);
  };
  const defs: RoadFilter[] = [
    {
      key: "period",
      title: "Periodo",
      fallback: DEFAULT_HOTSPOT_FILTERS.days,
      value: filters.days,
      options: PERIODS,
      onChange: (v) => patch({ days: v ?? DEFAULT_HOTSPOT_FILTERS.days }),
    },
    {
      key: "instructor",
      title: "Istruttore",
      allLabel: "Tutti gli istruttori",
      value: filters.instructorId,
      options: instructors,
      placeholder: "Cerca un istruttore",
      onChange: (v) => patch({ instructorId: v }),
    },
    ...((licenses?.length ?? 0) > 1
      ? [{ key: "license", title: "Patente", allLabel: "Tutte le patenti", value: filters.license, options: licenses, onChange: (v: string | null) => patch({ license: v }) }]
      : []),
    {
      key: "kind",
      title: "Errore",
      allLabel: "Tutti gli errori",
      value: filters.kind,
      options: kinds,
      placeholder: "Cerca un tipo di errore",
      onChange: (v) => patch({ kind: v }),
    },
  ];
  const chips = filterChips(defs);

  // un punto che con questi filtri non c'è (link vecchio): si resta sull'elenco
  const missing = Boolean(point && hotspots && !current);
  const listOn = active && (!point || missing);

  return (
    <>
      <RoadActions active={active}>
        <RoadFilters filters={defs} cta="Mostra i punti" onWarm={warmOptions} onClear={clear} />
      </RoadActions>
      <RoadPane on={listOn} testId="road-hotspots">
        <RoadChips items={chips} />
        {!hotspots && error ? <RoadError message={error} onRetry={() => setTick((t) => t + 1)} /> : null}
        {!hotspots && !error ? <RoadViewSkeleton view="hotspots" /> : null}
        {hotspots ? (
          <div data-testid="road-hotspots-list" className={FADE}>
            <div className={cn("transition-opacity duration-200 ease-v2", stale && "opacity-40")}>
              {hotspots.length === 0 ? (
                <EmptyState
                  data-testid="road-hotspots-empty"
                  icon="pin"
                  title="Ancora nessun punto critico"
                  text={`Un punto compare quando almeno due allievi sbagliano nello stesso posto, tre volte in tutto. ${isolated(shown?.data.totalErrors ?? 0)}`}
                />
              ) : (
                hotspots.map((h) => (
                  <div key={h.key} onPointerEnter={() => setHover(h.key)} onPointerLeave={() => setHover((x) => (x === h.key ? null : x))}>
                    <DataRow
                      testId="road-hotspot-row"
                      face={<SymbolTile kind={h.kind} size={48} />}
                      title={h.street ?? h.label}
                      sub={`${h.label} · ${h.examRoutes.length ? "sul percorso d'esame" : nStudents(h.students)}`}
                      value={nErrors(h.errors)}
                      strong
                      onClick={() => setPoint(h.key)}
                    />
                  </div>
                ))
              )}
              {error ? <p className="pt-4 text-center text-[14px] text-[#c13515]">{error}</p> : null}
            </div>
          </div>
        ) : null}
      </RoadPane>
      <RoadFadeStack
        id={active && point && !missing ? point : null}
        render={(id) => {
          const h = known.current.get(id);
          return h ? <PointPanel h={h} detail={details[id]} onBack={() => setPoint(null)} /> : <RoadViewSkeleton view="hotspots" />;
        }}
      />
    </>
  );
}

const isolated = (n: number) =>
  n === 0
    ? "In questo periodo non ci sono segnalazioni «da migliorare»."
    : n === 1
      ? "In questo periodo c'è 1 segnalazione «da migliorare», ancora isolata."
      : `In questo periodo ci sono ${n} segnalazioni «da migliorare», ancora isolate.`;

function PointPanel({ h, detail, onBack }: { h: RoadHotspot; detail: Detail | undefined; onBack: () => void }) {
  const { locale, openSession } = useRoad();
  const d = detail?.data ?? null;
  const ids = d?.sessions.map((s) => s.id) ?? [];
  return (
    <div data-testid="road-hotspot-detail">
      <button
        type="button"
        onClick={onBack}
        className="-ml-2.5 inline-flex h-11 cursor-pointer items-center gap-1 rounded-[var(--radius)] pl-1.5 pr-3 text-[16px] font-medium text-ink transition-colors duration-200 hover:bg-[#f7f7f7]"
      >
        <IcoPrev size={20} />
        Tutti i punti
      </button>
      <h2 className="mt-1 text-[26px] font-semibold leading-8 tracking-[-0.5px] text-ink">{h.street ?? h.label}</h2>
      <p className="mt-1 text-[16px] leading-5 text-ink-2">
        {h.label} · ultima volta {shortDay(h.lastAt).toLowerCase()}
      </p>
      <RoadNums
        className="mt-3.5"
        items={[
          { value: h.errors, label: h.errors === 1 ? "errore" : "errori" },
          { value: h.students, label: h.students === 1 ? "allievo" : "allievi" },
          { value: h.sessions, label: h.sessions === 1 ? "guida" : "guide" },
        ]}
      />
      {h.examRoutes.length ? (
        <p className="mt-3.5 text-[16px] leading-[22px] text-ink">
          Sul percorso d&apos;esame{" "}
          {h.examRoutes.map((r, i) => (
            <React.Fragment key={r.id}>
              {i > 0 ? ", " : null}
              <RoadLink href={routeEditorHref(locale, r.id)} className="underline decoration-[#b0b0b0] underline-offset-[3px] transition-colors duration-200 hover:decoration-[#222222]">
                {r.name}
              </RoadLink>
            </React.Fragment>
          ))}
        </p>
      ) : null}

      {detail?.error ? <p className="mt-4 text-[14px] text-[#c13515]">{detail.error}</p> : null}
      {!d && !detail?.error ? (
        <RoadGroup title={<SkGhost className="align-top">Allievi che ci sbagliano</SkGhost>}>
          <SkList n={3} value className="!my-0" />
        </RoadGroup>
      ) : null}
      {d ? (
        <div className={FADE}>
          <RoadGroup title="Allievi che ci sbagliano">
            {d.students.map((s) => (
              <DataRow
                key={s.id}
                testId="road-hotspot-student"
                href={studentHref(locale, s.id)}
                hrefLabel={s.name ?? "Allievo"}
                face={<NameAvatar name={s.name ?? "Allievo"} userId={s.id} size={48} />}
                title={s.name ?? "Allievo"}
                value={s.errors === 1 ? "1 volta" : `${s.errors} volte`}
              />
            ))}
          </RoadGroup>
          <RoadGroup title="Le guide">
            {d.sessions.map((s) => (
              <LessonItem
                key={s.id}
                testId="road-hotspot-session"
                at={s.startedAt}
                title={s.student?.name ?? "Allievo"}
                sub={`${hhmm(s.startedAt)} · ${s.instructor?.name ?? "Istruttore"}`}
                state={nErrors(s.errors)}
                onHover={() => warmSession(s.id)}
                onClick={() => openSession(s.id, "hotspots", ids)}
              />
            ))}
          </RoadGroup>
          {d.hiddenSessions > 0 ? (
            <p className="mt-3 text-[14px] leading-[18px] text-ink-2">
              {d.hiddenSessions === 1 ? "Un'altra guida" : `Altre ${d.hiddenSessions} guide`} di altri istruttori.
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
