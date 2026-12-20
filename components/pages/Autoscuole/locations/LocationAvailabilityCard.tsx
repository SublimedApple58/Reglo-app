"use client";

import { useEffect, useRef, useState } from "react";

import { InlineToggle } from "@/components/ui/inline-toggle";
import { FADE, SettingRow, Stepper } from "@/components/pages/Autoscuole/settings-v2/atoms";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { updateAutoscuolaSettings } from "@/lib/actions/autoscuole-settings.actions";
import {
  LOCATION_CHANGE_BUFFER_MAX_MINUTES,
  LOCATION_CHANGE_BUFFER_MIN_MINUTES,
  LOCATION_CHANGE_BUFFER_STEP_MINUTES,
  MIN_LOCATIONS_FOR_AVAILABILITY_BY_LOCATION,
  availabilityByLocationEnabled,
  type LocationAvailabilitySettings,
} from "@/lib/autoscuole/location-availability";

/** Interruttore della riga: bottone `role="switch"` con l'etichetta, disegno di InlineToggle. */
export function RowSwitch({
  checked,
  label,
  onToggle,
  disabled,
  busy,
}: {
  checked: boolean;
  label: string;
  onToggle: () => void;
  disabled?: boolean;
  busy?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      aria-disabled={disabled || undefined}
      aria-busy={busy || undefined}
      onClick={() => {
        if (!disabled && !busy) onToggle();
      }}
      className="shrink-0 cursor-pointer disabled:cursor-default aria-disabled:cursor-default"
    >
      <InlineToggle checked={checked} size="lg" disabled={disabled} decorative />
    </button>
  );
}

/**
 * «Disponibilità per luogo» e «Pausa tra luoghi diversi» (REG-705) nella
 * sezione «Opzioni» di Sede e luoghi (piano 004 fase 8). Acceso, compare la
 * riga della pausa; acceso anche quello, il contatore dei minuti sotto la riga.
 *
 * Con la sola sede la card è spenta e non cliccabile: «per luogo» non vuol dire
 * niente con un luogo solo, e il server la tratta comunque come spenta.
 */
export function LocationAvailabilityCard({
  settings,
  activeLocationCount,
  onSaved,
}: {
  settings: LocationAvailabilitySettings;
  activeLocationCount: number;
  /** Riceve solo i campi salvati, da unire allo stato del genitore. */
  onSaved: (patch: Partial<LocationAvailabilitySettings>) => void;
}) {
  const toast = useFeedbackToast();
  const [local, setLocal] = useState(settings);
  const [saving, setSaving] = useState(false);
  const minutesTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Lo stato locale è la verità dopo il primo render (la card si monta coi
  // setting già letti): riallinearlo al genitore cancellerebbe i minuti ancora
  // in attesa di salvataggio.
  useEffect(() => () => {
    if (minutesTimer.current) clearTimeout(minutesTimer.current);
  }, []);

  const tooFewLocations = activeLocationCount < MIN_LOCATIONS_FOR_AVAILABILITY_BY_LOCATION;
  const enabled = availabilityByLocationEnabled(local.availabilityByLocation, activeLocationCount);

  // Ogni salvataggio tocca SOLO i suoi campi: due salvataggi vicini (interruttore
  // e poi minuti) non devono riportarsi a vicenda valori vecchi. In errore si
  // ripristinano solo i campi di quel salvataggio.
  const save = async (
    patch: Partial<LocationAvailabilitySettings>,
    revert: Partial<LocationAvailabilitySettings>,
  ) => {
    setSaving(true);
    try {
      const res = await updateAutoscuolaSettings(patch);
      if (!res.success) {
        setLocal((l) => ({ ...l, ...revert }));
        toast.error({ description: res.message ?? "Impossibile salvare." });
        return;
      }
      onSaved(patch);
    } catch {
      setLocal((l) => ({ ...l, ...revert }));
      toast.error({ description: "Errore di rete." });
    } finally {
      setSaving(false);
    }
  };

  const toggleMain = () => {
    if (saving || tooFewLocations) return;
    const next = !enabled;
    setLocal((l) => ({ ...l, availabilityByLocation: next }));
    void save({ availabilityByLocation: next }, { availabilityByLocation: !next });
  };

  const togglePause = () => {
    if (saving) return;
    const next = !local.locationChangeBufferEnabled;
    setLocal((l) => ({ ...l, locationChangeBufferEnabled: next }));
    void save({ locationChangeBufferEnabled: next }, { locationChangeBufferEnabled: !next });
  };

  // I minuti si salvano a pausa nei clic: chi va da 30 a 60 non fa sei salvataggi.
  const setMinutes = (value: number) => {
    if (value === local.locationChangeBufferMinutes) return;
    const saved = settings.locationChangeBufferMinutes;
    setLocal((l) => ({ ...l, locationChangeBufferMinutes: value }));
    if (minutesTimer.current) clearTimeout(minutesTimer.current);
    minutesTimer.current = setTimeout(() => {
      void save({ locationChangeBufferMinutes: value }, { locationChangeBufferMinutes: saved });
    }, 500);
  };

  const description = tooFewLocations
    ? "Serve almeno un luogo guida oltre alla sede."
    : enabled
      ? "Ogni fascia degli istruttori può avere un luogo e vale per gli allievi di quel luogo."
      : "Le disponibilità valgono per tutti gli allievi, in qualunque luogo.";

  return (
    <div data-testid="location-availability-card">
      <SettingRow
        title="Disponibilità per luogo"
        sub={description}
        right={
          <RowSwitch
            checked={enabled}
            label="Disponibilità per luogo"
            onToggle={toggleMain}
            disabled={tooFewLocations}
            busy={saving}
          />
        }
      />
      {enabled ? (
        <div className={FADE}>
          <SettingRow
            title="Pausa tra luoghi diversi"
            sub="Tempo per spostarsi tra due guide dello stesso istruttore in luoghi diversi."
            right={
              <RowSwitch
                checked={local.locationChangeBufferEnabled}
                label="Pausa tra luoghi diversi"
                onToggle={togglePause}
                busy={saving}
              />
            }
          >
            {local.locationChangeBufferEnabled ? (
              <div className={`mt-4 ${FADE}`} data-testid="location-change-buffer-minutes">
                <Stepper
                  value={local.locationChangeBufferMinutes}
                  label={(v) => `${v} minuti`}
                  onChange={setMinutes}
                  min={LOCATION_CHANGE_BUFFER_MIN_MINUTES}
                  max={LOCATION_CHANGE_BUFFER_MAX_MINUTES}
                  step={LOCATION_CHANGE_BUFFER_STEP_MINUTES}
                  ariaLabel="Minuti di pausa tra luoghi diversi"
                  width={92}
                />
              </div>
            ) : null}
          </SettingRow>
        </div>
      ) : null}
    </div>
  );
}
