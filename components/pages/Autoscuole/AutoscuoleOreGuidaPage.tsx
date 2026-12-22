"use client";

import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/v2";
import { IconDownload } from "@tabler/icons-react";
import React from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { useAtomValue } from "jotai";

import { companyAtom } from "@/atoms/company.store";
import { isAffiliateWithoutReglo } from "@/lib/services";
import { LockedSection, LOCKED_SECTIONS } from "./locked/LockedSection";
import { FadeIn } from "@/components/ui/fade-in";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { DatePickerInput } from "@/components/ui/date-picker";
import { cn } from "@/lib/utils";
import type { InstructorHoursRange } from "@/lib/actions/autoscuole.actions";
import { sumOccupancy, type AgendaOccupancy } from "@/lib/autoscuole/agenda-occupancy";
import { buildOreGuidaCsv, downloadCsv } from "./ore-guida-export";
import { NameAvatar } from "@/components/ui/name-avatar";
import { SkBar, SkCircle } from "@/components/ui/skeleton-v2";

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

  const router = useRouter();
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
  const teamTheoryMinutes = entries.reduce((sum, e) => sum + e.total.theoryMinutes, 0);
  const lateList = entries.filter((e) => e.total.lateCancellationMinutes > 0);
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
  const barFullMinutes = React.useMemo(() => {
    const max = Math.max(0, ...entries.flatMap((e) => e.buckets.map((b) => b.totalMinutes)));
    return max > 0 ? max : 60;
  }, [entries]);

  const handleExport = () => {
    if (!entries.length) return;
    downloadCsv(
      `reglo-ore-guida_${range.from}_${range.to}.csv`,
      buildOreGuidaCsv({ entries, range, periodLabel: label, meta }),
    );
  };

  return (
    <div
      className="fixed inset-0 z-40 flex flex-col overflow-hidden bg-white"
      data-testid="autoscuole-ore-guida-page"
    >
      {/* ── Header overlay ── */}
      <div className="h-[72px] shrink-0 border-b border-[#dddddd]">
        {/* Stesso container della top bar principale: logo sempre nello stesso punto */}
        <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between px-4 lg:px-10">
          <Image
            src="/images/nav/logo-reglo-tight.png"
            alt="Reglo"
            width={30}
            height={30}
            className="select-none object-contain"
          />
          <button
            type="button"
            onClick={() => router.push("/user/autoscuole")}
            className="cursor-pointer select-none rounded-[var(--radius)] bg-[#f2f2f2] px-[22px] py-2 text-sm font-medium text-foreground transition-colors hover:bg-[#e8e8e8]"
          >
            Fatto
          </button>
        </div>
      </div>

      {/* ── Contenuto ── */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[1280px] px-6 py-12 lg:px-10">
          {/* Titolo + totale team + export */}
          <div className="flex flex-wrap items-end justify-between gap-4">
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

          {/* Come «Ore di guida» del mobile, senza card: il totale grande = guide SVOLTE (presenza segnata),
              sotto la striscia grigia con quanto dell'agenda è preso (anche le guide da segnare) e il fuori orario. */}
          {data !== null ? (
            <div className="v2-enter mb-10 flex flex-col gap-10 lg:flex-row lg:items-end lg:justify-between">
              <div className="min-w-0">
              <div className="min-w-0">
                <div className="text-[56px] font-semibold leading-[64px] tracking-[-1.5px] tabular-nums text-ink">
                  {hoursHero(teamTotalMinutes).value}
                  <span className="text-[24px] tracking-[-0.5px]">{` ${hoursHero(teamTotalMinutes).unit}`}</span>
                </div>
                <div className="mt-1 text-[16px] leading-[22px] text-ink-2">
                  {`Svolte · ${teamGuides === 1 ? "1 guida" : `${teamGuides} guide`} · ${label.toLowerCase()}`}
                  {teamTheoryMinutes > 0 ? ` · lezione teorica ${formatMinutesAsHours(teamTheoryMinutes)}` : ""}
                </div>
              </div>
              <div className="mt-6 grid max-w-[560px] grid-cols-2 rounded-card bg-[#f7f7f7] py-4">
                {[
                  {
                    v: teamOccupancy.availableMinutes > 0 && meta.measuredUntil !== null ? formatMinutesAsHours(teamOccupancy.busyMinutes) : "—",
                    l:
                      teamOccupancy.availableMinutes > 0 && meta.measuredUntil !== null
                        ? `In agenda · ${Math.round(teamOccupancy.ratio * 100)}% di ${formatMinutesAsHours(teamOccupancy.availableMinutes)}`
                        : "In agenda",
                  },
                  { v: formatMinutesAsHours(teamOutsideMinutes), l: "Fuori orario" },
                ].map((st, i) => (
                  <div key={st.l} className={i > 0 ? "border-l border-[#dddddd] px-5" : "px-5"}>
                    <div className="text-[20px] font-semibold leading-6 tabular-nums text-ink">{st.v}</div>
                    <div className="mt-0.5 text-[13px] leading-4 text-ink-2">{st.l}</div>
                  </div>
                ))}
              </div>
              </div>
              {teamTotalMinutes > 0 && teamBuckets.length > 0 ? <DayByDay buckets={teamBuckets} /> : null}
            </div>
          ) : null}

          {data === null && loading ? (
            <div className="grid grid-cols-1 gap-x-12 md:grid-cols-2">
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <HoursCardSkeleton key={i} />
              ))}
            </div>
          ) : !entries.length ? (
            <EmptyState icon="persone" title="Nessun istruttore" text="Quando aggiungi un istruttore, qui trovi le sue ore." />
          ) : (
            <FadeIn>
              {/* Righe del mobile su due elenchi: volto, nome, UNA riga (svolte · in agenda), barre piccole a destra */}
              <div className={cn("grid grid-cols-1 gap-x-12 transition-opacity md:grid-cols-2", loading && "opacity-60")}>
                {entries.map((entry) => (
                  <InstructorHoursCard key={entry.instructorId} entry={entry} barFullMinutes={barFullMinutes} />
                ))}
              </div>
              {lateList.length > 0 && (
                <div className="mt-10 max-w-[560px]">
                  <LateCancellationsCard entries={lateList} />
                </div>
              )}
            </FadeIn>
          )}
        </div>
      </div>
    </div>
  );
}



function HoursCardSkeleton() {
  return (
    <div className="flex min-h-[76px] items-center gap-4 py-3.5">
      <SkCircle size={48} />
      <div className="min-w-0 flex-1">
        <SkBar w={140} h={14} />
        <div className="mt-2">
          <SkBar w={180} h={12} />
        </div>
      </div>
      <SkBar w={120} h={32} />
    </div>
  );
}


/** «Giorno per giorno» del mobile: barre nere piene, giorni sotto; i giorni vuoti restano senza barra. */
function DayByDay({ buckets }: { buckets: Array<{ key: string; label: string; minutes: number }> }) {
  const max = Math.max(60, ...buckets.map((b) => b.minutes));
  const every = buckets.length <= 7 ? 1 : Math.ceil(buckets.length / 7);
  return (
    <div className="w-full max-w-[520px] lg:w-[46%]">
      <div className="text-[22px] font-semibold leading-[26px] tracking-[-0.4px] text-ink">Giorno per giorno</div>
      <div className="mt-5 flex h-[132px] items-end gap-2 border-b border-[#ebebeb]">
        {buckets.map((b) => (
          <div
            key={b.key}
            title={b.minutes > 0 ? `${b.label}: ${formatMinutesAsHours(b.minutes)}` : undefined}
            className="min-w-[3px] flex-1 rounded-t-[6px] bg-ink transition-[height] duration-300 ease-v2"
            style={{ height: b.minutes > 0 ? `${Math.max(6, Math.round((b.minutes / max) * 132))}px` : 0 }}
          />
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

/** Riga istruttore: volto, nome, svolte · in agenda, barre del periodo piccole a destra. */
function InstructorHoursCard({ entry, barFullMinutes }: { entry: InstructorHoursRange; barFullMinutes: number }) {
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
      <NameAvatar name={entry.instructorName} size={48} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[16px] leading-5 text-ink">{entry.instructorName}</div>
        <div className="mt-0.5 truncate text-[14px] leading-[18px] tabular-nums text-ink-2">{line}</div>
      </div>
      {entry.total.totalMinutes > 0 ? (
      <div className="flex h-8 w-[120px] shrink-0 items-end gap-[3px]" aria-hidden>
        {entry.buckets.map((bucket) => (
          <div
            key={bucket.key}
            title={bucket.totalMinutes > 0 ? `${bucket.label}: ${formatMinutesAsHours(bucket.totalMinutes)}` : undefined}
            className={cn("min-w-[2px] flex-1 rounded-t-[2px]", bucket.totalMinutes > 0 ? "bg-ink" : "bg-transparent")}
            style={{
              height: `${bucket.totalMinutes <= 0 ? 0 : Math.min(32, Math.max(4, Math.round((bucket.totalMinutes / barFullMinutes) * 32)))}px`,
            }}
          />
        ))}
      </div>
      ) : null}
    </div>
  );
}

/** Card "Cancellazioni tardive" del proto: ore del periodo per istruttore, in rosso. */
function LateCancellationsCard({ entries }: { entries: InstructorHoursRange[] }) {
  const [infoOpen, setInfoOpen] = React.useState(false);
  return (
    <div className="flex flex-col rounded-card bg-white p-5 shadow-[var(--shadow-v2-card)]">
      <div className="mb-4 flex items-center gap-1.5">
        <span className="text-base font-semibold text-[#222222]">Cancellazioni tardive</span>
        <span
          className="relative inline-flex items-center"
          onMouseEnter={() => setInfoOpen(true)}
          onMouseLeave={() => setInfoOpen(false)}
          onClick={() => setInfoOpen((prev) => !prev)}
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 14 14"
            fill="none"
            className="flex-none cursor-pointer"
          >
            <circle cx="7" cy="7" r="6" stroke="#b0b0b0" strokeWidth="1.2" />
            <path d="M7 6.2v3.3" stroke="#b0b0b0" strokeWidth="1.4" strokeLinecap="round" />
            <circle cx="7" cy="4.2" r="0.85" fill="#b0b0b0" />
          </svg>
          {infoOpen && (
            <div className="absolute bottom-[calc(100%+8px)] left-1/2 z-[300] w-[235px] -translate-x-1/2 rounded-[8px] bg-[#222222] px-[11px] py-[9px] text-[11.5px] font-normal leading-[1.45] text-white shadow-[0_4px_14px_rgba(0,0,0,0.18)]">
              <b className="font-semibold">Cancellazioni tardive:</b> non dipende dagli istruttori,
              sono gli allievi che annullano la guida oltre il preavviso.
              <span className="absolute left-1/2 top-full -translate-x-1/2 border-[5px] border-transparent border-t-[#222222]" />
            </div>
          )}
        </span>
      </div>
      <div>
        {entries.map((entry) => (
          <div
            key={entry.instructorId}
            className="flex items-center justify-between gap-3 border-t border-[#ebebeb] py-[11px] first:border-t-0"
          >
            <span className="min-w-0 truncate text-sm font-semibold text-[#222222]">
              {entry.instructorName}
            </span>
            <span className="shrink-0 whitespace-nowrap text-[13px] font-semibold text-[#c0444a]">
              {formatMinutesAsHours(entry.total.lateCancellationMinutes)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Totale grande del mobile: «11 h 30» → valore e unità separati («11,5» «h»). */
function hoursHero(minutes: number): { value: string; unit: string } {
  if (minutes > 0 && minutes < 60) return { value: String(minutes), unit: "min" };
  const h = Math.round((minutes / 60) * 10) / 10;
  return { value: String(h).replace(".", ","), unit: "h" };
}
