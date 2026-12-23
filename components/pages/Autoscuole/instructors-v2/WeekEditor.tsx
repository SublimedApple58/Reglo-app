"use client";

import * as React from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  setAutoscuolaInstructorWeeklyAvailability,
  deleteAutoscuolaInstructorWeeklyAvailability,
  setAutoscuolaVehicleWeeklyAvailability,
  deleteAutoscuolaVehicleWeeklyAvailability,
} from "@/lib/actions/autoscuole.actions";
import {
  activeDaysOf,
  groupDaysByRanges,
  hasPerDayHours,
  scheduleFromWeekly,
  weeklyPayloadFromSchedule,
  type WeeklySchedule,
} from "@/lib/autoscuole/weekly-schedule";
import { RangeLocationSelect, type RangeLocationOption } from "@/components/pages/Autoscuole/locations/RangeLocationSelect";
import type { useFeedbackToast } from "@/components/ui/feedback-toast";
import {
  DAY_NAME,
  DAY_ORDER,
  IcoCopy,
  IcoPlus,
  IcoX,
  RoundIcon,
  RowLink,
  SectionHead,
  TimeRangeFields,
  labelToMm,
  mmToLabel,
  nextRangeAfter,
  type Range,
} from "./shared";

type Weekly = Parameters<typeof scheduleFromWeekly>[0];
type Toast = ReturnType<typeof useFeedbackToast>;

/**
 * Settimana tipo (Impostazioni v2, tavola 2): un giorno per riga, ogni giorno
 * con le sue fasce. Ogni modifica si salva da sola, come prima. Se tutti i
 * giorni attivi hanno le stesse fasce si salva nel modello condiviso, altrimenti
 * per giorno (lo stesso che scrive l'app istruttore): l'interruttore «Orari
 * diversi per giorno» di prima non serve più, la riga per giorno copre entrambi.
 */
export function WeekEditor({
  instructorId,
  weekly,
  onSaved,
  onRemoved,
  toast,
  locations,
  ownerType = "instructor",
}: {
  /** Id del proprietario: istruttore, o veicolo con `ownerType="vehicle"`. */
  instructorId: string;
  ownerType?: "instructor" | "vehicle";
  weekly: Weekly | null;
  onSaved: (next: NonNullable<Weekly>) => void;
  onRemoved: () => void;
  toast: Toast;
  /** Luoghi delle fasce, solo con «Disponibilità per luogo» effettiva (null = spenta). */
  locations: RangeLocationOption[] | null;
}) {
  const [schedule, setSchedule] = React.useState<WeeklySchedule>(() => scheduleFromWeekly(weekly));
  const hadPerDay = React.useRef(hasPerDayHours(weekly));
  const [confirmRemove, setConfirmRemove] = React.useState(false);
  const [removing, setRemoving] = React.useState(false);

  // Il server può cambiare la settimana da fuori (app istruttore, altra scheda).
  const weeklyKey = JSON.stringify(weekly ?? null);
  React.useEffect(() => {
    setSchedule(scheduleFromWeekly(weekly));
    hadPerDay.current = hasPerDayHours(weekly);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weeklyKey]);

  const commit = (next: WeeklySchedule) => {
    const prev = schedule;
    const days = activeDaysOf(next);
    if (!days.length) {
      toast.error({ description: "Lascia almeno un giorno con degli orari, oppure usa «Rimuovi tutti gli orari»." });
      return;
    }
    setSchedule(next);
    const uniform = groupDaysByRanges(next, DAY_ORDER).length <= 1;
    const payload = weeklyPayloadFromSchedule(next, hadPerDay.current || !uniform);
    if (!payload) return;
    const save =
      ownerType === "vehicle"
        ? setAutoscuolaVehicleWeeklyAvailability({ vehicleId: instructorId, ...payload })
        : setAutoscuolaInstructorWeeklyAvailability({ instructorId, ...payload });
    void save.then((res) => {
      if (!res.success || !res.data) {
        setSchedule(prev);
        toast.error({ description: res.message ?? "Impossibile salvare gli orari." });
        return;
      }
      if (!uniform) hadPerDay.current = true;
      onSaved(res.data as NonNullable<Weekly>);
    });
  };

  const setSide = (day: number, i: number, side: "a" | "b", label: string) => {
    const ranges = (schedule[day] ?? []).map((r) => ({ ...r }));
    const v = labelToMm(label);
    if (side === "a") ranges[i].startMinutes = v;
    else ranges[i].endMinutes = v;
    if (ranges[i].endMinutes <= ranges[i].startMinutes) {
      toast.error({ description: "L'orario di fine deve essere dopo l'inizio." });
      return;
    }
    commit({ ...schedule, [day]: ranges });
  };

  const setLocation = (day: number, i: number, locationId: string | null) =>
    commit({ ...schedule, [day]: (schedule[day] ?? []).map((r, k) => (k === i ? { ...r, locationId } : { ...r })) });

  const removeRange = (day: number, i: number) => {
    const ranges = (schedule[day] ?? []).filter((_, k) => k !== i);
    const next = { ...schedule };
    if (ranges.length) next[day] = ranges;
    else delete next[day];
    commit(next);
  };

  const addRange = (day: number) => {
    const current = schedule[day] ?? [];
    // Un giorno vuoto parte dalle fasce del primo giorno attivo, se c'è.
    const firstActive = DAY_ORDER.find((d) => (schedule[d]?.length ?? 0) > 0);
    const seed: Range[] = current.length
      ? [...current.map((r) => ({ ...r })), nextRangeAfter(current)]
      : firstActive != null
        ? schedule[firstActive].map((r) => ({ ...r }))
        : [nextRangeAfter([])];
    commit({ ...schedule, [day]: seed });
  };

  const copyToActive = (day: number) => {
    const source = schedule[day] ?? [];
    if (!source.length) return;
    const next: WeeklySchedule = { ...schedule };
    for (const d of DAY_ORDER) if ((schedule[d]?.length ?? 0) > 0) next[d] = source.map((r) => ({ ...r }));
    commit(next);
    toast.success({ description: `Gli orari di ${DAY_NAME[day].toLowerCase()} valgono ora per tutti i giorni attivi.` });
  };

  const removeAll = async () => {
    setRemoving(true);
    const res =
      ownerType === "vehicle"
        ? await deleteAutoscuolaVehicleWeeklyAvailability(instructorId)
        : await deleteAutoscuolaInstructorWeeklyAvailability(instructorId);
    setRemoving(false);
    setConfirmRemove(false);
    if (!res.success) {
      toast.error({ description: res.message ?? "Impossibile rimuovere gli orari." });
      return;
    }
    setSchedule({});
    hadPerDay.current = false;
    onRemoved();
  };

  const hasAny = activeDaysOf(schedule).length > 0;

  return (
    <section data-testid="week-editor">
      <SectionHead
        title="Settimana tipo"
        // la conseguenza sta sulla riga del titolo: quando arrivano gli orari niente si sposta
        action={
          hasAny ? undefined : (
            <span className="text-right text-[14px] leading-[18px] text-ink">
              {ownerType === "vehicle" ? "Senza orari non si può prenotare" : "Senza orari non riceve prenotazioni"}
            </span>
          )
        }
      />
      <div>
        {DAY_ORDER.map((d) => {
          const ranges = schedule[d] ?? [];
          const name = DAY_NAME[d];
          return (
            <div key={d} data-day-row={d} className="grid grid-cols-[minmax(0,1fr)_auto] items-start py-2 sm:grid-cols-[112px_minmax(0,1fr)_auto] sm:gap-x-4">
              <div className="text-[16px] leading-[48px] text-[#222222]">{name}</div>
              {/* telefono: giorno e comandi sulla prima riga, le fasce sotto a tutta larghezza */}
              <div className="flex min-w-0 flex-col gap-2 max-sm:order-last max-sm:col-span-2">
                <AnimatePresence initial={false} mode="popLayout">
                  {ranges.length ? (
                    ranges.map((r, i) => (
                      <motion.div
                        key={`${d}-${i}`}
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.16, ease: "easeOut" }}
                        className="flex flex-wrap items-center gap-2 sm:flex-nowrap"
                      >
                        <TimeRangeFields
                          range={r}
                          onChange={(side, v) => setSide(d, i, side, v)}
                          label={`${name}, fascia ${mmToLabel(r.startMinutes)}–${mmToLabel(r.endMinutes)}`}
                        />
                        {locations ? (
                          <div className="min-w-0 max-sm:order-last max-sm:w-full sm:ml-2 sm:max-w-[220px] sm:flex-1">
                            <RangeLocationSelect
                              value={r.locationId ?? null}
                              locations={locations}
                              onChange={(id) => setLocation(d, i, id)}
                              label={`Luogo della fascia ${mmToLabel(r.startMinutes)}–${mmToLabel(r.endMinutes)} di ${name.toLowerCase()}`}
                            />
                          </div>
                        ) : null}
                        <RoundIcon
                          label={`Togli la fascia ${mmToLabel(r.startMinutes)}–${mmToLabel(r.endMinutes)} di ${name.toLowerCase()}`}
                          onClick={() => removeRange(d, i)}
                        >
                          <IcoX />
                        </RoundIcon>
                      </motion.div>
                    ))
                  ) : (
                    <motion.div
                      key={`${d}-off`}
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
                <RoundIcon label={`Aggiungi una fascia a ${name.toLowerCase()}`} onClick={() => addRange(d)}>
                  <IcoPlus />
                </RoundIcon>
                <RoundIcon
                  label={`Copia gli orari di ${name.toLowerCase()} su tutti i giorni attivi`}
                  onClick={() => copyToActive(d)}
                  disabled={!ranges.length}
                >
                  <IcoCopy />
                </RoundIcon>
              </div>
            </div>
          );
        })}
      </div>
      {hasAny || weekly ? (
        <div className="flex min-h-[64px] items-center gap-6 pt-4">
          {confirmRemove ? (
            <>
              <span className="text-[16px] text-[#222222]">Rimuovere tutti gli orari della settimana?</span>
              <RowLink onClick={() => setConfirmRemove(false)} disabled={removing}>
                Annulla
              </RowLink>
              <RowLink onClick={() => void removeAll()} busy={removing}>
                Rimuovi
              </RowLink>
            </>
          ) : (
            <RowLink onClick={() => setConfirmRemove(true)}>Rimuovi tutti gli orari</RowLink>
          )}
        </div>
      ) : null}
    </section>
  );
}
