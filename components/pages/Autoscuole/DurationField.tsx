"use client";

import * as React from "react";
import { motion } from "motion/react";

import { TimePickerInput } from "@/components/ui/time-picker";
import { cn } from "@/lib/utils";
import {
  DURATION_CHIPS,
  durationFromEndTime,
  formatDurationChip,
  minutesToTime,
  timeToMinutes,
} from "@/lib/autoscuole/lesson-duration";

/**
 * Campo «Durata» condiviso: chip di durata rapide OPPURE l'orario di fine
 * (TimePicker). Entrambe le strade aggiornano `durationMin`.
 *
 * Nato per esami e blocchi dentro l'agenda; con REG-757 vale anche per le
 * guide (creazione in agenda, prenotazione multipla, EditAppointmentDialog,
 * ProposeSlotDialog del consorzio), così una guida CQC può durare 3 o 4 ore o
 * finire a un orario qualunque. La fine non supera le 24:00: una guida non
 * scavalca la mezzanotte.
 */

const EASE_OUT = [0.22, 1, 0.36, 1] as const;

export function DurationField({
  startTime,
  durationMin,
  onDurationChange,
  chips = DURATION_CHIPS,
  label = "Durata",
  labelClassName,
  size = "md",
  disabled = false,
}: {
  startTime: string;
  durationMin: number;
  onDurationChange: (min: number) => void;
  chips?: number[];
  /** null = nessuna etichetta (la mette il contenitore). */
  label?: React.ReactNode | null;
  labelClassName?: string;
  /** "sm" per gli spazi stretti (riga della prenotazione multipla). */
  size?: "sm" | "md";
  disabled?: boolean;
}) {
  const indicatorId = React.useId();
  const startMin = timeToMinutes(startTime);
  const endTime = minutesToTime(startMin + durationMin);
  // Durata "custom" = impostata dal picker fine, nessuna chip corrisponde.
  const customDuration = !chips.includes(durationMin);
  const sm = size === "sm";

  return (
    <div className={cn("flex flex-col gap-1.5", disabled && "pointer-events-none opacity-50")}>
      {label !== null ? (
        <div className={cn("text-[14px] font-normal text-[#222222]", labelClassName)}>{label}</div>
      ) : null}
      {/* Una cornice sola: chip + divisore + picker "fine" collaborano in un
          unico controllo. Si adatta alla larghezza DEL CAMPO (container query,
          non dello schermo): sotto i 440px la fine scende su una riga sua,
          separata da una linea sottile, invece di schiacciare le chip. */}
      {/* REG-776: binario incavato a capsula come i segmentati; quando la
          fine scende su una riga sua il binario resta tondo ma non a capsula. */}
      <div className="@container" data-testid="duration-field">
       <div
        className={cn(
          "flex flex-col rounded-[var(--radius)] bg-[#f2f2f2] @[440px]:flex-row @[440px]:items-center @[440px]:gap-1",
          sm ? "p-[3px]" : "p-1",
        )}
       >
        <div className="flex min-w-0 flex-1 items-center gap-0.5">
          {chips.map((m) => {
            const active = durationMin === m;
            return (
              <button
                key={m}
                type="button"
                disabled={disabled}
                aria-pressed={active}
                onClick={() => onDurationChange(m)}
                className={cn(
                  "relative min-w-0 flex-1 cursor-pointer rounded-[9px] font-normal tabular-nums transition-colors duration-200",
                  sm ? "py-[6px] text-[13px]" : "py-[8px] text-[14px]",
                  active ? "text-[#222222]" : "text-[#6a6a6a] hover:text-[#222222]",
                )}
              >
                {active ? (
                  <motion.span
                    layoutId={`duration-active-${indicatorId}`}
                    className="absolute inset-0 rounded-[9px] bg-white shadow-[0_1px_3px_rgba(0,0,0,0.12),0_0_0_0.5px_rgba(0,0,0,0.04)]"
                    transition={{ type: "tween", duration: 0.22, ease: EASE_OUT }}
                  />
                ) : null}
                <span className="relative">{formatDurationChip(m)}</span>
              </button>
            );
          })}
        </div>
        <div className="mt-1 flex shrink-0 items-center justify-between gap-1 border-t border-[#e4e4e4] pt-1 @[440px]:mt-0 @[440px]:justify-start @[440px]:border-t-0 @[440px]:pt-0">
          <div className="mx-0.5 hidden h-5 w-px shrink-0 bg-[#dddddd] @[440px]:block" />
          <span className={cn("pl-2 font-normal text-[#6a6a6a] @[440px]:pl-1", sm ? "text-[12px]" : "text-[13px]")}>
            fine
          </span>
          <TimePickerInput
            freeInput
            value={endTime}
            minTime={minutesToTime(Math.min(startMin + 15, 1440))}
            maxTime="24:00"
            minuteStep={15}
            className={cn(
              "h-auto shrink-0 gap-1.5 rounded-[9px] border-0 px-2.5 font-normal tabular-nums shadow-none transition-colors duration-200 hover:bg-white/70",
              sm ? "py-[6px] text-[13px]" : "py-[8px] text-[14px]",
              customDuration ? "bg-white text-[#222222]" : "bg-transparent",
            )}
            onChange={(t) => {
              const d = durationFromEndTime(startTime, t);
              if (d) onDurationChange(d);
            }}
          />
        </div>
       </div>
      </div>
    </div>
  );
}
