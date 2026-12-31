"use client";

/**
 * Agenda v3 (piano plans/ui/002-agenda-v3.md). Fase 3: toolbar completa,
 * foglio Filtri, menu «…» e pannello laterale col kit di Aula. Fase 4: griglia
 * coi dati veri (Giorno, Settimana con tutti, Settimana di un istruttore).
 * Si apre solo con `?tab=agenda&v3=1`: l'Agenda di oggi resta quella di tutti
 * finché la v3 non è completa.
 */

import * as React from "react";
import { useAtomValue } from "jotai";
import { companyAtom } from "@/atoms/company.store";
import { cn } from "@/lib/utils";
import { registerInstructorColors, Btn, IconBtn, IcoClock, IcoDots, IcoFilters, IcoNext, IcoPlus, IcoPrev, TextLink, styles as s } from "./kit";
import { ExpandingSearch } from "@/components/ui/expanding-search";
import { AgendaFilters, AgendaMenu, ViewMenu, blockDetailsMask, DEFAULT_FILTERS, LegendSheet, applyFilters, buildPrintData, filterCount, readFilters, saveFilters, type Filters } from "./toolbar";
import { DayNoteDialog } from "@/components/pages/Autoscuole/dialogs/DayNoteDialog";
import { HolidayModal } from "@/components/pages/Autoscuole/dialogs/HolidayModal";
import { AgendaPrintDialog, type AgendaPrintData } from "@/components/pages/Autoscuole/AgendaPrintDialog";
import type { OutOfAvailabilityAppointment } from "@/components/pages/Autoscuole/OutOfAvailabilitySheet";
import { OutsideSheet } from "./OutsideSheet";
import { loadPortaleAgenda, usePortaleAgenda } from "./portale-agenda";
import { isGestionaleEnabled } from "@/lib/services";
import { formatStudentName } from "@/lib/autoscuole/student-name-order";
import { licensePathPhrase } from "@/lib/autoscuole/license";
import { useAgendaWeek } from "./use-agenda-data";
import { loadWeek, rememberLayout, weeks } from "./agenda-cache";
import { AgendaGridSkeleton } from "./AgendaSkeleton";
import { SkeletonSwap } from "@/components/ui/skeleton-v2";
import { Grid, type BlockHit, type Draft, type GridView, type Slot } from "./Grid";
import { AgendaPanel, type PanelState } from "./DetailPanel";
import { requestSlot } from "./RequestPanel";
import { useLateData } from "./LatePanel";
import { getConsorzioGuideRequest } from "@/lib/actions/consorzio.actions";
import { NEW_TITLE, type NewType } from "./NewPanel";
import { loadExtras } from "./detail-data";
import {
  addDays,
  buildWeekModel,
  emptyWeekModel,
  mondayOf,
  startOfDay,
  visibleDays,
  weekStartFor,
  ymd,
  type Column,
  COMMITMENTS_COLUMN,
  type AgendaMode,
} from "./model";
import { useStudentNameOrder } from "@/components/pages/Autoscuole/student-name-order-context";

const DAY_LONG = ["Domenica", "Lunedì", "Martedì", "Mercoledì", "Giovedì", "Venerdì", "Sabato"];
const MONTHS = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];


function weekTitle(from: Date, to: Date) {
  if (from.getMonth() === to.getMonth()) return `${from.getDate()} – ${to.getDate()} ${MONTHS[to.getMonth()]}`;
  // a cavallo di mese (o d'anno) i mesi si abbreviano: «28 dic – 2 gen», mai tagliato
  const short = (d: Date) => MONTHS[d.getMonth()].slice(0, 3);
  return `${from.getDate()} ${short(from)} – ${to.getDate()} ${short(to)}`;
}
const dayTitle = (d: Date) => `${DAY_LONG[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;

/** `?date=AAAA-MM-GG` apre l'Agenda su quel giorno, come oggi. */
function initialAnchor() {
  if (typeof window !== "undefined") {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(new URLSearchParams(window.location.search).get("date") ?? "");
    if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  }
  return startOfDay(new Date());
}

export function AgendaV3Page() {
  // sul telefono si parte dal Giorno, come l'Agenda di prima
  const [view, setView] = React.useState<GridView>(() => (typeof window !== "undefined" && window.innerWidth < 760 ? "day" : "week"));
  const [anchor, setAnchor] = React.useState(initialAnchor);
  const [oneId, setOneId] = React.useState<string | null>(null);
  // Agenda «Impegni» (REG-1005, opzione A): si sceglie dal menu della vista;
  // `?agenda=impegni` la apre già lì (link diretti).
  const [mode, setModeState] = React.useState<AgendaMode>("instructors");
  /** Dopo il primo cambio d'agenda la griglia sfuma a ogni passaggio (mai al primo disegno). */
  const [modeSwitched, setModeSwitched] = React.useState(false);
  React.useEffect(() => {
    if (new URLSearchParams(window.location.search).get("agenda") === "impegni") setModeState("commitments");
  }, []);
  const setMode = React.useCallback((m: AgendaMode) => {
    setModeState((cur) => {
      if (cur !== m) setModeSwitched(true);
      return m;
    });
    // nell'agenda Impegni non c'è la settimana di un istruttore
    if (m === "commitments") setView((v) => (v === "one" ? "week" : v));
  }, []);
  const commitments = mode === "commitments";
  const [now, setNow] = React.useState(() => new Date());
  React.useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(t);
  }, []);

  // Filtri e Visualizzazione: salvati nel browser, letti dopo il primo disegno
  const [filters, setFiltersState] = React.useState<Filters>(DEFAULT_FILTERS);
  React.useEffect(() => setFiltersState(readFilters()), []);
  const setFilters = React.useCallback((f: Filters) => {
    setFiltersState(f);
    saveFilters(f);
  }, []);

  const stepZoom = React.useRef<((dir: 1 | -1) => void) | null>(null);

  // il Giorno legge la settimana a cui appartiene; la Settimana di domenica guarda avanti
  // («7 giorni da oggi»: la settimana parte dal giorno in vista)
  const dataFromKey = ymd(view === "day" ? mondayOf(anchor) : filters.weekMode === "rolling" ? startOfDay(anchor) : weekStartFor(anchor));
  const dataFrom = React.useMemo(() => {
    const [y, m, d] = dataFromKey.split("-").map(Number);
    return new Date(y, m - 1, d);
  }, [dataFromKey]);
  const { week, settings, outsideIds, reloadAfterChange: reloadWeek } = useAgendaWeek(dataFrom);
  const company = useAtomValue(companyAtom);
  const { data: late, reload: reloadLate } = useLateData(company?.id ?? null);
  // REG-882 piano 023: sedute del Portale ed esami del Portale non in agenda, avviati con l'agenda
  const gestionale = isGestionaleEnabled(company?.services ?? null);
  const portale = usePortaleAgenda(gestionale);
  // un annullamento o un'assenza possono finire fra le tardive: si rileggono insieme alla settimana
  // (e un esame creato esce dai sospesi del Portale)
  const reloadAfterChange = React.useCallback(async () => {
    await Promise.all([reloadLate(), reloadWeek(), gestionale ? loadPortaleAgenda(true) : null]);
  }, [reloadLate, reloadWeek, gestionale]);
  const data = week?.boot ?? null;
  // veicolo nei blocchi: lo accendono «Veicolo nei blocchi» (Aspetto) o il default di Vista dell'autoscuola
  const vehicleOnBlocks = settings?.agendaShowVehicle === true || settings?.agendaBlockDetails === true;
  if (data) registerInstructorColors(data.instructors);
  const nameOrder = useStudentNameOrder();
  const lastColumns = React.useRef<Column[]>([]);
  const instructorsModel = React.useMemo(
    () => (week ? buildWeekModel(week, dataFrom, settings, nameOrder, outsideIds) : emptyWeekModel(dataFrom, lastColumns.current)),
    [week, dataFrom, settings, nameOrder, outsideIds],
  );
  if (week) lastColumns.current = instructorsModel.columns;
  // tutte e due pronte: il passaggio fra le agende non aspetta nessun calcolo
  const commitmentsModel = React.useMemo(
    () =>
      week
        ? buildWeekModel(week, dataFrom, settings, nameOrder, outsideIds, "commitments")
        : emptyWeekModel(dataFrom, [{ id: COMMITMENTS_COLUMN, name: "Impegni", color: null }]),
    [week, dataFrom, settings, nameOrder, outsideIds],
  );
  const fullModel = commitments ? commitmentsModel : instructorsModel;
  // impegni di oggi, per il pallino sul bottone della vista: dai dati già caricati.
  // Guardando un'altra settimana resta l'ultimo conteggio di oggi, senza nuove letture.
  const todayKey = ymd(now);
  const todayLoaded = Boolean(week) && commitmentsModel.days.some((d) => d.ymd === todayKey);
  const todayCountNow = React.useMemo(() => {
    const list = commitmentsModel.cells.get(`${COMMITMENTS_COLUMN}|${todayKey}`) ?? [];
    return new Set(list.map((b) => b.baseKey)).size;
  }, [commitmentsModel, todayKey]);
  const lastTodayCount = React.useRef(0);
  if (todayLoaded) lastTodayCount.current = todayCountNow;
  const commitmentsToday = todayLoaded ? todayCountNow : lastTodayCount.current;
  const [query, setQuery] = React.useState("");
  const deferredQuery = React.useDeferredValue(query);
  const model = React.useMemo(() => applyFilters(fullModel, data, filters, deferredQuery), [fullModel, data, filters, deferredQuery]);
  const weekDays = React.useMemo(() => visibleDays(model, filters.days), [model, filters.days]);
  const weekFrom = weekDays[0]?.date ?? dataFrom;
  const weekTo = weekDays[weekDays.length - 1]?.date ?? addDays(dataFrom, 5);
  const outOfAvailability = outsideIds.size;
  // esami del Portale non in agenda con almeno un allievo che l'agenda conosce
  const portaleSospesi = React.useMemo(
    () => (portale?.sospesi ?? []).filter((e) => e.studentIds.some((id) => data?.students.some((st) => st.id === id))),
    [portale, data],
  );
  const inSospeso = outOfAvailability + portaleSospesi.length;
  // impalcatura di questa visita: la prossima volta lo skeleton parte uguale
  React.useEffect(() => {
    if (!week) return;
    rememberLayout({ n: model.columns.length, h0: model.h0, h1: model.h1, hh: Math.round(64 * filters.zoom), names: model.columns.map((c) => c.name) });
  }, [week, model.columns, model.h0, model.h1, filters.zoom]);

  /* toolbar */
  const moreRef = React.useRef<HTMLButtonElement>(null);
  const [menuOpen, setMenuOpen] = React.useState(false);
  const [sheet, setSheet] = React.useState<null | "note" | "holiday" | "print" | "legend" | "outside">(null);
  // Col foglio «in sospeso» aperto si precaricano le settimane degli esami del Portale: «Mettilo in agenda» ci va
  // e la trova già in memoria (niente scheletro dell'agenda dietro «Nuovo esame»).
  React.useEffect(() => {
    if (sheet !== "outside") return;
    for (const e of portaleSospesi) {
      const [y, m, d] = e.date.split("-").map(Number);
      const day = new Date(y, m - 1, d);
      const from = view === "day" ? mondayOf(day) : filters.weekMode === "rolling" ? startOfDay(day) : weekStartFor(day);
      if (!weeks.has(ymd(from))) void loadWeek(from).catch(() => {});
    }
  }, [sheet, portaleSospesi, view, filters.weekMode]);
  const [printData, setPrintData] = React.useState<AgendaPrintData | null>(null);
  const [outsideList, setOutsideList] = React.useState<OutOfAvailabilityAppointment[]>([]);
  const loadOutside = React.useCallback(async () => {
    const r = await fetch("/api/autoscuole/appointments/out-of-availability", { cache: "no-store" }).then((x) => x.json()).catch(() => null);
    if (r?.success && Array.isArray(r.data)) setOutsideList(r.data);
  }, []);
  const rootRef = React.useRef<HTMLDivElement>(null);
  const [fullscreen, setFullscreen] = React.useState(false);
  React.useEffect(() => {
    const h = () => setFullscreen(document.fullscreenElement === rootRef.current);
    document.addEventListener("fullscreenchange", h);
    return () => document.removeEventListener("fullscreenchange", h);
  }, []);
  /* un solo pannello: dettaglio (fase 5), «Sposta» e «Nuova guida» (fase 6) */
  const [panel, setPanel] = React.useState<PanelState | null>(null);
  const onBlock = React.useCallback((h: BlockHit) => setPanel({ mode: "detail", hit: h }), []);
  const onDrop = React.useCallback(
    (h: BlockHit, to: Slot, how: "move" | "resize") => {
      // nell'agenda «Impegni» si sposta solo nel tempo: la colonna è una sola
      if (to.instructorId === COMMITMENTS_COLUMN && h.instructorId !== COMMITMENTS_COLUMN) return;
      setPanel({ mode: "move", hit: h, to, via: how === "resize" ? "resize" : "drag" });
    },
    [],
  );
  /* agenda Impegni: la bozza sta nella sua colonna, ma il pannello lavora su un istruttore vero
     (durate, mezzi): il primo, come «Nuovo impegno» dalla toolbar; l'esame parte senza accompagnatore */
  const firstInsRef = React.useRef("");
  firstInsRef.current = instructorsModel.columns[0]?.id ?? data?.instructors[0]?.id ?? "";
  const onDraw = React.useCallback(
    (slot: Slot) => {
      if (slot.instructorId === COMMITMENTS_COLUMN) {
        setPanel((p) => ({
          mode: "new",
          seed: {
            slot: { ...slot, instructorId: p?.mode === "new" ? p.seed.slot.instructorId : firstInsRef.current },
            type: "esame",
            studentId: p?.mode === "new" ? p.seed.studentId ?? null : null,
            noEscort: true,
          },
        }));
        return;
      }
      setPanel((p) => ({ mode: "new", seed: { slot, type: p?.mode === "new" ? p.seed.type : "guida" } }));
    },
    [],
  );
  const onDraftChange = React.useCallback(
    (slot: Slot) =>
      setPanel((p) => {
        if (slot.instructorId === COMMITMENTS_COLUMN) {
          // la bozza di un impegno si sposta solo nel tempo: l'istruttore del pannello resta
          if (p?.mode === "new") return { ...p, seed: { ...p.seed, slot: { ...slot, instructorId: p.seed.slot.instructorId } } };
          if (p?.mode === "move" && p.hit.instructorId === COMMITMENTS_COLUMN) return { ...p, to: slot };
          return p;
        }
        return p?.mode === "move" ? { ...p, to: slot } : p?.mode === "new" ? { ...p, seed: { ...p.seed, slot } } : p?.mode === "request" ? { ...p, slot } : p;
      }),
    [],
  );
  // richiesta guida del consorzio (`?guideRequestId=` dalla campanella): una volta sola,
  // appena ci sono gli istruttori; il parametro esce subito dall'indirizzo
  const reqDone = React.useRef(false);
  const firstInstructor = data?.instructors[0]?.id ?? null;
  React.useEffect(() => {
    if (reqDone.current || !firstInstructor) return;
    const id = new URLSearchParams(window.location.search).get("guideRequestId");
    if (!id) return;
    reqDone.current = true;
    const url = new URL(window.location.href);
    url.searchParams.delete("guideRequestId");
    window.history.replaceState(null, "", url.toString());
    void getConsorzioGuideRequest(id).then((r) => {
      if (!r.success || r.data.status !== "pending") return;
      const slot = requestSlot(r.data, oneId ?? firstInstructor);
      const [y, m, d] = slot.day.split("-").map(Number);
      setAnchor(new Date(y, m - 1, d));
      setPanel({ mode: "request", req: r.data, slot });
    });
  }, [firstInstructor, oneId]);
  // «Sposta» su un giorno fuori dalla settimana in vista: l'agenda ci va, così la bozza si vede dove arriva
  const moveDay = panel?.mode === "move" ? panel.to.day : null;
  React.useEffect(() => {
    if (!moveDay) return;
    if (view === "day" ? moveDay === ymd(anchor) : weekDays.some((d) => d.ymd === moveDay)) return;
    const [y, m, d] = moveDay.split("-").map(Number);
    setAnchor(new Date(y, m - 1, d));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo quando cambia il giorno scelto
  }, [moveDay]);
  const draft = React.useMemo<Draft | null>(() => {
    if (panel?.mode === "move") {
      const k = panel.hit.kind;
      return { ...panel.to, title: panel.hit.title, lock: k === "esame" || k === "blocco" || k === "teoria" ? panel.hit.instructorId : null };
    }
    if (panel?.mode === "new")
      return { ...panel.seed.slot, ...(commitments ? { instructorId: COMMITMENTS_COLUMN } : {}), title: NEW_TITLE[panel.seed.type] };
    if (panel?.mode === "request") return { ...panel.slot, title: panel.req.studentName };
    return null;
  }, [panel, commitments]);
  const instructorName = React.useCallback(
    (id: string) => model.columns.find((c) => c.id === id)?.name ?? data?.instructors.find((i) => i.id === id)?.name ?? "Istruttore",
    [model, data],
  );
  const isOutside = React.useCallback(
    (x: Slot) => {
      if (!model.off) return false;
      const off = model.off.get(`${x.instructorId}|${x.day}`) ?? [[0, 24 * 60] as [number, number]];
      return off.some(([a, b]) => a < x.endMin && b > x.startMin);
    },
    [model],
  );
  /** «Nuova guida» dalla toolbar: bozza di un'ora nel giorno in vista, al prossimo quarto d'ora se è oggi. */
  const newFromToolbar = (studentId?: string, type: NewType = "guida", examKind?: "driving" | "theory") => {
    const todayKey = ymd(now);
    const dayKey = view === "day" ? ymd(anchor) : weekDays.some((d) => d.ymd === todayKey) ? todayKey : weekDays[0]?.ymd ?? todayKey;
    const h0 = model.h0 * 60;
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const startMin = dayKey === todayKey ? Math.min(model.h1 * 60 - 60, Math.max(h0, Math.ceil(nowMin / 15) * 15)) : Math.max(h0, 9 * 60);
    if (commitments) {
      // «Nuovo impegno»: oggi è un esame senza accompagnatore; la colonna della bozza è il primo istruttore
      const first = instructorsModel.columns[0]?.id ?? data?.instructors[0]?.id ?? "";
      setPanel({ mode: "new", seed: { slot: { instructorId: first, day: dayKey, startMin, endMin: startMin + 60 }, type: "esame", studentId: studentId ?? null, noEscort: true } });
      return;
    }
    const instructorId = (view === "one" ? oneId : null) ?? model.columns[0]?.id ?? "";
    setPanel({ mode: "new", seed: { slot: { instructorId, day: dayKey, startMin, endMin: startMin + 60 }, type, studentId: studentId ?? null, ...(examKind ? { examKind } : {}) } });
  };
  // «Prenota una guida» dalla scheda allievo (`?newFor=<id>[&newType=esame]`): la
  // Nuova guida con l'allievo già scelto, una volta sola; il parametro esce subito
  const newForDone = React.useRef(false);
  const newForRef = React.useRef(newFromToolbar);
  newForRef.current = newFromToolbar;
  React.useEffect(() => {
    if (newForDone.current || !data || !model.columns.length) return;
    const url = new URL(window.location.href);
    const id = url.searchParams.get("newFor");
    if (!id) return;
    newForDone.current = true;
    const rawType = url.searchParams.get("newType");
    const type: NewType = rawType === "esame" || rawType === "esame_teoria" ? "esame" : "guida";
    url.searchParams.delete("newFor");
    url.searchParams.delete("newType");
    window.history.replaceState(null, "", url.toString());
    newForRef.current(id, type, rawType === "esame_teoria" ? "theory" : rawType === "esame" ? "driving" : undefined);
  }, [data, model.columns.length]);
  const appointmentsRef = React.useRef(data?.appointments ?? []);
  appointmentsRef.current = data?.appointments ?? [];
  const onHoverBlock = React.useCallback((ids: string[], kind: string) => {
    if (kind !== "guida" && kind !== "assente") return;
    const a = appointmentsRef.current.find((x) => x.id === ids[0]);
    if (a) void loadExtras({ id: a.id, startsAt: a.startsAt, student: a.student });
  }, []);

  const dayNote =
    view === "day"
      ? data?.holidays?.find((h) => h.date.slice(0, 10) === ymd(anchor))?.label ??
        data?.dayNotes?.find((n) => n.date === ymd(anchor))?.text ??
        null
      : null;

  const step = (dir: -1 | 1) => setAnchor((a) => addDays(a, dir * (view === "day" ? 1 : 7)));
  const onZoomDay = React.useCallback((d: Date) => {
    setAnchor(startOfDay(d));
    setView("day");
  }, []);
  const onOne = React.useCallback((id: string) => {
    if (id === COMMITMENTS_COLUMN) return;
    setOneId(id);
    setView("one");
  }, []);
  const onAll = React.useCallback(() => setView("week"), []);

  return (
    <div className={s.root} ref={rootRef} data-testid="autoscuole-agenda-page">
      <div className={s.head}>
        <div className={s.titles}>
          <h1 className={cn(s.period, s.num)}>{view === "day" ? dayTitle(anchor) : weekTitle(weekFrom, weekTo)}</h1>
          {dayNote && <div className={s.daynote}>{dayNote}</div>}
        </div>
        <div className={s.navs}>
          <IconBtn label="Indietro" onClick={() => step(-1)}>
            <IcoPrev />
          </IconBtn>
          <IconBtn label="Avanti" onClick={() => step(1)}>
            <IcoNext />
          </IconBtn>
        </div>
        <Btn onClick={() => setAnchor(startOfDay(new Date()))}>Oggi</Btn>
        {inSospeso > 0 && (
          <TextLink
            className={s.notice}
            onClick={() => {
              void loadOutside();
              setSheet("outside");
            }}
          >
            <IcoClock />
            {`${inSospeso} in sospeso`}
          </TextLink>
        )}
        <div className={s.spacer} />
        <ViewMenu
          commitments={commitments}
          period={view === "day" ? "day" : "week"}
          todayCount={commitmentsToday}
          onMode={(on) => setMode(on ? "commitments" : "instructors")}
          onPeriod={(p) => setView(p)}
        />
        <ExpandingSearch value={query} onChange={setQuery} placeholder="Cerca allievo o istruttore" ariaLabel="Cerca in agenda" />
        <AgendaFilters
          value={filters}
          onChange={setFilters}
          instructors={data?.instructors ?? []}
          vehicles={data?.vehiclesEnabled === false ? [] : data?.vehicles ?? []}
          countFor={(f) => applyFilters(fullModel, data, f, deferredQuery).count}
          blockDefault={settings?.agendaBlockDetails === true}
          vehicleDefault={vehicleOnBlocks}
        />
        <IconBtn label="Altro" ref={moreRef} onClick={() => setMenuOpen((o) => !o)}>
          <IcoDots />
        </IconBtn>
        <Btn
          variant="primary"
          size="lg"
          className={s.cta}
          onClick={() => newFromToolbar()}
        >
          <IcoPlus />
          {commitments ? "Nuovo impegno" : "Nuova guida"}
        </Btn>
      </div>

      <div className={cn(s.stage, modeSwitched && (commitments ? s.modeB : s.modeA))}>
        <SkeletonSwap
          ready={!!week}
          className="absolute inset-0 overflow-clip"
          skeleton={<AgendaGridSkeleton view={view} days={view === "day" ? [anchor] : weekDays.map((d) => d.date)} />}
        >
          <Grid
            view={view}
            model={model}
            weekDays={weekDays}
            day={anchor}
            oneId={oneId}
            now={now}
            onZoomDay={onZoomDay}
            onOne={onOne}
            onAll={onAll}
            onBlock={onBlock}
            selectedKey={panel?.mode === "detail" ? panel.hit.key : null}
            onHoverBlock={onHoverBlock}
            draft={draft}
            liftedKey={panel?.mode === "move" ? panel.hit.key : null}
            onDrop={onDrop}
            onDraw={onDraw}
            onDraftChange={onDraftChange}
            zoom={filters.zoom}
            onZoom={(zoom) => setFilters({ ...filters, zoom })}
            stepZoom={stepZoom}
            details={blockDetailsMask(filters, settings?.agendaBlockDetails === true, vehicleOnBlocks)}
          />
        </SkeletonSwap>
      </div>

      <AgendaMenu
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        anchor={moreRef}
        zoom={filters.zoom}
        onZoom={(dir) => stepZoom.current?.(dir)}
        onDayNote={() => setSheet("note")}
        onHoliday={() => setSheet("holiday")}
        onPrint={() => {
          setPrintData(
            buildPrintData({
              model,
              view,
              days: view === "day" ? model.days.filter((d) => d.ymd === ymd(anchor)) : weekDays,
              oneId,
              rangeLabel: view === "day" ? dayTitle(anchor) : weekTitle(weekFrom, weekTo),
              dayNote,
              filtersSummary: filterCount(filters) ? [`${filterCount(filters)} filtri attivi`] : [],
            }),
          );
          setSheet("print");
        }}
        onLegend={() => setSheet("legend")}
        fullscreen={fullscreen}
        onFullscreen={() => {
          if (document.fullscreenElement) void document.exitFullscreen();
          else void rootRef.current?.requestFullscreen();
        }}
      />
      <LegendSheet open={sheet === "legend"} onClose={() => setSheet(null)} settings={settings} />
      <DayNoteDialog
        open={sheet === "note"}
        onClose={() => setSheet(null)}
        initialDate={view === "day" ? anchor : null}
        notes={new Map((data?.dayNotes ?? []).map((n) => [n.date, n.text]))}
        onSaved={() => void reloadAfterChange()}
      />
      <HolidayModal
        open={sheet === "holiday"}
        onClose={() => setSheet(null)}
        initialDate={view === "day" ? anchor : null}
        existingHolidays={new Map((data?.holidays ?? []).map((h) => [h.date.slice(0, 10), h.label]))}
        onDone={() => void reloadAfterChange()}
      />
      <AgendaPrintDialog open={sheet === "print"} data={printData} onClose={() => setSheet(null)} />
      <OutsideSheet
        open={sheet === "outside"}
        onClose={() => setSheet(null)}
        appointments={outsideList}
        onDone={() => {
          void loadOutside();
          void reloadAfterChange();
        }}
        portale={portaleSospesi}
        studentOf={(id) => {
          const st = data?.students.find((x) => x.id === id);
          return st ? { name: formatStudentName(st, nameOrder), sub: licensePathPhrase(st.licenseCategory, st.transmission) || null } : null;
        }}
        onPlace={(e) => {
          setSheet(null);
          const [y, m, d] = e.date.split("-").map(Number);
          setAnchor(new Date(y, m - 1, d));
          const ids = e.studentIds.filter((id) => data?.students.some((st) => st.id === id));
          setPanel({
            mode: "new",
            seed: {
              slot: { instructorId: model.columns[0]?.id ?? data?.instructors[0]?.id ?? "", day: e.date, startMin: 9 * 60, endMin: 10 * 60 },
              type: "esame",
              examKind: e.kind,
              studentId: ids[0] ?? null,
              portale: { studentIds: ids, quando: ["Seduta del Portale", e.where?.replace(/^(motorizzazione|umc|ufficio motorizzazione)( civile)? di /i, "")].filter(Boolean).join(" · ") },
            },
          });
        }}
      />
      <AgendaPanel
        state={panel}
        setState={setPanel}
        boot={data}
        vehiclesEnabled={data?.vehiclesEnabled !== false}
        onChanged={reloadAfterChange}
        instructorName={instructorName}
        isOutside={isOutside}
        late={late}
      />
    </div>
  );
}
