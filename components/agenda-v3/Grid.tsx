"use client";

/**
 * Griglia dell'Agenda v3 (fase 4): ore a sinistra, una colonna per istruttore.
 * Tre viste sempre montate una sopra l'altra (src/agenda.html):
 * - Giorno: una colonna per istruttore (184 px);
 * - Settimana: un gruppo per giorno, dentro una sottocolonna per istruttore
 *   (92 px), scorrimento orizzontale agganciato ai giorni;
 * - Settimana di un istruttore: una colonna per giorno (180 px).
 * Il passaggio fra le viste è uno zoom dal punto toccato, solo opacity e
 * transform, gestito sul DOM (niente ridisegno di React a metà animazione).
 */

import { vividColor } from "@/lib/autoscuole/instructor-colors";
import * as React from "react";
import { cn } from "@/lib/utils";
import { Btn, Face, IcoCone, IcoRoute, styles as s } from "./kit";
import { MOTO_LESSON_TYPE_LABELS } from "@/lib/autoscuole/moto-lesson-type";
import { CW_DAY, CW_WEEK, DAY_GAP, HCW, HOUR_LEVELS, HOUR_PX, dayName, fitColumns, nearestLevel, nextLevel } from "./agenda-cache";
import { COMMITMENTS_COLUMN, capLanes, hm, ymd, type DayInfo, type GridBlock, type WeekModel } from "./model";

export type GridView = "day" | "week" | "one";

/** Altezza di un'ora in px: `HOUR_PX` × «Altezza righe» del menu «…». La imposta `Grid` a ogni disegno. */
let HH = HOUR_PX;
/**
 * Misure verticali in ore, non in px: durante lo zoom cambia solo `--hh` sulla griglia e il browser
 * sposta tutto da sé, senza un render di React.
 */
const vh = (minutes: number, px = 0) => `calc(var(--hh) * ${minutes / 60}${px ? ` ${px < 0 ? "-" : "+"} ${Math.abs(px)}px` : ""})`;
const CW_ONE = 180;
const firstName = (n: string) => n.trim().split(/\s+/)[0] ?? n;

const KIND_CLASS: Partial<Record<GridBlock["kind"], string>> = {
  annullata: s.kAnnullata,
  blocco: s.kBlocco,
  occupato: s.kBlocco,
  teoria: s.kTeoria,
  proposta: s.kProposta,
  attesa: s.kProposta,
  assente: s.kAssente,
  rifiutata: s.kRifiutata,
  altre: s.kAltre,
};

type Origin = { x: number; y: number };

export type GridProps = {
  /** «Altezza righe» (1 = `HOUR_PX` px l'ora). */
  zoom?: number;
  /** Fine di uno zoom (gesto o − / +): il livello scelto, in rapporto a `HOUR_PX`. */
  onZoom?: (zoom: number) => void;
  /** La griglia ci mette la funzione dei bottoni − / +. */
  stepZoom?: React.MutableRefObject<((dir: 1 | -1) => void) | null>;
  /** Righe in più nei blocchi (Filtri → Vista), maschera: 1 veicolo, 2 allievi, 4 note. */
  details?: number;
  view: GridView;
  model: WeekModel | null;
  /** Giorni della Settimana (già filtrati). */
  weekDays: DayInfo[];
  /** Giorno della vista Giorno. */
  day: Date;
  oneId: string | null;
  now: Date;
  onZoomDay: (date: Date, origin: Origin) => void;
  onOne: (instructorId: string, origin: Origin) => void;
  onAll: (origin: Origin) => void;
  /** Tocco su un blocco (non «+N altre», che porta al Giorno da sé). */
  onBlock: (hit: BlockHit) => void;
  /** Chiave del blocco aperto nel pannello: rialzato in tutte le viste. */
  selectedKey: string | null;
  /** Passaggio del mouse su un blocco: il pannello precarica i suoi dati. */
  onHoverBlock?: (ids: string[], kind: GridBlock["kind"]) => void;
  /** Bozza ferma da disegnare (nuova guida, guida da spostare). */
  draft: Draft | null;
  /** Blocco che si sta spostando: resta al suo posto, sbiadito. */
  liftedKey: string | null;
  /** Blocco trascinato o allungato e lasciato altrove. */
  onDrop?: (hit: BlockHit, to: Slot, how: "move" | "resize") => void;
  /** Spazio vuoto toccato o disegnato: nuova bozza. */
  onDraw?: (slot: Slot) => void;
  /** La bozza ferma è stata trascinata o allungata. */
  onDraftChange?: (slot: Slot) => void;
};

export type BlockHit = {
  key: string;
  kind: GridBlock["kind"];
  ids: string[];
  instructorId: string;
  day: string;
  /** Minuti dalla mezzanotte del blocco toccato (per «Sposta»). */
  startMin: number;
  endMin: number;
  title: string;
  /** Guida di un collega per l'istruttore semplice: niente «Sposta». */
  locked?: boolean;
};

/** Un posto nella griglia: istruttore, giorno (AAAA-MM-GG), minuti. */
export type Slot = { instructorId: string; day: string; startMin: number; endMin: number };
export const sameSlot = (a: Slot, b: Slot) => a.instructorId === b.instructorId && a.day === b.day && a.startMin === b.startMin && a.endMin === b.endMin;

/** Bozza grigia ferma (nuova guida o guida da spostare). */
export type Draft = Slot & { title: string; /** colonna fissa: esami ed eventi si spostano solo nel proprio istruttore */ lock?: string | null };

/** Cosa si può trascinare: guide, gruppi, esami con orario, eventi bloccanti di un giorno. */
const MOVABLE = new Set<GridBlock["kind"]>(["guida", "proposta", "attesa", "gruppo", "esame", "blocco", "teoria"]);
const SNAP = 15;

/** Il blocco del DOM → cosa è, dove sta, quando. */
function hitOf(el: HTMLElement): BlockHit {
  const [instructorId = "", dayKey = ""] = (el.parentElement?.dataset.cell ?? "").split("|");
  return {
    key: el.dataset.key!,
    kind: el.dataset.kind as GridBlock["kind"],
    ids: (el.dataset.ids ?? "").split(",").filter(Boolean),
    instructorId,
    day: dayKey,
    startMin: Number(el.dataset.s ?? 0),
    endMin: Number(el.dataset.e ?? 0),
    title: el.dataset.t ?? "",
    locked: el.dataset.locked === "1",
  };
}

/** Finito un gesto la vista scivola sulla colonna intera più vicina, poi torna ad agganciarsi da sé. */
function settle(v: HTMLElement) {
  // le colonne non sono a passo costante: fra i giorni c'è un respiro
  const zero = v.getBoundingClientRect().left + HCW - v.scrollLeft;
  let near = 0;
  for (const c of v.querySelectorAll<HTMLElement>("[data-cell]")) {
    const x = c.getBoundingClientRect().left - zero;
    if (Math.abs(x - v.scrollLeft) < Math.abs(near - v.scrollLeft)) near = x;
  }
  const left = Math.min(v.scrollWidth - v.clientWidth, near);
  const done = () => v.classList.remove(s.free);
  if (Math.abs(left - v.scrollLeft) < 1) return done();
  v.scrollTo({ left, behavior: "smooth" });
  window.setTimeout(done, 500);
}

/** Larghezza del pannello laterale: il blocco toccato non deve finirci sotto. */
const PANEL_W = 440;

export function Grid({ view, model, weekDays, day, oneId, now, onZoomDay, onOne, onAll, onBlock, selectedKey, onHoverBlock, draft, liftedKey, onDrop, onDraw, onDraftChange, zoom = 1, onZoom, stepZoom, details = 0 }: GridProps) {
  HH = Math.round(HOUR_PX * zoom);
  DETAILS = details;
  const refs = {
    day: React.useRef<HTMLDivElement>(null),
    week: React.useRef<HTMLDivElement>(null),
    one: React.useRef<HTMLDivElement>(null),
  };
  const prev = React.useRef<GridView | null>(null);
  const origin = React.useRef<Origin | null>(null);
  const h0 = model?.h0 ?? 7;
  const today = ymd(now);

  // callback stabili: le viste sono memo e non si ridisegnano a ogni render della pagina
  const latest = React.useRef({ onZoomDay, onOne, onAll, onBlock, onHoverBlock, onDrop, onDraw, onDraftChange, draft, h0, h1: model?.h1 ?? 21, view });
  latest.current = { onZoomDay, onOne, onAll, onBlock, onHoverBlock, onDrop, onDraw, onDraftChange, draft, h0, h1: model?.h1 ?? 21, view };
  /** Dopo un gesto il clic che segue non apre niente. */
  const suppressClick = React.useRef(false);
  const remember = (e: React.MouseEvent, el: HTMLElement | null) => {
    const r = el?.getBoundingClientRect();
    origin.current = r ? { x: e.clientX - r.left, y: e.clientY - r.top } : null;
    return { x: e.clientX, y: e.clientY };
  };
  const zoomFromWeek = React.useCallback((d: Date, e: React.MouseEvent) => latest.current.onZoomDay(d, remember(e, refs.week.current)), []); // eslint-disable-line react-hooks/exhaustive-deps
  const zoomFromOne = React.useCallback((d: Date, e: React.MouseEvent) => latest.current.onZoomDay(d, remember(e, refs.one.current)), []); // eslint-disable-line react-hooks/exhaustive-deps
  const oneFromWeek = React.useCallback((id: string, e: React.MouseEvent) => latest.current.onOne(id, remember(e, refs.week.current)), []); // eslint-disable-line react-hooks/exhaustive-deps
  const oneFromDay = React.useCallback((id: string, e: React.MouseEvent) => latest.current.onOne(id, remember(e, refs.day.current)), []); // eslint-disable-line react-hooks/exhaustive-deps
  const allFromOne = React.useCallback((e: React.MouseEvent) => latest.current.onAll(remember(e, refs.one.current)), []); // eslint-disable-line react-hooks/exhaustive-deps

  const perDay = model?.columns.length ?? 0;
  const commit = model ? isCommitments(model.columns) : false;
  const weekCount = weekDays.length;
  /* colonne sempre intere: la larghezza si adatta al contenitore (sul DOM, prima di ogni scorrimento) */
  React.useLayoutEffect(() => {
    const all: Array<[HTMLDivElement, number, number, number]> = [
      [refs.day.current!, CW_DAY, 0, commit ? 1 : 0],
      [refs.week.current!, CW_WEEK, perDay, commit ? weekCount : 0],
      [refs.one.current!, CW_ONE, 0, 0],
    ];
    const fit = () => all.forEach(([el, min, n, total]) => fitColumns(el, min, n, total));
    fit();
    const ro = new ResizeObserver(fit);
    all.forEach(([el]) => ro.observe(el));
    return () => ro.disconnect();
  }, [perDay, commit, weekCount]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Zoom in corso (gesto o scatto al livello): niente trascinamenti finché la griglia non è ferma. */
  const zooming = useHourZoom({ refs, view, committed: HH, onZoom, stepZoom });

  /* tocco su un blocco: un solo ascoltatore per vista, niente handler per blocco */
  const onViewClick = React.useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (suppressClick.current) {
      suppressClick.current = false;
      return;
    }
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-key]");
    if (!el) return;
    const kind = el.dataset.kind as GridBlock["kind"];
    const dayKey = el.parentElement?.dataset.cell?.split("|")[1] ?? "";
    if (kind === "altre") {
      const [y, m, d] = dayKey.split("-").map(Number);
      latest.current.onZoomDay(new Date(y, m - 1, d), remember(e, e.currentTarget));
      return;
    }
    // il blocco non resta sotto il pannello: la vista scorre quanto basta
    const v = e.currentTarget;
    const r = el.getBoundingClientRect();
    const limit = window.innerWidth - PANEL_W - 24;
    if (r.right > limit) {
      // a colonne intere, come lo scorrimento a mano
      const cw = el.parentElement?.offsetWidth || 1;
      v.scrollBy({ left: Math.ceil((r.right - limit + 24) / cw) * cw, behavior: "smooth" });
    }
    latest.current.onBlock(hitOf(el));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── gesti (src/agenda.html): trascina, allunga, disegna; bozza sul DOM durante il gesto ── */
  const onViewPointerDown = React.useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || e.pointerType === "touch" || zooming.current) return;
    const viewEl = e.currentTarget;
    const target = e.target as HTMLElement;
    const L = latest.current;
    const H0 = L.h0 * 60;
    const H1 = L.h1 * 60;
    const x0 = e.clientX;
    const y0 = e.clientY;
    const minAt = (col: HTMLElement, y: number) => H0 + ((y - col.getBoundingClientRect().top) / HH) * 60;
    const q = (m: number) => Math.round(m / SNAP) * SNAP;
    const cellOf = (col: HTMLElement) => {
      const [instructorId, dayKey] = (col.dataset.cell ?? "|").split("|");
      return { instructorId, day: dayKey };
    };
    const colAt = (x: number, y: number, lock: string | null) =>
      document
        .elementsFromPoint(x, y)
        .find((n): n is HTMLElement => n instanceof HTMLElement && !!n.dataset.cell && viewEl.contains(n) && (!lock || n.dataset.cell.startsWith(`${lock}|`))) ?? null;

    let ghost: HTMLDivElement | null = null;
    const place = (col: HTMLElement, s0: number, f0: number, title: string) => {
      if (!ghost) {
        ghost = document.createElement("div");
        ghost.className = cn(s.ev, s.draft, s.draftLive);
        ghost.innerHTML = `<div class="${s.evN}"></div><div class="${cn(s.evS, s.num)}"></div>`;
      }
      if (ghost.parentElement !== col) col.appendChild(ghost);
      ghost.style.top = `${((s0 - H0) / 60) * HH + 1}px`;
      ghost.style.height = `${((f0 - s0) / 60) * HH - 3}px`;
      ghost.classList.toggle(s.short, f0 - s0 <= 30);
      ghost.classList.toggle(s.tiny, ((f0 - s0) / 60) * HH - 3 < 26);
      (ghost.children[0] as HTMLElement).textContent = title;
      const range = `${hm(s0)} – ${hm(f0)}`;
      (ghost.children[1] as HTMLElement).textContent = viewEl === refs.week.current ? tightRange(range) : range;
    };

    /* scorrimento automatico vicino ai bordi */
    let raf = 0;
    let last: { x: number; y: number } | null = null;
    let onTick: (() => void) | null = null;
    const tick = () => {
      if (last) {
        const r = viewEl.getBoundingClientRect();
        const dx = last.x > r.right - 48 ? 12 : last.x < r.left + HCW + 32 ? -12 : 0;
        const dy = last.y > r.bottom - 40 ? 10 : last.y < r.top + 116 ? -10 : 0;
        if (dx || dy) {
          viewEl.scrollBy(dx, dy);
          onTick?.();
        }
      }
      raf = requestAnimationFrame(tick);
    };
    const run = (move: (x: number, y: number) => void, done: (started: boolean) => void, cursor: "grabbing" | "ns-resize", threshold = 4) => {
      let started = false;
      const mv = (pe: PointerEvent) => {
        if (!started) {
          if (Math.hypot(pe.clientX - x0, pe.clientY - y0) < threshold) return;
          started = true;
          document.body.style.cursor = cursor;
          document.body.classList.add(s.gesturing);
          viewEl.classList.add(s.free);
          raf = requestAnimationFrame(tick);
        }
        last = { x: pe.clientX, y: pe.clientY };
        onTick = () => last && move(last.x, last.y);
        move(pe.clientX, pe.clientY);
      };
      const up = () => {
        window.removeEventListener("pointermove", mv);
        window.removeEventListener("pointerup", up);
        window.removeEventListener("pointercancel", up);
        cancelAnimationFrame(raf);
        document.body.style.cursor = "";
        document.body.classList.remove(s.gesturing);
        if (started) {
          suppressClick.current = true;
          settle(viewEl);
        }
        done(started);
        ghost?.remove();
      };
      window.addEventListener("pointermove", mv);
      window.addEventListener("pointerup", up);
      window.addEventListener("pointercancel", up);
    };

    /* 1. la bozza ferma: si trascina o si allunga */
    const draftEl = target.closest<HTMLElement>("[data-draft]");
    const d = L.draft;
    if (draftEl && d) {
      e.preventDefault();
      const resize = target.dataset.rz === "1";
      const col0 = draftEl.parentElement as HTMLElement;
      const dur = d.endMin - d.startMin;
      const grab = minAt(col0, y0) - d.startMin;
      let cur: Slot = d;
      run(
        (x, y) => {
          draftEl.style.visibility = "hidden";
          if (resize) {
            const f = Math.max(d.startMin + SNAP, Math.min(H1, q(minAt(col0, y))));
            cur = { ...d, endMin: f };
            place(col0, d.startMin, f, d.title);
            return;
          }
          const col = colAt(x, y, d.lock ?? null) ?? (ghost?.parentElement as HTMLElement | null) ?? col0;
          const st = Math.max(H0, Math.min(H1 - dur, q(minAt(col, y) - grab)));
          cur = { ...cellOf(col), startMin: st, endMin: st + dur };
          place(col, st, st + dur, d.title);
        },
        (started) => {
          draftEl.style.visibility = "";
          if (started && !sameSlot(cur, d)) latest.current.onDraftChange?.(cur);
        },
        resize ? "ns-resize" : "grabbing",
      );
      return;
    }

    /* 2. un blocco: si trascina (anche in un'altra colonna) o si allunga dal bordo basso */
    const evEl = target.closest<HTMLElement>("[data-key]");
    if (evEl) {
      if (evEl.dataset.move !== "1") return;
      const hit = hitOf(evEl);
      const col0 = evEl.parentElement as HTMLElement;
      const resize = target.dataset.rz === "1";
      const s0 = hit.startMin;
      const f0 = hit.endMin;
      const dur = f0 - s0;
      const grab = minAt(col0, y0) - s0;
      const lock = hit.kind === "esame" || hit.kind === "blocco" || hit.kind === "teoria" ? hit.instructorId : null;
      let cur: Slot = { instructorId: hit.instructorId, day: hit.day, startMin: s0, endMin: f0 };
      const from = cur;
      const lifted = viewEl.querySelectorAll<HTMLElement>(`[data-key="${CSS.escape(hit.key)}"]`);
      run(
        (x, y) => {
          lifted.forEach((x2) => x2.classList.add(s.lifted));
          if (resize) {
            const f = Math.max(s0 + SNAP, Math.min(H1, q(minAt(col0, y))));
            cur = { ...from, endMin: f };
            place(col0, s0, f, hit.title);
            return;
          }
          const col = colAt(x, y, lock) ?? (ghost?.parentElement as HTMLElement | null) ?? col0;
          const st = Math.max(H0, Math.min(H1 - dur, q(minAt(col, y) - grab)));
          cur = { ...cellOf(col), startMin: st, endMin: st + dur };
          place(col, st, st + dur, hit.title);
        },
        (started) => {
          if (!started) return;
          if (sameSlot(cur, from)) {
            lifted.forEach((x2) => x2.classList.remove(s.lifted));
            return;
          }
          latest.current.onDrop?.(hit, cur, resize ? "resize" : "move");
        },
        resize ? "ns-resize" : "grabbing",
      );
      return;
    }

    /* 3. spazio vuoto: tocco = un'ora, trascina in giù = disegna */
    const col = target.closest<HTMLElement>("[data-cell]");
    if (!col || !viewEl.contains(col) || col.classList.contains(s.holiday)) return;
    const s0 = Math.max(H0, Math.min(H1 - 30, Math.floor(minAt(col, y0) / SNAP) * SNAP));
    let f = s0 + 60;
    run(
      (_x, y) => {
        f = Math.max(s0 + 30, Math.min(H1, q(minAt(col, y))));
        place(col, s0, f, "Nuova guida");
      },
      (started) => {
        if (!started) f = Math.min(H1, s0 + 60);
        suppressClick.current = true;
        latest.current.onDraw?.({ ...cellOf(col), startMin: s0, endMin: f });
      },
      "ns-resize",
    );
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const hovered = React.useRef<string | null>(null);
  const onViewOver = React.useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-key]");
    const key = el?.dataset.key ?? null;
    if (!el || key === hovered.current) return;
    hovered.current = key;
    latest.current.onHoverBlock?.((el.dataset.ids ?? "").split(",").filter(Boolean), el.dataset.kind as GridBlock["kind"]);
  }, []);

  /* blocco aperto: si alza, classe sul DOM, così il tocco non ridisegna le colonne */
  React.useLayoutEffect(() => {
    const roots = [refs.day.current, refs.week.current, refs.one.current];
    for (const r of roots) r?.querySelectorAll(`.${s.sel}, .${s.lifted}`).forEach((x) => x.classList.remove(s.sel, s.lifted));
    if (liftedKey) for (const r of roots) r?.querySelectorAll<HTMLElement>(`[data-key="${CSS.escape(liftedKey)}"]`).forEach((x) => x.classList.add(s.lifted));
    else if (selectedKey) for (const r of roots) r?.querySelectorAll<HTMLElement>(`[data-key="${CSS.escape(selectedKey)}"]`).forEach((x) => x.classList.add(s.sel));
  }); // ogni render: i blocchi possono essere arrivati o cambiati

  /* dove si apre una vista: sull'ora attuale (o le 8) e, in settimana, su oggi */
  const scrollHome = React.useCallback(
    (v: GridView, horizontal = true) => {
      const el = refs[v].current;
      if (!el || !model) return;
      const nowMin = now.getHours() * 60 + now.getMinutes();
      const todayShown = v === "day" ? ymd(day) === today : weekDays.some((d) => d.ymd === today);
      el.scrollTop =
        todayShown && nowMin >= model.h0 * 60 && nowMin <= model.h1 * 60
          ? Math.max(0, ((nowMin - model.h0 * 60) / 60) * HH - el.clientHeight / 3)
          : Math.max(0, (8 - model.h0) * HH - 16);
      if (horizontal && v === "week") {
        const g = el.querySelector<HTMLElement>(`[data-day="${today}"]`);
        el.scrollLeft = g ? g.offsetLeft - HCW : 0;
      }
    },
    [model, now, day, today, weekDays], // eslint-disable-line react-hooks/exhaustive-deps
  );

  /* cambio vista: zoom dal punto toccato (src/agenda.html `go`) */
  React.useLayoutEffect(() => {
    const all = (["day", "week", "one"] as const).map((k) => refs[k].current!);
    const to = refs[view].current!;
    const fromKey = prev.current;
    prev.current = view;
    if (!fromKey) {
      for (const el of all) if (el !== to) el.classList.add(s.viewHidden, s.zoomIn);
      return;
    }
    if (fromKey === view) return;
    const from = refs[fromKey].current!;
    const deeper = view === "day" || (view === "one" && fromKey === "week");
    const o = origin.current;
    origin.current = null;
    const tOrigin = o ? `${o.x}px ${o.y}px` : "50% 30%";
    from.style.transformOrigin = to.style.transformOrigin = tOrigin;
    for (const el of all) if (el !== from && el !== to) el.classList.add(s.viewHidden);
    from.classList.remove(s.zoomIn, s.zoomOut);
    to.classList.remove(s.zoomIn, s.zoomOut);
    to.classList.add(deeper ? s.zoomIn : s.zoomOut);
    void to.offsetWidth;
    from.classList.add(s.viewHidden, deeper ? s.zoomOut : s.zoomIn);
    to.classList.remove(s.viewHidden, s.zoomIn, s.zoomOut);
    scrollHome(view);
  }, [view]); // eslint-disable-line react-hooks/exhaustive-deps

  /* primo arrivo dei dati e cambio di settimana: si torna su oggi / sull'ora */
  const homed = React.useRef<string | null>(null);
  const weekKey = model?.days[0]?.ymd ?? null;
  React.useLayoutEffect(() => {
    // finché le colonne non ci sono la griglia non scorre: segnarla come «a posto» lasciava la settimana su lunedì
    if (!model?.columns.length || !weekKey) return;
    const first = homed.current === null;
    if (homed.current === weekKey) return;
    homed.current = weekKey;
    for (const v of ["day", "week", "one"] as const) {
      if (first) scrollHome(v);
      else if (v === "week") {
        const el = refs.week.current;
        const g = el?.querySelector<HTMLElement>(`[data-day="${today}"]`);
        if (el) el.scrollLeft = g ? g.offsetLeft - HCW : 0;
      }
    }
  }, [weekKey, model]); // eslint-disable-line react-hooks/exhaustive-deps

  const cols = model?.columns ?? [];
  // le viste non lo leggono: serve a ridisegnarle quando cambiano le ore o il livello
  const H = ((model?.h1 ?? 21) - h0) * HH;

  return (
    <>
      <div ref={refs.week} className={s.view} onClick={onViewClick} onPointerDown={onViewPointerDown} onPointerOver={onViewOver}>
        <WeekView D={details} model={model} days={weekDays} today={today} now={now} H={H} draft={draft}
          onZoom={zoomFromWeek} onOne={oneFromWeek} />
      </div>
      <div ref={refs.day} className={s.view} onClick={onViewClick} onPointerDown={onViewPointerDown} onPointerOver={onViewOver}>
        <DayView D={details} model={model} day={day} today={today} now={now} H={H} draft={draft}
          onOne={oneFromDay} />
      </div>
      <div ref={refs.one} className={s.view} onClick={onViewClick} onPointerDown={onViewPointerDown} onPointerOver={onViewOver}>
        <OneView D={details} model={model} days={weekDays} id={oneId ?? cols[0]?.id ?? null} today={today} now={now} H={H} draft={draft}
          onZoom={zoomFromOne} onAll={allFromOne} />
      </div>
    </>
  );
}

/* ── zoom delle ore: pinch sul trackpad, ctrl/cmd + rotella, − / + ─────── */

const MIN_HOUR = HOUR_LEVELS[0];
const MAX_HOUR = HOUR_LEVELS[HOUR_LEVELS.length - 1];
/** Quanto può valere un solo evento di rotella: uno scatto del mouse = un livello, il pinch resta fine. */
const WHEEL_CAP = 18;
/** La rotella non dice quando finisce: dopo questa pausa la griglia si aggancia. */
const WHEEL_IDLE = 140;
const SNAP_MS = 200;

/**
 * Durante il gesto si scrive solo `--hh` sulla griglia in vista (al più una volta per fotogramma) e lo
 * scorrimento che tiene ferma l'ora sotto il puntatore. Al rilascio si scivola sul livello più vicino e
 * solo allora React ridisegna i blocchi, già alla misura giusta.
 */
function useHourZoom({
  refs,
  view,
  committed,
  onZoom,
  stepZoom,
}: {
  refs: Record<GridView, React.RefObject<HTMLDivElement | null>>;
  view: GridView;
  committed: number;
  onZoom?: (zoom: number) => void;
  stepZoom?: React.MutableRefObject<((dir: 1 | -1) => void) | null>;
}) {
  const busy = React.useRef(false);
  const last = React.useRef({ committed, onZoom });
  last.current = { committed, onZoom };
  React.useEffect(() => {
    const viewEl = refs[view].current;
    const cal = viewEl?.firstElementChild as HTMLElement | null;
    if (!viewEl || !cal) return;
    let hh = 0;
    /** Livello verso cui si sta scivolando (i tocchi ripetuti su + partono da lì). */
    let target: number | null = null;
    /** Punto fermo: `y` nel riquadro, `hour` l'ora che ci sta sotto. */
    let anchor = { y: 0, hour: 0 };
    let raf = 0;
    let idle = 0;

    const headH = () => (cal.firstElementChild as HTMLElement).offsetHeight;
    const hold = (y: number) => {
      anchor = { y, hour: (viewEl.scrollTop + y - headH()) / hh };
    };
    const paint = () => {
      const head = headH();
      cal.style.setProperty("--hh", `${hh}px`);
      viewEl.scrollTop = head + anchor.hour * hh - anchor.y;
    };
    const begin = (y: number) => {
      const fresh = !busy.current;
      if (fresh) {
        busy.current = true;
        hh = last.current.committed;
      }
      if (target !== null) {
        cancelAnimationFrame(raf);
        raf = 0;
        target = null;
      }
      if (fresh || Math.abs(y - anchor.y) > 2) hold(y);
    };
    const schedule = () => {
      raf ||= requestAnimationFrame(() => {
        raf = 0;
        paint();
      });
    };
    const glide = (to: number) => {
      window.clearTimeout(idle);
      cancelAnimationFrame(raf);
      target = to;
      const from = hh;
      let t0 = 0;
      const frame = (t: number) => {
        t0 ||= t;
        const k = Math.min(1, (t - t0) / SNAP_MS);
        hh = from + (to - from) * (1 - (1 - k) ** 3);
        paint();
        if (k < 1) {
          raf = requestAnimationFrame(frame);
          return;
        }
        raf = 0;
        target = null;
        busy.current = false;
        if (to !== last.current.committed) last.current.onZoom?.(to / HOUR_PX);
      };
      raf = requestAnimationFrame(frame);
    };
    const release = () => glide(nearestLevel(hh));
    const clamp = (px: number) => Math.min(MAX_HOUR, Math.max(MIN_HOUR, px));
    const yOf = (clientY: number) => clientY - viewEl.getBoundingClientRect().top;
    /** Un trascinamento in corso ha la precedenza. */
    const dragging = () => document.body.classList.contains(s.gesturing);

    // il pinch del trackpad arriva come rotella con ctrl (Chrome, Edge, Firefox)
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      if (dragging()) return;
      begin(yOf(e.clientY));
      const d = Math.max(-WHEEL_CAP, Math.min(WHEEL_CAP, e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY));
      hh = clamp(hh * Math.exp(-d / 100));
      schedule();
      window.clearTimeout(idle);
      idle = window.setTimeout(release, WHEEL_IDLE);
    };
    // Safari: il pinch ha i suoi eventi, con la scala dall'inizio del gesto
    let base = 0;
    const onGestureStart = (e: Event) => {
      e.preventDefault();
      base = 0;
      if (dragging()) return;
      begin(yOf((e as MouseEvent).clientY));
      base = hh;
    };
    const onGestureChange = (e: Event) => {
      e.preventDefault();
      if (!base) return;
      hh = clamp(base * (e as Event & { scale: number }).scale);
      schedule();
    };
    const onGestureEnd = (e: Event) => {
      e.preventDefault();
      if (base) release();
      base = 0;
    };
    viewEl.addEventListener("wheel", onWheel, { passive: false });
    // solo trackpad: al tocco il pinch resta quello del telefono
    const trackpad = window.matchMedia("(pointer: fine)").matches;
    if (trackpad) {
      viewEl.addEventListener("gesturestart", onGestureStart);
      viewEl.addEventListener("gesturechange", onGestureChange);
      viewEl.addEventListener("gestureend", onGestureEnd);
    }
    // − / +: resta ferma l'ora al centro
    if (stepZoom)
      stepZoom.current = (dir) => {
        const from = target ?? (busy.current ? hh : last.current.committed);
        begin((viewEl.clientHeight + headH()) / 2);
        glide(nextLevel(from, dir));
      };
    return () => {
      viewEl.removeEventListener("wheel", onWheel);
      viewEl.removeEventListener("gesturestart", onGestureStart);
      viewEl.removeEventListener("gesturechange", onGestureChange);
      viewEl.removeEventListener("gestureend", onGestureEnd);
      window.clearTimeout(idle);
      cancelAnimationFrame(raf);
      // vista cambiata a metà zoom: si torna alla misura salvata
      if (busy.current) cal.style.setProperty("--hh", `${last.current.committed}px`);
      busy.current = false;
    };
  }, [view]); // eslint-disable-line react-hooks/exhaustive-deps
  return busy;
}

/* ── pezzi comuni ─────────────────────────────────────────────────────── */

const nowMinOf = (d: Date) => d.getHours() * 60 + d.getMinutes();

function HourCol({ h0, h1, now }: { h0: number; h1: number; now: Date | null }) {
  const nowMin = now ? nowMinOf(now) : null;
  const showNow = nowMin !== null && nowMin >= h0 * 60 && nowMin <= h1 * 60;
  const labels = [];
  for (let x = h0 + 1; x < h1; x++) {
    if (showNow && Math.abs(x * 60 - nowMin!) < 18) continue;
    labels.push(
      <span key={x} className={s.num} style={{ top: vh((x - h0) * 60) }}>
        {x}:00
      </span>,
    );
  }
  return (
    <div className={s.hcol} style={{ height: vh((h1 - h0) * 60) }}>
      {labels}
      {showNow && (
        <span className={cn(s.num, s.nowT)} style={{ top: vh(nowMin! - h0 * 60) }}>
          {hm(nowMin!)}
        </span>
      )}
    </div>
  );
}

function NowLine({ h0, h1, now }: { h0: number; h1: number; now: Date }) {
  const m = nowMinOf(now);
  if (m < h0 * 60 || m > h1 * 60) return null;
  // al pixel intero: su una frazione il filo da 1,5 px cambierebbe spessore da un minuto all'altro
  const at = ((m - h0 * 60) / 60) * HH;
  return <div className={s.nowL} style={{ top: vh(m - h0 * 60, Math.round(at) - at) }} />;
}

// `H` non si legge: c'è perché il blocco si ridisegni quando cambia l'altezza delle righe
/* Righe in più nei blocchi: ogni riga 16 px, solo quelle che entrano intere. */
let DETAILS = 0;
const DETAIL_LINE = 16;
type Line = { text: string; moto?: "birilli" | "strada" };
function detailLines(b: GridBlock, room: number): Line[] {
  let n = Math.floor(room / DETAIL_LINE);
  if (n <= 0) return [];
  const lines: Line[] = [];
  // una riga sola: se è acceso, il veicolo viene prima di tutto
  if (n === 1 && DETAILS & 1 && b.vehicle) return [{ text: b.vehicle }];
  // Birilli / Strada: sempre, sulle guide moto col tipo impostato
  if (b.motoType) {
    lines.push({ text: MOTO_LESSON_TYPE_LABELS[b.motoType], moto: b.motoType });
    n -= 1;
  }
  if (!DETAILS || n <= 0) return lines;
  const rest: Line[] = [];
  if (DETAILS & 1 && b.vehicle) rest.push({ text: b.vehicle });
  if (DETAILS & 2) {
    const names = b.peopleList ?? (b.people ? [b.people] : []);
    // un allievo per riga; se non entrano tutti, l'ultima riga è «+N altri» (la nota viene dopo)
    const free = n - rest.length;
    if (names.length <= free) rest.push(...names.map((text) => ({ text })));
    else if (free > 0) {
      const shown = names.slice(0, free - 1);
      rest.push(...shown.map((text) => ({ text })), { text: `+${names.length - shown.length} ${names.length - shown.length === 1 ? "altro" : "altri"}` });
    }
  }
  if (DETAILS & 4 && b.note) rest.push({ text: b.note });
  return lines.concat(rest.slice(0, n));
}

// `H` e `D` non si leggono: ci sono perché il blocco si ridisegni quando cambiano altezza righe e righe in più
const Block = React.memo(function Block({ b, h0, compact }: { b: GridBlock; h0: number; compact: boolean; H: number; D: number }) {
  const from = Math.max(b.startMin, h0 * 60);
  const height = Math.max(18, ((b.endMin - from) / 60) * HH);
  const short = b.endMin - b.startMin <= 30;
  // sotto i 26 px non ci stanno due righe: solo il titolo, centrato, mai lettere tagliate a metà
  const tiny = height - 3 < 26;
  // spostabile: tipi che hanno un'azione per farlo, con un orario vero dentro un solo giorno
  const movable = !b.locked && MOVABLE.has(b.kind) && b.startMin > 0 && b.endMin < 24 * 60 && b.startLabel !== "Orario da definire";
  const lanes = b.lanes > 1;
  // sotto i 50 px due righe entrano solo coi margini stretti
  const tight = !short && height < 50;
  const text = compact ? 14 + 17 + 16 : 16 + 18 + 17;
  // veicolo acceso (blocco da un'ora): se coi margini stretti entra la sua riga, si stringono quelli
  let room = height - 3 - text;
  const wanted = DETAILS & 1 && b.vehicle ? (b.motoType ? 2 : 1) : 0;
  const squeeze = !short && !tight && Math.floor(room / DETAIL_LINE) < wanted && Math.floor((room + 6) / DETAIL_LINE) > Math.max(0, Math.floor(room / DETAIL_LINE));
  if (squeeze) room += 6;
  // l'avviso di conflitto (REG-1005) prende la prima riga libera, prima dei dettagli
  const warnLine = Boolean(b.warn) && !compact && !tiny && room >= DETAIL_LINE;
  const details = !tiny && !short ? detailLines(b, warnLine ? room - DETAIL_LINE : room) : [];
  // le righe che si aggiungono dopo lo zoom entrano in dissolvenza; quelle del primo disegno col blocco
  const shown = React.useRef(details.length);
  React.useEffect(() => {
    shown.current = details.length;
  }, [details.length]);
  const style: React.CSSProperties & { "--t"?: string; "--auto"?: string } = {
    top: vh(from - h0 * 60, 1),
    height: `max(15px, ${vh(b.endMin - from, -3)})`,
    ...(b.tint && !KIND_CLASS[b.kind] ? { background: vividColor(b.tint), "--t": b.tint } : null),
    ...(b.ring ? { "--auto": b.ring } : null),
    ...(lanes
      ? {
          left: `calc(var(--inset) + (100% - 2 * var(--inset)) * ${b.lane / b.lanes})`,
          width: `calc((100% - 2 * var(--inset)) / ${b.lanes} - 2px)`,
          right: "auto",
        }
      : null),
  };
  return (
    <div
      className={cn(s.ev, s.evIn, KIND_CLASS[b.kind], b.outside && s.kFuori, short && s.short, (tight || squeeze) && s.tight, tiny && s.tiny, b.ring && s.auto)}
      style={style}
      data-ids={b.appointmentIds.join(",") || undefined}
      data-key={b.baseKey}
      data-kind={b.kind}
      data-s={b.startMin}
      data-e={b.endMin}
      data-t={b.title}
      data-move={movable ? "1" : undefined}
      data-locked={b.locked ? "1" : undefined}
      role="button"
      tabIndex={-1}
      title={`${b.title} · ${b.range}${b.license ? ` · ${b.license}` : ""}${b.ring ? " · cambio automatico" : ""}${b.warn ? ` · ${b.warn}` : ""}`}
    >
      <div className={s.evN}>
        {b.warn && (compact || tiny || room < DETAIL_LINE) && <IcoWarn />}
        {b.examKind === "theory" && <IcoBook />}
        {compact ? b.titleShort : b.title}
      </div>
      {!tiny && <div className={cn(s.evS, compact ? (b.license?.length ?? 0) > 1 && s.evTag : s.num)}>{timeLine(b, compact)}</div>}
      {b.warn && !compact && !tiny && room >= DETAIL_LINE && (
        <div className={s.evWarn}>
          <IcoWarn />
          {b.warn}
        </div>
      )}
      {details.map((line, i) => (
        <div key={i} className={cn(s.evD, line.moto && s.evMoto, i >= shown.current && s.evDin)}>
          {line.moto && (line.moto === "birilli" ? <IcoCone /> : <IcoRoute />)}
          {line.text}
        </div>
      ))}
      {movable && <span className={s.rz} data-rz="1" />}
    </div>
  );
});

/** Il segno dell'esame di teoria (D7): stesso viola della guida, col libro. */
function IcoBook() {
  return (
    <svg className={s.evSign} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M3 5.5C5.5 4.5 8.5 4.5 12 6.5c3.5-2 6.5-2 9-1v13c-2.5-1-5.5-1-9 1-3.5-2-6.5-2-9-1z" />
      <path d="M12 6.5v13" />
    </svg>
  );
}

/** L'agenda «Impegni» (REG-1005) è un calendario classico: una colonna sola, senza volti in testata. */
const isCommitments = (cols: { id: string }[]) => cols.length === 1 && cols[0].id === COMMITMENTS_COLUMN;

function IcoWarn() {
  return (
    <svg className={s.evWarnI} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" aria-hidden>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7.5v5.5M12 16.5v.01" />
    </svg>
  );
}

const tightRange = (r: string) => r.replace(" – ", "–").replace(/(^|–)0(\d:)/g, "$1$2");

/** Riga dell'orario: sempre inizio – fine e patente; nelle colonne strette senza spazi né zero iniziale («9:00–9:50 · B»). */
function timeLine(b: GridBlock, compact: boolean) {
  const range = compact ? tightRange(b.range) : b.range;
  return b.license ? `${range}${compact ? "\u2009·\u2009" : " · "}${b.license}` : range;
}

const Col = React.memo(function Col({
  model,
  id,
  d,
  compact,
  H,
  draft,
}: {
  model: WeekModel | null;
  id: string;
  d: DayInfo;
  compact: boolean;
  H: number;
  D: number;
  /** Solo se la bozza sta in questa cella. */
  draft: Draft | null;
}) {
  const h0 = model?.h0 ?? 7;
  const h1 = model?.h1 ?? 21;
  const raw = model?.cells.get(`${id}|${d.ymd}`);
  const blocks = React.useMemo(() => capLanes(raw ?? [], compact ? 2 : 4), [raw, compact]);
  const off = model?.off?.get(`${id}|${d.ymd}`) ?? (model?.off ? [[0, 24 * 60] as [number, number]] : []);
  return (
    <div className={cn(s.col, d.holiday && s.holiday)} style={{ height: vh((h1 - h0) * 60) }} data-cell={`${id}|${d.ymd}`}>
      {!d.holiday &&
        off.map(([a, b]) => {
          const top = Math.max(a, h0 * 60);
          const bot = Math.min(b, h1 * 60);
          if (bot <= top) return null;
          return <div key={a} className={s.off} style={{ top: vh(top - h0 * 60), height: vh(bot - top) }} />;
        })}
      {blocks.map((b) => (
        <Block key={b.key} b={b} h0={h0} compact={compact} H={H} D={DETAILS} />
      ))}
      {draft && <DraftBlock d={draft} h0={h0} compact={compact} />}
    </div>
  );
});

/** La bozza grigia ferma: si trascina, si allunga dal bordo basso. */
function DraftBlock({ d, h0, compact }: { d: Draft; h0: number; compact: boolean }) {
  const tiny = ((d.endMin - d.startMin) / 60) * HH - 3 < 26;
  return (
    <div className={cn(s.ev, s.draft, d.endMin - d.startMin <= 30 && s.short, tiny && s.tiny)} style={{ top: vh(d.startMin - h0 * 60, 1), height: vh(d.endMin - d.startMin, -3) }} data-draft="1">
      <div className={s.evN}>{d.title}</div>
      {!tiny && <div className={cn(s.evS, s.num)}>{compact ? tightRange(`${hm(d.startMin)} – ${hm(d.endMin)}`) : `${hm(d.startMin)} – ${hm(d.endMin)}`}</div>}
      <span className={s.rz} data-rz="1" />
    </div>
  );
}

const draftIn = (draft: Draft | null, id: string, day: string) => (draft && draft.instructorId === id && draft.day === day ? draft : null);

/* ── Settimana con tutti ──────────────────────────────────────────────── */

const WeekView = React.memo(function WeekView({
  model,
  days,
  today,
  now,
  H,
  onZoom,
  onOne,
  draft,
}: {
  model: WeekModel | null;
  days: DayInfo[];
  today: string;
  now: Date;
  H: number;
  D: number;
  onZoom: (d: Date, e: React.MouseEvent) => void;
  onOne: (id: string, e: React.MouseEvent) => void;
  draft: Draft | null;
}) {
  const cols = model?.columns ?? [];
  const h0 = model?.h0 ?? 7;
  const h1 = model?.h1 ?? 21;
  return (
    <div className={cn(s.cal, s.wkv)} style={{ "--cw": `var(--fit, ${CW_WEEK}px)`, "--dgap": `${DAY_GAP}px`, "--hh": `${HH}px`, "--inset": "2px" } as React.CSSProperties}>
      <div className={s.chead}>
        <div className={s.corner} />
        {days.map((d) => {
          const note = d.holiday ?? d.note;
          return (
            <div key={d.ymd} className={cn(s.dg, isCommitments(cols) && s.dgFit, d.ymd === today && s.today)} data-day={d.ymd}>
              <div className={s.dl} onClick={(e) => onZoom(d.date, e)} role="button" aria-label={`Apri ${d.date.toLocaleDateString("it-IT", { weekday: "long", day: "numeric" })}`}>
                <span className={s.stick}>
                  <span className={s.dname}>{dayName(d.date, cols.length > 1)}</span>
                  <span className={cn(s.dnum, s.num)}>
                    <i>{d.date.getDate()}</i>
                  </span>
                  {note && <span className={s.dnote}>{note}</span>}
                </span>
              </div>
              {!isCommitments(cols) && (
                <div className={s.subs}>
                  {cols.map((c) => (
                    <button key={c.id} type="button" className={s.ih} onClick={(e) => onOne(c.id, e)}>
                      <Face name={c.name} color={c.color} />
                      <span className={s.ihName}>{firstName(c.name)}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className={s.cbody}>
        <HourCol h0={h0} h1={h1} now={null} />
        <div className={s.cols}>
          {days.map((d) => (
            <div key={d.ymd} className={s.dgBody}>
              {cols.map((c) => (
                <Col key={c.id} model={model} id={c.id} d={d} compact H={H} D={DETAILS} draft={draftIn(draft, c.id, d.ymd)} />
              ))}
              {d.ymd === today && <NowLine h0={h0} h1={h1} now={now} />}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
});

/* ── Giorno: una colonna per istruttore ───────────────────────────────── */

const DayView = React.memo(function DayView({
  model,
  day,
  today,
  now,
  H,
  onOne,
  draft,
}: {
  model: WeekModel | null;
  day: Date;
  today: string;
  now: Date;
  H: number;
  D: number;
  onOne: (id: string, e: React.MouseEvent) => void;
  draft: Draft | null;
}) {
  const cols = model?.columns ?? [];
  const h0 = model?.h0 ?? 7;
  const h1 = model?.h1 ?? 21;
  const key = ymd(day);
  const d = model?.days.find((x) => x.ymd === key) ?? { ymd: key, date: day, note: null, holiday: null };
  const isToday = key === today;
  return (
    <div className={s.cal} style={{ "--cw": `var(--fit, ${CW_DAY}px)`, "--hh": `${HH}px`, "--inset": "3px" } as React.CSSProperties}>
      {/* agenda Impegni: niente testata, il giorno è già nel titolo */}
      {!isCommitments(cols) && (
        <div className={s.chead}>
          <div className={s.corner} />
          {cols.map((c) => (
            <button key={c.id} type="button" className={s.ih} onClick={(e) => onOne(c.id, e)}>
              <Face name={c.name} color={c.color} />
              <span className={s.ihName}>{c.name}</span>
            </button>
          ))}
        </div>
      )}
      <div className={s.cbody}>
        <HourCol h0={h0} h1={h1} now={isToday ? now : null} />
        <div className={s.cols}>
          {cols.map((c) => (
            <Col key={c.id} model={model} id={c.id} d={d} compact={false} H={H} D={DETAILS} draft={draftIn(draft, c.id, d.ymd)} />
          ))}
          {isToday && <NowLine h0={h0} h1={h1} now={now} />}
        </div>
      </div>
    </div>
  );
});

/* ── Settimana di un istruttore ───────────────────────────────────────── */

const OneView = React.memo(function OneView({
  model,
  days,
  id,
  today,
  now,
  H,
  onZoom,
  onAll,
  draft,
}: {
  model: WeekModel | null;
  days: DayInfo[];
  id: string | null;
  today: string;
  now: Date;
  H: number;
  D: number;
  onZoom: (d: Date, e: React.MouseEvent) => void;
  onAll: (e: React.MouseEvent) => void;
  draft: Draft | null;
}) {
  const h0 = model?.h0 ?? 7;
  const h1 = model?.h1 ?? 21;
  const col = model?.columns.find((c) => c.id === id) ?? null;
  return (
    <div className={cn(s.cal, s.wkv, s.one)} style={{ "--cw": `var(--fit, ${CW_ONE}px)`, "--hh": `${HH}px`, "--inset": "2px" } as React.CSSProperties}>
      <div className={s.chead}>
        <div className={s.corner} />
        <div className={s.dg}>
          <div className={s.dl}>
            <span className={s.stick}>
              {col && <Face name={col.name} color={col.color} />}
              <b>{col?.name ?? ""}</b>
              <Btn className={s.allBtn} onClick={onAll}>Tutti gli istruttori</Btn>
            </span>
          </div>
          <div className={s.subs}>
            {days.map((d) => {
              const note = d.holiday ?? d.note;
              return (
                <button key={d.ymd} type="button" className={cn(s.ih, d.ymd === today && s.ihToday)} onClick={(e) => onZoom(d.date, e)}>
                  <span style={{ color: "var(--ink2)" }}>{dayName(d.date)}</span>
                  <i className={s.num}>{d.date.getDate()}</i>
                  {note && <small>{note}</small>}
                </button>
              );
            })}
          </div>
        </div>
      </div>
      <div className={s.cbody}>
        <HourCol h0={h0} h1={h1} now={null} />
        <div className={s.cols}>
          <div className={s.dgBody} style={{ flex: 1 }}>
            {days.map((d) => (
              <div key={d.ymd} className={s.oneDay}>
                {id && <Col model={model} id={id} d={d} compact={false} H={H} D={DETAILS} draft={draftIn(draft, id, d.ymd)} />}
                {d.ymd === today && <NowLine h0={h0} h1={h1} now={now} />}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
});
