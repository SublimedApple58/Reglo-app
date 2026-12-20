"use client";

import * as React from "react";
import { InlineToggle } from "@/components/ui/inline-toggle";
import type { useFeedbackToast } from "@/components/ui/feedback-toast";
import type { scheduleFromWeekly } from "@/lib/autoscuole/weekly-schedule";
import { WeekEditor } from "@/components/pages/Autoscuole/instructors-v2/WeekEditor";
import { SpecialDays } from "@/components/pages/Autoscuole/instructors-v2/SpecialDays";
import { RowLink, weekSummary } from "@/components/pages/Autoscuole/instructors-v2/shared";

type Weekly = Parameters<typeof scheduleFromWeekly>[0];
type Toast = ReturnType<typeof useFeedbackToast>;

/**
 * Disponibilità del veicolo (Impostazioni v2, piano 004 fase 7, tavole 10–12).
 * Orari suoi = stessa «Settimana tipo» per giorno e stessi «Giorni speciali»
 * dell'istruttore. Esclusivo che segue l'istruttore: niente orari né giorni
 * speciali (il motore li ignora davvero, `vehicle-resolution.ts`), solo
 * l'interruttore, che prima stava in Dettagli › Chi lo usa.
 */
export function VehicleAvailability({
  vehicleId,
  instructorName,
  instructorWeekly,
  follows,
  weekly,
  setFollows,
  goToDetails,
  onWeeklySaved,
  onWeeklyRemoved,
  refreshAgenda,
  toast,
}: {
  vehicleId: string;
  /** Istruttore esclusivo, se c'è. */
  instructorName: string | null;
  instructorWeekly: Weekly | null;
  follows: boolean;
  weekly: Weekly | null;
  setFollows: (next: boolean) => Promise<boolean>;
  goToDetails: () => void;
  onWeeklySaved: (next: NonNullable<Weekly>) => void;
  onWeeklyRemoved: () => void;
  refreshAgenda: () => void;
  toast: Toast;
}) {
  const exclusive = Boolean(instructorName);
  // L'interruttore si muove subito; se il server rifiuta torna com'era.
  const [on, setOn] = React.useState(exclusive && follows);
  React.useEffect(() => setOn(exclusive && follows), [exclusive, follows]);

  const flip = async () => {
    const next = !on;
    setOn(next);
    const ok = await setFollows(next);
    if (!ok) setOn(!next);
  };

  const first = instructorName?.trim().split(/\s+/)[0] ?? "";
  const hours = weekSummary(instructorWeekly);

  return (
    <div data-testid="vehicle-availability">
      {exclusive ? (
        <div className="flex items-start justify-between gap-6 border-b border-[#ebebeb] pb-6">
          <div className="min-w-0">
            <div className="text-[16px] leading-5 text-[#222222]">Orari dell&apos;istruttore</div>
            <div className="mt-1 max-w-[520px] text-[14px] leading-5 text-[#6a6a6a]">
              {on
                ? `Il veicolo è di ${instructorName} ed è libero quando lo è lui${hours ? `: ${hours}` : ""}. Spegni per dargli orari suoi.`
                : `Il veicolo è di ${instructorName} ma ha orari suoi. Accendi perché sia libero quando lo è ${first}.`}
            </div>
          </div>
          <InlineToggle checked={on} onChange={() => void flip()} size="lg" />
        </div>
      ) : null}

      <div key={on ? "segue" : "propri"} className="animate-[settings-fade_200ms_ease-out]">
        {on ? (
          <div className="flex items-start justify-between gap-6 border-b border-[#ebebeb] py-6">
            <div className="min-w-0">
              <div className="text-[16px] leading-5 text-[#222222]">Fermi del veicolo</div>
              <div className="mt-1 max-w-[560px] text-[14px] leading-5 text-[#6a6a6a]">
                Tagliando o guasto: in Dettagli metti lo stato «In manutenzione»: niente guide nuove finché non lo rimetti attivo, quelle già fissate restano.
              </div>
            </div>
            <RowLink onClick={goToDetails}>Vai a Dettagli</RowLink>
          </div>
        ) : (
          <>
            <div className={exclusive ? "pt-12" : undefined}>
              <WeekEditor
                ownerType="vehicle"
                instructorId={vehicleId}
                weekly={weekly}
                toast={toast}
                locations={null}
                sub="Quando il veicolo si può prenotare. Ogni giorno può avere più fasce."
                onSaved={(next) => {
                  onWeeklySaved(next);
                  refreshAgenda();
                }}
                onRemoved={() => {
                  onWeeklyRemoved();
                  refreshAgenda();
                }}
              />
            </div>
            <div className="mt-12">
              <SpecialDays
                ownerType="vehicle"
                instructorId={vehicleId}
                weekly={weekly}
                refreshAgenda={refreshAgenda}
                toast={toast}
                locations={null}
                sub="Orari diversi solo per alcuni giorni, per esempio il tagliando. Tocca un giorno o trascina su più giorni."
              />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
