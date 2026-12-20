"use client";

import { useState } from "react";

import { SegmentedControl } from "@/components/ui/segmented-control";
import { Tiles, FADE } from "@/components/pages/Autoscuole/settings-v2/atoms";
import { RowLink } from "@/components/pages/Autoscuole/instructors-v2/shared";
import {
  TRANSMISSIONLESS_CATEGORIES,
  type LessonTransmission,
} from "@/lib/autoscuole/location-for-license";

/**
 * «Patenti che si fanno qui» e «Cambio» del pannello luogo (piano 004 fase 8,
 * anteprima approvata): tessere 4 per riga e, sotto, un solo segmentato
 * Manuale | Automatico | Tutti e due che vale per tutte le patenti scelte.
 * Il cambio diverso per patente (REG-725, «B solo automatico») resta: con «Diverso
 * per patente» si apre una riga per patente, e si apre da solo se il luogo ha già
 * cambi diversi salvati.
 */

/** Nome breve della patente nella riga del cambio. */
const CATEGORY_NAMES: Record<string, string> = {
  B: "Auto",
  BE: "Auto con rimorchio",
  AMQ: "Quadriciclo leggero",
  B1: "Quadriciclo",
  AM: "Ciclomotore",
  A1: "Moto 125",
  A2: "Moto 35 kW",
  A: "Moto",
  C: "Camion",
  C1: "Camion fino a 7,5 t",
  C1E: "C1 con rimorchio",
  CE: "Camion con rimorchio",
  D: "Autobus",
  D1: "Minibus",
  D1E: "D1 con rimorchio",
  DE: "Autobus con rimorchio",
};

type Choice = "both" | LessonTransmission;
const CHOICES: Array<{ value: Choice; label: string }> = [
  { value: "manual", label: "Manuale" },
  { value: "automatic", label: "Automatico" },
  { value: "both", label: "Tutti e due" },
];

function otherPlacesLabel(names: readonly string[] | undefined): string {
  if (!names?.length) return "Solo qui";
  if (names.length === 1) return `Anche su ${names[0]}`;
  return `Anche su ${names.slice(0, -1).join(", ")} e ${names[names.length - 1]}`;
}

export const FIELD_LABEL = "mb-2.5 mt-6 text-[14px] font-semibold leading-[18px] text-[#222222]";

export type LicenseTransmissionPickerProps = {
  groups: Array<{ label: string; categories: readonly string[] }>;
  categories: string[];
  transmissions: Record<string, LessonTransmission>;
  onCategoriesChange: (next: string[]) => void;
  onTransmissionsChange: (next: Record<string, LessonTransmission>) => void;
  /** Patente → nomi degli ALTRI luoghi che la fanno (questo escluso). */
  otherPlaces: Record<string, string[]>;
};

export function LicenseTransmissionPicker({
  groups,
  categories,
  transmissions,
  onCategoriesChange,
  onTransmissionsChange,
  otherPlaces,
}: LicenseTransmissionPickerProps) {
  const order = groups.flatMap((g) => g.categories);
  const withGear = order.filter((c) => !TRANSMISSIONLESS_CATEGORIES.includes(c));
  const chosenGear = withGear.filter((c) => categories.includes(c));
  const valueOf = (c: string): Choice => transmissions[c] ?? "both";
  const uniform = chosenGear.every((c) => valueOf(c) === valueOf(chosenGear[0]));
  // `null` = decide il dato: cambi diversi già salvati aprono le righe per patente.
  const [perLicense, setPerLicense] = useState<boolean | null>(null);
  const split = (perLicense ?? !uniform) && chosenGear.length > 1;
  const shared: Choice | null = chosenGear.length && uniform ? valueOf(chosenGear[0]) : null;

  const toggle = (category: string) => {
    if (categories.includes(category)) {
      onCategoriesChange(categories.filter((c) => c !== category));
      if (transmissions[category]) {
        const rest = { ...transmissions };
        delete rest[category];
        onTransmissionsChange(rest);
      }
      return;
    }
    onCategoriesChange([...categories, category]);
    // Col segmentato unico la patente nuova prende il cambio scelto per le altre.
    if (!split && shared && shared !== "both" && withGear.includes(category)) {
      onTransmissionsChange({ ...transmissions, [category]: shared });
    }
  };

  const choose = (targets: string[], value: Choice) => {
    const next = { ...transmissions };
    for (const c of targets) {
      if (value === "both") delete next[c];
      else next[c] = value;
    }
    onTransmissionsChange(next);
  };

  return (
    <>
      <div className={FIELD_LABEL}>Patenti che si fanno qui</div>
      <Tiles
        items={order}
        selected={categories}
        onToggle={toggle}
        cols={4}
        small
        label={(c) => c}
        testId={(c) => `location-license-${c}`}
        className="mt-0"
      />

      {chosenGear.length > 0 ? (
        <div className={FADE}>
          <div className={FIELD_LABEL}>Cambio</div>
          {split ? (
            <div className="border-t border-[#ebebeb]">
              {chosenGear.map((category) => (
                <div
                  key={category}
                  data-testid={`location-gear-row-${category}`}
                  className={`border-b border-[#ebebeb] py-4 ${FADE}`}
                >
                  <div className="mb-3 flex items-baseline justify-between gap-3">
                    <span className="text-[16px] leading-5 text-[#222222]">
                      {category} · {CATEGORY_NAMES[category] ?? category}
                    </span>
                    <span className="truncate text-[14px] text-[#6a6a6a]">
                      {otherPlacesLabel(otherPlaces[category])}
                    </span>
                  </div>
                  <SegmentedControl
                    fluid
                    value={valueOf(category)}
                    onChange={(v) => choose([category], v)}
                    options={CHOICES}
                  />
                </div>
              ))}
            </div>
          ) : (
            <SegmentedControl
              fluid
              value={shared}
              onChange={(v) => choose(chosenGear, v)}
              options={CHOICES}
            />
          )}
          {chosenGear.length > 1 ? (
            <div className="mt-4">
              <RowLink
                className="text-[14px]"
                onClick={() => {
                  if (split) {
                    // Torna uguale per tutte: vale il cambio della prima patente.
                    choose(chosenGear, valueOf(chosenGear[0]));
                    setPerLicense(false);
                  } else {
                    setPerLicense(true);
                  }
                }}
              >
                {split ? "Uguale per tutte le patenti" : "Diverso per patente"}
              </RowLink>
            </div>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
