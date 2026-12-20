"use client";

import React from "react";

import { CreditUnitSwitchDialog } from "@/components/pages/Autoscuole/settings/CreditUnitSwitchDialog";
import { SettingRow } from "@/components/pages/Autoscuole/settings-v2/atoms";
import { SegmentedControl } from "@/components/ui/segmented-control";
import type { CountUnit } from "@/lib/autoscuole/lesson-credit-unit";

const UNIT_OPTIONS: Array<{ value: CountUnit; label: string }> = [
  { value: "lessons", label: "A guide" },
  { value: "minutes", label: "A ore" },
];

/**
 * REG-840 — «Le guide si contano: a guide / a ore». Un'unica scelta
 * dell'autoscuola, sempre visibile in Prenotazioni e allievi → Generali: la
 * leggono crediti, limite settimanale e blocco per chi ha da pagare. Il
 * segmentato NON cambia a freddo: toccare l'altra voce apre il dialogo di
 * passaggio (REG-783), che converte i saldi crediti se ce ne sono e mostra
 * come cambiano limite e soglia; il segmentato si sposta solo a passaggio fatto.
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
        title="Le guide si contano"
        sub={
          unit === "minutes"
            ? "Ogni guida pesa la sua durata: crediti, limite e da pagare."
            : "Ogni guida conta una, che duri mezz'ora o due ore: crediti, limite e da pagare."
        }
        right={
          <div data-testid="count-unit">
            <SegmentedControl
              value={unit}
              onChange={(value) => {
                if (value === unit) return;
                setTarget(value);
                setOpen(true);
              }}
              options={UNIT_OPTIONS}
              className="[&>button]:min-w-[84px]"
            />
          </div>
        }
      />
      <CreditUnitSwitchDialog open={open} toUnit={target} onOpenChange={setOpen} onSwitched={onSwitched} />
    </>
  );
}
