"use client";

/**
 * Agenda v3, fase 7 — toolbar e fogli: Filtri alla Airbnb (con la
 * Visualizzazione dentro, salvati nel browser), ricerca, menu «…» (nota del
 * giorno, festivo, stampa, legenda, schermo intero, altezza righe). Le azioni
 * sono i dialoghi di oggi (`DayNoteDialog`, `HolidayModal`, `AgendaPrintDialog`,
 * `OutOfAvailabilitySheet`): qui cambia solo da dove si aprono.
 */

import * as React from "react";
import { cn } from "@/lib/utils";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { matchesPersonSearch } from "@/lib/autoscuole/people-search";
import {
  AGENDA_COLOR_EXCEPTIONS,
  DURATION_COLOR_ENTRIES,
  licenseLegendEntries,
} from "@/lib/autoscuole/agenda-color-criterion";
import type { AgendaPrintData } from "@/components/pages/Autoscuole/AgendaPrintDialog";
import { Btn, Check, IconBtn, Menu, MenuItem, MenuSep, Sheet, Switch, TextLink, styles as s } from "./kit";
import { hm, type GridBlock, type WeekModel } from "./model";
import type { AgendaSettings } from "./use-agenda-data";
import type { Boot } from "./panel-kit";

/* ── filtri ───────────────────────────────────────────────────────────── */

export type Filters = {
  offIns: string[];
  offTypes: string[];
  offStates: string[];
  offVeh: string[];
  cancelled: boolean;
  weekMode: "monday" | "rolling";
  /** getDay(): 0 = domenica. */
  days: number[];
  startHour: number;
  endHour: number;
  zoom: number;
};
export const DEFAULT_FILTERS: Filters = {
  offIns: [],
  offTypes: [],
  offStates: [],
  offVeh: [],
  cancelled: true,
  weekMode: "monday",
  days: [1, 2, 3, 4, 5, 6],
  startHour: 7,
  endHour: 21,
  zoom: 1,
};
const KEY = "reglo-agenda-v3-filters";
export function readFilters(): Filters {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return DEFAULT_FILTERS;
    const p = JSON.parse(raw) as Partial<Filters>;
    const arr = (v: unknown) => (Array.isArray(v) ? v.filter((x) => typeof x === "string") : []);
    const days = Array.isArray(p.days) ? p.days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6) : DEFAULT_FILTERS.days;
    const sh = Number.isInteger(p.startHour) ? Math.min(23, Math.max(0, p.startHour!)) : DEFAULT_FILTERS.startHour;
    const eh = Number.isInteger(p.endHour) ? Math.min(24, Math.max(sh + 1, p.endHour!)) : DEFAULT_FILTERS.endHour;
    return {
      offIns: arr(p.offIns),
      offTypes: arr(p.offTypes),
      offStates: arr(p.offStates),
      offVeh: arr(p.offVeh),
      cancelled: p.cancelled !== false,
      weekMode: p.weekMode === "rolling" ? "rolling" : "monday",
      days: days.length ? days : DEFAULT_FILTERS.days,
      startHour: sh,
      endHour: eh,
      zoom: typeof p.zoom === "number" && p.zoom >= 0.6 && p.zoom <= 1.6 ? p.zoom : 1,
    };
  } catch {
    return DEFAULT_FILTERS;
  }
}
export function saveFilters(f: Filters) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(f));
  } catch {
    /* navigazione privata: i filtri valgono finché resti nella pagina */
  }
}

/** Voci del filtro Tipo: le guide per tipo, poi esami, gruppi, eventi. */
export const TYPE_FILTERS = [
  { label: "Urbana", types: ["urbano"] },
  { label: "Extraurbana", types: ["extraurbano"] },
  { label: "Autostrada", types: ["autostrada"] },
  { label: "Notturna", types: ["notturna"] },
  { label: "Manovre", types: ["manovre"] },
  { label: "Parcheggio", types: ["parcheggio"] },
  { label: "Esame", kinds: ["esame"] },
  { label: "Gruppo", kinds: ["gruppo"] },
  { label: "Blocchi", kinds: ["blocco", "teoria"] },
] as const;
export const STATE_FILTERS = [
  { label: "In programma", status: ["scheduled", "confirmed", "proposal", "pending", "pending_review"] },
  { label: "Presente", status: ["checked_in"] },
  { label: "Completata", status: ["completed"] },
  { label: "Assente", status: ["no_show"] },
] as const;
const GUIDE = new Set(["guida", "proposta", "assente", "attesa", "rifiutata"]);

const filtersActive = (f: Filters) => f.offIns.length + f.offTypes.length + f.offStates.length + f.offVeh.length > 0 || !f.cancelled;
export const filterCount = (f: Filters) =>
  f.offIns.length + f.offTypes.length + f.offStates.length + f.offVeh.length + (f.cancelled ? 0 : 1) + (f.weekMode === "rolling" ? 1 : 0);

/**
 * Il modello con filtri e ricerca applicati. Le corsie restano quelle del
 * modello intero: un blocco nascosto lascia il suo spazio, così la griglia non
 * salta mentre si scrive nella ricerca.
 */
export function applyFilters(model: WeekModel, boot: Boot | null, f: Filters, query: string): WeekModel {
  const q = query.trim();
  const hours = (m: WeekModel) => {
    // le ore scelte, allargate se qualcosa esce di lì (come oggi)
    let lo = f.startHour * 60;
    let hi = f.endHour * 60;
    for (const list of m.cells.values())
      for (const b of list) {
        if (b.endMin - b.startMin >= 24 * 60 - 1) continue;
        lo = Math.min(lo, b.startMin);
        hi = Math.max(hi, b.endMin);
      }
    return { h0: Math.max(0, Math.floor(lo / 60)), h1: Math.min(24, Math.ceil(hi / 60)) };
  };
  if (!filtersActive(f) && !q) return { ...model, ...hours(model) };
  const byId = new Map((boot?.appointments ?? []).map((a) => [a.id, a]));
  const offTypes = TYPE_FILTERS.filter((t) => f.offTypes.includes(t.label));
  const offKinds = new Set<string>(offTypes.flatMap((t) => ("kinds" in t ? [...t.kinds] : [])));
  const offLesson = new Set<string>(offTypes.flatMap((t) => ("types" in t ? [...t.types] : [])));
  const offStatus = new Set<string>(STATE_FILTERS.filter((t) => f.offStates.includes(t.label)).flatMap((t) => [...t.status]));
  const offVeh = new Set(f.offVeh);
  const insMatch = new Set(q ? model.columns.filter((c) => matchesPersonSearch(c.name, q)).map((c) => c.id) : []);
  const columns = model.columns.filter((c) => !f.offIns.includes(c.id));
  const keep = (b: GridBlock, colId: string) => {
    if (offKinds.has(b.kind)) return false;
    if (b.kind === "annullata" && !f.cancelled) return false;
    const a = b.appointmentIds.length ? byId.get(b.appointmentIds[0]) : undefined;
    if (a && GUIDE.has(b.kind)) {
      const types = (a.types?.length ? a.types : [a.type]).filter((t) => t !== "guida");
      if (types.length && types.every((t) => offLesson.has(t))) return false;
      if (offStatus.has(a.status)) return false;
      if (a.vehicle?.id && offVeh.has(a.vehicle.id)) return false;
    }
    if (q && !insMatch.has(colId) && !matchesPersonSearch(b.title, q)) return false;
    return true;
  };
  const cells = new Map<string, GridBlock[]>();
  const seen = new Set<string>();
  for (const [k, list] of model.cells) {
    const colId = k.split("|")[0];
    const kept = list.filter((b) => keep(b, colId));
    cells.set(k, kept);
    if (!f.offIns.includes(colId)) for (const b of kept) if (b.kind !== "blocco" && b.kind !== "teoria") seen.add(b.baseKey);
  }
  const next = { ...model, columns, cells, count: seen.size };
  return { ...next, ...hours(next) };
}

/* ── foglio Filtri ────────────────────────────────────────────────────── */

const WEEKDAYS = [
  { d: 1, l: "Lun" },
  { d: 2, l: "Mar" },
  { d: 3, l: "Mer" },
  { d: 4, l: "Gio" },
  { d: 5, l: "Ven" },
  { d: 6, l: "Sab" },
  { d: 0, l: "Dom" },
];
const HOURS = Array.from({ length: 25 }, (_, h) => h);

export function FiltersSheet({
  open,
  onClose,
  value,
  onChange,
  instructors,
  vehicles,
  total,
}: {
  open: boolean;
  onClose: () => void;
  value: Filters;
  onChange: (f: Filters) => void;
  instructors: { id: string; name: string }[];
  vehicles: { id: string; name: string }[];
  total: number;
}) {
  const f = value;
  const set = (patch: Partial<Filters>) => onChange({ ...f, ...patch });
  const flip = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Filtri"
      wide
      footer={
        <>
          <TextLink onClick={() => onChange({ ...DEFAULT_FILTERS, zoom: f.zoom })}>Cancella tutto</TextLink>
          <Btn variant="primary" size="lg" onClick={onClose}>
            {total === 1 ? "Mostra 1 guida" : `Mostra ${total} guide`}
          </Btn>
        </>
      }
    >
      <div className={s.fsec}>
        <h3>Istruttori</h3>
        <div className={s.grid2}>
          {instructors.map((i) => (
            <Check key={i.id} face={{ name: i.name }} checked={!f.offIns.includes(i.id)} onChange={() => set({ offIns: flip(f.offIns, i.id) })}>
              {i.name}
            </Check>
          ))}
        </div>
      </div>
      <div className={s.fsec}>
        <h3>Tipo di guida</h3>
        <div className={s.grid3}>
          {TYPE_FILTERS.map((t) => (
            <Check key={t.label} checked={!f.offTypes.includes(t.label)} onChange={() => set({ offTypes: flip(f.offTypes, t.label) })}>
              {t.label}
            </Check>
          ))}
        </div>
      </div>
      <div className={s.fsec}>
        <h3>Stato</h3>
        <div className={s.grid2}>
          {STATE_FILTERS.map((t) => (
            <Check key={t.label} checked={!f.offStates.includes(t.label)} onChange={() => set({ offStates: flip(f.offStates, t.label) })}>
              {t.label}
            </Check>
          ))}
        </div>
        <div style={{ marginTop: 8 }}>
          <Switch checked={f.cancelled} onChange={(v) => set({ cancelled: v })}>
            Mostra le guide annullate
          </Switch>
        </div>
      </div>
      {vehicles.length > 0 && (
        <div className={s.fsec}>
          <h3>Veicoli</h3>
          <div className={s.grid2}>
            {vehicles.map((v) => (
              <Check key={v.id} checked={!f.offVeh.includes(v.id)} onChange={() => set({ offVeh: flip(f.offVeh, v.id) })}>
                {v.name}
              </Check>
            ))}
          </div>
        </div>
      )}
      <div className={s.fsec}>
        <h3>Visualizzazione</h3>
        <p className={s.lbl} style={{ fontWeight: 500 }}>
          Settimana
        </p>
        <div style={{ maxWidth: 420 }}>
          <SegmentedControl
            fluid
            className={s.segLg}
            value={f.weekMode}
            onChange={(v) => set({ weekMode: v })}
            options={[
              { value: "monday", label: "Da lunedì" },
              { value: "rolling", label: "7 giorni da oggi" },
            ]}
          />
        </div>
        <p className={s.lbl} style={{ fontWeight: 500, marginTop: 28 }}>
          Giorni
        </p>
        <div className={s.days}>
          {WEEKDAYS.map(({ d, l }) => {
            const on = f.days.includes(d);
            return (
              <button
                key={l}
                type="button"
                className={cn(s.day, on && s.dayOn)}
                aria-pressed={on}
                onClick={() => set({ days: on ? (f.days.length > 1 ? f.days.filter((x) => x !== d) : f.days) : [...f.days, d] })}
              >
                {l}
              </button>
            );
          })}
        </div>
        <p className={s.lbl} style={{ fontWeight: 500, marginTop: 28 }}>
          Orario
        </p>
        <div className={s.two} style={{ maxWidth: 420 }}>
          <label className={s.field}>
            <span className={s.muted}>Dalle</span>
            <select value={f.startHour} onChange={(e) => set({ startHour: Number(e.target.value), endHour: Math.max(f.endHour, Number(e.target.value) + 1) })}>
              {HOURS.slice(0, 24).map((h) => (
                <option key={h} value={h}>
                  {hm(h * 60)}
                </option>
              ))}
            </select>
          </label>
          <label className={s.field}>
            <span className={s.muted}>Alle</span>
            <select value={f.endHour} onChange={(e) => set({ endHour: Number(e.target.value) })}>
              {HOURS.filter((h) => h > f.startHour).map((h) => (
                <option key={h} value={h}>
                  {hm(h * 60)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className={s.who}>Le guide fuori da questo orario allargano comunque la griglia.</p>
      </div>
    </Sheet>
  );
}

/* ── menu «…» ─────────────────────────────────────────────────────────── */

const mIco = (d: React.ReactNode) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {d}
  </svg>
);

export function AgendaMenu({
  open,
  onClose,
  anchor,
  zoom,
  onZoom,
  onDayNote,
  onHoliday,
  onPrint,
  onLegend,
  onFullscreen,
  fullscreen,
}: {
  open: boolean;
  onClose: () => void;
  anchor: React.RefObject<HTMLElement | null>;
  zoom: number;
  onZoom: (z: number) => void;
  onDayNote: () => void;
  onHoliday: () => void;
  onPrint: () => void;
  onLegend: () => void;
  onFullscreen: () => void;
  fullscreen: boolean;
}) {
  const go = (fn: () => void) => () => {
    onClose();
    fn();
  };
  const pct = Math.round(zoom * 100);
  return (
    <Menu open={open} onClose={onClose} anchor={anchor}>
      <MenuItem icon={mIco(<path d="M6 4h9l3 3v13H6zM9 10h6M9 14h6" />)} sub="Un promemoria in testa al giorno" onClick={go(onDayNote)}>
        Nota del giorno
      </MenuItem>
      <MenuItem icon={mIco(<><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M4 10h16M9 3v4M15 3v4" /></>)} sub="Chiude uno o più giorni" onClick={go(onHoliday)}>
        Segna festivo
      </MenuItem>
      <MenuItem icon={mIco(<path d="M7 9V4h10v5M7 17H5v-7h14v7h-2M7 14h10v6H7z" />)} sub="L'agenda com'è a schermo o solo gli esami" onClick={go(onPrint)}>
        Stampa
      </MenuItem>
      <MenuItem icon={mIco(<><circle cx="8" cy="8" r="3" /><circle cx="16" cy="16" r="3" /><path d="M14 6h6M4 18h6" /></>)} onClick={go(onLegend)}>
        Legenda colori
      </MenuItem>
      <MenuSep />
      <MenuItem icon={mIco(<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />)} onClick={go(onFullscreen)}>
        {fullscreen ? "Esci da schermo intero" : "Schermo intero"}
      </MenuItem>
      <MenuItem
        icon={mIco(<path d="M12 4v16M8 8l4-4 4 4M8 16l4 4 4-4" />)}
        trailing={
          <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
            <IconBtn label="Righe più basse" style={{ width: 36, height: 36 }} disabled={pct <= 60} onClick={() => onZoom(Math.max(0.6, Math.round((zoom - 0.1) * 10) / 10))}>
              −
            </IconBtn>
            <span className={s.num} style={{ width: 44, textAlign: "center" }}>
              {pct}%
            </span>
            <IconBtn label="Righe più alte" style={{ width: 36, height: 36 }} disabled={pct >= 160} onClick={() => onZoom(Math.min(1.6, Math.round((zoom + 0.1) * 10) / 10))}>
              +
            </IconBtn>
          </span>
        }
      >
        Altezza righe
      </MenuItem>
    </Menu>
  );
}

/* ── legenda: le voci di «Aspetto agenda» coi colori scelti ──────────── */

export function LegendSheet({ open, onClose, settings }: { open: boolean; onClose: () => void; settings: AgendaSettings | null }) {
  const criterion = settings?.agendaColorCriterion ?? "durata";
  const overrides = (settings?.agendaColorOverrides ?? {}) as { durata?: Record<string, string>; patente?: Record<string, string>; eccezioni?: Record<string, string> };
  const exceptions = (settings?.agendaColorExceptions ?? {}) as Record<string, boolean>;
  const rows =
    criterion === "patente"
      ? licenseLegendEntries(overrides.patente).map((r) => ({ key: r.entry.key, label: r.label, hex: r.overrideHex ?? r.entry.bgHex }))
      : DURATION_COLOR_ENTRIES.map((e) => ({ key: e.key, label: e.label, hex: overrides.durata?.[e.key] ?? e.bgHex }));
  const exc = AGENDA_COLOR_EXCEPTIONS.filter((x) => x.criteria.includes(criterion) && exceptions[x.key]);
  const sw = (hex: string) => <span className={s.swatch} style={{ background: hex }} />;
  return (
    <Sheet open={open} onClose={onClose}>
      <h2 className={s.stitle}>Legenda colori</h2>
      <p className={s.scall}>{criterion === "patente" ? "Le guide hanno il colore della patente." : "Le guide hanno il colore della durata."}</p>
      <div className={s.list} style={{ marginTop: 16 }}>
        {rows.map((r) => (
          <div key={r.key} className={s.it} style={{ cursor: "default" }}>
            {sw(r.hex)}
            <span className={s.grow}>{r.label}</span>
          </div>
        ))}
        {exc.map((x) => (
          <div key={x.key} className={s.it} style={{ cursor: "default" }}>
            {sw(overrides.eccezioni?.[x.key] ?? x.entry.bgHex)}
            <span className={s.grow}>
              {x.entry.label}
              <small>Vince sul colore della guida</small>
            </span>
          </div>
        ))}
      </div>
      <p className={s.who}>Criterio e colori si cambiano in Impostazioni → Aspetto.</p>
    </Sheet>
  );
}

/* ── stampa: le colonne in vista, coi blocchi come a schermo ─────────── */

export function buildPrintData(args: {
  model: WeekModel;
  view: "day" | "week" | "one";
  days: { ymd: string; date: Date; note: string | null }[];
  oneId: string | null;
  rangeLabel: string;
  dayNote: string | null;
  filtersSummary: string[];
}): AgendaPrintData {
  const { model, view, days } = args;
  const block = (b: GridBlock, who?: string) => ({
    id: b.key,
    startMin: b.startMin,
    endMin: b.endMin,
    timeLabel: `${hm(b.startMin)}-${hm(b.endMin)}`,
    title: b.title,
    subtitle: who,
    colorHex: b.tint ?? "#EBEBEB",
  });
  const columns =
    view === "day"
      ? model.columns.map((c) => ({ key: c.id, label: c.name, blocks: (model.cells.get(`${c.id}|${days[0]?.ymd}`) ?? []).map((b) => block(b)) }))
      : days.map((d) => ({
          key: d.ymd,
          label: d.date.toLocaleDateString("it-IT", { weekday: "short", day: "numeric", month: "short" }),
          note: d.note ?? undefined,
          blocks: model.columns
            .filter((c) => view !== "one" || c.id === args.oneId)
            .flatMap((c) => (model.cells.get(`${c.id}|${d.ymd}`) ?? []).map((b) => block(b, view === "one" ? undefined : c.name))),
        }));
  return {
    rangeLabel: args.rangeLabel,
    dayNote: args.dayNote ?? undefined,
    viewModeLabel: view === "day" ? "Giorno" : "Settimana",
    filtersSummary: args.filtersSummary,
    generatedAt: new Date().toISOString(),
    startHour: model.h0,
    endHour: model.h1,
    orientation: view === "day" && model.columns.length <= 4 ? "portrait" : "landscape",
    columns,
    totalCount: model.count,
  };
}
