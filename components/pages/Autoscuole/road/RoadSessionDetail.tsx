"use client";

import * as React from "react";
import Link from "next/link";
import { useAtomValue } from "jotai";
import { Star } from "lucide-react";

import { companyAtom } from "@/atoms/company.store";
import { Btn, IcoChev, IcoDots, IconBtn, Menu, MenuItem, MenuSep } from "@/components/agenda-v3/kit";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { NameAvatar } from "@/components/ui/name-avatar";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { DataRow } from "@/components/ui/v2/data";
import { LessonTimeTile } from "@/components/ui/v2/lesson-item";
import { parseRoadCustomMarkers } from "@/lib/autoscuole/road/catalog";
import { roadApi, type RoadDetail, type RoadHotspot, type RoadLive, type RoadMarker, type RoadParticipant, type RoadTurn } from "@/lib/autoscuole/road/client";
import { nearestIndex } from "@/lib/autoscuole/road/exam-route-editor";
import { pathLengthMeters, type LatLng } from "@/lib/autoscuole/road/exam-routes";
import { ANCHOR_MAX_M, passageNear } from "@/lib/autoscuole/road/marker-extent";
import { streetFromMarkers } from "@/lib/autoscuole/road/marker-street";
import { studentShare, type TrackPoint } from "@/lib/autoscuole/road/road-group";
import { ROAD_IMAGES, roadCarImages, roadMarkerSymbol } from "@/lib/autoscuole/road/symbols";
import { getServiceLimits } from "@/lib/services";
import { cn } from "@/lib/utils";
import { RoadAddButton, RoadAddKindPanel, RoadAddWhere, RoadMarkerAddStyles, type RoadAddPoint } from "./RoadMarkerAdd";
import { RoadMarkerEditor } from "./RoadMarkerEditor";
import { returnInfo } from "./RoadLiveReturn";
import { LIVE_KEY, loadLive, loadSession, peek, remember, serverNow, sessionKey, warmSession } from "./road-cache";
import { RoadColleagueCancelled, useRoadColleagueConfirm } from "./road-colleague";
import { RoadChildSkeleton, RoadGroup, RoadLink, RoadNums, RoadOverlay, RoadPanel, useRoad, useRoadReady, type RoadNum } from "./road-frame";
import { useCompanyHotspots } from "./road-hotspot-match";
import { htmlElement, toLngLat } from "./road-map";
import {
  hotspotHref,
  readList,
  rememberPrev,
  ROAD_VIEW_LABEL,
  roadViewHref,
  routeEditorHref,
  safeBack,
  sessionHref,
  studentHref,
  type RoadFrom,
} from "./road-nav";
import { RoadBackLink } from "./road-nav-ui";
import { markerHtml, routeEnds, useRoadLines, useRoadLook, useRoadMarkers, type LngLat, type RoadLook, type RoadMarkerItem } from "./road-stage";
import {
  allieviLabel,
  durationMin,
  firstName,
  formatPlate,
  hhmm,
  km,
  LiveDot,
  longDay,
  minutesBetween,
  roadSessionName,
  romeYmd,
  signalLostLabel,
  SymbolTile,
} from "./road-ui";
import { FADE, LINK_SECONDARY, ROAD_FLOAT, RoadEmpty } from "./road-v2";

const POLL_MS = 5000;
const EASE = "cubic-bezier(0.2, 0, 0, 1)";
/** Il pannello laterale (440 px) copre la destra della mappa: ciò che si guarda sta alla sua sinistra. */
const PANEL_PAD = 440;
/** Tratto scelto per «Usa come percorso d'esame»: indici nel tracciato. */
type Trim = { a: number; b: number };

const linkClass = "underline decoration-transparent underline-offset-[3px] transition-colors duration-200 hover:decoration-current";

/**
 * Dettaglio di una guida registrata con Road (W2), nella colonna della cornice:
 * i numeri, le segnalazioni in ordine di tempo, il pagellino. Sulla mappa il
 * percorso; un clic su una segnalazione la apre e ci porta la mappa. Se la
 * guida è ancora in corso si aggiorna da sola ogni 5 s (a scheda visibile).
 */
export function RoadSessionDetail({
  sessionId,
  from,
  back: backParam,
  initialWho,
  active: on,
}: {
  sessionId: string;
  from: RoadFrom;
  back: string | null;
  initialWho: string | null;
  /** In scena; `false` mentre sfuma via. */
  active: boolean;
}) {
  const { locale, go, stage } = useRoad();
  const company = useAtomValue(companyAtom);
  const isOwner = company?.role === "admin";
  const [trim, setTrim] = React.useState<Trim | null>(null);
  const [detail, setDetailState] = React.useState<RoadDetail | null>(() => peek<RoadDetail>(sessionKey(sessionId)) ?? null);
  const [error, setError] = React.useState<string | null>(null);
  const back = safeBack(backParam);
  const hotspots = useCompanyHotspots(isOwner);

  // Su/giù tra le guide della lista da cui si è aperto il dettaglio (REG-719).
  const [list] = React.useState<string[]>(() => readList());
  const pos = list.indexOf(sessionId);
  const prevId = pos > 0 ? list[pos - 1] : undefined;
  const nextId = pos >= 0 && pos < list.length - 1 ? list[pos + 1] : undefined;
  const goTo = React.useCallback(
    (id: string | undefined) => {
      if (id) go(sessionHref(locale, id, from, back), { replace: true });
    },
    [go, locale, from, back],
  );
  React.useEffect(() => {
    if (!on) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.metaKey || e.ctrlKey || e.altKey || (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) || t?.isContentEditable) return;
      if (e.key === "k") goTo(prevId);
      if (e.key === "j") goTo(nextId);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [on, goTo, prevId, nextId]);
  // le vicine arrivano prima del clic
  const loaded = detail !== null;
  React.useEffect(() => {
    if (!on || !loaded) return;
    warmSession(nextId);
    warmSession(prevId);
  }, [on, loaded, nextId, prevId]);

  // Road novembre R3: segnalazione in modifica e «Sposta sulla mappa» (un clic sulla mappa).
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [moving, setMoving] = React.useState(false);
  const [hover, setHover] = React.useState<string | null>(null);
  const feedback = useFeedbackToast();
  const customMarkers = React.useMemo(
    () => parseRoadCustomMarkers((getServiceLimits(company?.services ?? null, "AUTOSCUOLE") as Record<string, unknown>).roadCustomMarkers),
    [company?.services],
  );
  const reloadDetail = React.useCallback(async () => {
    // dopo una scrittura si chiede di nuovo: una richiesta già in volo potrebbe essere di prima
    setDetailState(remember(sessionKey(sessionId), await roadApi.session(sessionId)));
  }, [sessionId]);
  const editing = detail?.markers.find((m) => m.id === editingId) ?? null;

  // REG-834: «Aggiungi segnalazione» a guida finita. `where` = mirino sulla
  // mappa, `kind` = punto scelto, si sceglie il tipo nel pannello.
  const [adding, setAdding] = React.useState<null | { step: "where" } | { step: "kind"; point: RoadAddPoint }>(null);
  const [aim, setAim] = React.useState<{ lat: number; lng: number; atMs: number | null; street: string | null } | null>(null);
  const colleague = useRoadColleagueConfirm({
    sessionId,
    other: detail?.edit?.otherInstructor === true,
    instructorName: detail?.lesson.instructor?.name,
  });
  const writeMarker = colleague.write;

  // ── REG-801: guida di gruppo. Selettore «Tutti · Luca · Marta»: con un allievo
  // scelto si vedono solo i suoi tratti (pieni sopra l'uscita in chiaro), le sue
  // segnalazioni, i suoi numeri e il suo pagellino. Tutto dal dettaglio già caricato.
  const [who, setWho] = React.useState<string | null>(initialWho);
  const isGroup = detail?.mode === "group";
  const yard = detail?.surface === "yard";
  const people = React.useMemo(() => (detail?.participants ?? []).filter((p) => p.attendance !== "absent"), [detail?.participants]);
  const absent = React.useMemo(() => (detail?.participants ?? []).filter((p) => p.attendance === "absent"), [detail?.participants]);
  const sel = isGroup ? people.find((p) => p.studentId === who) ?? null : null;
  const share = React.useMemo(() => {
    if (!detail || !sel || !sel.joinedAt) return null;
    return studentShare({
      surface: detail.surface === "yard" ? "yard" : "road",
      track: detail.track as TrackPoint[],
      turns: (detail.turns ?? []).map((t) => ({
        studentId: t.studentId,
        startedAt: new Date(t.startedAt),
        endedAt: t.endedAt ? new Date(t.endedAt) : null,
      })),
      studentId: sel.studentId,
      joinedAt: new Date(sel.joinedAt),
      leftAt: sel.leftAt ? new Date(sel.leftAt) : null,
      sessionEnd: detail.endedAt ? new Date(detail.endedAt) : new Date(),
    });
  }, [detail, sel]);
  const shown = React.useMemo(
    () => (detail ? (sel ? detail.markers.filter((m) => m.studentId === sel.studentId) : detail.markers) : []),
    [detail, sel],
  );
  const nameOf = React.useCallback(
    (studentId: string | null | undefined) => (studentId ? (detail?.participants ?? []).find((p) => p.studentId === studentId)?.name ?? null : null),
    [detail?.participants],
  );

  const running = detail?.status === "active";
  React.useEffect(() => {
    if (!on) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      try {
        const d = await loadSession(sessionId);
        if (!alive) return;
        setDetailState(d);
        setError(null);
        if (d.status === "active") {
          timer = setTimeout(() => {
            if (document.visibilityState === "visible") void load();
            else document.addEventListener("visibilitychange", resume, { once: true });
          }, POLL_MS);
        }
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : "Guida non trovata.");
      }
    };
    const resume = () => void load();
    void load();
    return () => {
      alive = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [sessionId, on]);
  useRoadReady("child", loaded || error !== null);

  /* ── mappa ── */
  const whereStep = adding?.step === "where";
  const addPoint = adding?.step === "kind" ? adding.point : null;
  const trimming = trim != null;
  const coords = React.useMemo<LngLat[]>(() => (detail?.track ?? []).map((p) => toLngLat([p[0], p[1]])), [detail]);
  // REG-801: con un allievo scelto l'uscita resta in chiaro e i suoi tratti sono pieni.
  const segs = React.useMemo(() => share?.segments.map((g) => g.map((p) => toLngLat([p[0], p[1]]))) ?? null, [share]);
  const lines = React.useMemo(() => {
    if (trim) return { soft: [coords], ink: [coords.slice(trim.a, trim.b + 1)] };
    return {
      soft: segs ? [coords] : [],
      ink: segs ?? [coords],
      // R7: i tratti delle segnalazioni «zona» sopra la linea
      extent: shown.flatMap((m) => (m.extent && m.extent.length >= 2 ? [m.extent.map((p) => toLngLat(p))] : [])),
    };
  }, [coords, segs, shown, trim]);
  useRoadLines(stage, on && loaded, `session:${sessionId}`, lines);

  const openMarker = React.useCallback(
    (id: string) =>
      // REG-834: la guida di un collega chiede conferma prima di aprire la modifica
      colleague.guard(() => {
        setMoving(false);
        setAdding(null);
        setEditingId((cur) => (cur === id ? null : id));
      }),
    [colleague],
  );
  const openRef = React.useRef(openMarker);
  openRef.current = openMarker;

  // in piazzale (o senza GPS) non c'è un percorso: la mappa mostra la sede
  const noTrack = loaded && coords.length === 0;
  const [base, setBase] = React.useState<RoadLive["base"]>(() => peek<RoadLive>(LIVE_KEY)?.base ?? null);
  React.useEffect(() => {
    if (!noTrack || base) return;
    let alive = true;
    loadLive()
      .then((l) => alive && setBase(l.base))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [noTrack, base]);

  const markers = React.useMemo<RoadMarkerItem[] | null>(() => {
    if (!on || !detail) return null;
    if (trimming) return [];
    const last = coords[coords.length - 1];
    const out = running ? routeEnds("s", coords).slice(0, 1) : routeEnds("s", coords);
    if (noTrack && base) out.push({ key: "base", at: toLngLat(base), html: markerHtml.sede(ROAD_IMAGES.base), anchor: "bottom", z: 1 });
    // REG-665: soste di almeno 5 minuti (la traccia pulita le accorpa in un punto)
    (detail.stops ?? []).forEach((st, i) => out.push({ key: `stop:${i}`, at: toLngLat([st.lat, st.lng]), html: markerHtml.stop(st.minutes), z: 2 }));
    for (const m of shown)
      out.push({
        key: m.id,
        at: toLngLat(m),
        html: markerHtml.sign(roadMarkerSymbol(m.kind), m.sentiment, m.label),
        cls: { sel: m.id === editingId, hov: m.id === hover },
        z: m.id === editingId ? 9 : m.id === hover ? 8 : 5,
        // mentre si sceglie un punto il clic è della mappa
        onClick: moving || whereStep ? undefined : () => openRef.current(m.id),
      });
    if (addPoint) out.push({ key: "add", at: toLngLat(addPoint), html: `<div class="road-add-pin"></div>`, z: 9 });
    if (running && last) {
      const before = coords[Math.max(0, coords.length - 4)];
      out.push({
        key: "car",
        at: last,
        heading: detail.last?.heading ?? (Math.atan2(last[0] - before[0], last[1] - before[1]) * 180) / Math.PI,
        html: markerHtml.car(roadCarImages(detail.lesson.carColor).top, null),
        cls: { stale: signalLostLabel(detail, new Date(serverNow()).toISOString()) != null },
        z: 7,
      });
    }
    return out;
  }, [on, detail, noTrack, base, trimming, coords, running, shown, editingId, hover, moving, whereStep, addPoint]);
  useRoadMarkers(stage, markers);

  const look = React.useMemo<RoadLook | null>(() => {
    if (!detail || whereStep || moving) return null;
    if (addPoint) return { scene: `add:${addPoint.lat},${addPoint.lng}`, points: [toLngLat(addPoint)], zoom: 16, pitch: 52, pad: { right: PANEL_PAD } };
    if (editing) return { scene: `marker:${editing.id}`, rev: `${editing.lat},${editing.lng}`, points: [toLngLat(editing)], zoom: 15.8, pitch: 52, pad: { right: PANEL_PAD } };
    // sopra la card del tratto
    if (trimming) return { scene: `trim:${sessionId}`, points: coords, pad: { bottom: 250 } };
    const points = segs?.flat().length ? segs.flat() : [...coords, ...detail.markers.map((m) => toLngLat(m))];
    if (points.length) return { scene: `session:${sessionId}:${sel?.studentId ?? ""}`, points };
    return base ? { scene: `session:${sessionId}:base`, points: [toLngLat(base)], zoom: 14.8 } : null;
  }, [detail, base, whereStep, moving, addPoint, editing, trimming, sessionId, coords, segs, sel?.studentId]);
  useRoadLook(stage, on, look);
  React.useEffect(() => {
    if (stage && on && running && coords.length) stage.camera.follow(`session:${sessionId}:`, coords[coords.length - 1]);
  }, [stage, on, running, coords, sessionId]);

  React.useEffect(() => {
    if (!stage || !on || !moving || !editing) return;
    const { map } = stage;
    const canvas = map.getCanvas();
    canvas.style.cursor = "crosshair";
    const onClick = async (e: { lngLat: { lat: number; lng: number } }) => {
      setMoving(false);
      try {
        await writeMarker((confirm) =>
          roadApi.updateMarker(sessionId, editing.id, {
            lat: e.lngLat.lat,
            lng: e.lngLat.lng,
            ...(confirm ? { confirmOtherInstructor: true } : {}),
          }),
        );
        await reloadDetail();
      } catch (err) {
        if (err instanceof RoadColleagueCancelled) return;
        feedback.error({ description: err instanceof Error ? err.message : "Segnalazione non spostata." });
      }
    };
    map.once("click", onClick);
    const onKey = (ev: KeyboardEvent) => ev.key === "Escape" && setMoving(false);
    window.addEventListener("keydown", onKey);
    return () => {
      map.off("click", onClick);
      canvas.style.cursor = "";
      window.removeEventListener("keydown", onKey);
    };
  }, [stage, on, moving, editing, sessionId, reloadDetail, feedback, writeMarker]);

  // ── REG-834: il mirino. Si muove la mappa: al centro l'ora del passaggio più
  // vicino sul percorso (la stessa che userà il server) e la via.
  React.useEffect(() => {
    if (!stage || !on || !detail || !whereStep) return;
    const { map } = stage;
    // da qui la mappa la muove chi cerca il punto
    stage.camera.release();
    const track = detail.track;
    // Le vie che la guida ha già (quelle delle righe): bastano quasi sempre.
    const known = detail.markers.map((m) => ({ lat: m.lat, lng: m.lng, street: m.street, recordedAtMs: Date.parse(m.recordedAt) }));
    let seq = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let abort: AbortController | null = null;
    const read = () => {
      const c = map.getCenter();
      const near = passageNear(track, c.lat, c.lng);
      const on = near != null && near.off <= ANCHOR_MAX_M;
      const mine = ++seq;
      const local = on ? streetFromMarkers(known, { lat: c.lat, lng: c.lng, atMs: near!.ms }) : null;
      setAim((prev) => ({ lat: c.lat, lng: c.lng, atMs: on ? near!.ms : null, street: on ? local ?? prev?.street ?? null : null }));
      clearTimeout(timer);
      abort?.abort();
      if (!on || local) return;
      timer = setTimeout(() => {
        abort = new AbortController();
        roadApi
          .streetAt(c.lat, c.lng, abort.signal)
          .then((r) => mine === seq && setAim((prev) => (prev ? { ...prev, street: r.street } : prev)))
          .catch(() => undefined);
      }, 250);
    };
    // Si parte dal punto del percorso più vicino a quello che si sta guardando.
    const c = map.getCenter();
    let best = track[Math.floor(track.length / 2)];
    let bestD = Infinity;
    for (const p of track) {
      const d = (p[0] - c.lat) ** 2 + (p[1] - c.lng) ** 2;
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    if (best) {
      map.easeTo({ center: [best[1], best[0]], zoom: Math.max(map.getZoom(), 16), duration: 260, essential: true });
    }
    read();
    map.on("moveend", read);
    const onKey = (ev: KeyboardEvent) => ev.key === "Escape" && setAdding(null);
    window.addEventListener("keydown", onKey);
    return () => {
      map.off("moveend", read);
      window.removeEventListener("keydown", onKey);
      clearTimeout(timer);
      abort?.abort();
      setAim(null);
    };
    // Il mirino parte una volta per aggiunta: un nuovo `detail` non lo sposta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, on, whereStep]);

  const startAdd = () =>
    colleague.guard(() => {
      setMoving(false);
      setEditingId(null);
      setAdding({ step: "where" });
    });
  const placeHere = () => {
    if (!aim || aim.atMs == null) return;
    setAdding({ step: "kind", point: { lat: aim.lat, lng: aim.lng, street: aim.street, atMs: aim.atMs } });
  };

  // ── «Usa come percorso d'esame» (REG-645): due maniglie scorrono sul tracciato ──
  const trimRef = React.useRef<Trim | null>(null);
  trimRef.current = trim;
  React.useEffect(() => {
    if (!stage || !on || !detail || !trimming) return;
    const track: LatLng[] = detail.track.map((p) => [p[0], p[1]]);
    const line = track.map(toLngLat);
    const handles = (["a", "b"] as const).map((side) => {
      const el = htmlElement(
        `<div class="road-trim-h${side === "b" ? " fine" : ""}"><b data-testid="road-trim-${side === "a" ? "start" : "end"}"></b><span>${side === "a" ? "Inizio" : "Fine"}</span></div>`,
      );
      const marker = new stage.lib.Marker({ element: el, draggable: true, anchor: "center" }).setLngLat(line[trimRef.current![side]]).addTo(stage.map);
      el.style.zIndex = "10";
      marker.on("dragstart", () => el.classList.add("drag"));
      marker.on("drag", () => {
        const ll = marker.getLngLat();
        const t = trimRef.current!;
        const { index } = nearestIndex(track, [ll.lat, ll.lng]);
        const next = side === "a" ? { a: Math.min(index, t.b - 1), b: t.b } : { a: t.a, b: Math.max(index, t.a + 1) };
        trimRef.current = next;
        setTrim(next);
      });
      marker.on("dragend", () => {
        el.classList.remove("drag");
        marker.setLngLat(line[trimRef.current![side]]);
      });
      return marker;
    });
    return () => handles.forEach((m) => m.remove());
  }, [stage, on, detail, trimming]);

  const trimInfo = React.useMemo(() => {
    if (!trim || !detail) return null;
    const part: LatLng[] = detail.track.slice(trim.a, trim.b + 1).map((p) => [p[0], p[1]]);
    return { meters: pathLengthMeters(part), from: new Date(detail.track[trim.a][2]), to: new Date(detail.track[trim.b][2]) };
  }, [trim, detail]);

  const continueTrim = () => {
    if (!trim || !detail) return;
    const q = new URLSearchParams({
      session: detail.id,
      fromMs: String(detail.track[trim.a][2]),
      toMs: String(detail.track[trim.b][2]),
    });
    rememberPrev();
    go(`${routeEditorHref(locale, "nuovo")}?${q}`);
  };

  const studentId = detail?.lesson.student?.id ?? sel?.studentId ?? null;
  const backLabel = from === "student" ? detail?.lesson.student?.name ?? "Allievo" : ROAD_VIEW_LABEL[from];
  const backHref =
    back ?? (from === "student" && studentId ? studentHref(locale, studentId) : roadViewHref(locale, from === "student" ? "history" : from));

  if (!detail && !error) return <RoadChildSkeleton />;
  if (!detail)
    return (
      <RoadEmpty
        title="Guida non disponibile"
        action={
          <RoadLink href={backHref} className={LINK_SECONDARY}>
            Torna indietro
          </RoadLink>
        }
      >
        {error}
      </RoadEmpty>
    );

  const lesson = detail.lesson;
  // Nei gruppi «l'allievo» dei link (scheda, tutte le sue guide) è quello scelto.
  const sessionName = roadSessionName(lesson);
  const student = sel?.name ?? sessionName;
  const now = serverNow();
  const minutes = share ? durationMin(share.durationSec) : running ? minutesBetween(detail.startedAt, now) : durationMin(detail.durationSec);
  const meters = share ? share.distanceMeters : detail.distanceMeters;
  const evaluation = isGroup ? sel?.evaluation ?? null : detail.evaluation ?? null;
  // Gruppo moto: ogni allievo ha la sua moto, niente veicolo in testata (c'è l'auto al seguito, se prenotata).
  const headVehicle = lesson.group?.kind === "moto" ? lesson.followVehicle ?? null : lesson.vehicle ?? null;
  const vehicle = headVehicle ? [headVehicle.name, formatPlate(headVehicle.plate)].filter(Boolean).join(" ") : null;
  const lost = running ? signalLostLabel(detail, new Date(now).toISOString()) : null;
  const back2base = running ? returnInfo(detail, now) : null;
  const phone = running ? lesson.instructor?.phone : null;
  const good = shown.filter((m) => m.sentiment === "good").length;
  const bad = shown.filter((m) => m.sentiment === "bad").length;
  const nums: RoadNum[] = [
    ...(yard ? [] : [{ value: km(meters), label: "km" }]),
    { value: minutes, label: yard ? "minuti in piazzale" : "minuti" },
    // senza segnale la velocità è vecchia: non la si mostra
    ...(running && !yard && !lost && detail.last?.speed != null
      ? [{ value: Math.round(detail.last.speed * 3.6), label: "km/h adesso" }]
      : [{ value: shown.length, label: shown.length === 1 ? "segnalazione" : "segnalazioni" }]),
  ];
  const agendaHref = `/${locale}/user/autoscuole?tab=agenda&date=${romeYmd(lesson.startsAt)}`;

  return (
    <div data-testid="road-detail" className={FADE}>
      <RoadMarkerAddStyles />
      {colleague.dialog}
      <style>{`
.road-trim-h{width:0;height:0;cursor:grab}
.road-trim-h b{position:absolute;left:-12px;top:-12px;width:24px;height:24px;border-radius:50%;background:#fff;border:5px solid #5b5a57;box-shadow:0 0 0 2px #fff,0 2px 8px 2px rgba(60,44,12,.3);transition:transform 200ms ${EASE}}
/* le etichette stanno ai due lati: in un giro chiuso le maniglie nascono una sull'altra */
.road-trim-h span{position:absolute;right:2px;top:-44px;height:28px;padding:0 10px;border-radius:9px;background:#fff;color:#222;font-size:13px;font-weight:600;display:grid;place-items:center;white-space:nowrap;font-family:inherit;pointer-events:none;box-shadow:0 1px 6px rgba(60,44,12,.3)}
.road-trim-h.fine span{right:auto;left:2px}
.road-trim-h.drag{cursor:grabbing}
.road-trim-h.drag b{transform:scale(1.2)}
.road-trim-card{animation:road-trim-in 240ms ${EASE} backwards}
@keyframes road-trim-in{from{opacity:0}to{opacity:1}}
`}</style>

      {/* REG-716: niente breadcrumb. Un solo ritorno e, se si arriva da una lista, su/giù. */}
      <div className="flex h-11 items-center gap-1">
        <RoadBackLink href={backHref} label={backLabel} className="mr-auto" />
        {pos >= 0 && list.length > 1 ? (
          <div className="flex items-center" data-testid="road-detail-stepper">
            <span className="mr-1 whitespace-nowrap text-[14px] tabular-nums text-ink-2">
              {pos + 1} di {list.length}
            </span>
            <StepButton label="Guida prima nella lista (K)" disabled={!prevId} onClick={() => goTo(prevId)}>
              <IcoChev size={18} className="-rotate-90 !text-current" />
            </StepButton>
            <StepButton label="Guida dopo nella lista (J)" disabled={!nextId} onClick={() => goTo(nextId)}>
              <IcoChev size={18} className="rotate-90 !text-current" />
            </StepButton>
          </div>
        ) : null}
        <DetailMenu
          canUseAsExam={isOwner && !running && detail.track.length >= 2 && !trimming}
          onUseAsExam={() => {
            setEditingId(null);
            setAdding(null);
            setTrim({ a: 0, b: detail.track.length - 1 });
          }}
          studentName={studentId ? firstName(student) : null}
          onAgenda={() => {
            rememberPrev();
            go(agendaHref);
          }}
          onAllGuides={() => {
            if (!studentId) return;
            rememberPrev();
            go(roadViewHref(locale, "history", { student: studentId, days: "all" }));
          }}
          onStudent={() => {
            if (!studentId) return;
            rememberPrev();
            go(studentHref(locale, studentId));
          }}
        />
      </div>

      <h2 className="mt-1 text-[26px] font-semibold leading-8 tracking-[-0.5px] text-ink">
        {studentId && !isGroup ? (
          <Link href={studentHref(locale, studentId)} onClick={rememberPrev} data-testid="road-detail-student" className={linkClass}>
            {student}
          </Link>
        ) : (
          sessionName
        )}
      </h2>
      <p className="mt-1 text-[16px] leading-5 tabular-nums text-ink-2">
        {longDay(detail.startedAt)}, {hhmm(detail.startedAt)}
        {detail.endedAt ? `–${hhmm(detail.endedAt)}` : null}
        {/* finita è la regola: si scrive solo se si è chiusa da sola */}
        {detail.status === "abandoned" ? " · chiusa in automatico" : null}
      </p>
      <p className="mt-0.5 text-[16px] leading-5 text-ink-2">
        {lesson.instructor ? (
          <RoadLink href={roadViewHref(locale, "history", { instructor: lesson.instructor.id })} onClick={rememberPrev} className={linkClass}>
            {lesson.instructor.name}
          </RoadLink>
        ) : (
          "Istruttore"
        )}
        {[vehicle, isGroup ? allieviLabel(people.length) : null, yard ? "in piazzale" : null]
          .filter(Boolean)
          .map((x) => ` · ${x}`)
          .join("")}
      </p>
      {running ? (
        <p className="mt-2 flex items-center gap-2 text-[16px] leading-5 text-ink" data-testid="road-detail-live">
          {lost ? null : <LiveDot />}
          <span data-testid={lost ? "road-detail-signal" : undefined}>{lost ?? "In corso"}</span>
          {back2base ? <span className={back2base.late ? "text-ink" : "text-ink-2"}>· {back2base.text}</span> : null}
        </p>
      ) : null}

      {isGroup && people.length ? (
        <div data-testid="road-detail-who" className="-mx-4 mt-3.5 overflow-x-auto px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <SegmentedControl
            className="min-w-max"
            value={sel?.studentId ?? ALL_WHO}
            onChange={(v) => setWho(v === ALL_WHO ? null : v)}
            options={[{ value: ALL_WHO, label: "Tutti" }, ...people.map((p) => ({ value: p.studentId, label: firstName(p.name) }))]}
          />
        </div>
      ) : null}

      <RoadNums className="mt-3.5" items={nums} />
      {phone ? (
        <a href={`tel:${phone.replace(/\s+/g, "")}`} className={cn(LINK_SECONDARY, "mt-3 w-full")}>
          Chiama {firstName(lesson.instructor?.name)}
        </a>
      ) : null}

      {isGroup ? (
        <GroupPeopleBlock
          people={people}
          absent={absent}
          turns={detail.turns ?? []}
          markers={detail.markers}
          sel={sel?.studentId ?? null}
          endedAt={detail.endedAt}
          onPick={setWho}
        />
      ) : null}

      {detail.plan?.stops.length ? (
        <RoadPlanBlock
          plan={detail.plan}
          reached={detail.planReached ?? null}
          hotspotFor={(stop) => (stop.source === "exam" ? null : hotspots.find(stop))}
          locale={locale}
        />
      ) : null}

      <RoadGroup testId="road-detail-markers" title="Segnalazioni" note={sentimentNote(good, bad)}>
        {shown.length === 0 ? (
          <p className="py-3 text-[16px] leading-5 text-ink-2">
            {sel ? `Nessuna segnalazione per ${firstName(sel.name)}` : "Nessuna segnalazione"}
          </p>
        ) : null}
        {shown.map((m) => (
          <div key={m.id} onPointerEnter={() => setHover(m.id)} onPointerLeave={() => setHover((h) => (h === m.id ? null : h))}>
            <DataRow
              testId="road-marker-edit"
              face={<SymbolTile kind={m.kind} size={48} />}
              title={m.label}
              sub={
                <MarkerSub
                  m={m}
                  // nei gruppi, con «Tutti», di chi è la segnalazione
                  who={isGroup && !sel ? firstName(nameOf(m.studentId)) || null : null}
                  street={yard ? null : m.street}
                  hotspot={m.sentiment === "good" ? null : hotspots.find(m)}
                  locale={locale}
                />
              }
              wrap
              value={<span className="text-[14px]">{hhmm(m.recordedAt)}</span>}
              on={editingId === m.id}
              onClick={() => openMarker(m.id)}
            />
          </div>
        ))}
        {detail.edit?.allowed && !yard ? <RoadAddButton disabled={adding != null || trimming} onClick={startAdd} /> : null}
      </RoadGroup>

      {detail.hotspotChecks?.length ? <RoadHotspotChecksBlock checks={detail.hotspotChecks} /> : null}

      {isGroup && !sel ? null : (
        <RoadGroup
          title={sel ? `Pagellino di ${firstName(sel.name)}` : "Pagellino"}
          note={evaluation ? `${firstName(lesson.instructor?.name) || "Istruttore"}, ${hhmm(evaluation.updatedAt)}` : null}
        >
          {evaluation ? (
            evaluation.items.map((it) => (
              <div key={it.label} className="flex items-center justify-between gap-3 py-[7px] text-[16px] leading-5 text-ink">
                <span className="min-w-0 truncate">{it.label}</span>
                {it.notApplicable || it.score == null ? (
                  <span className="shrink-0 text-[14px] text-ink-2">Non valutata</span>
                ) : (
                  <span className="flex shrink-0 gap-0.5" role="img" aria-label={`${it.score} su ${it.scaleMax}`}>
                    {Array.from({ length: it.scaleMax }, (_, i) => (
                      <Star key={i} width={15} height={15} strokeWidth={0} className={i < (it.score ?? 0) ? "fill-[#222222]" : "fill-[#dddddd]"} />
                    ))}
                  </span>
                )}
              </div>
            ))
          ) : (
            <p className="py-1.5 text-[16px] leading-5 text-ink-2">Non compilato</p>
          )}
        </RoadGroup>
      )}

      {on ? (
        <RoadOverlay>
          {moving && editing ? (
            <div
              data-testid="road-move-banner"
              className={cn(
                ROAD_FLOAT,
                "road-trim-card pointer-events-auto absolute left-3 right-3 top-3 flex items-center justify-between gap-3 py-2 pl-5 pr-2 text-[16px] leading-5 text-ink sm:left-1/2 sm:right-auto sm:-translate-x-1/2 sm:whitespace-nowrap",
              )}
            >
              <span className="min-w-0">Clicca sulla mappa dove va «{editing.label}»</span>
              <Btn variant="secondary" onClick={() => setMoving(false)}>
                Annulla
              </Btn>
            </div>
          ) : null}
          {whereStep && stage ? <RoadAddWhere street={aim?.street ?? null} atMs={aim?.atMs ?? null} onCancel={() => setAdding(null)} onPlace={placeHere} /> : null}
          {trimInfo ? (
            <div
              role="dialog"
              aria-label="Scegli il tratto dell'esame"
              data-testid="road-trim-card"
              className={cn(ROAD_FLOAT, "road-trim-card pointer-events-auto absolute bottom-3 left-3 right-3 p-5 sm:bottom-4 sm:left-4 sm:right-auto sm:w-[380px]")}
            >
              <div className="flex items-baseline justify-between gap-3">
                <b className="text-[18px] font-semibold leading-6 text-ink">Scegli il tratto dell&apos;esame</b>
                <span className="shrink-0 text-[16px] tabular-nums text-ink">{km(trimInfo.meters)} km</span>
              </div>
              <p className="mt-1 text-[14px] leading-[18px] text-ink-2">Trascina Inizio e Fine lungo il percorso.</p>
              <div className="mt-4 grid grid-cols-2 gap-2">
                <Btn variant="secondary" onClick={() => setTrim(null)}>
                  Annulla
                </Btn>
                <Btn variant="primary" data-testid="road-trim-continue" onClick={continueTrim}>
                  Continua
                </Btn>
              </div>
            </div>
          ) : null}
        </RoadOverlay>
      ) : null}

      {/* aggiunta e modifica nel pannello laterale del kit; mentre si sceglie sulla mappa si toglie di mezzo */}
      <RoadPanel
        open={Boolean(on && (addPoint || (editing && !moving)))}
        onClose={() => {
          if (addPoint) setAdding(null);
          setMoving(false);
          setEditingId(null);
        }}
        contentKey={addPoint ? `add:${addPoint.lat},${addPoint.lng}` : `edit:${editing?.id ?? ""}`}
      >
        {addPoint ? (
          <RoadAddKindPanel
            key={`${addPoint.lat},${addPoint.lng}`}
            sessionId={detail.id}
            point={addPoint}
            custom={customMarkers}
            write={colleague.write}
            onClose={() => setAdding(null)}
            onAdded={async (marker) => {
              await reloadDetail();
              setAdding(null);
              // La segnalazione nuova si apre: nota e tratto si mettono da qui.
              setEditingId(marker.id);
            }}
          />
        ) : editing ? (
          <RoadMarkerEditor
            key={editing.id}
            sessionId={detail.id}
            marker={editing}
            custom={customMarkers}
            moving={moving}
            onMove={() => setMoving((v) => !v)}
            onClose={() => {
              setMoving(false);
              setEditingId(null);
            }}
            onChanged={reloadDetail}
            write={colleague.write}
          />
        ) : null}
      </RoadPanel>
    </div>
  );
}

const ALL_WHO = "__all";

const sentimentNote = (good: number, bad: number) =>
  [good ? `${good} ${good === 1 ? "positiva" : "positive"}` : null, bad ? `${bad} da migliorare` : null].filter(Boolean).join(", ") || null;

/** «Luca · via Roma · da migliorare · punto critico · «nota»». */
function MarkerSub({ m, who, street, hotspot, locale }: { m: RoadMarker; who: string | null; street: string | null; hotspot: RoadHotspot | null; locale: string }) {
  const parts: React.ReactNode[] = [
    who,
    street,
    m.extentM ? `tratto di ${m.extentM} m` : null,
    m.sentiment === "bad" ? <span className="text-[#c13515]">da migliorare</span> : null,
    hotspot ? (
      <PlaceLink href={hotspotHref(locale, hotspot.key)} testId="road-marker-hotspot">
        punto critico
      </PlaceLink>
    ) : null,
    ...(hotspot?.examRoutes ?? []).map((r) => (
      <PlaceLink key={r.id} href={routeEditorHref(locale, r.id)}>
        percorso d&apos;esame {r.name}
      </PlaceLink>
    )),
    m.note ? `«${m.note}»` : null,
  ].filter(Boolean);
  return parts.map((p, i) => (
    <React.Fragment key={i}>
      {i ? " · " : null}
      {p}
    </React.Fragment>
  ));
}

/** Un link dentro una riga che si apre: il clic è solo suo. */
function PlaceLink({ href, testId, children }: { href: string; testId?: string; children: React.ReactNode }) {
  return (
    <RoadLink
      href={href}
      data-testid={testId}
      onClick={(e) => {
        e.stopPropagation();
        rememberPrev();
      }}
      onKeyDown={(e) => e.stopPropagation()}
      className="underline decoration-[#b0b0b0] underline-offset-[3px] transition-colors duration-200 hover:text-ink hover:decoration-[#222222]"
    >
      {children}
    </RoadLink>
  );
}

/** «…» della testata: menu del kit ancorato al bottone. */
function DetailMenu({
  canUseAsExam,
  onUseAsExam,
  studentName,
  onAllGuides,
  onStudent,
  onAgenda,
}: {
  canUseAsExam: boolean;
  onUseAsExam: () => void;
  studentName: string | null;
  onAllGuides: () => void;
  onStudent: () => void;
  onAgenda: () => void;
}) {
  const ref = React.useRef<HTMLButtonElement>(null);
  const [open, setOpen] = React.useState(false);
  const run = (fn: () => void) => () => {
    setOpen(false);
    fn();
  };
  return (
    <>
      <IconBtn
        ref={ref}
        label="Altre azioni"
        aria-haspopup="menu"
        aria-expanded={open}
        data-testid="road-detail-more"
        onClick={() => setOpen((v) => !v)}
        className="!size-11 -mr-2.5 shrink-0"
      >
        <IcoDots />
      </IconBtn>
      <Menu open={open} onClose={() => setOpen(false)} anchor={ref}>
        {canUseAsExam ? (
          <MenuItem onClick={run(onUseAsExam)} sub="Scegli il tratto sulla mappa">
            <span data-testid="road-use-as-exam">Usa come percorso d&apos;esame</span>
          </MenuItem>
        ) : null}
        {canUseAsExam ? <MenuSep /> : null}
        <MenuItem onClick={run(onAgenda)}>Apri in agenda</MenuItem>
        {studentName ? <MenuItem onClick={run(onAllGuides)}>Tutte le guide di {studentName}</MenuItem> : null}
        {studentName ? <MenuItem onClick={run(onStudent)}>Scheda di {studentName}</MenuItem> : null}
      </Menu>
    </>
  );
}

/**
 * REG-801 — gli allievi dell'uscita: per ognuno i minuti alla guida (o in
 * piazzale), le sue segnalazioni e il pagellino. Un clic lo sceglie nel
 * selettore. Gli assenti in fondo, in grigio.
 */
function GroupPeopleBlock({
  people,
  absent,
  turns,
  markers,
  sel,
  endedAt,
  onPick,
}: {
  people: RoadParticipant[];
  absent: RoadParticipant[];
  turns: RoadTurn[];
  markers: RoadDetail["markers"];
  sel: string | null;
  endedAt: string | null;
  onPick: (studentId: string | null) => void;
}) {
  const end = endedAt ? new Date(endedAt).getTime() : Date.now();
  const drove = (studentId: string) =>
    Math.round(
      turns
        .filter((t) => t.studentId === studentId)
        .reduce((a, t) => a + Math.max(0, (t.endedAt ? new Date(t.endedAt).getTime() : end) - new Date(t.startedAt).getTime()), 0) / 60000,
    );
  return (
    <RoadGroup testId="road-detail-people" title="Allievi">
      {people.map((p) => {
        const mine = markers.filter((m) => m.studentId === p.studentId);
        const bad = mine.filter((m) => m.sentiment === "bad").length;
        const min = drove(p.studentId);
        const done = p.evaluation ? p.evaluation.items.filter((it) => it.score != null || it.notApplicable).length : 0;
        const line = [
          turns.length ? (min ? `${min} min alla guida` : "non ha guidato") : null,
          mine.length ? (mine.length === 1 ? "1 segnalazione" : `${mine.length} segnalazioni`) : "nessuna segnalazione",
          bad ? `${bad} da migliorare` : null,
          p.evaluation ? (done ? `pagellino ${done} su ${p.evaluation.items.length}` : "pagellino da compilare") : null,
          p.attendance === "left" && p.leftAt && (!endedAt || p.leftAt < endedAt) ? `ha finito alle ${hhmm(p.leftAt)}` : null,
        ]
          .filter(Boolean)
          .join(" · ");
        const on = sel === p.studentId;
        return (
          <DataRow
            key={p.studentId}
            testId="road-detail-person"
            face={<NameAvatar name={p.name} userId={p.studentId} size={48} />}
            title={p.name}
            sub={line}
            wrap
            on={on}
            chevron={false}
            onClick={() => onPick(on ? null : p.studentId)}
          />
        );
      })}
      {absent.map((p) => (
        <DataRow key={p.studentId} dimmed face={<NameAvatar name={p.name} userId={p.studentId} size={48} />} title={p.name} sub="Assente" />
      ))}
    </RoadGroup>
  );
}

function StepButton({ label, disabled, onClick, children }: { label: string; disabled: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="grid h-11 w-9 cursor-pointer place-items-center rounded-[var(--radius)] text-ink transition-[background-color,opacity] duration-200 hover:bg-[#f7f7f7] disabled:cursor-default disabled:opacity-30 disabled:hover:bg-transparent max-lg:w-11"
    >
      {children}
    </button>
  );
}

/**
 * REG-677: i ripassi «Meglio / No» che l'istruttore ha toccato passando sui
 * punti critici dell'allievo, in ordine di tempo.
 */
function RoadHotspotChecksBlock({ checks }: { checks: NonNullable<RoadDetail["hotspotChecks"]> }) {
  return (
    <RoadGroup testId="road-detail-hotspot-checks" title="Ripassi sui punti critici">
      {checks.map((c) => (
        <DataRow
          key={c.id}
          face={<SymbolTile kind={c.kind} size={48} />}
          title={c.label}
          sub={hhmm(c.recordedAt)}
          value={c.outcome === "better" ? "Meglio" : "Ancora no"}
          strong={c.outcome === "better"}
        />
      ))}
    </RoadGroup>
  );
}

/**
 * REG-651: il giro proposto alla partenza, con le tappe raggiunte. L'esito lo
 * calcola il server a «Termina guida» (tracciato entro 40 m, percorso d'esame
 * coperto al 60%): finché la guida è in corso le tappe non hanno ancora esito.
 */
type PlanStopItem = NonNullable<RoadDetail["plan"]>["stops"][number];

function RoadPlanBlock({
  plan,
  reached,
  hotspotFor,
  locale,
}: {
  plan: NonNullable<RoadDetail["plan"]>;
  reached: NonNullable<RoadDetail["planReached"]> | null;
  hotspotFor: (stop: PlanStopItem) => RoadHotspot | null;
  locale: string;
}) {
  const done = reached ? reached.reached.length : null;
  return (
    <RoadGroup
      testId="road-detail-plan"
      title="Giro"
      note={done == null ? `${plan.stops.length} ${plan.stops.length === 1 ? "tappa" : "tappe"}, circa ${plan.minutes} min` : `${done} su ${reached!.total} raggiunte`}
    >
      {plan.stops.map((stop, i) => {
        const ok = reached?.reached.includes(stop.key) ?? null;
        return (
          <DataRow
            key={stop.key}
            testId="road-detail-plan-stop"
            face={<LessonTimeTile>{i + 1}</LessonTimeTile>}
            title={<StopTitle stop={stop} hotspot={hotspotFor(stop)} locale={locale} />}
            sub={stop.reason}
            value={ok == null ? undefined : ok ? "Raggiunta" : "Non raggiunta"}
            strong={ok === true}
          />
        );
      })}
    </RoadGroup>
  );
}

/** Titolo della tappa del giro: porta al punto critico o al percorso d'esame (REG-719). */
function StopTitle({ stop, hotspot, locale }: { stop: PlanStopItem; hotspot: RoadHotspot | null; locale: string }) {
  const examId = stop.source === "exam" && stop.key.startsWith("exam:") ? stop.key.slice(5) : null;
  const href = examId ? routeEditorHref(locale, examId) : hotspot ? hotspotHref(locale, hotspot.key) : null;
  if (!href) return <>{stop.title}</>;
  return (
    <RoadLink
      href={href}
      onClick={rememberPrev}
      data-testid="road-plan-stop-link"
      className="underline decoration-[#b0b0b0] underline-offset-[3px] transition-colors duration-200 hover:decoration-[#222222]"
    >
      {stop.title}
    </RoadLink>
  );
}
