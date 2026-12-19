"use client";

import * as React from "react";
import * as RadioGroupPrimitive from "@radix-ui/react-radio-group";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { SELECTABLE_CARD, SELECTABLE_CARD_OFF, SELECTABLE_CARD_ON } from "@/components/ui/proto-styles";
import { chooseExistingStudentsMode } from "@/lib/actions/autoscuole-fascicolo.actions";
import type { ExistingStudentsMode } from "@/lib/autoscuole/fascicolo/existing-students";
import { cn } from "@/lib/utils";

import { fascicoloButtonClass } from "./fascicolo-ui";

/**
 * REG-872 — «Come vuoi gestire gli allievi già iscritti?». Lo vede il
 * titolare nella web app, con il modulo Gestionale acceso, finché la scelta
 * manca (non fatta nemmeno dal backoffice). Si sceglie una volta: dopo si
 * cambia solo dal backoffice. Chiuso senza scegliere torna al prossimo
 * accesso; intanto vale «Lasciali come sono».
 */
const OPTIONS: Array<{ value: ExistingStudentsMode; title: string; text: string }> = [
  {
    value: "skip",
    title: "Lasciali come sono",
    text: "Usano l'app come oggi. I loro documenti li completi tu, quando vuoi.",
  },
  {
    value: "dossier",
    title: "Fascicolo a tutti",
    text: "Ognuno compila il fascicolo nell'app ed entra quando gli dai il via.",
  },
];

export function ExistingStudentsDialog({
  open,
  onOpenChange,
  onChosen,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChosen: (mode: ExistingStudentsMode) => void;
}) {
  const toast = useFeedbackToast();
  const [choice, setChoice] = React.useState<ExistingStudentsMode | null>(null);
  const [saving, setSaving] = React.useState(false);

  const handleConfirm = async () => {
    if (!choice || saving) return;
    setSaving(true);
    const result = await chooseExistingStudentsMode({ mode: choice });
    setSaving(false);
    if (!result.success) {
      toast.error({ description: result.message });
      return;
    }
    toast.success({
      title: "Scelta salvata",
      description:
        result.data.mode === "dossier"
          ? "Gli allievi già iscritti compileranno il fascicolo."
          : "Gli allievi già iscritti continuano come sempre.",
    });
    onChosen(result.data.mode);
  };

  return (
    <Dialog open={open} onOpenChange={(next) => (saving ? undefined : onOpenChange(next))}>
      <DialogContent
        overlayClassName="z-[250]"
        className="z-[250] gap-0 p-7 sm:max-w-[480px] sm:p-8"
        data-testid="existing-students-dialog"
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- icona 3D statica, come in sala quiz */}
        <img src="/images/3d/cartellina.png" alt="" width={72} height={72} className="-ml-1 size-[72px] select-none" draggable={false} />
        <DialogTitle className="mt-4 pr-10 text-[22px] font-semibold leading-[1.2] tracking-[-0.4px] text-[#222222] sm:text-[24px]">
          Come vuoi gestire gli allievi già iscritti?
        </DialogTitle>
        <DialogDescription className="mt-2 text-[15px] font-medium leading-[1.45] text-[#6a6a6a]">
          Sono gli allievi che avevi prima di attivare il gestionale. Il contratto e la firma del genitore che hanno messo su carta valgono già.
        </DialogDescription>

        <RadioGroupPrimitive.Root
          value={choice ?? ""}
          onValueChange={(value) => setChoice(value as ExistingStudentsMode)}
          disabled={saving}
          aria-label="Allievi già iscritti"
          className="mt-6 grid gap-3"
        >
          {OPTIONS.map((option) => {
            const selected = choice === option.value;
            return (
              <RadioGroupPrimitive.Item
                key={option.value}
                value={option.value}
                data-testid={`existing-students-${option.value}`}
                // Card selezionabile del DS (§4b-bis): raggio 14, in rilievo / bordo interno nero.
                className={cn(
                  SELECTABLE_CARD,
                  "reglo-focus-ring flex min-h-[76px] w-full items-center gap-4 px-5 py-4 transition-[box-shadow,background-color,transform] active:scale-[0.99]",
                  selected ? SELECTABLE_CARD_ON : SELECTABLE_CARD_OFF,
                )}
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-[16px] font-semibold leading-[1.3] text-[#222222]">{option.title}</span>
                  <span className="mt-1 block text-[14px] font-medium leading-[1.4] text-[#6a6a6a]">{option.text}</span>
                </span>
                <span
                  aria-hidden
                  className={cn(
                    "flex size-[22px] shrink-0 items-center justify-center rounded-full transition-[box-shadow,background-color] duration-200 ease-out",
                    selected ? "bg-[#222222]" : "bg-white shadow-[inset_0_0_0_1.5px_#b0b0b0]",
                  )}
                >
                  <span
                    className={cn(
                      "size-2 rounded-full bg-white transition-[transform,opacity] duration-200 ease-out",
                      selected ? "scale-100 opacity-100" : "scale-0 opacity-0",
                    )}
                  />
                </span>
              </RadioGroupPrimitive.Item>
            );
          })}
        </RadioGroupPrimitive.Root>

        <div className="mt-7 flex flex-col-reverse gap-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[13px] font-medium leading-[1.4] text-[#6a6a6a]">Per cambiarla in seguito, scrivi all&apos;assistenza.</p>
          <Button
            type="button"
            size="bare"
            className={cn(fascicoloButtonClass, "w-full shrink-0 sm:w-auto")}
            data-testid="existing-students-confirm"
            disabled={!choice}
            loading={saving}
            onClick={() => void handleConfirm()}
          >
            Conferma
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
