"use client";

import * as React from "react";
import { InlineToggle } from "@/components/ui/inline-toggle";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { TimePickerInput } from "@/components/ui/time-picker";
import { Btn } from "@/components/agenda-v3/kit";
import { RowLink, SectionHead, compressDays, labelToMm, mmToLabel } from "@/components/pages/Autoscuole/instructors-v2/shared";
import { FADE, PanelTitle, SettingRow, SettingsSidePanel, TIME_FIELD, Tiles } from "@/components/pages/Autoscuole/settings-v2/atoms";

export type PolicyLessonType = "manovre" | "urbano" | "extraurbano" | "notturna" | "autostrada" | "parcheggio" | "altro";
export type PolicyConstraint = { enabled: boolean; daysOfWeek: number[]; startMinutes: number; endMinutes: number };

const TYPES: Array<{ value: PolicyLessonType; label: string }> = [
  { value: "manovre", label: "Manovre" },
  { value: "urbano", label: "Urbano" },
  { value: "extraurbano", label: "Extraurbano" },
  { value: "notturna", label: "Notturna" },
  { value: "autostrada", label: "Autostrada" },
  { value: "parcheggio", label: "Parcheggio" },
  { value: "altro", label: "Altro" },
];
const DAYS = [1, 2, 3, 4, 5, 6, 0];
const DAY_LABEL: Record<number, string> = { 1: "Lun", 2: "Mar", 3: "Mer", 4: "Gio", 5: "Ven", 6: "Sab", 0: "Dom" };
const DEFAULT: PolicyConstraint = { enabled: false, daysOfWeek: [1, 2, 3, 4, 5], startMinutes: 9 * 60, endMinutes: 18 * 60 };
type When = "always" | "window";

const summary = (required: boolean, c: PolicyConstraint) => {
  const when = c.enabled
    ? `${compressDays(c.daysOfWeek).toLowerCase()}, ${mmToLabel(c.startMinutes)}–${mmToLabel(c.endMinutes)}`
    : "a ogni ora";
  return `${required ? "Obbligatoria" : "Facoltativa"} · ${when}`;
};

/**
 * Policy tipi guida v2 (piano 004 fase 8, tavole 12–14). Spenta: una riga sola.
 * Accesa: «almeno una guida per tipo» e una riga per tipo che riassume le sue
 * regole; «Modifica» apre il pannello con obbligatoria, quando si fa, giorni e
 * orario, salvati insieme con un solo «Salva».
 */
export function PolicyPane({
  policyEnabled,
  setPolicyEnabled,
  requiredTypesEnabled,
  setRequiredTypesEnabled,
  requiredTypes,
  constraints,
  saveType,
}: {
  policyEnabled: boolean;
  setPolicyEnabled: (next: boolean) => void;
  requiredTypesEnabled: boolean;
  setRequiredTypesEnabled: (next: boolean) => void;
  requiredTypes: PolicyLessonType[];
  constraints: Record<PolicyLessonType, PolicyConstraint>;
  /** Salva insieme obbligatoria e fascia di un tipo; false = rifiutato (l'errore lo mostra chi salva). */
  saveType: (type: PolicyLessonType, required: boolean, constraint: PolicyConstraint) => Promise<boolean>;
}) {
  const [open, setOpen] = React.useState<PolicyLessonType | null>(null);
  const [shownType, setShownType] = React.useState<PolicyLessonType>("manovre");
  const [dRequired, setDRequired] = React.useState(false);
  const [dC, setDC] = React.useState<PolicyConstraint>(DEFAULT);
  const [saving, setSaving] = React.useState(false);

  const edit = (type: PolicyLessonType) => {
    setShownType(type);
    setDRequired(requiredTypes.includes(type));
    setDC(constraints[type] ?? DEFAULT);
    setOpen(type);
  };

  const label = TYPES.find((t) => t.value === shownType)?.label ?? "";
  const toggleDay = (d: number) =>
    setDC((c) => ({ ...c, daysOfWeek: c.daysOfWeek.includes(d) ? c.daysOfWeek.filter((x) => x !== d) : [...c.daysOfWeek, d] }));
  const invalid = dC.enabled && (!dC.daysOfWeek.length || dC.endMinutes <= dC.startMinutes);
  const current = constraints[shownType] ?? DEFAULT;
  const dirty =
    dRequired !== requiredTypes.includes(shownType) ||
    dC.enabled !== current.enabled ||
    (dC.enabled &&
      (dC.startMinutes !== current.startMinutes ||
        dC.endMinutes !== current.endMinutes ||
        [...dC.daysOfWeek].sort().join() !== [...current.daysOfWeek].sort().join()));

  const save = async () => {
    if (!open || invalid) return;
    setSaving(true);
    const ok = await saveType(open, dRequired, dC);
    setSaving(false);
    if (ok) setOpen(null);
  };

  return (
    <div data-testid="policy-pane">
      <SettingRow
        title="Regole per tipo di guida"
        sub={policyEnabled ? "Quali tipi sono obbligatori e in che orari si fanno." : "Spenta: ogni tipo si prenota a ogni ora e nessuno è obbligatorio."}
        right={
          <InlineToggle
            checked={policyEnabled}
            onChange={() => setPolicyEnabled(!policyEnabled)}
            size="lg"
          />
        }
      />
      {policyEnabled ? (
        <div className={FADE}>
          <SettingRow
            title="Almeno una guida per tipo obbligatorio"
            sub="Prima dell'esame ogni allievo fa almeno una guida di ogni tipo obbligatorio."
            right={
              <InlineToggle
                checked={requiredTypesEnabled}
                onChange={() => setRequiredTypesEnabled(!requiredTypesEnabled)}
                size="lg"
              />
            }
          />
          <div className="mt-12">
            <SectionHead title="Tipi di guida" />
            {TYPES.map((t) => (
              <SettingRow
                key={t.value}
                testId={`policy-type-${t.value}`}
                title={t.label}
                sub={summary(requiredTypes.includes(t.value), constraints[t.value] ?? DEFAULT)}
                right={<RowLink onClick={() => edit(t.value)}>Modifica</RowLink>}
              />
            ))}
          </div>
        </div>
      ) : null}

      <SettingsSidePanel
        open={open !== null}
        onClose={() => setOpen(null)}
        contentKey={`policy-${shownType}`}
        footer={
          <Btn variant="primary" size="lg" block loading={saving} disabled={!dirty || invalid} onClick={() => void save()}>
            Salva
          </Btn>
        }
      >
        <div>
          <PanelTitle title={label} sub="Regole di questo tipo di guida." />
          <div className="mt-2">
            <SettingRow
              title="Obbligatoria"
              sub="L'allievo deve farne almeno una prima dell'esame."
              right={<InlineToggle checked={dRequired} onChange={() => setDRequired((v) => !v)} size="lg" />}
            />
          </div>
          <div className="mt-6 text-[16px] leading-5 text-[#222222]">Quando si fa</div>
          <div className="mt-3">
            <SegmentedControl<When>
              fluid
              value={dC.enabled ? "window" : "always"}
              onChange={(v) => setDC((c) => ({ ...c, enabled: v === "window" }))}
              options={[
                { value: "always", label: "A ogni ora" },
                { value: "window", label: "In una fascia" },
              ]}
            />
          </div>
          {dC.enabled ? (
            <div className={FADE}>
              <div className="mt-6 text-[14px] font-semibold text-[#222222]">Giorni</div>
              <Tiles items={DAYS} selected={dC.daysOfWeek} onToggle={toggleDay} cols={7} small label={(d) => DAY_LABEL[d]} />
              <div className="mt-6 text-[14px] font-semibold text-[#222222]">Orario</div>
              <div className="mt-3 flex items-center gap-2" role="group" aria-label={`Orario ${label}`}>
                <TimePickerInput
                  value={mmToLabel(dC.startMinutes)}
                  onChange={(v) => setDC((c) => ({ ...c, startMinutes: labelToMm(v) }))}
                  minuteStep={30}
                  className={TIME_FIELD}
                />
                <span className="text-[#6a6a6a]">–</span>
                <TimePickerInput
                  value={mmToLabel(dC.endMinutes)}
                  onChange={(v) => setDC((c) => ({ ...c, endMinutes: labelToMm(v) }))}
                  minuteStep={30}
                  maxTime="24:00"
                  className={TIME_FIELD}
                />
              </div>
              {invalid ? (
                <p className="mt-3 text-[14px] leading-5 text-[#6a6a6a]">
                  {dC.daysOfWeek.length ? "La fine deve venire dopo l'inizio." : "Scegli almeno un giorno."}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      </SettingsSidePanel>
    </div>
  );
}
