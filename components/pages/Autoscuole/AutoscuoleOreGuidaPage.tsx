"use client";

import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/v2";
import { IconDownload } from "@tabler/icons-react";
import React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { useAtomValue } from "jotai";

import { companyAtom } from "@/atoms/company.store";
import { isAffiliateWithoutReglo } from "@/lib/services";
import { LockedSection, LOCKED_SECTIONS } from "./locked/LockedSection";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { DatePickerInput } from "@/components/ui/date-picker";
import { cn } from "@/lib/utils";
import type { InstructorHoursRange } from "@/lib/actions/autoscuole.actions";
import { sumOccupancy, type AgendaOccupancy } from "@/lib/autoscuole/agenda-occupancy";
import { buildOreGuidaCsv, downloadCsv } from "./ore-guida-export";
import { NameAvatar } from "@/components/ui/name-avatar";
import { Reveal, SkBlock, SkCircle, SkGhost, useSkSync } from "@/components/ui/skeleton-v2";
import { rememberShape, useShape } from "@/lib/ui/shape-memory";

/**
 * Ore guida — overlay standalone (proto `section-ore`): raggiungibile SOLO
 * dal menu hamburger, non più dalla sidebar Impostazioni.
 *
 * Dal 2026-09-18 (REG-444) il report non è più settimana-per-settimana: c'è un
 * selettore di periodo (settimana / mese / 30 giorni / personalizzato) con le
 * frecce che fanno scorrere il periodo scelto, e dentro ogni card il rapporto
 * fra ore dichiarate in agenda e ore davvero occupate.
 */

// ── Periodo ─────────────────────────────────────────────────────────────────

type PresetKey = "settimana" | "mese" | "30g" | "custom";
type Range = { from: string; to: string };

const ymd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const shiftDays = (date: Date, days: number) => {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
};

/** Mezzogiorno: nessun cambio di ora legale riesce a spostarlo di giorno. */
const todayNoon = () => {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  return d;
};

const mondayOf = (date: Date) => {
  const d = new Date(date);
  const dow = d.getDay();
  return shiftDays(d, dow === 0 ? -6 : -(dow - 1));
};

/** I preset producono SEMPRE un intervallo esplicito: il filtro è una cosa sola. */
const presetRange = (preset: Exclude<PresetKey, "custom">): Range => {
  const today = todayNoon();
  switch (preset) {
    case "settimana": {
      const monday = mondayOf(today);
      return { from: ymd(monday), to: ymd(shiftDays(monday, 6)) };
    }
    case "mese": {
      const first = new Date(today.getFullYear(), today.getMonth(), 1, 12);
      const last = new Date(today.getFullYear(), today.getMonth() + 1, 0, 12);
      return { from: ymd(first), to: ymd(last) };
    }
    case "30g":
      return { from: ymd(shiftDays(today, -29)), to: ymd(today) };
  }
};

const PRESETS: Array<{ value: PresetKey; label: string }> = [
  { value: "settimana", label: "Settimana" },
  { value: "mese", label: "Mese" },
  { value: "30g", label: "30 giorni" },
  { value: "custom", label: "Personalizzato" },
];

const parseYmd = (value: string) => new Date(`${value}T12:00:00`);
const spanDays = (range: Range) =>
  Math.round((parseYmd(range.to).getTime() - parseYmd(range.from).getTime()) / 86_400_000) + 1;

/**
 * Le frecce fanno scorrere il periodo COME È FATTO: una settimana salta di
 * sette giorni, un mese di un mese (non di trenta giorni), tutto il resto della
 * propria durata. Scorrere un mese di 30 giorni disallineerebbe subito il
 * primo del mese, ed è la cosa che si nota di più.
 */
const stepRange = (range: Range, preset: PresetKey, direction: 1 | -1): Range => {
  if (preset === "mese") {
    const first = parseYmd(range.from);
    const shifted = new Date(first.getFullYear(), first.getMonth() + direction, 1, 12);
    const last = new Date(shifted.getFullYear(), shifted.getMonth() + 1, 0, 12);
    return { from: ymd(shifted), to: ymd(last) };
  }
  const days = spanDays(range) * direction;
  return {
    from: ymd(shiftDays(parseYmd(range.from), days)),
    to: ymd(shiftDays(parseYmd(range.to), days)),
  };
};

/** "14 – 20 set", con mese e anno ripetuti solo quando cambiano. */
const formatRangeLabel = (range: Range) => {
  const start = parseYmd(range.from);
  const end = parseYmd(range.to);
  const sameYear = start.getFullYear() === end.getFullYear();
  const sameMonth = sameYear && start.getMonth() === end.getMonth();
  const endLabel = end.toLocaleDateString("it-IT", {
    day: "numeric",
    month: "short",
    ...(sameYear && end.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }),
  });
  if (range.from === range.to) return endLabel;
  const startLabel = start.toLocaleDateString("it-IT", {
    day: "numeric",
    ...(sameMonth ? {} : { month: "short" }),
    ...(sameYear ? {} : { year: "numeric" }),
  });
  return `${startLabel} – ${endLabel}`;
};

/** Il nome del periodo quando coincide con un preset di oggi, se no le date. */
const periodLabel = (range: Range, preset: PresetKey) => {
  if (preset !== "custom") {
    const current = presetRange(preset);
    if (current.from === range.from && current.to === range.to) {
      return { settimana: "Questa settimana", mese: "Questo mese", "30g": "Ultimi 30 giorni" }[
        preset
      ];
    }
  }
  return formatRangeLabel(range);
};

// ── Formattazione ───────────────────────────────────────────────────────────

function formatMinutesAsHours(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0 && m > 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

/** "oggi alle 10:30" / "il 12 set alle 18:00": dove si è fermata la misura. */
const formatMeasuredUntil = (iso: string) => {
  const date = new Date(iso);
  const time = date.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
  const isToday = ymd(date) === ymd(new Date());
  if (isToday) return `oggi alle ${time}`;
  return `il ${date.toLocaleDateString("it-IT", { day: "numeric", month: "short" })} alle ${time}`;
};


type Meta = { measuredUntil: string | null; partial: boolean };

/**
 * Consorziata senza Reglo: il report non esiste per lei (REG-429). Il
 * controllo sta nel wrapper — dentro, gli hook devono restare incondizionati.
 */
export function AutoscuoleOreGuidaPage() {
  const company = useAtomValue(companyAtom);
  if (isAffiliateWithoutReglo(company?.services ?? null)) {
    return <LockedSection {...LOCKED_SECTIONS.oreGuida} />;
  }
  return <AutoscuoleOreGuidaPageInner />;
}

function AutoscuoleOreGuidaPageInner() {

  const [preset, setPreset] = React.useState<PresetKey>("settimana");
  const [range, setRange] = React.useState<Range>(() => presetRange("settimana"));
  const [data, setData] = React.useState<InstructorHoursRange[] | null>(null);
  const [meta, setMeta] = React.useState<Meta>({ measuredUntil: null, partial: false });
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    let active = true;
    setLoading(true);
    fetch(`/api/autoscuole/instructor-hours?from=${range.from}&to=${range.to}`)
      .then((res) => res.json())
      .then((json) => {
        if (!active || !json.success) return;
        setData(json.data);
        setMeta({ measuredUntil: json.measuredUntil ?? null, partial: Boolean(json.partial) });
      })
      .catch(() => {
        // ignora: resta lo stato precedente
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [range.from, range.to]);

  const onPreset = (next: PresetKey) => {
    setPreset(next);
    if (next !== "custom") setRange(presetRange(next));
  };

  // Memoizzata: `data ?? []` creerebbe un array nuovo a ogni render e i useMemo
  // qui sotto non memorizzerebbero niente.
  const entries = React.useMemo(() => data ?? [], [data]);
  const label = periodLabel(range, preset);
  const teamTotalMinutes = entries.reduce((sum, e) => sum + e.total.totalMinutes, 0);
  const teamGuides = entries.reduce((sum, e) => sum + e.total.appointmentCount, 0);
  const teamOutsideMinutes = entries.reduce((sum, e) => sum + e.total.outsideWorkingHoursMinutes, 0);
  const teamOccupancy = React.useMemo(
    () => sumOccupancy(entries.map((e) => e.occupancy)),
    [entries],
  );
  // Scala comune a tutte le card: barre alte uguali vogliono dire ore uguali,
  // altrimenti l'istruttore fermo sembra pieno quanto quello che lavora.
  // «Giorno per giorno» del mobile: le ore svolte di tutta l'autoscuola per giorno (o settimana) del periodo
  const teamBuckets = React.useMemo(() => {
    const first = entries[0]?.buckets ?? [];
    return first.map((b, i) => ({
      key: b.key,
      label: b.label,
      minutes: entries.reduce((sum, e) => sum + (e.buckets[i]?.totalMinutes ?? 0), 0),
    }));
  }, [entries]);
  // i bucket sono giorni o settimane (lunedì): due date consecutive a 7 giorni = settimane
  const teamWeekly = React.useMemo(() => {
    const b = entries[0]?.buckets ?? [];
    if (b.length < 2) return false;
    return (Date.parse(b[1].startDate) - Date.parse(b[0].startDate)) / 86_400_000 >= 6;
  }, [entries]);

  React.useEffect(() => {
    if (!entries.length) return;
    const has = (pick: (e: InstructorHoursRange) => number) => Number(entries.some((e) => pick(e) > 0));
    rememberShape("ore-guida", {
      n: entries.length,
      cols: 3 + has((e) => e.total.outsideWorkingHoursMinutes) + has((e) => e.total.theoryMinutes) + has((e) => e.total.lateCancellationMinutes),
      chart: teamTotalMinutes > 0 && teamBuckets.length > 0,
    });
  }, [entries, teamTotalMinutes, teamBuckets.length]);

  const handleExport = () => {
    if (!entries.length) return;
    downloadCsv(
      `reglo-ore-guida_${range.from}_${range.to}.csv`,
      buildOreGuidaCsv({ entries, range, periodLabel: label, meta }),
    );
  };

  return (
    <div
      // Sezione secondaria: sotto `SecondaryHeader`, che è del guscio.
      className="fixed inset-x-0 bottom-0 top-[var(--secondary-bar)] z-20 flex flex-col overflow-hidden bg-white"
      data-testid="autoscuole-ore-guida-page"
    >
      {/* ── Contenuto ── */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="page-frame pb-12 pt-5 md:pt-7">
          {/* Titolo + totale team + export */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            {/* UI v2: niente contatori sotto il titolo; il totale sta nella barra del periodo. */}
            <h1 className="text-[32px] font-semibold leading-[38px] tracking-[-0.6px] text-ink">Ore guida</h1>
            <Button type="button" variant="secondary" onClick={handleExport} disabled={!entries.length}>
              <IconDownload aria-hidden size={20} stroke={1.6} />
              Esporta
            </Button>
          </div>

          {/* ── Filtro periodo ── */}
          <div className="mb-8 mt-6 flex flex-wrap items-center gap-3">
            <SegmentedControl value={preset} onChange={onPreset} options={PRESETS} />
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setRange((prev) => stepRange(prev, preset, -1))}
                aria-label="Periodo precedente"
                className="flex size-8 cursor-pointer items-center justify-center rounded-full text-[#222222] transition-colors hover:bg-[#f2f2f2]"
              >
                <ChevronLeft className="size-4" strokeWidth={2} />
              </button>
              <span className="min-w-[150px] select-none whitespace-nowrap text-center text-[15px] font-medium text-[#222222]">
                {label}
              </span>
              <button
                type="button"
                onClick={() => setRange((prev) => stepRange(prev, preset, 1))}
                aria-label="Periodo successivo"
                className="flex size-8 cursor-pointer items-center justify-center rounded-full text-[#222222] transition-colors hover:bg-[#f2f2f2]"
              >
                <ChevronRight className="size-4" strokeWidth={2} />
              </button>
            </div>
            {preset === "custom" && (
              <div className="flex items-center gap-2">
                <DatePickerInput
                  value={range.from}
                  onChange={(value) =>
                    setRange((prev) => ({ from: value, to: prev.to < value ? value : prev.to }))
                  }
                  className="h-9 w-[160px]"
                />
                <span className="text-[13px] text-[#6a6a6a]">→</span>
                <DatePickerInput
                  value={range.to}
                  onChange={(value) =>
                    setRange((prev) => ({ from: prev.from > value ? value : prev.from, to: value }))
                  }
                  className="h-9 w-[160px]"
                />
              </div>
            )}
          </div>

          {/* Piano ui/009: cruscotto da desktop. Numeri in riga (senza card), grafico largo, tabella istruttori. */}
          <Reveal ready={data !== null || !loading} skeleton={<HoursSkeleton />}>
          {data !== null ? (
            <div className="mb-12">
              <div className="grid grid-cols-2 gap-y-6 md:grid-cols-4">
                {[
                  { v: formatMinutesAsHours(teamTotalMinutes), l: "Svolte" },
                  { v: String(teamGuides), l: teamGuides === 1 ? "Guida" : "Guide" },
                  {
                    v: teamOccupancy.availableMinutes > 0 && meta.measuredUntil !== null ? formatMinutesAsHours(teamOccupancy.busyMinutes) : "—",
                    l: "In agenda",
                  },
                  // solo se qualcuno ne ha, come la colonna
                  ...(teamOutsideMinutes > 0 ? [{ v: formatMinutesAsHours(teamOutsideMinutes), l: "Fuori orario" }] : []),
                ].map((st, i) => (
                  <div key={st.l}>
                    <div className={cn("font-semibold tabular-nums text-ink", i === 0 ? "text-[40px] leading-[48px] tracking-[-1px]" : "text-[28px] leading-[48px] tracking-[-0.6px]")}>{st.v}</div>
                    <div className="mt-0.5 text-[14px] leading-[18px] text-ink-2">{st.l}</div>
                  </div>
                ))}
              </div>
              {teamTotalMinutes > 0 && teamBuckets.length > 0 ? (
                <div className="mt-12">
                  <DayByDay buckets={teamBuckets} weekly={teamWeekly} />
                </div>
              ) : null}
            </div>
          ) : null}

          {!entries.length ? (
            <EmptyState icon="persone" title="Nessun istruttore" text="Quando aggiungi un istruttore, qui trovi le sue ore." />
          ) : (
            <>
              <HoursTable entries={entries} dimmed={loading} />
              <div className={cn("md:hidden", loading && "opacity-60")}>
                {entries.map((entry) => (
                  <InstructorHoursCard key={entry.instructorId} entry={entry} />
                ))}
              </div>
            </>
          )}
          </Reveal>
        </div>
      </div>
    </div>
  );
}



/** Lo skeleton totale: numeri, grafico e tabella con le misure dell'ultima volta. */
function HoursSkeleton() {
  const shape = useShape("ore-guida", { n: 6, cols: 3, chart: false });
  const rows = Array.from({ length: Math.min(Math.max(shape.n, 1), 10) }, (_, i) => i);
  const cols = Array.from({ length: shape.cols }, (_, i) => i);
  return (
    <div style={useSkSync()}>
      <div className="mb-12">
        <div className="grid grid-cols-2 gap-y-6 md:grid-cols-4">
          {["Svolte", "Guide", "In agenda"].map((l, i) => (
            <div key={l}>
              <div className={cn("font-semibold", i === 0 ? "text-[40px] leading-[48px] tracking-[-1px]" : "text-[28px] leading-[48px] tracking-[-0.6px]")}>
                <SkGhost className="align-top">{i === 1 ? "24" : "24h"}</SkGhost>
              </div>
              <div className="mt-0.5 text-[14px] leading-[18px]">
                <SkGhost className="align-top">{l}</SkGhost>
              </div>
            </div>
          ))}
        </div>
        {shape.chart ? (
          <div className="mt-12">
            <div className="text-[22px] font-semibold leading-[26px] tracking-[-0.4px]">
              <SkGhost className="align-top">Giorno per giorno</SkGhost>
            </div>
            <SkBlock className="mt-5 h-[180px] w-full" />
            <div className="mt-2 h-[18px]" />
          </div>
        ) : null}
      </div>
      <div className="v2-tcard hidden md:block">
      <table className="w-full border-collapse text-left">
        <thead>
          <tr className="border-b border-[#ebebeb] text-[14px] leading-[18px]">
            <th className="py-3 pr-4 font-normal">
              <SkGhost className="align-top">Istruttore</SkGhost>
            </th>
            {cols.map((c) => (
              <th key={c} className="py-3 pl-4 text-right font-normal">
                <SkGhost className="align-top">In agenda</SkGhost>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r} className="border-b border-[#ebebeb] text-[16px] leading-5">
              <td className="py-3 pr-4">
                <span className="flex items-center gap-3">
                  <SkCircle size={40} />
                  <SkGhost>{r % 2 ? "Nome Cognome" : "Nome e Cognome"}</SkGhost>
                </span>
              </td>
              {cols.map((c) => (
                <td key={c} className="py-3 pl-4 text-right">
                  <SkGhost>12h</SkGhost>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      </div>
      <div className="md:hidden">
        {rows.map((r) => (
          <div key={r} className="flex min-h-[76px] items-center gap-4 py-3.5">
            <SkCircle size={48} />
            <span>
              <span className="block text-[16px] leading-5">
                <SkGhost className="align-top">Nome Cognome</SkGhost>
              </span>
              <span className="mt-0.5 block text-[14px] leading-[18px]">
                <SkGhost className="align-top">Svolte 12h · In agenda 40%</SkGhost>
              </span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}


/** «Giorno per giorno» del mobile: barre nere piene, giorni sotto; i giorni vuoti restano senza barra. */
function DayByDay({ buckets, weekly }: { buckets: Array<{ key: string; label: string; minutes: number }>; weekly: boolean }) {
  const max = Math.max(60, ...buckets.map((b) => b.minutes));
  const every = buckets.length <= 7 ? 1 : Math.ceil(buckets.length / 7);
  return (
    <div className="w-full">
      <div className="text-[22px] font-semibold leading-[26px] tracking-[-0.4px] text-ink">{weekly ? "Settimana per settimana" : "Giorno per giorno"}</div>
      <div className="mt-5 flex h-[180px] items-end gap-2 border-b border-[#ebebeb]">
        {buckets.map((b) => (
          // colonne larghe al massimo 48 px: con poche settimane le barre non diventano blocchi
          <div key={b.key} className="flex min-w-[3px] flex-1 justify-center">
            <div
              title={b.minutes > 0 ? `${b.label}: ${formatMinutesAsHours(b.minutes)}` : undefined}
              className="w-full max-w-[48px] rounded-t-[6px] bg-ink transition-[height] duration-300 ease-v2"
              style={{ height: b.minutes > 0 ? `${Math.max(6, Math.round((b.minutes / max) * 180))}px` : 0 }}
            />
          </div>
        ))}
      </div>
      <div className="mt-2 flex gap-2 text-[12px] text-ink-2">
        {buckets.map((b, i) => (
          <span key={b.key} className="min-w-0 flex-1 truncate text-center">
            {i % every === 0 ? b.label : ""}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Riga istruttore come il mobile: volto, nome, svolte · in agenda. Il grafico sta in cima, per tutta l'autoscuola. */
function InstructorHoursCard({ entry }: { entry: InstructorHoursRange }) {
  const occ = entry.occupancy;
  const line = [
    `Svolte ${formatMinutesAsHours(entry.total.totalMinutes)}`,
    occ.availableMinutes > 0 ? `In agenda ${Math.round(occ.ratio * 100)}%` : null,
    entry.total.theoryMinutes > 0 ? `Teoria ${formatMinutesAsHours(entry.total.theoryMinutes)}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <div className="flex min-h-[76px] items-center gap-4 py-3.5">
      <NameAvatar name={entry.instructorName} instructorId={entry.instructorId} size={48} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[16px] leading-5 text-ink">{entry.instructorName}</div>
        <div className="mt-0.5 truncate text-[14px] leading-[18px] tabular-nums text-ink-2">{line}</div>
      </div>
    </div>
  );
}

type SortKey = "name" | "done" | "guides" | "agenda" | "outside" | "theory" | "late";

/** Niente da contare: un segno chiaro, i numeri veri restano i soli a farsi leggere. */
const NONE = <span className="text-ink-3">–</span>;

/** Tabella istruttori del cruscotto: colonne ordinabili al tocco dell'intestazione. */
function HoursTable({ entries, dimmed }: { entries: InstructorHoursRange[]; dimmed: boolean }) {
  const [sort, setSort] = React.useState<{ key: SortKey; dir: 1 | -1 }>({ key: "done", dir: -1 });
  const value = (e: InstructorHoursRange, k: SortKey): number | string => {
    switch (k) {
      case "name":
        return e.instructorName.toLocaleLowerCase("it");
      case "done":
        return e.total.totalMinutes;
      case "guides":
        return e.total.appointmentCount;
      case "agenda":
        return e.occupancy.availableMinutes > 0 ? e.occupancy.ratio : -1;
      case "outside":
        return e.total.outsideWorkingHoursMinutes;
      case "theory":
        return e.total.theoryMinutes;
      case "late":
        return e.total.lateCancellationMinutes;
    }
  };
  const rows = [...entries].sort((a, b) => {
    const x = value(a, sort.key);
    const y = value(b, sort.key);
    return (x < y ? -1 : x > y ? 1 : 0) * sort.dir;
  });
  const showTheory = entries.some((e) => e.total.theoryMinutes > 0);
  const showLate = entries.some((e) => e.total.lateCancellationMinutes > 0);
  // mai una colonna di soli «—»: «Fuori orario» c'è solo se qualcuno ne ha
  const showOutside = entries.some((e) => e.total.outsideWorkingHoursMinutes > 0);
  const cols: Array<{ k: SortKey; l: string; right?: boolean }> = [
    { k: "name", l: "Istruttore" },
    { k: "done", l: "Svolte", right: true },
    { k: "guides", l: "Guide", right: true },
    { k: "agenda", l: "In agenda", right: true },
    ...(showOutside ? [{ k: "outside" as const, l: "Fuori orario", right: true }] : []),
    ...(showTheory ? [{ k: "theory" as const, l: "Teoria", right: true }] : []),
    ...(showLate ? [{ k: "late" as const, l: "Annullate tardi", right: true }] : []),
  ];
  const toggle = (k: SortKey) => setSort((cur) => (cur.key === k ? { key: k, dir: cur.dir === 1 ? -1 : 1 } : { key: k, dir: k === "name" ? 1 : -1 }));
  const h = (m: number) => (m > 0 ? formatMinutesAsHours(m) : NONE);
  return (
    <div className={cn("v2-tcard hidden transition-opacity md:block", dimmed && "opacity-60")}>
    <table className="w-full border-collapse text-left" data-testid="ore-guida-table">
      <thead>
        <tr className="border-b border-[#ebebeb]">
          {cols.map((c) => (
            <th key={c.k} className={cn("py-3 font-normal", c.right ? "pl-4 text-right" : "pr-4")} aria-sort={sort.key === c.k ? (sort.dir === 1 ? "ascending" : "descending") : undefined}>
              <button
                type="button"
                onClick={() => toggle(c.k)}
                className={cn(
                  // la freccia sta verso l'interno: la scritta resta a filo dei numeri
                  "inline-flex cursor-pointer items-center gap-1 text-[14px] leading-[18px] transition-colors duration-150 hover:text-ink",
                  sort.key === c.k ? "text-ink" : "text-ink-2",
                  c.right && "flex-row-reverse",
                )}
              >
                {c.l}
                <span className={cn("inline-block w-3 text-[10px] transition-opacity duration-150", sort.key === c.k ? "opacity-100" : "opacity-0")}>
                  {sort.dir === 1 ? "▲" : "▼"}
                </span>
              </button>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((e) => (
          <tr key={e.instructorId} className="border-b border-[#ebebeb] text-[16px] leading-5 text-ink">
            <td className="py-3 pr-4">
              <span className="flex items-center gap-3">
                <NameAvatar name={e.instructorName} instructorId={e.instructorId} size={40} />
                <span className="truncate">{e.instructorName}</span>
              </span>
            </td>
            <td className="py-3 pl-4 text-right tabular-nums">{h(e.total.totalMinutes)}</td>
            <td className="py-3 pl-4 text-right tabular-nums">{e.total.appointmentCount || NONE}</td>
            <td className="py-3 pl-4 text-right tabular-nums">{e.occupancy.availableMinutes > 0 ? `${Math.round(e.occupancy.ratio * 100)}%` : NONE}</td>
            {showOutside ? <td className="py-3 pl-4 text-right tabular-nums">{h(e.total.outsideWorkingHoursMinutes)}</td> : null}
            {showTheory ? <td className="py-3 pl-4 text-right tabular-nums">{h(e.total.theoryMinutes)}</td> : null}
            {showLate ? <td className="py-3 pl-4 text-right tabular-nums">{h(e.total.lateCancellationMinutes)}</td> : null}
          </tr>
        ))}
      </tbody>
    </table>
    </div>
  );
}
