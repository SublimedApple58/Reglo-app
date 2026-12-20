"use client";

/**
 * Agenda v3 (piano plans/ui/002-agenda-v3.md). Fase 3: fondamenta — toolbar
 * completa, foglio Filtri, menu «…» e pannello laterale col kit di Aula; la
 * griglia arriva in fase 4. Si apre solo con `?tab=agenda&v3=1`: l'Agenda di
 * oggi resta quella di tutti finché la v3 non è completa.
 */

import * as React from "react";
import { cn } from "@/lib/utils";
import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  Btn,
  Check,
  FieldButton,
  IconBtn,
  IcoClock,
  IcoDots,
  IcoFilters,
  IcoNext,
  IcoPlus,
  IcoPrev,
  IcoSearch,
  Menu,
  MenuItem,
  MenuSep,
  Sheet,
  SidePanel,
  Switch,
  TextLink,
  styles as s,
} from "./kit";
import { useAgendaData } from "./use-agenda-data";

type View = "day" | "week";

const DAY_LONG = ["Domenica", "Lunedì", "Martedì", "Mercoledì", "Giovedì", "Venerdì", "Sabato"];
const MONTHS = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const mondayOf = (d: Date) => addDays(startOfDay(d), -((d.getDay() + 6) % 7));
const ymd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

function weekTitle(from: Date, to: Date) {
  if (from.getMonth() === to.getMonth()) return `${from.getDate()} – ${to.getDate()} ${MONTHS[to.getMonth()]}`;
  return `${from.getDate()} ${MONTHS[from.getMonth()]} – ${to.getDate()} ${MONTHS[to.getMonth()]}`;
}
const dayTitle = (d: Date) => `${DAY_LONG[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;

/* ── Icone del menu «…» ────────────────────────────────────────────────── */
const mIco = (d: React.ReactNode) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#222" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
    {d}
  </svg>
);
const LegendIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden>
    <rect x="4" y="4" width="7" height="7" rx="2" fill="#ffcfa3" />
    <rect x="13" y="4" width="7" height="7" rx="2" fill="#c9e8ae" />
    <rect x="4" y="13" width="7" height="7" rx="2" fill="#f6e58f" />
    <rect x="13" y="13" width="7" height="7" rx="2" fill="#e3cff8" />
  </svg>
);

const LESSON_TYPES = ["Urbana", "Extraurbana", "Autostrada", "Notturna", "Manovre", "Parcheggio", "Esame", "Gruppo", "Blocchi"];
const STATES = ["In programma", "Presente", "Completata", "Assente"];
const WEEKDAYS = ["Lun", "Mar", "Mer", "Gio", "Ven", "Sab", "Dom"];

export function AgendaV3Page() {
  const [view, setView] = React.useState<View>("week");
  const [anchor, setAnchor] = React.useState(() => startOfDay(new Date()));
  const weekFrom = mondayOf(anchor);
  const weekTo = addDays(weekFrom, 5);
  const { data, outOfAvailability } = useAgendaData(weekFrom, addDays(weekFrom, 7));

  /* toolbar */
  const [searchOpen, setSearchOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const searchRef = React.useRef<HTMLInputElement>(null);
  const moreRef = React.useRef<HTMLButtonElement>(null);
  const [menuOpen, setMenuOpen] = React.useState(false);
  const [filtersOpen, setFiltersOpen] = React.useState(false);
  const [panel, setPanel] = React.useState<null | "new">(null);

  const dayNote =
    view === "day"
      ? data?.holidays?.find((h) => h.date.slice(0, 10) === ymd(anchor))?.label ??
        data?.dayNotes?.find((n) => n.date === ymd(anchor))?.text ??
        null
      : null;

  const step = (dir: -1 | 1) => setAnchor((a) => addDays(a, dir * (view === "day" ? 1 : 7)));

  return (
    <div className={s.root}>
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
        {outOfAvailability > 0 && (
          <TextLink className={s.notice}>
            <IcoClock />
            {outOfAvailability === 1 ? "1 guida fuori orario" : `${outOfAvailability} guide fuori orario`}
          </TextLink>
        )}
        <div className={s.spacer} />
        <SegmentedControl
          className={s.segMd}
          value={view}
          onChange={setView}
          options={[
            { value: "day", label: "Giorno" },
            { value: "week", label: "Settimana" },
          ]}
        />
        <div
          className={cn(s.search, searchOpen && s.searchOpen)}
          onClick={() => {
            setSearchOpen(true);
            searchRef.current?.focus();
          }}
        >
          <IcoSearch />
          <input
            ref={searchRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onBlur={() => !query && setSearchOpen(false)}
            placeholder="Cerca allievo o istruttore"
            aria-label="Cerca in agenda"
            tabIndex={searchOpen ? 0 : -1}
          />
        </div>
        <Btn variant="outline" onClick={() => setFiltersOpen(true)}>
          <IcoFilters />
          Filtri
        </Btn>
        <IconBtn label="Altro" ref={moreRef} onClick={() => setMenuOpen((o) => !o)}>
          <IcoDots />
        </IconBtn>
        <Btn variant="primary" onClick={() => setPanel("new")}>
          <IcoPlus />
          Nuova guida
        </Btn>
      </div>

      <div className={s.stage}>{/* Fase 4: griglia a colonne per istruttore */}</div>

      <AgendaMenu open={menuOpen} onClose={() => setMenuOpen(false)} anchor={moreRef} />
      <FiltersSheet
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        instructors={data?.instructors ?? []}
        vehicles={data?.vehicles ?? []}
        total={data?.appointments.length ?? 0}
      />
      <SidePanel
        open={panel !== null}
        onClose={() => setPanel(null)}
        contentKey={panel ?? "none"}
        footer={
          <Btn variant="primary" size="lg" block disabled>
            Crea guida
          </Btn>
        }
      >
        <h2 className={s.ptitle}>Nuova guida</h2>
        <div className={s.sec} style={{ marginTop: 20 }}>
          <NewTypeSegmented />
        </div>
      </SidePanel>
    </div>
  );
}

function NewTypeSegmented() {
  const [type, setType] = React.useState<"guida" | "gruppo" | "esame" | "blocco">("guida");
  return (
    <SegmentedControl
      fluid
      className={s.segLg}
      value={type}
      onChange={setType}
      options={[
        { value: "guida", label: "Guida" },
        { value: "gruppo", label: "Gruppo" },
        { value: "esame", label: "Esame" },
        { value: "blocco", label: "Blocco" },
      ]}
    />
  );
}

/* ── Menu «…»: gli strumenti rari ──────────────────────────────────────── */

function AgendaMenu({ open, onClose, anchor }: { open: boolean; onClose: () => void; anchor: React.RefObject<HTMLElement | null> }) {
  const [zoom, setZoom] = React.useState(100);
  return (
    <Menu open={open} onClose={onClose} anchor={anchor}>
      <MenuItem icon={mIco(<path d="M6 4h9l3 3v13H6zM9 10h6M9 14h6" />)} sub="Un promemoria in testa al giorno" onClick={onClose}>
        Nota del giorno
      </MenuItem>
      <MenuItem icon={mIco(<><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M4 10h16M9 3v4M15 3v4" /></>)} sub="Chiude uno o più giorni" onClick={onClose}>
        Segna festivo
      </MenuItem>
      <MenuItem icon={mIco(<path d="M7 9V4h10v5M7 17H5v-7h14v7h-2M7 14h10v6H7z" />)} sub="L'agenda com'è a schermo o solo gli esami" onClick={onClose}>
        Stampa
      </MenuItem>
      <MenuItem icon={<LegendIcon />} onClick={onClose}>
        Legenda colori
      </MenuItem>
      <MenuSep />
      <MenuItem icon={mIco(<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />)} onClick={onClose}>
        Schermo intero
      </MenuItem>
      <MenuItem
        icon={mIco(<path d="M12 4v16M8 8l4-4 4 4M8 16l4 4 4-4" />)}
        trailing={
          <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
            <IconBtn label="Righe più basse" style={{ width: 36, height: 36 }} onClick={() => setZoom((z) => Math.max(60, z - 10))}>
              −
            </IconBtn>
            <span className={s.num} style={{ width: 44, textAlign: "center" }}>
              {zoom}%
            </span>
            <IconBtn label="Righe più alte" style={{ width: 36, height: 36 }} onClick={() => setZoom((z) => Math.min(160, z + 10))}>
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

/* ── Filtri alla Airbnb (assorbono Visualizzazione) ────────────────────── */

function FiltersSheet({
  open,
  onClose,
  instructors,
  vehicles,
  total,
}: {
  open: boolean;
  onClose: () => void;
  instructors: { id: string; name: string }[];
  vehicles: { id: string; name: string }[];
  total: number;
}) {
  const [offIns, setOffIns] = React.useState<Set<string>>(new Set());
  const [offTypes, setOffTypes] = React.useState<Set<string>>(new Set());
  const [offStates, setOffStates] = React.useState<Set<string>>(new Set());
  const [offVeh, setOffVeh] = React.useState<Set<string>>(new Set());
  const [cancelled, setCancelled] = React.useState(true);
  const [weekMode, setWeekMode] = React.useState<"monday" | "rolling">("monday");
  const [days, setDays] = React.useState<Set<number>>(new Set([0, 1, 2, 3, 4, 5]));
  const toggle = <T,>(set: Set<T>, v: T) => {
    const n = new Set(set);
    if (n.has(v)) n.delete(v);
    else n.add(v);
    return n;
  };
  const clear = () => {
    setOffIns(new Set());
    setOffTypes(new Set());
    setOffStates(new Set());
    setOffVeh(new Set());
    setCancelled(true);
    setWeekMode("monday");
    setDays(new Set([0, 1, 2, 3, 4, 5]));
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Filtri"
      wide
      footer={
        <>
          <TextLink onClick={clear}>Cancella tutto</TextLink>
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
            <Check key={i.id} face={{ name: i.name }} checked={!offIns.has(i.id)} onChange={() => setOffIns((x) => toggle(x, i.id))}>
              {i.name}
            </Check>
          ))}
        </div>
      </div>
      <div className={s.fsec}>
        <h3>Tipo di guida</h3>
        <div className={s.grid3}>
          {LESSON_TYPES.map((t) => (
            <Check key={t} checked={!offTypes.has(t)} onChange={() => setOffTypes((x) => toggle(x, t))}>
              {t}
            </Check>
          ))}
        </div>
      </div>
      <div className={s.fsec}>
        <h3>Stato</h3>
        <div className={s.grid2}>
          {STATES.map((t) => (
            <Check key={t} checked={!offStates.has(t)} onChange={() => setOffStates((x) => toggle(x, t))}>
              {t}
            </Check>
          ))}
        </div>
        <div style={{ marginTop: 8 }}>
          <Switch checked={cancelled} onChange={setCancelled}>
            Mostra le guide annullate
          </Switch>
        </div>
      </div>
      {vehicles.length > 0 && (
        <div className={s.fsec}>
          <h3>Veicoli</h3>
          <div className={s.grid2}>
            {vehicles.map((v) => (
              <Check key={v.id} checked={!offVeh.has(v.id)} onChange={() => setOffVeh((x) => toggle(x, v.id))}>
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
            value={weekMode}
            onChange={setWeekMode}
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
          {WEEKDAYS.map((d, i) => (
            <button key={d} type="button" className={cn(s.day, days.has(i) && s.dayOn)} aria-pressed={days.has(i)} onClick={() => setDays((x) => toggle(x, i))}>
              {d}
            </button>
          ))}
        </div>
        <p className={s.lbl} style={{ fontWeight: 500, marginTop: 28 }}>
          Orario
        </p>
        <div className={s.two} style={{ maxWidth: 420 }}>
          <FieldButton chevron="down" compact>
            Dalle 07:00
          </FieldButton>
          <FieldButton chevron="down" compact>
            Alle 21:00
          </FieldButton>
        </div>
      </div>
    </Sheet>
  );
}
