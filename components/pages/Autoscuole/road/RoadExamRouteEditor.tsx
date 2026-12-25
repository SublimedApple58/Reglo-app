"use client";

import * as React from "react";
import { useAtomValue } from "jotai";
import { X } from "lucide-react";
import type { MapMouseEvent, Map as MlMap, Marker as MlMarker } from "maplibre-gl";

import { companyAtom } from "@/atoms/company.store";
import { Btn } from "@/components/agenda-v3/kit";
import { RowLink } from "@/components/pages/Autoscuole/instructors-v2/shared";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { LoadingDots } from "@/components/ui/loading-dots";
import { roadApi, RoadApiError, type RoadExamRoute, type RoadLive } from "@/lib/autoscuole/road/client";
import {
  editorLengthMeters,
  joinedPath,
  legKey,
  legsFor,
  missingLegRuns,
  splitPathAtWaypoints,
} from "@/lib/autoscuole/road/exam-route-editor";
import {
  EXAM_ROUTE_MAX_WAYPOINTS,
  EXAM_ROUTE_NAME_MAX,
  EXAM_ROUTE_SITE_MAX,
  pathLengthMeters,
  type LatLng,
} from "@/lib/autoscuole/road/exam-routes";
import { ROAD_IMAGES } from "@/lib/autoscuole/road/symbols";
import { cn } from "@/lib/utils";
import { forget, LIVE_KEY, loadLicenseOptions, loadLive, peek, ROUTES_KEY, type RoadOption } from "./road-cache";
import { RoadActions, RoadChildSkeleton, RoadGroup, RoadLink, RoadNums, RoadOverlay, useRoad, useRoadReady } from "./road-frame";
import { htmlElement, placeMarkerElement, toLngLat } from "./road-map";
import { setStreetNames } from "./road-map-style";
import { roadBase, roadViewHref, safeBack } from "./road-nav";
import { RoadBackLink } from "./road-nav-ui";
import { markerHtml, useRoadLines, useRoadLook, useRoadMarkers, type LngLat, type RoadLook, type RoadMarkerItem } from "./road-stage";
import { km } from "./road-ui";
import { FADE, LINK_SECONDARY, ROAD_FLOAT, RoadEmpty } from "./road-v2";

/** Campo di testo v2: alto 48, filo #b0b0b0, a fuoco filo pieno #222. */
const FIELD =
  "mt-2 h-12 w-full rounded-[var(--radius)] border-0 bg-white px-4 text-[16px] text-ink shadow-[inset_0_0_0_1px_#b0b0b0] outline-none transition-shadow duration-200 placeholder:text-[#929292] focus:shadow-[inset_0_0_0_2px_#222222]";

/** Attesa dopo l'ultima modifica prima di chiedere l'aggancio: più punti messi di fila = una richiesta. */
const SNAP_DEBOUNCE_MS = 350;
const EASE = "cubic-bezier(0.2, 0, 0, 1)";
const MAP_EASE_MS = 260;
/** Quanto vicino alla linea (px) un clic aggiunge un punto in mezzo. */
const HIT_PX = 12;

type Waypoint = { id: string; at: LatLng };
type SnapState = { kind: "idle" } | { kind: "busy" } | { kind: "error"; message: string };

let wpSeq = 0;
const newWp = (at: LatLng): Waypoint => ({ id: `wp${++wpSeq}`, at });
const round6 = (n: number) => Math.round(n * 1e6) / 1e6;

export type ExamRouteEditorSource =
  | { kind: "new" }
  | { kind: "edit"; id: string }
  | { kind: "session"; sessionId: string; fromMs: number | null; toMs: number | null };

/**
 * Editor dei percorsi d'esame (REG-645, strada B), nella colonna della cornice.
 *
 * Il titolare clicca la mappa per mettere i punti, li trascina, li toglie, o
 * clicca sulla linea per aggiungerne uno in mezzo. La linea segue le strade
 * vere: l'aggancio (`/road/exam-routes/snap`, Google Routes) parte solo quando
 * un punto viene lasciato, aggiunto o tolto (attesa di 350 ms) o al
 * salvataggio, mai durante il trascinamento, e chiede solo i tratti che
 * mancano: i tratti già agganciati stanno in memoria per coppia di punti.
 * I tratti non ancora agganciati si vedono dritti e tratteggiati.
 */
export function RoadExamRouteEditor({ source, back: backParam, active: on }: { source: ExamRouteEditorSource; back: string | null; active: boolean }) {
  const { locale, go, stage } = useRoad();
  const toast = useFeedbackToast();
  const company = useAtomValue(companyAtom);
  const isOwner = company?.role === "admin";
  const routesHref = roadViewHref(locale, "routes");
  const back = safeBack(backParam);
  const backHref = back ?? (source.kind === "session" ? `${roadBase(locale)}/${source.sessionId}` : routesHref);
  const backLabel = source.kind === "session" ? "Guida" : "Percorsi d'esame";

  const [loaded, setLoaded] = React.useState(source.kind === "new");
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [name, setName] = React.useState("");
  const [examSite, setExamSite] = React.useState("");
  const [categories, setCategories] = React.useState<string[]>([]);
  const [knownCategories, setKnownCategories] = React.useState<string[]>(() => peek<RoadOption[]>("opt:licenses")?.map((o) => o.value) ?? []);
  const [sourceSessionId, setSourceSessionId] = React.useState<string | null>(null);
  const [existing, setExisting] = React.useState<RoadExamRoute | null>(null);

  const [waypoints, setWaypoints] = React.useState<Waypoint[]>([]);
  const waypointsRef = React.useRef<Waypoint[]>([]);
  waypointsRef.current = waypoints;
  const [selected, setSelected] = React.useState<string | null>(null);
  const [dirty, setDirty] = React.useState(false);
  /** Linea salvata (o della guida) finché i punti non cambiano: si salva così com'è. */
  const basePathRef = React.useRef<LatLng[] | null>(null);
  const geometryDirtyRef = React.useRef(false);

  // Tratti agganciati per coppia di punti; quelli in volo non si richiedono due volte.
  const legCache = React.useRef(new Map<string, LatLng[]>());
  const inflight = React.useRef(new Set<string>());
  const [legsVersion, setLegsVersion] = React.useState(0);
  const [snap, setSnap] = React.useState<SnapState>({ kind: "idle" });
  const snapTimer = React.useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [saving, setSaving] = React.useState(false);
  const [archiving, setArchiving] = React.useState(false);
  const [live, setLive] = React.useState<RoadLive | null>(() => peek<RoadLive>(LIVE_KEY) ?? null);

  const seedLegs = React.useCallback((path: LatLng[], wps: LatLng[]) => {
    const legs = splitPathAtWaypoints(path, wps);
    if (!legs) return;
    legs.forEach((leg, i) => legCache.current.set(legKey(wps[i], wps[i + 1]), leg));
  }, []);

  // ── caricamento ──
  /** Il percorso com'era all'apertura: si inquadra una volta, poi la mappa è di chi disegna. */
  const [opened, setOpened] = React.useState<LngLat[] | null>(source.kind === "new" ? [] : null);
  React.useEffect(() => {
    const ctrl = new AbortController();
    void loadLicenseOptions().then((l) => setKnownCategories(l.map((o) => o.value))).catch(() => undefined);
    void loadLive().then(setLive).catch(() => undefined);

    const start = (wps: LatLng[], path: LatLng[]) => {
      basePathRef.current = path.length >= 2 ? path : null;
      seedLegs(path, wps);
      setWaypoints(wps.map(newWp));
      setLegsVersion((v) => v + 1);
      setOpened((path.length >= 2 ? path : wps).map(toLngLat));
      setLoaded(true);
    };
    const open = (r: RoadExamRoute) => {
      setExisting(r);
      setName(r.name);
      setExamSite(r.examSite ?? "");
      setCategories(r.licenseCategories);
      setSourceSessionId(r.sourceSessionId);
      start(r.waypoints, r.path);
    };
    if (source.kind === "edit") {
      const known = peek<RoadExamRoute[]>(ROUTES_KEY)?.find((x) => x.id === source.id);
      if (known) open(known);
      else
        roadApi
          .examRoutes(ctrl.signal, { archived: true })
          .then((list) => {
            const r = list.find((x) => x.id === source.id);
            if (!r) throw new RoadApiError("Percorso non trovato.");
            open(r);
          })
          .catch((e: unknown) => {
            if (!ctrl.signal.aborted) setLoadError(e instanceof Error ? e.message : "Percorso non trovato.");
          });
    } else if (source.kind === "session") {
      roadApi
        .examRouteFromSession({ sessionId: source.sessionId, fromMs: source.fromMs, toMs: source.toMs }, ctrl.signal)
        .then((d) => {
          setSourceSessionId(d.sourceSessionId);
          start(d.waypoints, d.path);
          setDirty(true);
        })
        .catch((e: unknown) => {
          if (!ctrl.signal.aborted) setLoadError(e instanceof Error ? e.message : "Guida non trovata.");
        });
    }
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const denied = Boolean(company && !isOwner);
  useRoadReady("child", loaded || loadError !== null || denied);

  // Patente di partenza: quella dei veicoli, se ce n'è una sola.
  React.useEffect(() => {
    if (source.kind !== "edit" && knownCategories.length === 1 && categories.length === 0) {
      setCategories(knownCategories);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [knownCategories]);

  // ── aggancio ──
  const runSnap = React.useCallback(async (): Promise<boolean> => {
    const wps = waypointsRef.current.map((w) => w.at);
    if (wps.length < 2) return true;
    const cache = legCache.current;
    const runs = missingLegRuns(wps, (k) => cache.has(k) || inflight.current.has(k));
    if (!runs.length) {
      // Restano solo tratti già in volo: si aspetta che arrivino.
      const waiting = missingLegRuns(wps, (k) => cache.has(k));
      if (!waiting.length) {
        setSnap({ kind: "idle" });
        return true;
      }
    }
    setSnap({ kind: "busy" });
    const results = await Promise.all(
      runs.map(async (run) => {
        const part = wps.slice(run.from, run.from + run.legs + 1);
        const keys = part.slice(1).map((b, i) => legKey(part[i], b));
        keys.forEach((k) => inflight.current.add(k));
        try {
          const res = await roadApi.snapExamRoute(part);
          res.segments.forEach((seg, i) => {
            if (keys[i] && seg.length >= 2) cache.set(keys[i], seg);
          });
          return null;
        } catch (e) {
          return e instanceof Error ? e.message : "Non riesco ad agganciare il percorso alle strade.";
        } finally {
          keys.forEach((k) => inflight.current.delete(k));
        }
      }),
    );
    setLegsVersion((v) => v + 1);
    const error = results.find(Boolean);
    const current = waypointsRef.current.map((w) => w.at);
    const stillMissing = missingLegRuns(current, (k) => cache.has(k) || inflight.current.has(k)).length > 0;
    if (error) {
      setSnap({ kind: "error", message: error });
      return false;
    }
    if (stillMissing) {
      // Nel frattempo il titolare ha cambiato ancora qualcosa.
      return runSnap();
    }
    setSnap(inflight.current.size ? { kind: "busy" } : { kind: "idle" });
    return true;
  }, []);

  const scheduleSnap = React.useCallback(() => {
    clearTimeout(snapTimer.current);
    snapTimer.current = setTimeout(() => void runSnap(), SNAP_DEBOUNCE_MS);
  }, [runSnap]);

  React.useEffect(() => () => clearTimeout(snapTimer.current), []);

  const commit = React.useCallback(
    (next: Waypoint[]) => {
      geometryDirtyRef.current = true;
      setDirty(true);
      setWaypoints(next);
      waypointsRef.current = next;
      scheduleSnap();
    },
    [scheduleSnap],
  );

  const legs = React.useMemo(
    () => legsFor(waypoints.map((w) => w.at), (k) => legCache.current.get(k)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [waypoints, legsVersion],
  );
  const showBase = !geometryDirtyRef.current && basePathRef.current != null && legs.some((l) => !l);
  const lengthMeters = showBase
    ? pathLengthMeters(basePathRef.current!)
    : editorLengthMeters(
        waypoints.map((w) => w.at),
        legs,
      );

  // ── mappa ──
  const editable = on && loaded && !denied && loadError === null;
  const sceneKey = `editor:${source.kind === "edit" ? source.id : source.kind}`;

  /** Le linee da disegnare; `override` = punti durante un trascinamento (niente state, niente rete). */
  const linesFor = React.useCallback((override?: LatLng[]) => {
    if (!override && !geometryDirtyRef.current && basePathRef.current) return { ink: [basePathRef.current.map(toLngLat)] };
    const wps = override ?? waypointsRef.current.map((w) => w.at);
    const ink: LngLat[][] = [];
    const dash: LngLat[][] = [];
    for (let i = 0; i + 1 < wps.length; i++) {
      const seg = legCache.current.get(legKey(wps[i], wps[i + 1]));
      if (seg) {
        const line = seg.map(toLngLat);
        ink.push(line);
        // un punto messo fuori strada resta legato alla linea con un trattino
        dash.push([toLngLat(wps[i]), line[0]], [line[line.length - 1], toLngLat(wps[i + 1])]);
      } else dash.push([toLngLat(wps[i]), toLngLat(wps[i + 1])]);
    }
    return { ink, dash };
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- i tratti stanno in un ref: li segnala `legsVersion`
  const lines = React.useMemo(() => linesFor(), [linesFor, waypoints, legsVersion]);
  useRoadLines(stage, editable, sceneKey, lines);

  // Sede e luoghi dell'autoscuola come riferimento (REG-657).
  const marks = React.useMemo<RoadMarkerItem[] | null>(() => {
    if (!on) return null;
    return [
      ...(live?.base ? [{ key: "base", at: toLngLat(live.base), html: markerHtml.sede(ROAD_IMAGES.base), anchor: "bottom" as const, z: 1 }] : []),
      ...(live?.places ?? []).map((p) => ({ key: `p:${p.id}`, at: toLngLat(p), html: placeMarkerElement(p.name).innerHTML, z: 1 })),
    ];
  }, [on, live]);
  useRoadMarkers(stage, marks);

  // Inquadratura iniziale: il percorso, altrimenti la sede; senza sede si resta dove si è.
  const base = live?.base ?? null;
  const look = React.useMemo<RoadLook | null>(() => {
    if (!opened) return null;
    if (opened.length) return { scene: sceneKey, points: opened, maxZoom: 16, pad: { top: 80 } };
    return base ? { scene: sceneKey, points: [toLngLat(base)], zoom: 14.8 } : null;
  }, [opened, base, sceneKey]);
  useRoadLook(stage, editable, look);
  React.useEffect(() => {
    if (stage && editable && !look && live) stage.camera.release();
  }, [stage, editable, look, live]);

  // Chi disegna un percorso ha bisogno dei nomi delle vie a ogni zoom.
  React.useEffect(() => {
    if (!stage || !on) return;
    setStreetNames(stage.map, "always");
    return () => {
      // uscendo da Road la mappa è già smontata
      try {
        setStreetNames(stage.map, "near");
      } catch {
        /* niente da ripristinare */
      }
    };
  }, [stage, on]);

  // Puntine dei punti: una per punto (per id), trascinabili.
  const pinsRef = React.useRef(new Map<string, MlMarker>());
  React.useEffect(() => {
    if (!stage || !editable) return;
    const live = pinsRef.current;
    const ids = new Set(waypoints.map((w) => w.id));
    for (const [id, m] of live) {
      if (!ids.has(id)) {
        m.remove();
        live.delete(id);
      }
    }
    waypoints.forEach((w, i) => {
      const last = i === waypoints.length - 1 && waypoints.length > 1;
      let m = live.get(w.id);
      if (!m) {
        const el = htmlElement(`<div class="er-wp"><b data-testid="road-exam-wp"></b></div>`);
        el.style.zIndex = "10";
        el.addEventListener("click", (e) => {
          e.stopPropagation();
          setSelected(w.id);
        });
        m = new stage.lib.Marker({ element: el, draggable: true, anchor: "center" }).setLngLat(toLngLat(w.at)).addTo(stage.map);
        m.on("dragstart", () => {
          setSelected(w.id);
          el.classList.add("drag");
        });
        m.on("drag", () => {
          const ll = m!.getLngLat();
          const wps = waypointsRef.current.map((x) => (x.id === w.id ? ([ll.lat, ll.lng] as LatLng) : x.at));
          geometryDirtyRef.current = true;
          stage.lines.show(sceneKey, linesFor(wps));
        });
        m.on("dragend", () => {
          el.classList.remove("drag");
          const ll = m!.getLngLat();
          const at: LatLng = [round6(ll.lat), round6(ll.lng)];
          commit(waypointsRef.current.map((x) => (x.id === w.id ? { ...x, at } : x)));
        });
        live.set(w.id, m);
      } else {
        m.setLngLat(toLngLat(w.at));
      }
      const el = m.getElement();
      el.querySelector("b")!.textContent = i === 0 || last ? "" : String(i + 1);
      el.classList.toggle("sel", selected === w.id);
      el.classList.toggle("start", i === 0);
      el.classList.toggle("end", last);
    });
  }, [stage, editable, waypoints, selected, linesFor, sceneKey, commit]);
  React.useEffect(() => {
    if (!stage || !on) return;
    const live = pinsRef.current;
    return () => {
      live.forEach((m) => m.remove());
      live.clear();
    };
  }, [stage, on]);

  // Clic: sulla linea = punto in mezzo; altrove = punto in fondo.
  React.useEffect(() => {
    if (!stage || !editable) return;
    const { map } = stage;
    const legAt = (p: { x: number; y: number }) => {
      const wps = waypointsRef.current.map((w) => w.at);
      if (!geometryDirtyRef.current && basePathRef.current) return nearLine(map, basePathRef.current, p) ? "base" : -1;
      return wps.findIndex((w, i) => i + 1 < wps.length && nearLine(map, legCache.current.get(legKey(w, wps[i + 1])) ?? [w, wps[i + 1]], p));
    };
    const onClick = (e: MapMouseEvent) => {
      if ((e.originalEvent.target as HTMLElement | null)?.closest?.(".er-wp")) return;
      const wps = waypointsRef.current;
      if (wps.length >= EXAM_ROUTE_MAX_WAYPOINTS) {
        toast.error({ description: `Al massimo ${EXAM_ROUTE_MAX_WAYPOINTS} punti per percorso.` });
        return;
      }
      const at: LatLng = [round6(e.lngLat.lat), round6(e.lngLat.lng)];
      const hit = legAt(e.point);
      const leg = hit === "base" ? closestStraightLeg(wps.map((w) => w.at), at) : hit;
      const wp = newWp(at);
      setSelected(wp.id);
      commit(leg >= 0 ? [...wps.slice(0, leg + 1), wp, ...wps.slice(leg + 1)] : [...wps, wp]);
    };
    const canvas = map.getCanvas();
    let raf = 0;
    const onMove = (e: MapMouseEvent) => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => (canvas.style.cursor = legAt(e.point) === -1 ? "crosshair" : "copy"));
    };
    canvas.style.cursor = "crosshair";
    map.on("click", onClick);
    map.on("mousemove", onMove);
    return () => {
      cancelAnimationFrame(raf);
      canvas.style.cursor = "";
      map.off("click", onClick);
      map.off("mousemove", onMove);
    };
  }, [stage, editable, commit, toast]);

  const remove = React.useCallback(
    (id: string) => {
      setSelected((s) => (s === id ? null : s));
      commit(waypointsRef.current.filter((w) => w.id !== id));
    },
    [commit],
  );

  // Canc / Backspace toglie il punto scelto; Esc lo deseleziona.
  React.useEffect(() => {
    if (!on) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (e.key === "Escape") setSelected(null);
      if ((e.key === "Delete" || e.key === "Backspace") && selected) {
        e.preventDefault();
        remove(selected);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [on, selected, remove]);

  // Modifiche non salvate: il browser chiede prima di uscire.
  React.useEffect(() => {
    if (!dirty || saving) return;
    const onBefore = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", onBefore);
    return () => window.removeEventListener("beforeunload", onBefore);
  }, [dirty, saving]);

  const focusPoint = (w: Waypoint) => {
    setSelected(w.id);
    stage?.map.easeTo({ center: toLngLat(w.at), duration: MAP_EASE_MS, essential: true });
  };

  // ── salvataggio ──
  const save = async () => {
    if (saving) return;
    if (!name.trim()) {
      toast.error({ description: "Dai un nome al percorso." });
      return;
    }
    if (waypoints.length < 2) {
      toast.error({ description: "Metti almeno la partenza e l'arrivo sulla mappa." });
      return;
    }
    setSaving(true);
    try {
      let path: LatLng[] | null = null;
      if (!geometryDirtyRef.current && basePathRef.current) path = basePathRef.current;
      else {
        clearTimeout(snapTimer.current);
        const ok = await runSnap();
        path = ok ? joinedPath(legsFor(waypointsRef.current.map((w) => w.at), (k) => legCache.current.get(k))) : null;
      }
      if (!path) {
        toast.error({ description: "Il percorso non segue ancora le strade: riprova l'aggancio." });
        return;
      }
      const body = {
        name: name.trim(),
        examSite: examSite.trim() || null,
        licenseCategories: categories,
        waypoints: waypointsRef.current.map((w) => w.at),
        path,
        ...(sourceSessionId ? { sourceSessionId } : {}),
      };
      if (existing) await roadApi.updateExamRoute(existing.id, body);
      else await roadApi.createExamRoute(body);
      setDirty(false);
      toast.success({ description: existing ? "Percorso aggiornato." : "Percorso d'esame salvato." });
      forget("routes");
      go(routesHref, { replace: true });
    } catch (e) {
      toast.error({ description: e instanceof Error ? e.message : "Impossibile salvare il percorso." });
    } finally {
      setSaving(false);
    }
  };

  const archive = async () => {
    if (!existing || archiving) return;
    setArchiving(true);
    try {
      await roadApi.archiveExamRoute(existing.id);
      setDirty(false);
      toast.success({ description: "Percorso archiviato." });
      forget("routes");
      go(routesHref, { replace: true });
    } catch (e) {
      toast.error({ description: e instanceof Error ? e.message : "Impossibile archiviare il percorso." });
      setArchiving(false);
    }
  };

  if (denied) return <Message text="Solo il titolare può modificare i percorsi d'esame" href={routesHref} />;
  if (loadError) return <Message text={loadError} href={routesHref} />;
  if (!loaded) return <RoadChildSkeleton />;

  const title = source.kind === "edit" ? existing?.name ?? "Percorso d'esame" : "Nuovo percorso d'esame";
  const allCategories = [...new Set([...knownCategories, ...categories, ...(knownCategories.length ? [] : ["B"])])].sort();
  const hint = waypoints.length === 0 ? "Clicca sulla mappa dove parte il percorso" : waypoints.length === 1 ? "Ora clicca dove arriva" : null;
  const saveBtn = (className: string, testId?: string) => (
    <Btn variant="primary" size="lg" onClick={() => void save()} loading={saving} data-testid={testId} className={className}>
      Salva percorso
    </Btn>
  );

  return (
    <div data-testid="road-exam-editor" className={FADE}>
      <EditorStyles />
      {/* «Salva» sta in testata, sempre in vista; sul telefono in fondo allo schermo */}
      <RoadActions active={on}>{saveBtn("max-lg:!hidden", "road-exam-save")}</RoadActions>
      {on ? (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-[#ebebeb] bg-white px-4 py-3 max-md:bottom-[calc(64px+env(safe-area-inset-bottom))] lg:hidden">
          {saveBtn("w-full", "road-exam-save-phone")}
        </div>
      ) : null}

      <div className="flex h-11 items-center">
        <RoadBackLink href={backHref} label={backLabel} />
      </div>
      <h2 className="mt-1 text-[26px] font-semibold leading-8 tracking-[-0.5px] text-ink">{title}</h2>
      <RoadNums
        className="mt-3.5"
        items={[
          { value: <span data-testid="road-exam-km">{waypoints.length >= 2 ? km(lengthMeters) : "–"}</span>, label: "km" },
          { value: waypoints.length, label: waypoints.length === 1 ? "punto" : "punti" },
        ]}
      />

      <label className="mt-5 block text-[16px] font-medium leading-5 text-ink" htmlFor="er-name">
        Nome
      </label>
      <input
        id="er-name"
        value={name}
        maxLength={EXAM_ROUTE_NAME_MAX}
        onChange={(e) => {
          setName(e.target.value);
          setDirty(true);
        }}
        placeholder="Es. Giro della Motorizzazione"
        className={FIELD}
      />
      <label className="mt-4 block text-[16px] font-medium leading-5 text-ink" htmlFor="er-site">
        Sede d&apos;esame <span className="font-normal text-ink-2">(facoltativa)</span>
      </label>
      <input
        id="er-site"
        value={examSite}
        maxLength={EXAM_ROUTE_SITE_MAX}
        onChange={(e) => {
          setExamSite(e.target.value);
          setDirty(true);
        }}
        placeholder="Es. Motorizzazione, via Bertola"
        className={FIELD}
      />
      <div className="mt-4 text-[16px] font-medium leading-5 text-ink">
        Patenti {categories.length ? null : <span className="font-normal text-ink-2">(vale per tutte)</span>}
      </div>
      <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Patenti">
        {allCategories.map((c) => {
          const picked = categories.includes(c);
          return (
            <button
              key={c}
              type="button"
              aria-pressed={picked}
              onClick={() => {
                setCategories((cur) => (picked ? cur.filter((x) => x !== c) : [...cur, c].sort()));
                setDirty(true);
              }}
              className={cn(
                "flex h-11 min-w-[64px] cursor-pointer items-center justify-center rounded-[var(--radius)] bg-white px-3 text-[14px] transition-[color,box-shadow] duration-200",
                picked
                  ? "text-ink shadow-[inset_0_0_0_1.5px_#222222]"
                  : "text-ink-2 shadow-[inset_0_0_0_1px_#dddddd] hover:text-ink hover:shadow-[inset_0_0_0_1px_#b0b0b0]",
              )}
            >
              {c}
            </button>
          );
        })}
      </div>

      {waypoints.length ? (
        <RoadGroup testId="road-exam-points" title="Punti">
          {waypoints.length > 1 ? (
            <p className="pb-1 text-[14px] leading-[18px] text-ink-2">Trascina i punti, o clicca sulla linea per aggiungerne</p>
          ) : null}
          {waypoints.map((w, i) => {
            const last = i === waypoints.length - 1 && i > 0;
            const label = i === 0 ? "Partenza" : last ? "Arrivo" : `Punto ${i + 1}`;
            const leg = i > 0 ? legs[i - 1] : null;
            const prev = i > 0 ? waypoints[i - 1].at : null;
            const meters = prev ? (leg ? pathLengthMeters(leg) : editorLengthMeters([prev, w.at], [null])) : 0;
            return (
              <div
                key={w.id}
                data-testid="road-exam-row"
                className={cn(
                  "-mx-3 flex min-h-[52px] items-center gap-3 rounded-[14px] pl-3 pr-1 transition-colors duration-200",
                  selected === w.id ? "bg-[#f7f7f7]" : "hover:bg-[#f7f7f7]",
                )}
              >
                <button type="button" onClick={() => focusPoint(w)} className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 self-stretch text-left">
                  <span aria-hidden className={cn("er-dot", i === 0 && "start", last && "end")}>
                    {i === 0 || last ? null : i + 1}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[16px] leading-5 text-ink">{label}</span>
                  {i > 0 ? (
                    <span className="shrink-0 text-[14px] tabular-nums text-ink-2">
                      {leg || showBase ? "" : "≈ "}
                      {km(meters)} km
                    </span>
                  ) : null}
                </button>
                <button
                  type="button"
                  aria-label={`Togli ${label}`}
                  onClick={() => remove(w.id)}
                  className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full text-ink-2 transition-colors duration-200 hover:bg-[#ebebeb] hover:text-ink"
                >
                  <X className="size-[18px]" strokeWidth={1.8} />
                </button>
              </div>
            );
          })}
        </RoadGroup>
      ) : null}

      {existing && !existing.archivedAt ? (
        <div className="pt-4">
          <RowLink onClick={() => void archive()} busy={archiving}>
            Archivia percorso
          </RowLink>
        </div>
      ) : null}
      {/* posto per la barra in fondo del telefono */}
      <div className="h-20 lg:hidden" />

      {on && stage ? (
        <RoadOverlay>
          <div className="absolute left-3 right-3 top-3 flex flex-col items-start gap-2 sm:left-4 sm:top-4">
            {hint ? (
              <div key={hint} className={cn(ROAD_FLOAT, "er-card max-w-[340px] px-4 py-3 text-[16px] leading-5 text-ink")}>
                {hint}
              </div>
            ) : null}
            {snap.kind !== "idle" ? (
              <div
                key={snap.kind}
                data-testid="road-exam-snap"
                className={cn(ROAD_FLOAT, "er-card pointer-events-auto flex max-w-[400px] items-center gap-3 px-4 py-3 text-[16px] leading-5 text-ink")}
              >
                {snap.kind === "busy" ? (
                  <LoadingDots />
                ) : (
                  <>
                    <span className="min-w-0">{snap.message}</span>
                    <Btn variant="secondary" onClick={() => void runSnap()}>
                      Riprova
                    </Btn>
                  </>
                )}
              </div>
            ) : null}
          </div>
        </RoadOverlay>
      ) : null}
    </div>
  );
}

/** Il punto dello schermo è sulla linea (entro `HIT_PX`)? */
function nearLine(map: MlMap, line: LatLng[], p: { x: number; y: number }) {
  let a = map.project(toLngLat(line[0]));
  for (let i = 1; i < line.length; i++) {
    const b = map.project(toLngLat(line[i]));
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    const t = len2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2)) : 0;
    if (Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy) <= HIT_PX) return true;
    a = b;
  }
  return false;
}

/** Tratto (in linea d'aria) più vicino a un punto: per inserire sulla linea salvata. */
function closestStraightLeg(wps: LatLng[], p: LatLng) {
  let best = -1;
  let bestD = Infinity;
  for (let i = 0; i + 1 < wps.length; i++) {
    const [a, b] = [wps[i], wps[i + 1]];
    const dx = b[1] - a[1];
    const dy = b[0] - a[0];
    const len2 = dx * dx + dy * dy;
    const t = len2 ? Math.max(0, Math.min(1, ((p[1] - a[1]) * dx + (p[0] - a[0]) * dy) / len2)) : 0;
    const d = Math.hypot(p[1] - (a[1] + t * dx), p[0] - (a[0] + t * dy));
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

function Message({ text, href }: { text: string; href: string }) {
  return (
    <RoadEmpty
      title={text}
      action={
        <RoadLink href={href} className={LINK_SECONDARY}>
          Torna ai percorsi
        </RoadLink>
      }
    />
  );
}

/** Puntine dell'editor: partenza vuota, arrivo lime, in mezzo i numeri. Mai nere, il lime staccato dalla linea. */
function EditorStyles() {
  return (
    <style>{`
.er-wp{width:0;height:0;cursor:grab}
.er-wp b,.er-dot{border-radius:50%;background:#fff;color:#222;font-size:13px;font-weight:600;display:grid;place-items:center;font-family:inherit}
.er-wp b{position:absolute;left:-15px;top:-15px;width:30px;height:30px;box-shadow:0 2px 8px rgba(60,44,12,.34);transition:transform 200ms ${EASE},box-shadow 200ms ${EASE};animation:er-in 200ms ${EASE} backwards}
.er-wp.start b{border:6px solid #5b5a57;box-shadow:0 0 0 2px #fff,0 2px 8px 2px rgba(60,44,12,.3)}
.er-wp.end b{background:#c8f169;border:6px solid #fff}
.er-wp.sel b{transform:scale(1.2)}
.er-wp.drag{cursor:grabbing}
.er-wp.drag b{transform:scale(1.28)}
.er-dot{flex:none;width:28px;height:28px;background:#f2f2f2}
.er-dot.start{background:#fff;border:5px solid #5b5a57;transform:scale(.72)}
.er-dot.end{background:#c8f169;transform:scale(.72)}
.er-card{animation:er-in 220ms ${EASE} both}
@keyframes er-in{from{opacity:0}to{opacity:1}}
`}</style>
  );
}
