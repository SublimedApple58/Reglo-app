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
  DEFAULT_AUTOMATIC_MARKER_COLOR,
  DURATION_COLOR_ENTRIES,
  licenseLegendEntries,
} from "@/lib/autoscuole/agenda-color-criterion";
import { vividColor } from "@/lib/autoscuole/instructor-colors";
import type { AgendaPrintData } from "@/components/pages/Autoscuole/AgendaPrintDialog";
import { Btn, Check, IcoDown, IconBtn, Menu, MenuItem, MenuSep, Sheet, Switch, TextLink, TipIconBtn, styles as s } from "./kit";
import { FilterChecklist, FilterDialog, FilterMenuButton, type FilterEntry } from "./filter-menu";
import { TimePickerInput } from "@/components/ui/time-picker";
import { TIME_FIELD } from "@/components/pages/Autoscuole/settings-v2/atoms";
import { HOUR_LEVELS, HOUR_PX, nearestLevel, nextLevel } from "./agenda-cache";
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
  /** Dentro i blocchi (Vista). Assente = default dell'autoscuola. */
  blockVeh?: boolean;
  blockPeople?: boolean;
  blockNotes?: boolean;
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
      // sempre su un livello: le percentuali salvate prima dei livelli vanno al più vicino
      zoom: typeof p.zoom === "number" && p.zoom >= 0.6 && p.zoom <= 1.6 ? nearestLevel(p.zoom * HOUR_PX) / HOUR_PX : 1,
      blockVeh: typeof p.blockVeh === "boolean" ? p.blockVeh : undefined,
      blockPeople: typeof p.blockPeople === "boolean" ? p.blockPeople : undefined,
      blockNotes: typeof p.blockNotes === "boolean" ? p.blockNotes : undefined,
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

/** Righe in più nei blocchi (maschera per la griglia): la scelta dell'utente, altrimenti il default dell'autoscuola. */
export function blockDetailsMask(f: Filters, autoscuolaDefault: boolean, vehicleDefault: boolean) {
  return ((f.blockVeh ?? vehicleDefault) ? 1 : 0) | ((f.blockPeople ?? autoscuolaDefault) ? 2 : 0) | ((f.blockNotes ?? autoscuolaDefault) ? 4 : 0);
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

/* ── Filtri (piano 005: come in produzione, ripuliti in v2) ─────────────── */

const WEEKDAYS = [
  { d: 1, l: "Lun" },
  { d: 2, l: "Mar" },
  { d: 3, l: "Mer" },
  { d: 4, l: "Gio" },
  { d: 5, l: "Ven" },
  { d: 6, l: "Sab" },
  { d: 0, l: "Dom" },
];
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

type FilterKey = "ins" | "veh" | "type" | "state" | "view";
type ListKey = "offIns" | "offVeh" | "offTypes" | "offStates";

/** Le liste dei filtri v3 sono «spenti»: nel dialog si sceglie chi si vede. */
const daysText = (days: number[]) => {
  const sorted = DAY_ORDER.filter((d) => days.includes(d));
  if (sorted.length === 7) return "Tutti i giorni";
  const idx = sorted.map((d) => DAY_ORDER.indexOf(d));
  const run = idx.every((v, i) => i === 0 || v === idx[i - 1] + 1);
  const lab = (d: number) => WEEKDAYS.find((w) => w.d === d)!.l.toLowerCase();
  return run && sorted.length > 2 ? `${lab(sorted[0])}–${lab(sorted[sorted.length - 1])}` : sorted.map(lab).join(", ");
};
const hourLabel = (h: number) => `${String(h).padStart(2, "0")}:00`;

/**
 * Bottone «Filtri» della barra dell'Agenda v3: menu con Istruttore, Veicolo,
 * Tipo, Stato e Vista; ogni voce apre il suo dialog stretto. Si scrive solo con
 * la CTA («Mostra N guide»), contata sulla bozza con `countFor`.
 */
export function AgendaFilters({
  value,
  onChange,
  instructors,
  vehicles,
  countFor,
  blockDefault = false,
  vehicleDefault = false,
}: {
  value: Filters;
  onChange: (f: Filters) => void;
  instructors: { id: string; name: string; color?: string | null }[];
  vehicles: { id: string; name: string }[];
  countFor: (f: Filters) => number;
  /** Default dell'autoscuola per le righe dentro i blocchi. */
  blockDefault?: boolean;
  /** Veicolo nei blocchi: anche «Veicolo nei blocchi» di Aspetto lo accende. */
  vehicleDefault?: boolean;
}) {
  const [open, setOpen] = React.useState<FilterKey | null>(null);
  const [shownKey, setShownKey] = React.useState<FilterKey>("ins");
  const [draft, setDraft] = React.useState<Filters>(value);
  const f = value;

  const insOpts = instructors.map((i) => ({ value: i.id, label: i.name, face: true, color: i.color }));
  const vehOpts = vehicles.map((v) => ({ value: v.id, label: v.name }));
  const typeOpts = TYPE_FILTERS.map((t) => ({ value: t.label, label: t.label }));
  const stateOpts = STATE_FILTERS.map((t) => ({ value: t.label, label: t.label }));
  const optsOf: Record<ListKey, { value: string; label: string; face?: boolean; color?: string | null }[]> = {
    offIns: insOpts,
    offVeh: vehOpts,
    offTypes: typeOpts,
    offStates: stateOpts,
  };
  const listOf: Record<Exclude<FilterKey, "view">, ListKey> = { ins: "offIns", veh: "offVeh", type: "offTypes", state: "offStates" };

  /** Visibili = tutti meno gli spenti; nessuno spento = «Tutti» (lista vuota). */
  const selectedOf = (fl: Filters, k: ListKey) => {
    const off = fl[k];
    return off.length ? optsOf[k].map((o) => o.value).filter((v) => !off.includes(v)) : [];
  };
  const setSelected = (k: ListKey, sel: string[]) =>
    setDraft((d) => ({ ...d, [k]: sel.length ? optsOf[k].map((o) => o.value).filter((v) => !sel.includes(v)) : [] }));

  const summary = (k: ListKey) => {
    const off = f[k];
    if (!off.length) return "Tutti";
    const shown = optsOf[k].filter((o) => !off.includes(o.value));
    if (!shown.length) return "Nessuno";
    return shown.length <= 2 ? shown.map((o) => o.label).join(", ") : `${shown.length} di ${optsOf[k].length}`;
  };
  const viewSummary = `${daysText(f.days)}, ${hourLabel(f.startHour)}–${hourLabel(f.endHour)}`;

  const entries: FilterEntry[] = [
    { key: "ins", label: "Istruttore", summary: summary("offIns"), active: f.offIns.length > 0 },
    ...(vehicles.length ? [{ key: "veh", label: "Veicolo", summary: summary("offVeh"), active: f.offVeh.length > 0 }] : []),
    { key: "type", label: "Tipo di guida", summary: summary("offTypes"), active: f.offTypes.length > 0 },
    {
      key: "state",
      label: "Stato",
      summary: f.offStates.length ? summary("offStates") : f.cancelled ? "Tutti" : "Senza annullate",
      active: f.offStates.length > 0 || !f.cancelled,
    },
    { key: "view", label: "Vista", summary: viewSummary, active: false, sepBefore: true },
  ];

  const pick = (key: string) => {
    setDraft(value);
    setShownKey(key as FilterKey);
    setOpen(key as FilterKey);
  };
  const apply = () => {
    onChange({ ...draft, zoom: value.zoom });
    setOpen(null);
  };

  const k = shownKey;
  const total = countFor(draft);
  const cta = k === "view" ? "Applica" : total === 1 ? "Mostra 1 guida" : `Mostra ${total} guide`;
  const title = { ins: "Istruttore", veh: "Veicolo", type: "Tipo di guida", state: "Stato", view: "Vista" }[k];
  const resetDisabled =
    k === "view"
      ? draft.weekMode === DEFAULT_FILTERS.weekMode &&
        draft.days.join() === DEFAULT_FILTERS.days.join() &&
        draft.startHour === DEFAULT_FILTERS.startHour &&
        draft.endHour === DEFAULT_FILTERS.endHour &&
        draft.blockVeh === undefined &&
        draft.blockPeople === undefined &&
        draft.blockNotes === undefined
      : k === "state"
        ? !draft.offStates.length && draft.cancelled
        : !draft[listOf[k]].length;
  const reset = () =>
    setDraft((d) =>
      k === "view"
        ? { ...d, weekMode: DEFAULT_FILTERS.weekMode, days: DEFAULT_FILTERS.days, startHour: DEFAULT_FILTERS.startHour, endHour: DEFAULT_FILTERS.endHour, blockVeh: undefined, blockPeople: undefined, blockNotes: undefined }
        : k === "state"
          ? { ...d, offStates: [], cancelled: true }
          : { ...d, [listOf[k]]: [] },
    );

  return (
    <>
      <FilterMenuButton entries={entries} onPick={pick} onClearAll={() => onChange({ ...DEFAULT_FILTERS, zoom: f.zoom, weekMode: f.weekMode, days: f.days, startHour: f.startHour, endHour: f.endHour, blockVeh: f.blockVeh, blockPeople: f.blockPeople, blockNotes: f.blockNotes })} />
      <FilterDialog
        open={open !== null}
        onClose={() => setOpen(null)}
        title={title}
        onReset={reset}
        resetDisabled={resetDisabled}
        cta={cta}
        onApply={apply}
        ctaDisabled={k === "view" && draft.endHour <= draft.startHour}
      >
        {k === "view" ? (
          <div>
            <div className={s.fsub}>Settimana</div>
            <SegmentedControl
              fluid
              value={draft.weekMode}
              onChange={(v) => setDraft((d) => ({ ...d, weekMode: v }))}
              options={[
                { value: "monday", label: "Da lunedì" },
                { value: "rolling", label: "7 giorni da oggi" },
              ]}
            />
            <div className={s.fsub}>Giorni</div>
            <div className={s.days}>
              {WEEKDAYS.map(({ d, l }) => {
                const on = draft.days.includes(d);
                return (
                  <button
                    key={l}
                    type="button"
                    className={cn(s.day, on && s.dayOn)}
                    aria-pressed={on}
                    onClick={() =>
                      setDraft((x) => ({ ...x, days: on ? (x.days.length > 1 ? x.days.filter((y) => y !== d) : x.days) : [...x.days, d] }))
                    }
                  >
                    {l}
                  </button>
                );
              })}
            </div>
            <div className={s.fsub}>Orario</div>
            <div className={s.ftimes} role="group" aria-label="Orario della griglia">
              <TimePickerInput
                value={hourLabel(draft.startHour)}
                onChange={(v) => {
                  const h = Number(v.slice(0, 2));
                  setDraft((d) => ({ ...d, startHour: h, endHour: Math.max(d.endHour, h + 1) }));
                }}
                minuteStep={60}
                className={TIME_FIELD}
              />
              <span className={s.muted}>–</span>
              <TimePickerInput
                value={hourLabel(draft.endHour)}
                onChange={(v) => setDraft((d) => ({ ...d, endHour: v.startsWith("24") ? 24 : Number(v.slice(0, 2)) }))}
                minuteStep={60}
                maxTime="24:00"
                className={TIME_FIELD}
              />
            </div>
            <p className={s.fhint}>Le guide fuori orario allargano comunque la griglia.</p>
            <div className={s.fsub}>Dentro i blocchi</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {vehicles.length > 0 && (
                <Switch checked={draft.blockVeh ?? vehicleDefault} onChange={(v) => setDraft((d) => ({ ...d, blockVeh: v }))}>
                  Veicolo delle guide
                </Switch>
              )}
              <Switch checked={draft.blockPeople ?? blockDefault} onChange={(v) => setDraft((d) => ({ ...d, blockPeople: v }))}>
                Allievi di gruppi ed esami
              </Switch>
              <Switch checked={draft.blockNotes ?? blockDefault} onChange={(v) => setDraft((d) => ({ ...d, blockNotes: v }))}>
                Inizio delle note
              </Switch>
            </div>
          </div>
        ) : (
          <div>
            <FilterChecklist
              options={optsOf[listOf[k]]}
              selected={selectedOf(draft, listOf[k])}
              onChange={(sel) => setSelected(listOf[k], sel)}
            />
            {k === "state" && (
              <div style={{ marginTop: 8 }}>
                <Switch checked={draft.cancelled} onChange={(v) => setDraft((d) => ({ ...d, cancelled: v }))}>
                  Mostra le guide annullate
                </Switch>
              </div>
            )}
          </div>
        )}
      </FilterDialog>
    </>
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
  /** Un livello su o giù: la griglia si anima da sé e poi salva. */
  onZoom: (dir: 1 | -1) => void;
  onDayNote: () => void;
  onHoliday: () => void;
  onPrint: () => void;
  onLegend: () => void;
  /** Solo per chi decide (titolare e admin). */
  onFullscreen: () => void;
  fullscreen: boolean;
}) {
  const go = (fn: () => void) => () => {
    onClose();
    fn();
  };
  // il numero cambia al tocco, la preferenza arriva a griglia ferma
  const [level, setLevel] = React.useState(() => nearestLevel(zoom * HOUR_PX));
  React.useEffect(() => setLevel(nearestLevel(zoom * HOUR_PX)), [zoom]);
  const pct = Math.round((level / HOUR_PX) * 100);
  const step = (dir: 1 | -1) => () => {
    setLevel(nextLevel(level, dir));
    onZoom(dir);
  };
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
            <IconBtn label="Righe più basse" style={{ width: 36, height: 36 }} disabled={level === HOUR_LEVELS[0]} onClick={step(-1)}>
              −
            </IconBtn>
            <span className={s.num} style={{ width: 44, textAlign: "center" }}>
              {pct}%
            </span>
            <IconBtn label="Righe più alte" style={{ width: 36, height: 36 }} disabled={level === HOUR_LEVELS[HOUR_LEVELS.length - 1]} onClick={step(1)}>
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
  const sw = (hex: string) => <span className={s.swatch} style={{ background: vividColor(hex) }} />;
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
        {settings?.automaticLessonMarker && (
          <div className={s.it} style={{ cursor: "default" }}>
            <span className={s.swatch} style={{ background: "#fff", boxShadow: `inset 0 0 0 1.5px ${settings.automaticLessonMarkerColor ?? DEFAULT_AUTOMATIC_MARKER_COLOR}` }} />
            <span className={s.grow}>Bordo: cambio automatico</span>
          </div>
        )}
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

/* ── vista: agenda e periodo in un solo bottone (REG-1005, opzione A) ──────── */

const ViewCheck = ({ on }: { on: boolean }) => (
  <span className={s.vmCheck} aria-hidden>
    {on && (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M5 12.5l4.5 4.5L19 7.5" />
      </svg>
    )}
  </span>
);

/** Pallino lime degli impegni di oggi: lo stesso sul bottone e nel menu. */
const TodayDot = ({ className, label }: { className?: string; label?: string }) => (
  <span className={className ? `${s.vmDot} ${className}` : s.vmDot} aria-label={label} aria-hidden={label ? undefined : true} />
);

/**
 * Al posto del segmentato «Giorno | Settimana»: un bottone grigio con la vista
 * in corso e un menu con l'agenda (Istruttori / Impegni) e il periodo. Quando
 * oggi c'è almeno un impegno e si guarda l'agenda degli istruttori, un pallino
 * lime sull'angolo del bottone (sul grigio, mai sul testo); nel menu il numero
 * accanto a «Impegni». Tutto dai dati già caricati.
 */
export function ViewMenu({
  commitments,
  period,
  todayCount,
  onMode,
  onPeriod,
}: {
  commitments: boolean;
  period: "day" | "week";
  todayCount: number;
  onMode: (commitments: boolean) => void;
  onPeriod: (p: "day" | "week") => void;
}) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLButtonElement>(null);
  const periodLabel = period === "day" ? "Giorno" : "Settimana";
  const pick = (fn: () => void) => () => {
    setOpen(false);
    fn();
  };
  const dot = !commitments && todayCount > 0;
  return (
    <>
      <Btn ref={ref} className={s.vmBtn} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className={s.vmLabel}>
          {commitments ? `Impegni · ${periodLabel}` : periodLabel}
          <IcoDown />
        </span>
        {dot && <TodayDot className={s.vmDotCorner} label={todayCount === 1 ? "1 impegno oggi" : `${todayCount} impegni oggi`} />}
      </Btn>
      <Menu open={open} onClose={() => setOpen(false)} anchor={ref}>
        <div className={s.vmHead}>Agenda</div>
        <MenuItem trailing={<ViewCheck on={!commitments} />} sub="Guide, gruppi ed esami accompagnati" onClick={pick(() => onMode(false))}>
          Istruttori
        </MenuItem>
        <MenuItem trailing={<ViewCheck on={commitments} />} sub="Esami senza accompagnatore, visite mediche" onClick={pick(() => onMode(true))}>
          <span className={s.vmItem}>
            Impegni
            {todayCount > 0 && <span className={s.vmCount}>· {todayCount} oggi</span>}
            {todayCount > 0 && <TodayDot />}
          </span>
        </MenuItem>
        <MenuSep />
        <div className={s.vmHead}>Periodo</div>
        <MenuItem trailing={<ViewCheck on={period === "day"} />} onClick={pick(() => onPeriod("day"))}>
          Giorno
        </MenuItem>
        <MenuItem trailing={<ViewCheck on={period === "week"} />} onClick={pick(() => onPeriod("week"))}>
          Settimana
        </MenuItem>
      </Menu>
    </>
  );
}
