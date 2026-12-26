"use client";

import * as React from "react";
import Link from "next/link";

import { roadApi, type RoadLive, type RoadLiveSession, type RoadTodayItem } from "@/lib/autoscuole/road/client";
import { roadCarImages, roadMarkerSymbol, ROAD_IMAGES } from "@/lib/autoscuole/road/symbols";
import { DataRow } from "@/components/ui/v2/data";
import { EmptyState } from "@/components/ui/v2/empty-state";
import { LessonItem, LessonTimeTile } from "@/components/ui/v2/lesson-item";
import { LiveSnap } from "./live-snap";
import { hasRoute } from "./RouteTile";
import { LIVE_KEY, loadLive, loadToday, peek, serverNow, TODAY_KEY, warmSession } from "./road-cache";
import { RoadGroup, RoadViewSkeleton, useRoad, useRoadReady } from "./road-frame";
import { placeMarkerElement, toLngLat } from "./road-map";
import {
  mainArea,
  markerHtml,
  routeEnds,
  useRoadLines,
  useRoadLook,
  useRoadMarkers,
  type LngLat,
  type RoadLook,
  type RoadMarkerItem,
} from "./road-stage";
import { carLabel, firstName, formatPlate, groupLine, hhmm, km, minutesBetween, RoadCarThumb, roadSessionName, romeYmd, signalLostLabel } from "./road-ui";
import { FADE, LINK_SECONDARY, RoadError } from "./road-v2";

const LIVE_MS = 5000;
const TODAY_MS = 30_000;
/** Senza sede, auto né guide: l'Italia intera. */
const ITALY: LngLat[] = [
  [7.2, 45.9],
  [17.6, 38],
];

type Track = { lastSeq: number; coords: LngLat[] };
type Car = { s: RoadLiveSession; line: LngLat[]; at: LngLat | null; heading: number };

function bearing(a: LngLat, b: LngLat) {
  const r = (x: number) => (x * Math.PI) / 180;
  const y = Math.sin(r(b[0] - a[0])) * Math.cos(r(b[1]));
  const x = Math.cos(r(a[1])) * Math.sin(r(b[1])) - Math.sin(r(a[1])) * Math.cos(r(b[1])) * Math.cos(r(b[0] - a[0]));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/** Dove sta l'auto e la sua linea: agganciata alle strade (REG-722) se si può, altrimenti il GPS. */
function toCar(s: RoadLiveSession, track: Track | undefined, snapped: LngLat[] | null): Car {
  const coords = track?.coords ?? [];
  const at = snapped?.length ? snapped[snapped.length - 1] : s.last ? toLngLat(s.last) : (coords.at(-1) ?? null);
  let heading = s.last?.heading ?? null;
  if (heading == null && coords.length > 1) heading = bearing(coords[Math.max(0, coords.length - 4)], coords[coords.length - 1]);
  // la linea arriva fino all'auto, anche se l'ultimo lotto non c'è ancora
  const line = snapped ?? (at && coords.length ? [...coords, at] : coords);
  return { s, line, at, heading: heading ?? 0 };
}

const km2 = (a: LngLat, b: LngLat) => Math.hypot((a[1] - b[1]) * 111, (a[0] - b[0]) * 78);

/** Le guide in corso, ogni 5 s con la scheda in vista: posizioni e punti nuovi. */
function useLive(active: boolean) {
  const [live, setLive] = React.useState<RoadLive | null>(() => peek<RoadLive>(LIVE_KEY) ?? null);
  const [cars, setCars] = React.useState<Car[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const tracks = React.useRef(new Map<string, Track>());
  const snap = React.useRef<LiveSnap | null>(null);

  const tick = React.useCallback(async () => {
    const sn = (snap.current ??= new LiveSnap());
    try {
      const data = await loadLive();
      setLive(data);
      setError(null);
      // un percorso che non arriva non ferma gli altri: si riprova al giro dopo
      await Promise.allSettled(
        data.sessions.map(async (s) => {
          const t = tracks.current.get(s.id);
          if (t && s.lastSeq <= t.lastSeq) return;
          const res = await roadApi.track(s.id, t ? t.lastSeq : -1);
          const cur = tracks.current.get(s.id) ?? { lastSeq: -1, coords: [] };
          for (const p of res.points) cur.coords.push([p[1], p[0]]);
          await sn.feed(s.id, res.points);
          cur.lastSeq = Math.max(cur.lastSeq, res.lastSeq);
          tracks.current.set(s.id, cur);
        }),
      );
      for (const id of [...tracks.current.keys()])
        if (!data.sessions.some((s) => s.id === id)) {
          tracks.current.delete(id);
          sn.drop(id);
        }
      setCars(data.sessions.map((s) => toCar(s, tracks.current.get(s.id), sn.line(s.id))));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Impossibile caricare le guide in corso.");
    }
  }, []);
  usePoll(active, tick, LIVE_MS);
  return { live, cars, error, retry: tick };
}

/** Chiama `run` subito e poi ogni `ms`, solo con la vista in scena e la finestra visibile. */
function usePoll(active: boolean, run: () => Promise<void>, ms: number) {
  React.useEffect(() => {
    if (!active) return;
    let alive = true;
    let busy = false;
    let timer = 0;
    const go = async () => {
      window.clearTimeout(timer);
      if (busy || !alive || document.visibilityState !== "visible") return;
      busy = true;
      await run();
      busy = false;
      if (alive) timer = window.setTimeout(() => void go(), ms);
    };
    const onVisibility = () => void go();
    void go();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      alive = false;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [active, run, ms]);
}

/**
 * «Oggi»: chi è in giro adesso, chi parte più tardi, le guide finite e le auto
 * in sede. Sulla mappa le auto in giro col percorso fatto; se non c'è nessuno
 * in giro, le guide finite di oggi intorno alla sede.
 */
export function RoadTodayView({ active }: { active: boolean }) {
  const { locale, openSession, stage } = useRoad();
  const { live, cars, error: liveError, retry } = useLive(active);
  const [today, setToday] = React.useState<RoadTodayItem[] | null>(() => peek<RoadTodayItem[]>(TODAY_KEY) ?? null);
  const [todayError, setTodayError] = React.useState<string | null>(null);
  const [hover, setHover] = React.useState<string | null>(null);

  const loadDay = React.useCallback(async () => {
    try {
      setToday(await loadToday());
      setTodayError(null);
    } catch (e) {
      setTodayError(e instanceof Error ? e.message : "Impossibile caricare le guide di oggi.");
    }
  }, []);
  usePoll(active, loadDay, TODAY_MS);

  const now = serverNow();
  const sessions = React.useMemo(() => live?.sessions ?? [], [live]);
  const { later, done } = React.useMemo(() => {
    const running = new Set(sessions.map((s) => s.lesson.appointmentId));
    const rest = (today ?? []).filter((i) => i.road?.status !== "active" && !running.has(i.appointmentId));
    const over = (i: RoadTodayItem) => Boolean(i.road) || new Date(i.endsAt).getTime() < Date.now();
    return { later: rest.filter((i) => !over(i)), done: rest.filter(over).reverse() };
  }, [sessions, today]);
  const ids = React.useMemo(() => [...sessions.map((s) => s.id), ...done.flatMap((i) => (i.road ? [i.road.id] : []))], [sessions, done]);
  const open = React.useCallback((id: string) => openSession(id, "today", ids), [openSession, ids]);

  const ready = (live !== null || liveError !== null) && (today !== null || todayError !== null);
  useRoadReady("today", ready);

  /* ── mappa ── */
  const routes = React.useMemo(
    () => done.flatMap((i) => (i.road?.thumb && hasRoute(i.road.thumb) ? [{ id: i.road.id, line: i.road.thumb.map(toLngLat) }] : [])),
    [done],
  );
  const all = React.useMemo(() => routes.map((r) => r.line), [routes]);
  const lines = React.useMemo(
    () => ({
      ink: [...(cars ?? []).map((c) => c.line), ...routes.filter((r) => r.id === hover).map((r) => r.line)],
      soft: all,
    }),
    [cars, routes, all, hover],
  );
  useRoadLines(stage, active, "today", lines);

  const markers = React.useMemo<RoadMarkerItem[] | null>(() => {
    if (!active) return null;
    const out: RoadMarkerItem[] = [];
    if (live?.base) out.push({ key: "base", at: toLngLat(live.base), html: markerHtml.sede(ROAD_IMAGES.base), anchor: "bottom", z: 2 });
    for (const p of live?.places ?? []) out.push({ key: `p:${p.id}`, at: toLngLat(p), html: placeMarkerElement(p.name).innerHTML, z: 1 });
    for (const c of cars ?? []) {
      const { s } = c;
      for (const m of s.recentMarkers)
        out.push({ key: `m:${m.id}`, at: toLngLat(m), html: markerHtml.sign(roadMarkerSymbol(m.kind), m.sentiment, m.label), z: 3 });
      if (!c.at) continue;
      // REG-801: un mezzo per gruppo, col nome di chi guida o quanti sono
      const who = s.lesson.group ? (s.lesson.group.driver?.name ?? `Gruppo ${s.lesson.group.participantCount}`) : s.lesson.student?.name;
      out.push({
        key: `c:${s.id}`,
        at: c.at,
        heading: c.heading,
        html: markerHtml.car(roadCarImages(s.lesson.carColor).top, carLabel(s.lesson.instructor?.name, who)),
        cls: { stale: signalLostLabel(s, new Date(serverNow()).toISOString()) != null, hov: hover === s.id },
        z: hover === s.id ? 9 : 8,
        onClick: () => open(s.id),
      });
    }
    const line = routes.find((r) => r.id === hover)?.line;
    if (line) out.push(...routeEnds("h", line));
    return out;
  }, [active, live, cars, routes, hover, open]);
  useRoadMarkers(stage, markers);

  const look = React.useMemo<RoadLook | null>(() => {
    if (!live || !cars || !today) return null;
    const base = live.base ? toLngLat(live.base) : null;
    const out = cars.length ? cars.map((c) => [...c.line, ...(c.at ? [c.at] : [])]) : mainArea(routes.map((r) => r.line));
    const points = out.flat();
    // la sede entra nell'inquadratura solo se è in zona
    if (base && (!points.length || points.some((p) => km2(p, base) < 6))) points.push(base);
    if (!points.length) return { scene: "today", rev: "empty", points: ITALY, pitch: 0, bearing: 0 };
    return { scene: "today", rev: cars.length ? cars.map((c) => c.s.id).join() : `r${routes.length}`, points, zoom: 14.6 };
  }, [live, cars, today, routes]);
  useRoadLook(stage, active, look);

  if (!ready) return <RoadViewSkeleton view="today" />;
  if (!live && !today)
    return (
      <RoadError
        message={liveError ?? todayError ?? ""}
        onRetry={() => {
          void retry();
          void loadDay();
        }}
      />
    );
  const hoverProps = (id: string) => ({ onPointerEnter: () => setHover(id), onPointerLeave: () => setHover((h) => (h === id ? null : h)) });

  return (
    <div data-testid="road-today" className={FADE}>
      {sessions.length ? (
        <RoadGroup title="In giro adesso" testId="road-live">
          {sessions.map((s) => {
            const lost = signalLostLabel(s, new Date(now).toISOString());
            const teacher = s.lesson.instructor?.name ?? "Istruttore";
            return (
              <div key={s.id} {...hoverProps(s.id)}>
                <DataRow
                  testId="road-live-row"
                  face={<RoadCarThumb color={s.lesson.carColor} stale={Boolean(lost)} />}
                  title={roadSessionName(s.lesson)}
                  sub={
                    lost ? (
                      <span className="text-ink" data-testid="road-live-signal">
                        {lost}
                      </span>
                    ) : (
                      <span data-testid="road-live-who">
                        {[s.lesson.group ? firstName(teacher) : teacher, s.lesson.group ? groupLine(s.lesson.group) : s.last?.street].filter(Boolean).join(" · ")}
                      </span>
                    )
                  }
                  value={`${minutesBetween(s.startedAt, now)} min`}
                  onHover={() => warmSession(s.id)}
                  onClick={() => open(s.id)}
                />
              </div>
            );
          })}
        </RoadGroup>
      ) : null}

      {today && !today.length && !sessions.length ? (
        <EmptyState
          data-testid="road-today-empty"
          image="/images/nav/road-3d.png"
          title="Oggi non ci sono guide"
          action={
            <Link href={`/${locale}/user/autoscuole?tab=agenda&date=${romeYmd(new Date())}`} className={LINK_SECONDARY}>
              Apri l&apos;agenda di oggi
            </Link>
          }
        />
      ) : null}

      {later.length ? (
        <RoadGroup title={sessions.length ? "Più tardi" : "Prossime guide"}>
          {later.map((i) => (
            <LessonItem
              key={i.appointmentId}
              testId="road-today-row"
              at={i.startsAt}
              tile={<LessonTimeTile>{hhmm(i.startsAt)}</LessonTimeTile>}
              title={roadSessionName(i)}
              sub={<LessonWho i={i} />}
              state={new Date(i.startsAt).getTime() < now ? "Da iniziare" : null}
            />
          ))}
        </RoadGroup>
      ) : null}

      {done.length ? (
        <RoadGroup title="Finite">
          {done.map((i) => {
            const id = i.road?.id;
            return (
              <div key={i.appointmentId} {...(id ? hoverProps(id) : {})}>
                <LessonItem
                  testId="road-today-row"
                  at={i.startsAt}
                  route={i.road?.thumb ? { thumb: i.road.thumb } : null}
                  tile={i.road ? <RoadCarThumb color={i.carColor} /> : <LessonTimeTile>{hhmm(i.startsAt)}</LessonTimeTile>}
                  title={roadSessionName(i)}
                  sub={<LessonWho i={i} times />}
                  state={
                    !i.road
                      ? "Non registrata"
                      : i.road.status === "abandoned"
                        ? "Chiusa in automatico"
                        : i.road.surface === "yard" || i.road.distanceMeters < 50
                          ? "Completata"
                          : `${km(i.road.distanceMeters)} km`
                  }
                  onHover={() => warmSession(id)}
                  onClick={id ? () => open(id) : undefined}
                />
              </div>
            );
          })}
        </RoadGroup>
      ) : null}

      {live?.atBase.length ? (
        <RoadGroup title="In sede" testId="road-at-base">
          {live.atBase.map((v) => (
            <DataRow
              key={v.id}
              face={<RoadCarThumb color={v.carColor} />}
              title={v.name}
              sub={v.plate ? formatPlate(v.plate) : null}
              // in sede = libera: si scrive solo se dopo ha una guida
              value={v.freeUntil ? `Libera fino alle ${hhmm(v.freeUntil)}` : undefined}
            />
          ))}
        </RoadGroup>
      ) : null}
    </div>
  );
}

function LessonWho({ i, times }: { i: RoadTodayItem; times?: boolean }) {
  return (
    <>
      {times ? `${hhmm(i.startsAt)}–${hhmm(i.endsAt)} · ` : null}
      {i.instructor?.name ?? "Istruttore"}
      {i.group ? <span data-testid="road-today-group"> · {groupLine(i.group)}</span> : !times && i.vehicle ? ` · ${i.vehicle.name}` : null}
    </>
  );
}
