"use client";

import * as React from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { DragSegmented } from "@/components/ui/drag-segmented";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { giveStudentsGo } from "@/lib/actions/autoscuole-fascicolo.actions";
import { joinList } from "@/lib/autoscuole/fascicolo/staff-view";
import type { TodoPerson } from "@/lib/autoscuole/fascicolo/todo";

import { fascicoloButtonClass } from "./fascicolo-ui";

type GoPhase = "TEORIA" | "PRATICA";

/**
 * REG-866 — «Dai il via» a più allievi insieme, da «Da fare oggi». È il cambio
 * fase di sempre fatto in blocco: l'allievo esce da «In attesa», riceve la
 * notifica e la pratica prende la data di iscrizione.
 *
 * Con la teoria attiva si sceglie da dove partono. La Teoria usa una licenza
 * quiz a testa: se non bastano il bottone resta spento e lo dice, invece di
 * far partire solo qualcuno.
 */
export function GiveGoDialog({
  students,
  open,
  onOpenChange,
  phasesEnabled,
  quizSeatsAvailable,
  onDone,
}: {
  students: TodoPerson[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  phasesEnabled: GoPhase[];
  quizSeatsAvailable: number;
  /** Dopo il via: chi sta sopra rilegge elenco e conteggi. */
  onDone: (doneIds: string[]) => void;
}) {
  const toast = useFeedbackToast();
  const theory = phasesEnabled.includes("TEORIA");
  const practice = phasesEnabled.includes("PRATICA") || !theory;
  const [phase, setPhase] = React.useState<GoPhase>(theory ? "TEORIA" : "PRATICA");
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (open) setPhase(theory ? "TEORIA" : "PRATICA");
  }, [open, theory]);

  const count = students.length;
  const seatsShort = phase === "TEORIA" && quizSeatsAvailable < count;
  const names = joinList(students.slice(0, 4).map((s) => s.name));
  const others = count - 4;

  const handleConfirm = async () => {
    if (saving || seatsShort) return;
    setSaving(true);
    const result = await giveStudentsGo({ studentIds: students.map((s) => s.studentId), phase });
    setSaving(false);
    if (!result.success) {
      toast.error({ description: result.message });
      return;
    }
    const { done, failed } = result.data;
    if (failed.length) {
      toast.error({
        title: failed.length === 1 ? "Un allievo non è partito" : `${failed.length} allievi non sono partiti`,
        description: failed[0].message,
      });
    } else {
      toast.success({
        title: done.length === 1 ? "Via dato" : `Via dato a ${done.length} allievi`,
        description: phase === "TEORIA" ? "Sono in Teoria." : "Sono in Pratica.",
      });
    }
    onDone(done);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={(next) => (saving ? undefined : onOpenChange(next))}>
      <DialogContent
        overlayClassName="z-[250]"
        className="z-[250] gap-0 rounded-[18px] p-7 sm:max-w-[440px]"
        data-testid="give-go-dialog"
        aria-describedby={undefined}
      >
        <DialogTitle className="pr-10 text-[22px] font-semibold leading-[1.2] tracking-[-0.4px] text-[#111111]">
          {count === 1 ? `Dai il via a ${students[0]?.firstName || students[0]?.name}` : `Dai il via a ${count} allievi`}
        </DialogTitle>
        <p className="mt-2 text-[14px] font-medium leading-[1.45] text-[#6a6a6a]">
          {count === 1
            ? "Esce da «In attesa» e parte con il suo percorso."
            : `${others > 0 ? `${names} e altri ${others}` : names} escono da «In attesa» e partono con il loro percorso.`}
        </p>

        {theory && practice ? (
          <div className="mt-[22px]">
            <p className="mb-[7px] ml-0.5 text-[14px] font-medium text-[#222222]">Da dove {count === 1 ? "parte" : "partono"}</p>
            <DragSegmented<GoPhase>
              value={phase}
              onChange={setPhase}
              options={[
                { value: "TEORIA", label: "Teoria" },
                { value: "PRATICA", label: "Pratica" },
              ]}
            />
          </div>
        ) : null}

        {phase === "TEORIA" ? (
          <p className="ml-0.5 mt-3 text-[13px] font-medium leading-[1.45] text-[#6a6a6a]" data-testid="give-go-seats">
            {seatsShort
              ? `Servono ${count} licenze quiz e ne hai ${Math.max(0, quizSeatsAvailable)}. Falli partire dalla Pratica oppure aggiungi licenze.`
              : count === 1
                ? "Usa una licenza quiz."
                : `Usano ${count} licenze quiz: ne hai ${quizSeatsAvailable}.`}
          </p>
        ) : null}

        <div className="mt-7 flex justify-end gap-2.5">
          <Button type="button" variant="ghost" size="bare" className={fascicoloButtonClass} disabled={saving} onClick={() => onOpenChange(false)}>
            Annulla
          </Button>
          <Button
            type="button"
            size="bare"
            className={fascicoloButtonClass}
            data-testid="give-go-confirm"
            disabled={seatsShort}
            loading={saving}
            onClick={() => void handleConfirm()}
          >
            Dai il via
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
