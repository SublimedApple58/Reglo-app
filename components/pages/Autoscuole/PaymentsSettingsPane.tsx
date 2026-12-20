"use client";

import React from "react";

import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { InlineToggle } from "@/components/ui/inline-toggle";
import { SkBar } from "@/components/ui/skeleton-v2";
import {
  getAutoscuolaSettings,
  updateAutoscuolaSettings,
} from "@/lib/actions/autoscuole-settings.actions";
import { FADE, SettingRow, Stepper, useDebouncedCommit } from "@/components/pages/Autoscuole/settings-v2/atoms";
import { RowLink } from "@/components/pages/Autoscuole/instructors-v2/shared";
import type { LessonCreditUnit } from "@/lib/autoscuole/lesson-credit-unit";

/**
 * Sotto-scheda «Crediti e annullamenti» di Prenotazioni e allievi.
 *
 * REG-780: niente euro. I prezzi guida e la penale in percentuale non si
 * impostano più da qui: la cancellazione tardiva trattiene la guida intera
 * (credito usato o guida da pagare) oppure la condona, e lo decide il titolare.
 * I valori salvati (`lessonPrice30/60`, `penaltyPercentPreset`) restano nel DB:
 * la percentuale tornerà con i crediti a tempo (REG-779, punto 5).
 * Stripe è dismesso.
 *
 * REG-783: «Un credito vale» (una guida o il tempo di guida). Non si salva da
 * qui: cambiare voce apre il dialogo di passaggio, che converte i saldi.
 *
 * UI v2 (piano 004, fase 8): righe `SettingRow` delle Impostazioni v2; il
 * preavviso è un contatore − + sugli stessi valori di prima (`CUTOFF_PRESETS`).
 * Auto-save come le pane Veicoli/Promemoria: ogni modifica persiste subito
 * il solo campo toccato, con rollback se il salvataggio fallisce.
 */

// Stessi valori di AUTOSCUOLA_PAYMENT_CUTOFF_PRESETS (lib/autoscuole/payments.ts).
const CUTOFF_PRESETS = [1, 2, 4, 6, 12, 24, 48, 50, 72] as const;

type SettingsPatch = {
  lessonCreditFlowEnabled?: boolean;
  lessonCreditsRequired?: boolean;
  penaltyCutoffHoursPreset?: (typeof CUTOFF_PRESETS)[number];
};

function PaymentsSettingsPane({
  countUnit,
  onOpenCountUnit,
}: {
  /** REG-840: «Le guide si contano», scelta in Generali. */
  countUnit: LessonCreditUnit;
  onOpenCountUnit: () => void;
}) {
  const toast = useFeedbackToast();
  const [loaded, setLoaded] = React.useState(false);
  const [creditFlowEnabled, setCreditFlowEnabled] = React.useState(false);
  const [creditsRequired, setCreditsRequired] = React.useState(true);
  const [cutoffHours, setCutoffHours] = React.useState("24");

  React.useEffect(() => {
    let active = true;
    const load = async () => {
      const res = await getAutoscuolaSettings();
      if (!active) return;
      if (res.success && res.data) {
        setCreditFlowEnabled(Boolean(res.data.lessonCreditFlowEnabled));
        setCreditsRequired(res.data.lessonCreditsRequired !== false);
        setCutoffHours(String(res.data.penaltyCutoffHoursPreset));
      } else {
        toast.error({
          description: res.message ?? "Impossibile caricare crediti e annullamenti.",
        });
      }
      setLoaded(true);
    };
    load();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Applica subito in UI, persiste il campo toccato, rollback se fallisce.
  const save = async (patch: SettingsPatch) => {
    const prev = { creditFlowEnabled, creditsRequired, cutoffHours };
    if (patch.lessonCreditFlowEnabled !== undefined) setCreditFlowEnabled(patch.lessonCreditFlowEnabled);
    if (patch.lessonCreditsRequired !== undefined) setCreditsRequired(patch.lessonCreditsRequired);
    if (patch.penaltyCutoffHoursPreset !== undefined) setCutoffHours(String(patch.penaltyCutoffHoursPreset));

    const res = await updateAutoscuolaSettings(patch);
    if (!res.success) {
      setCreditFlowEnabled(prev.creditFlowEnabled);
      setCreditsRequired(prev.creditsRequired);
      setCutoffHours(prev.cutoffHours);
      toast.error({
        description: res.message ?? "Impossibile salvare crediti e annullamenti.",
      });
    }
  };

  const cutoff = Number(cutoffHours) as (typeof CUTOFF_PRESETS)[number];
  const [cutoffDraft, changeCutoff] = useDebouncedCommit<number>(cutoff, (v) => {
    if (v !== Number(cutoffHours)) void save({ penaltyCutoffHoursPreset: v as (typeof CUTOFF_PRESETS)[number] });
  });

  if (!loaded) {
    return (
      <div aria-hidden>
        {[0, 1].map((i) => (
          <div key={i} className="flex items-start justify-between gap-6 border-b border-[#ebebeb] py-6">
            <div className="flex-1 space-y-2">
              <SkBar w={140} h={14} />
              <SkBar w={300} h={12} />
            </div>
            <SkBar w={44} h={26} />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div>
      <SettingRow
        title="Crediti guida"
        sub="Le guide si pagano con i crediti che carichi all'allievo."
        right={
          <InlineToggle
            checked={creditFlowEnabled}
            onChange={() => void save({ lessonCreditFlowEnabled: !creditFlowEnabled })}
            size="lg"
          />
        }
      />
      {creditFlowEnabled ? (
        <div className={FADE}>
          <SettingRow
            title="Servono crediti per prenotare"
            sub="Senza crediti l'allievo non prenota. Se lo spegni, la guida resta da pagare."
            right={
              <InlineToggle
                checked={creditsRequired}
                onChange={() => void save({ lessonCreditsRequired: !creditsRequired })}
                size="lg"
              />
            }
          />
          {/* REG-840: i crediti seguono «Le guide si contano», in Generali. */}
          <SettingRow
            title={countUnit === "minutes" ? "I crediti si contano a ore" : "I crediti si contano a guide"}
            sub={
              countUnit === "minutes"
                ? "Ogni guida scala la sua durata: una da 30 minuti scala mezz'ora."
                : "Ogni guida scala un credito, qualunque sia la durata."
            }
            right={
              <span data-testid="lesson-credit-unit">
                <RowLink onClick={onOpenCountUnit}>Cambia in Generali</RowLink>
              </span>
            }
          />
        </div>
      ) : null}
      <SettingRow
        title="Preavviso per annullare"
        sub="Chi annulla più tardi paga la guida; la condoni da Allievi › Cancellazioni tardive."
        right={
          <span data-testid="late-cancel-notice" className="inline-flex">
            <Stepper
              value={cutoffDraft}
              onChange={changeCutoff}
              options={CUTOFF_PRESETS}
              label={(h) => (h === 1 ? "1 ora prima" : `${h} ore prima`)}
              ariaLabel="Preavviso per annullare"
            />
          </span>
        }
      />
    </div>
  );
}

export default PaymentsSettingsPane;
