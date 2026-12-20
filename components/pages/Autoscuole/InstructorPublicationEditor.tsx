"use client";

import React from "react";
import { AnimatePresence, motion } from "motion/react";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { SkBar, SkBlock, SKELETON_FADE_MS } from "@/components/ui/skeleton-v2";
import { Btn, styles as kit } from "@/components/agenda-v3/kit";
import { cn } from "@/lib/utils";
import {
  RangeLocationSelect,
  type RangeLocationOption,
} from "@/components/pages/Autoscuole/locations/RangeLocationSelect";
import {
  IcoCopy,
  IcoPlus,
  IcoX,
  RoundIcon,
  RowLink,
  TimeRangeFields,
  labelToMm,
  mmToLabel,
  nextRangeAfter,
  type Range,
} from "@/components/pages/Autoscuole/instructors-v2/shared";
import {
  WEEK_COUNT,
  addDaysUTC,
  dayLabel,
  fromYmd,
  mondayOf,
  weekDates,
  weekTabLabel,
  weekTitle,
  ymd,
} from "@/components/pages/Autoscuole/instructors-v2/publication-dates";

/**
 * «A pubblicazione» (Impostazioni v2, tavola 07): l'istruttore apre gli orari
 * settimana per settimana. Le 8 settimane da quella corrente si caricano tutte
 * insieme all'apertura (GET in parallelo), così cambiare settimana è immediato:
 * scorre la barretta e sfumano solo i giorni. Ogni modifica di un giorno si
 * salva da sola come nella «Settimana tipo»; ogni settimana parte vuota (REG-799).
 */

type ApiResult = { success: boolean; message?: string; data?: unknown };
type OverrideRow = { date: string; ranges: unknown };
type PublishedRow = { weekStart: string };

const EASE = "cubic-bezier(0.2, 0, 0, 1)";

/** Solo fasce valide; `locationId` = luogo della fascia (REG-724), assente = tutti i luoghi. */
const cleanRanges = (ranges: unknown): Range[] =>
  Array.isArray(ranges)
    ? (ranges as Range[])
        .filter((r) => r && r.endMinutes > r.startMinutes)
        .map((r) => ({ startMinutes: r.startMinutes, endMinutes: r.endMinutes, locationId: r.locationId ?? null }))
    : [];

const cloneRanges = (rs: Range[]) => rs.map((r) => ({ ...r }));

async function call(url: string, init?: RequestInit): Promise<ApiResult> {
  try {
    const res = await fetch(url, {
      cache: "no-store",
      ...init,
      headers: init?.body ? { "Content-Type": "application/json" } : undefined,
    });
    const json = (await res.json().catch(() => null)) as ApiResult | null;
    if (!json) return { success: false, message: "Operazione non riuscita." };
    return res.ok ? json : { ...json, success: false };
  } catch {
    return { success: false, message: "Connessione non riuscita. Riprova." };
  }
}

export function InstructorPublicationEditor({
  instructorId,
  onChanged,
  locations = null,
}: {
  instructorId: string;
  /** Called after publish/unpublish/day-save so the parent can refresh the agenda. */
  onChanged?: () => void;
  /** REG-724: luoghi delle fasce, solo con «Disponibilità per luogo» effettiva (null = spenta). */
  locations?: RangeLocationOption[] | null;
}) {
  const toast = useFeedbackToast();
  const mondays = React.useMemo(() => {
    const first = mondayOf(new Date());
    return Array.from({ length: WEEK_COUNT }, (_, i) => ymd(addDaysUTC(first, i * 7)));
  }, []);
  const rangeFrom = mondays[0];
  const rangeTo = ymd(addDaysUTC(fromYmd(mondays[WEEK_COUNT - 1]), 6));

  const [weekIdx, setWeekIdx] = React.useState(0);
  const [published, setPublished] = React.useState<Set<string> | null>(null);
  const [overrides, setOverrides] = React.useState<Map<string, Range[]> | null>(null);
  const [publishing, setPublishing] = React.useState(false);
  const [confirmUnpublish, setConfirmUnpublish] = React.useState(false);
  const [copying, setCopying] = React.useState(false);

  const publishedUrl = `/api/autoscuole/availability/published-weeks?instructorId=${encodeURIComponent(instructorId)}&from=${rangeFrom}&to=${rangeTo}`;
  const overridesUrl = `/api/autoscuole/availability/overrides?ownerType=instructor&ownerId=${encodeURIComponent(instructorId)}&from=${rangeFrom}&to=${rangeTo}`;

  const toPublishedSet = (data: unknown) =>
    new Set(((data ?? []) as PublishedRow[]).map((w) => String(w.weekStart).slice(0, 10)));
  const toOverrideMap = (data: unknown) => {
    const map = new Map<string, Range[]>();
    for (const o of (data ?? []) as OverrideRow[]) map.set(String(o.date).slice(0, 10), cleanRanges(o.ranges));
    return map;
  };

  // Le due letture partono insieme all'apertura e coprono tutte le 8 settimane.
  React.useEffect(() => {
    let alive = true;
    setPublished(null);
    setOverrides(null);
    void call(publishedUrl).then((res) => {
      if (!alive) return;
      if (!res.success) toast.error({ description: res.message ?? "Impossibile leggere le settimane pubblicate." });
      setPublished(toPublishedSet(res.success ? res.data : []));
    });
    void call(overridesUrl).then((res) => {
      if (!alive) return;
      if (!res.success) toast.error({ description: res.message ?? "Impossibile leggere gli orari." });
      setOverrides(toOverrideMap(res.success ? res.data : []));
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- rilegge solo al cambio di istruttore
  }, [publishedUrl, overridesUrl]);

  const refreshPublished = async () => {
    const res = await call(publishedUrl);
    if (res.success) setPublished(toPublishedSet(res.data));
  };
  const refreshOverrides = async () => {
    const res = await call(overridesUrl);
    if (res.success) setOverrides(toOverrideMap(res.data));
  };

  const ready = published !== null && overrides !== null;
  const week = mondays[weekIdx];
  const dates = React.useMemo(() => weekDates(week), [week]);
  const isPublished = published?.has(week) ?? false;

  // Cambio settimana: la barretta scorre, i giorni (già in memoria) sfumano dentro.
  const daysRef = React.useRef<HTMLDivElement>(null);
  const prevWeek = React.useRef(week);
  React.useLayoutEffect(() => {
    if (prevWeek.current === week) return;
    prevWeek.current = week;
    daysRef.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: SKELETON_FADE_MS, easing: EASE });
  }, [week]);

  const selectWeek = (i: number) => {
    setWeekIdx(i);
    setConfirmUnpublish(false);
  };

  /* ── Salvataggio dei giorni ──────────────────────────────────────────── */

  // Vince l'ultima modifica di ogni giorno: un errore vecchio non annulla una modifica nuova.
  const seqs = React.useRef(new Map<string, number>());
  const saveDays = (changes: Array<[string, Range[]]>) => {
    if (!overrides || !changes.length) return Promise.resolve(true);
    const before = new Map(changes.map(([date]) => [date, overrides.get(date) ?? []] as const));
    setOverrides((m) => {
      const next = new Map(m ?? []);
      for (const [date, ranges] of changes) next.set(date, ranges);
      return next;
    });
    return Promise.all(
      changes.map(async ([date, ranges]) => {
        const seq = (seqs.current.get(date) ?? 0) + 1;
        seqs.current.set(date, seq);
        const res = await call("/api/autoscuole/availability/overrides", {
          method: "POST",
          body: JSON.stringify({ ownerType: "instructor", ownerId: instructorId, date, ranges }),
        });
        if (!res.success && seqs.current.get(date) === seq) {
          setOverrides((m) => {
            const next = new Map(m ?? []);
            next.set(date, before.get(date) ?? []);
            return next;
          });
        }
        return res;
      }),
    ).then((results) => {
      const failed = results.find((r) => !r.success);
      if (failed) toast.error({ description: failed.message ?? "Impossibile salvare gli orari." });
      if (results.some((r) => r.success)) onChanged?.();
      return !failed;
    });
  };

  const rangesOf = (date: string) => overrides?.get(date) ?? [];

  const setSide = (date: string, i: number, side: "a" | "b", label: string) => {
    const ranges = cloneRanges(rangesOf(date));
    const v = labelToMm(label);
    if (side === "a") ranges[i].startMinutes = v;
    else ranges[i].endMinutes = v;
    if (ranges[i].endMinutes <= ranges[i].startMinutes) {
      toast.error({ description: "L'orario di fine deve essere dopo l'inizio." });
      return;
    }
    void saveDays([[date, ranges]]);
  };

  const setLocation = (date: string, i: number, locationId: string | null) =>
    void saveDays([[date, rangesOf(date).map((r, k) => (k === i ? { ...r, locationId } : { ...r }))]]);

  const removeRange = (date: string, i: number) => void saveDays([[date, rangesOf(date).filter((_, k) => k !== i)]]);

  // Un giorno vuoto parte da 09:00–18:00; uno con fasce aggiunge la successiva.
  const addRange = (date: string) => {
    const current = rangesOf(date);
    void saveDays([[date, [...cloneRanges(current), nextRangeAfter(current)]]]);
  };

  const copyToActive = (date: string) => {
    const source = rangesOf(date);
    if (!source.length) return;
    const changes = dates.filter((d) => d !== date && rangesOf(d).length > 0).map((d) => [d, cloneRanges(source)] as [string, Range[]]);
    void saveDays(changes);
    toast.success({ description: `Gli orari di ${dayLabel(date).toLowerCase()} valgono ora per tutti i giorni attivi della settimana.` });
  };

  /* ── Azioni della settimana ──────────────────────────────────────────── */

  const copyPreviousWeek = async () => {
    if (weekIdx === 0 || !overrides) return;
    const prevDates = weekDates(mondays[weekIdx - 1]);
    // Ogni settimana parte vuota: i giorni senza orari della settimana prima restano vuoti.
    const changes = dates.map((d, i) => [d, cloneRanges(overrides.get(prevDates[i]) ?? [])] as [string, Range[]]);
    setCopying(true);
    const ok = await saveDays(changes);
    setCopying(false);
    if (ok) toast.success({ description: "Orari della settimana prima copiati." });
    else void refreshOverrides();
  };

  const publish = async () => {
    setPublishing(true);
    const res = await call("/api/autoscuole/availability/published-weeks", {
      method: "POST",
      body: JSON.stringify({ weekStart: week, instructorId }),
    });
    if (!res.success) {
      setPublishing(false);
      toast.error({ description: res.message ?? "Operazione non riuscita." });
      return;
    }
    await refreshPublished();
    setPublishing(false);
    toast.success({ description: "Settimana pubblicata." });
    onChanged?.();
  };

  const unpublish = async () => {
    setPublishing(true);
    const res = await call("/api/autoscuole/availability/published-weeks", {
      method: "DELETE",
      body: JSON.stringify({ weekStart: week, instructorId }),
    });
    if (!res.success) {
      setPublishing(false);
      toast.error({ description: res.message ?? "Operazione non riuscita." });
      return;
    }
    await refreshPublished();
    setPublishing(false);
    setConfirmUnpublish(false);
    toast.success({ description: "Pubblicazione ritirata." });
    onChanged?.();
  };

  /* ── Vista ───────────────────────────────────────────────────────────── */

  const fadeIn = {
    initial: { opacity: 0 },
    animate: { opacity: 1 },
    transition: { duration: SKELETON_FADE_MS / 1000, ease: [0.2, 0, 0, 1] as const },
  };

  return (
    <div data-testid="publication-editor">
      {/* Barra delle settimane: colonne uguali, barretta che scorre; a 390 px scorre da sola. */}
      <div className="mt-6 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <div className="relative grid min-w-[720px] grid-cols-8 border-b border-[#ebebeb]" role="tablist" aria-label="Settimane">
          {mondays.map((w, i) => {
            const on = i === weekIdx;
            const pub = published?.has(w) ?? false;
            return (
              <button
                key={w}
                type="button"
                role="tab"
                aria-selected={on}
                data-week={w}
                onClick={() => selectWeek(i)}
                className="cursor-pointer pb-3.5 pr-3 pt-3 text-left"
              >
                <b
                  className={cn(
                    "block whitespace-nowrap text-[14px] tabular-nums transition-colors duration-200",
                    on ? "font-semibold text-[#222222]" : "font-medium text-[#6a6a6a]",
                  )}
                >
                  {weekTabLabel(w)}
                </b>
                <small className="mt-0.5 block h-4 text-[12px] leading-4">
                  {published ? (
                    <motion.span {...fadeIn} className={cn("block whitespace-nowrap", pub ? "text-[#222222]" : "text-[#929292]")}>
                      {pub ? "Pubblicata" : "Da pubblicare"}
                    </motion.span>
                  ) : (
                    <SkBar text="Da pubblicare" h={12} className="align-middle" />
                  )}
                </small>
              </button>
            );
          })}
          <span
            aria-hidden
            className="pointer-events-none absolute -bottom-px left-0 h-0.5 w-[12.5%]"
            style={{ transform: `translateX(${weekIdx * 100}%)`, transition: `transform 240ms ${EASE}` }}
          >
            <span className="absolute inset-y-0 left-0 right-3 bg-[#222222]" />
          </span>
        </div>
      </div>

      {/* Stato della settimana scelta */}
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4 border-b border-[#ebebeb] py-6">
        <div className="min-w-0">
          <div className="text-[22px] font-semibold leading-[26px] tracking-[-0.4px] tabular-nums text-[#222222]">{weekTitle(week)}</div>
          <div className="mt-1 h-5 text-[14px] leading-5 text-[#6a6a6a]">
            {published ? (
              <motion.span {...fadeIn} className="block">
                {isPublished ? "Pubblicata: gli allievi possono prenotare" : "Da pubblicare: gli allievi non la vedono ancora"}
              </motion.span>
            ) : (
              <SkBar text="Da pubblicare: gli allievi non la vedono ancora" h={14} className="align-middle" />
            )}
          </div>
        </div>
        {ready ? (
          <motion.div {...fadeIn} className={cn(kit.layer, "flex min-h-12 flex-wrap items-center gap-x-6 gap-y-3")}>
            {confirmUnpublish ? (
              <>
                <span className="text-[16px] text-[#222222]">Ritirare la settimana? Gli allievi non potranno più prenotarla.</span>
                <RowLink onClick={() => setConfirmUnpublish(false)} disabled={publishing}>
                  Annulla
                </RowLink>
                <RowLink onClick={() => void unpublish()} busy={publishing}>
                  Ritira
                </RowLink>
              </>
            ) : (
              <>
                <RowLink onClick={() => void copyPreviousWeek()} busy={copying} disabled={weekIdx === 0}>
                  Copia la settimana prima
                </RowLink>
                {isPublished ? (
                  <RowLink onClick={() => setConfirmUnpublish(true)}>Ritira</RowLink>
                ) : (
                  <Btn variant="primary" loading={publishing} onClick={() => void publish()} className="h-12 px-6 text-[16px]">
                    Pubblica la settimana
                  </Btn>
                )}
              </>
            )}
          </motion.div>
        ) : (
          <SkBlock className="h-12 w-[200px]" />
        )}
      </div>

      {/* Giorni: righe identiche alla «Settimana tipo» */}
      <div ref={daysRef}>
        {dates.map((date, k) => {
          const name = dayLabel(date);
          const lower = name.toLowerCase();
          if (!overrides) {
            return (
              <div key={k} className="grid grid-cols-[132px_1fr_auto] items-start gap-4 border-b border-[#ebebeb] py-4" aria-hidden>
                <div className="text-[16px] leading-[48px] text-[#222222]">{name}</div>
                <SkBlock className="h-12 w-[232px] max-w-full" />
                <div className="h-9 w-[76px]" />
              </div>
            );
          }
          const ranges = rangesOf(date);
          return (
            <motion.div
              key={k}
              {...fadeIn}
              data-date={date}
              className="grid grid-cols-[132px_1fr_auto] items-start gap-4 border-b border-[#ebebeb] py-4"
            >
              <div className="text-[16px] leading-[48px] text-[#222222]">{name}</div>
              <div className="flex min-w-0 flex-col gap-2">
                <AnimatePresence initial={false} mode="popLayout">
                  {ranges.length ? (
                    ranges.map((r, i) => (
                      <motion.div
                        key={`${k}-${i}`}
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.16, ease: "easeOut" }}
                        className="flex flex-wrap items-center gap-2"
                      >
                        <TimeRangeFields
                          range={r}
                          onChange={(side, v) => setSide(date, i, side, v)}
                          label={`${name}, fascia ${mmToLabel(r.startMinutes)}–${mmToLabel(r.endMinutes)}`}
                        />
                        {locations ? (
                          <div className="ml-2 w-[220px]">
                            <RangeLocationSelect
                              value={r.locationId ?? null}
                              locations={locations}
                              onChange={(id) => setLocation(date, i, id)}
                              label={`Luogo della fascia ${mmToLabel(r.startMinutes)}–${mmToLabel(r.endMinutes)} di ${lower}`}
                            />
                          </div>
                        ) : null}
                        <RoundIcon
                          label={`Togli la fascia ${mmToLabel(r.startMinutes)}–${mmToLabel(r.endMinutes)} di ${lower}`}
                          onClick={() => removeRange(date, i)}
                        >
                          <IcoX />
                        </RoundIcon>
                      </motion.div>
                    ))
                  ) : (
                    <motion.div
                      key={`${k}-off`}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.16, ease: "easeOut" }}
                      className="text-[16px] leading-[48px] text-[#6a6a6a]"
                    >
                      Non disponibile
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
              <div className="flex gap-1 pt-1.5">
                <RoundIcon label={`Aggiungi una fascia a ${lower}`} onClick={() => addRange(date)}>
                  <IcoPlus />
                </RoundIcon>
                <RoundIcon
                  label={`Copia gli orari di ${lower} su tutti i giorni attivi`}
                  onClick={() => copyToActive(date)}
                  className={ranges.length ? undefined : "pointer-events-none opacity-30"}
                >
                  <IcoCopy />
                </RoundIcon>
              </div>
            </motion.div>
          );
        })}
      </div>

      <p className="mt-4 max-w-[560px] text-[14px] leading-5 text-[#6a6a6a]">
        Ogni settimana parte vuota: si pubblicano solo i giorni con degli orari. Gli allievi prenotano solo le settimane
        pubblicate.
      </p>
    </div>
  );
}
