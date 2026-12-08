"use client";

import React from "react";

import { CreditUnitSwitchDialog } from "@/components/pages/Autoscuole/settings/CreditUnitSwitchDialog";
import { SettingRow, SETTING_SELECT_TRIGGER_CLASS } from "@/components/pages/Autoscuole/settings/SettingRow";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { CountUnit } from "@/lib/autoscuole/lesson-credit-unit";
import { cn } from "@/lib/utils";

/**
 * REG-840 — «Le guide si contano: a guide / a tempo». Un'unica scelta
 * dell'autoscuola, sempre visibile in Prenotazioni e allievi → Generali: la
 * leggono crediti, limite settimanale e blocco per chi ha da pagare. Cambiarla
 * apre il dialogo di passaggio (REG-783), che converte i saldi crediti se ce
 * ne sono e mostra come cambiano limite e soglia.
 */
export function CountUnitSetting({
  unit,
  onSwitched,
}: {
  unit: CountUnit;
  onSwitched: (unit: CountUnit) => void;
}) {
  // Il dialogo tiene l'unità di arrivo anche mentre si chiude (niente titolo che cambia).
  const [open, setOpen] = React.useState(false);
  const [target, setTarget] = React.useState<CountUnit>("minutes");

  return (
    <>
      <SettingRow
        stack
        title="Le guide si contano"
        description={
          unit === "minutes"
            ? "Ogni guida pesa la sua durata: nei crediti, nel limite settimanale e in quanto c'è da pagare."
            : "Ogni guida conta una, che duri mezz'ora o due ore: nei crediti, nel limite settimanale e in quanto c'è da pagare."
        }
        control={
          <Select
            value={unit}
            onValueChange={(value) => {
              if (value === unit) return;
              setTarget(value as CountUnit);
              setOpen(true);
            }}
          >
            <SelectTrigger
              className={cn(SETTING_SELECT_TRIGGER_CLASS, "w-full shrink-0 sm:w-[200px]")}
              data-testid="count-unit"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="lessons">A guide</SelectItem>
              <SelectItem value="minutes">A tempo</SelectItem>
            </SelectContent>
          </Select>
        }
      />
      <CreditUnitSwitchDialog open={open} toUnit={target} onOpenChange={setOpen} onSwitched={onSwitched} />
    </>
  );
}
