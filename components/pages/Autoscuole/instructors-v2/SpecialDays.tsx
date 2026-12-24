"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import {
  getDailyAvailabilityOverrides,
  setDailyAvailabilityOverride,
  deleteDailyAvailabilityOverride,
  setRecurringAvailabilityOverride,
} from "@/lib/actions/autoscuole-availability.actions";
import { rangesForWeekday } from "@/lib/autoscuole/weekly-schedule";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Btn, Check } from "@/components/agenda-v3/kit";
import { DialogPanel } from "@/components/students-v2/dialog/ProfileDialog";
import { RangeLocationSelect, type RangeLocationOption } from "@/components/pages/Autoscuole/locations/RangeLocationSelect";
import type { useFeedbackToast } from "@/components/ui/feedback-toast";
import { cn } from "@/lib/utils";
import { periodTitle, ymd } from "./overview";
import {
  DAY_NAME,
  IcoChevL,
  IcoChevR,
  IcoPlus,
  IcoX,
  MONTHS,
  RoundIcon,
  RowLink,
  SectionHead,
  TimeRangeFields,
  compactRange,
  labelToMm,
  mmToLabel,
  nextRangeAfter,
  rangesText,
  type Range,
} from "./shared";

type Weekly = Parameters<typeof rangesForWeekday>[0];
type Toast = ReturnType<typeof useFeedbackToast>;
type Draft = { available: boolean; ranges: Range[]; repeat: boolean };

const WEEK_HEAD = ["lun", "mar", "mer", "gio", "ven", "sab", "dom"];
const EVERY: Record<number, string> = {
  1: "tutti i lunedì",
  2: "tutti i martedì",
  3: "tutti i mercoledì",
  4: "tutti i giovedì",
  5: "tutti i venerdì",
  6: "tutti i sabati",
  0: "tutte le domeniche",
};
const dow = (iso: string) => new Date(iso + "T00:00:00").getDay();

/** Giorni della selezione in ordine, da `a` a `b` compresi. */
function isoSpan(a: string, b: string): string[] {
  const [from, to] = a <= b ? [a, b] : [b, a];
  const out: string[] = [];
  const d = new Date(from + "T00:00:00");
  while (ymd(d) <= to) {
    out.push(ymd(d));
    d.setDate(d.getDate() + 1);
  }
  return out;
}

/** «Lunedì e martedì» · «Lunedì, martedì e mercoledì» · «5 giorni». */
function weekdaysLabel(days: string[]): string {
  if (days.length > 3) return `${days.length} giorni`;
  const names = days.map((iso) => DAY_NAME[dow(iso)]);
  const lower = names.map((n, i) => (i === 0 ? n : n.toLowerCase()));
  return lower.length === 1 ? lower[0] : `${lower.slice(0, -1).join(", ")} e ${lower[lower.length - 1]}`;
}

/**
 * Giorni speciali (tavola 3): il mese con gli orari scritti in ogni giorno; si
 * tocca un giorno o si trascina su più giorni e il pannello laterale decide
 * Disponibile / Non disponibile, le fasce e «Ripeti ogni settimana». Si scrive
 * solo con «Salva» (prima ogni tocco scriveva subito). Stesse azioni server di
 * prima: eccezione del giorno, ricorrenza, ritorno alla settimana tipo.
 */
export function SpecialDays({
  instructorId,
  weekly,
  refreshAgenda,
  toast,
  locations,
  ownerType = "instructor",
  sub = "Tocca un giorno o trascina su più giorni.",
}: {
  /** Id del proprietario: istruttore, o veicolo con `ownerType="vehicle"`. */
  instructorId: string;
  weekly: Weekly;
  refreshAgenda: () => void;
  toast: Toast;
  locations: RangeLocationOption[] | null;
  ownerType?: "instructor" | "vehicle";
  sub?: string;
}) {
  const todayIso = ymd(new Date());
  const [monthOffset, setMonthOffset] = React.useState(0);
  const [overrides, setOverrides] = React.useState<Record<string, Range[]>>({});
  const [selected, setSelected] = React.useState<string[]>([]);
  const [open, setOpen] = React.useState(false);
  const [draft, setDraft] = React.useState<Draft>({ available: true, ranges: [], repeat: false });
  const [saving, setSaving] = React.useState(false);
  const [restoring, setRestoring] = React.useState(false);
  const drag = React.useRef<{ anchor: string; moved: boolean } | null>(null);
  const [host, setHost] = React.useState<HTMLElement | null>(null);
  React.useEffect(() => setHost(document.body), []);

  const load = React.useCallback(async () => {
    const to = new Date();
    to.setFullYear(to.getFullYear() + 1);
    const res = await getDailyAvailabilityOverrides({ ownerType, ownerId: instructorId, to: ymd(to) });
    if (res.success && res.data) {
      const map: Record<string, Range[]> = {};
      for (const o of res.data as Array<{ date: string | Date; ranges: unknown }>) {
        map[ymd(new Date(o.date))] = Array.isArray(o.ranges) ? (o.ranges as Range[]) : [];
      }
      setOverrides(map);
    }
  }, [instructorId, ownerType]);
  React.useEffect(() => {
    void load();
  }, [load]);

  const weeklyFor = React.useCallback((iso: string) => rangesForWeekday(weekly, dow(iso)) as Range[], [weekly]);
  const stateFor = React.useCallback(
    (iso: string) => (iso in overrides ? { special: true, ranges: overrides[iso] } : { special: false, ranges: weeklyFor(iso) }),
    [overrides, weeklyFor],
  );

  // ── griglia del mese ──
  const base = new Date();
  const view = new Date(base.getFullYear(), base.getMonth() + monthOffset, 1);
  const lead = (view.getDay() + 6) % 7;
  const daysInMonth = new Date(view.getFullYear(), view.getMonth() + 1, 0).getDate();
  const cells: Array<string | null> = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: daysInMonth }, (_, d) => ymd(new Date(view.getFullYear(), view.getMonth(), d + 1))),
  ];
  while (cells.length % 7) cells.push(null);

  // Bozza appena aperta: se le eccezioni arrivano dopo l'apertura e la bozza non
  // è stata toccata, il pannello si riallinea ai dati veri (niente settimana tipo
  // mostrata al posto del giorno speciale).
  const pristine = React.useRef<string | null>(null);
  const draftFor = (days: string[]) => {
    const first = stateFor(days[0]);
    return {
      available: first.ranges.length > 0 || !first.special,
      ranges: first.ranges.length ? first.ranges.map((r) => ({ ...r })) : weeklyFor(days[0]).map((r) => ({ ...r })),
      repeat: false,
    };
  };
  const openFor = (days: string[]) => {
    const next = draftFor(days);
    pristine.current = JSON.stringify(next);
    setSelected(days);
    setDraft(next);
    setOpen(true);
  };
  React.useEffect(() => {
    if (!open || !selected.length || pristine.current !== JSON.stringify(draft)) return;
    const next = draftFor(selected);
    const key = JSON.stringify(next);
    if (key === pristine.current) return;
    pristine.current = key;
    setDraft(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overrides]);

  // Trascinamento: dal giorno premuto a quello sotto il puntatore.
  const onDown = (iso: string) => {
    drag.current = { anchor: iso, moved: false };
    setSelected([iso]);
  };
  const onEnter = (iso: string) => {
    if (!drag.current) return;
    drag.current.moved = true;
    setSelected(isoSpan(drag.current.anchor, iso).filter((d) => d >= todayIso));
  };
  const selRef = React.useRef(selected);
  selRef.current = selected;
  const openForRef = React.useRef(openFor);
  openForRef.current = openFor;
  React.useEffect(() => {
    const up = () => {
      const d = drag.current;
      if (!d) return;
      drag.current = null;
      openForRef.current(selRef.current.length ? selRef.current : [d.anchor]);
    };
    window.addEventListener("pointerup", up);
    return () => window.removeEventListener("pointerup", up);
  }, []);

  const close = () => {
    setOpen(false);
    setSelected([]);
  };

  // ── pannello ──
  const setSide = (i: number, side: "a" | "b", label: string) => {
    const next = draft.ranges.map((r) => ({ ...r }));
    const v = labelToMm(label);
    if (side === "a") next[i].startMinutes = v;
    else next[i].endMinutes = v;
    if (next[i].endMinutes <= next[i].startMinutes) {
      toast.error({ description: "L'orario di fine deve essere dopo l'inizio." });
      return;
    }
    setDraft({ ...draft, ranges: next });
  };

  const save = async () => {
    if (!selected.length) return;
    const ranges = draft.available ? draft.ranges : [];
    if (draft.available && !ranges.length) {
      toast.error({ description: "Aggiungi almeno una fascia, oppure scegli «Non disponibile»." });
      return;
    }
    setSaving(true);
    let results: Array<{ success: boolean; message?: string }>;
    if (draft.repeat) {
      // Una ricorrenza per giorno della settimana, dal primo giorno scelto di quel tipo.
      const firstByDow = new Map<number, string>();
      for (const iso of selected) if (!firstByDow.has(dow(iso))) firstByDow.set(dow(iso), iso);
      results = await Promise.all(
        [...firstByDow].map(([dayOfWeek, fromDate]) =>
          setRecurringAvailabilityOverride({ ownerType, ownerId: instructorId, dayOfWeek, ranges, fromDate }),
        ),
      );
    } else {
      results = await Promise.all(
        selected.map((date) => setDailyAvailabilityOverride({ ownerType, ownerId: instructorId, date, ranges })),
      );
    }
    setSaving(false);
    const failed = results.find((r) => !r.success);
    if (failed) {
      toast.error({ description: failed.message || "Impossibile salvare i giorni." });
      return;
    }
    await load();
    refreshAgenda();
    close();
  };

  const restore = async () => {
    const targets = selected.filter((iso) => iso in overrides);
    if (!targets.length) return;
    setRestoring(true);
    await Promise.all(targets.map((date) => deleteDailyAvailabilityOverride({ ownerType, ownerId: instructorId, date })));
    setRestoring(false);
    await load();
    refreshAgenda();
    close();
  };

  const usual = (() => {
    if (!selected.length) return "";
    const keys = new Set(selected.map((iso) => rangesText(weeklyFor(iso))));
    if (keys.size > 1) return "";
    const r = weeklyFor(selected[0]);
    return r.length ? ` · di solito ${rangesText(r)}` : " · di solito non disponibile";
  })();
  const hasSpecial = selected.some((iso) => iso in overrides);
  const repeatDays = [...new Set(selected.map(dow))].map((d) => EVERY[d]);
  const repeatText =
    repeatDays.length > 3
      ? "questi giorni della settimana"
      : repeatDays.length > 1
        ? `${repeatDays.slice(0, -1).join(", ")} e ${repeatDays[repeatDays.length - 1]}`
        : repeatDays[0] ?? "";

  const panelBody = (
    <div className="pt-2" data-testid="special-day-panel">
      <div className="tabular-nums text-[26px] font-semibold leading-8 tracking-[-0.5px] text-[#222222]">
        {selected.length ? periodTitle({ start: selected[0], end: selected[selected.length - 1] }, todayIso) : ""}
      </div>
      <p className="mt-1 text-[14px] leading-5 text-[#6a6a6a]">
        {selected.length ? `${weekdaysLabel(selected)}${usual}` : ""}
      </p>
      <div className="mt-6">
        <SegmentedControl
          fluid
          value={draft.available ? "on" : "off"}
          onChange={(v) =>
            setDraft((d) => ({
              ...d,
              available: v === "on",
              ranges: v === "on" && !d.ranges.length ? [nextRangeAfter([])] : d.ranges,
            }))
          }
          options={[
            { value: "on", label: "Disponibile" },
            { value: "off", label: "Non disponibile" },
          ]}
        />
      </div>
      <div className={cn("transition-opacity duration-200", draft.available ? "opacity-100" : "pointer-events-none opacity-0 h-0 overflow-hidden")}>
        <div className="mb-2.5 mt-6 text-[14px] font-semibold text-[#222222]">Fasce orarie</div>
        <div className="flex flex-col gap-2">
          {draft.ranges.map((r, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2">
              <TimeRangeFields range={r} onChange={(side, v) => setSide(i, side, v)} label={`Fascia ${mmToLabel(r.startMinutes)}–${mmToLabel(r.endMinutes)}`} />
              <RoundIcon label="Togli la fascia" onClick={() => setDraft({ ...draft, ranges: draft.ranges.filter((_, k) => k !== i) })}>
                <IcoX />
              </RoundIcon>
              {locations ? (
                <div className="w-full">
                  <RangeLocationSelect
                    value={r.locationId ?? null}
                    locations={locations}
                    onChange={(id) => setDraft({ ...draft, ranges: draft.ranges.map((x, k) => (k === i ? { ...x, locationId: id } : x)) })}
                    label={`Luogo della fascia ${mmToLabel(r.startMinutes)}–${mmToLabel(r.endMinutes)}`}
                  />
                </div>
              ) : null}
            </div>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setDraft({ ...draft, ranges: [...draft.ranges, nextRangeAfter(draft.ranges)] })}
          className="mt-4 flex h-10 cursor-pointer items-center gap-2 text-[16px] font-semibold text-[#222222]"
        >
          <IcoPlus size={18} />
          Aggiungi una fascia
        </button>
      </div>
      <div className="mt-6 border-t border-[#ebebeb]" />
      <Check checked={draft.repeat} onChange={(v) => setDraft({ ...draft, repeat: v })}>
        <span className="block text-[16px] text-[#222222]">Ripeti ogni settimana</span>
        <span className="mt-1 block text-[14px] text-[#6a6a6a]">Vale per {repeatText} da qui in avanti.</span>
      </Check>
      {hasSpecial ? (
        <div className="mt-3">
          <RowLink onClick={() => void restore()} busy={restoring}>
            Torna alla settimana tipo
          </RowLink>
        </div>
      ) : null}
    </div>
  );

  return (
    <section data-testid="special-days">
      <SectionHead title="Giorni speciali" sub={sub} />
      <div className="mb-4 mt-6 flex items-center justify-between">
        <RoundIcon
          label="Mese precedente"
          onClick={() => setMonthOffset((m) => Math.max(0, m - 1))}
          className="size-10 bg-[#f2f2f2] hover:bg-[#e8e8e8]"
          disabled={monthOffset <= 0}
        >
          <IcoChevL />
        </RoundIcon>
        <b className="text-[18px] font-semibold text-[#222222]">
          {MONTHS[view.getMonth()]} {view.getFullYear()}
        </b>
        <RoundIcon label="Mese successivo" onClick={() => setMonthOffset((m) => m + 1)} className="size-10 bg-[#f2f2f2] hover:bg-[#e8e8e8]">
          <IcoChevR />
        </RoundIcon>
      </div>
      {/* mese chiuso in una card: angoli del DS, le linee finiscono dentro */}
      <div className="overflow-hidden rounded-card border border-[#ebebeb] bg-white">
      <div className="-mb-px -mr-px grid select-none grid-cols-7" style={{ touchAction: "none" }}>
        {WEEK_HEAD.map((d) => (
          <div key={d} className="flex h-9 items-center border-b border-r border-[#ebebeb] px-2.5 text-[12px] text-[#6a6a6a]">
            {d}
          </div>
        ))}
        {cells.map((iso, i) => {
          if (!iso) return <div key={`e${i}`} className="h-[84px] border-b border-r border-[#ebebeb] bg-[#fafafa]" />;
          const past = iso < todayIso;
          const st = stateFor(iso);
          const sel = selected.includes(iso);
          const text = st.ranges.length
            ? `${compactRange(st.ranges[0])}${st.ranges.length > 1 ? ` +${st.ranges.length - 1}` : ""}`
            : st.special
              ? "Libero"
              : "";
          return (
            <div
              key={iso}
              data-date={iso}
              role={past ? undefined : "button"}
              aria-pressed={past ? undefined : sel}
              aria-label={past ? undefined : `${Number(iso.slice(-2))} ${MONTHS[view.getMonth()].toLowerCase()}${text ? `, ${text}` : ""}`}
              tabIndex={past ? -1 : 0}
              onPointerDown={past ? undefined : (e) => {
                e.preventDefault();
                onDown(iso);
              }}
              onPointerEnter={past ? undefined : () => onEnter(iso)}
              onKeyDown={past ? undefined : (e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  openFor([iso]);
                }
              }}
              className={cn(
                "flex h-[84px] flex-col justify-between border-b border-r border-[#ebebeb] px-2.5 py-2 text-[14px] transition-colors duration-150",
                past ? "cursor-default text-[#b0b0b0]" : "cursor-pointer hover:bg-[#f7f7f7]",
                sel && "bg-[#222222] text-white hover:bg-[#222222]",
              )}
            >
              <span
                className={cn(
                  "tabular-nums font-medium",
                  iso === todayIso && !sel && "-ml-1.5 -mt-1 inline-grid size-[26px] place-items-center rounded-full border-[1.5px] border-[#222222]",
                )}
              >
                {Number(iso.slice(-2))}
              </span>
              <span
                className={cn(
                  "tabular-nums text-[12px] leading-[15px]",
                  sel ? "text-white" : past ? "text-[#c4c4c4]" : st.special ? "font-semibold text-[#222222]" : "text-[#6a6a6a]",
                )}
              >
                {text}
              </span>
            </div>
          );
        })}
      </div>
      </div>
      {host &&
        createPortal(
          <DialogPanel
            open={open}
            onClose={close}
            contentKey="special-day"
            top={72}
            footer={
              <Btn variant="primary" size="lg" block loading={saving} onClick={() => void save()}>
                Salva
              </Btn>
            }
          >
            {panelBody}
          </DialogPanel>,
          host,
        )}
    </section>
  );
}
