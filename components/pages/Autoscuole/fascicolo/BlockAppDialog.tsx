"use client";

import * as React from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { revokeStudentDossierGo } from "@/lib/actions/autoscuole-fascicolo.actions";
import { REVOKE_NOTE_MAX } from "@/lib/autoscuole/fascicolo/access";

import { fascicoloButtonClass } from "./fascicolo-ui";

/** «ad Anna», «a Marco»: la «d» davanti a vocale. */
const toName = (name: string) => (/^[aeiouàèéìòù]/i.test(name) ? `ad ${name}` : `a ${name}`);

/**
 * REG-981 — «Blocca app» (anteprime 08–10, approvate da Tiziano il 17/12/2026).
 * La segreteria toglie il via a chi ha qualcosa che manca o è rimandato:
 * l'app torna sulla schermata di blocco, con la nota facoltativa, finché non
 * gli si ridà il via. Le guide già prenotate restano.
 */
export function BlockAppDialog({
  student,
  open,
  onOpenChange,
  onDone,
}: {
  student: { studentId: string; firstName: string } | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
}) {
  const toast = useFeedbackToast();
  const [note, setNote] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const noteId = React.useId();

  React.useEffect(() => {
    if (open) setNote("");
  }, [open]);

  const name = student?.firstName || "l'allievo";

  const handleConfirm = async () => {
    if (!student || saving) return;
    setSaving(true);
    const result = await revokeStudentDossierGo({ studentId: student.studentId, note: note.trim() || null });
    setSaving(false);
    if (!result.success) {
      toast.error({ description: result.message });
      return;
    }
    toast.success({ title: "App bloccata", description: `${name} rientra quando ridai il via.` });
    onDone();
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={(next) => (saving ? undefined : onOpenChange(next))}>
      <DialogContent
        overlayClassName="z-[250]"
        className="z-[250] gap-0 rounded-[18px] p-7 sm:max-w-[440px]"
        data-testid="block-app-dialog"
        aria-describedby={undefined}
      >
        <DialogTitle className="pr-10 text-[22px] font-semibold leading-[1.2] tracking-[-0.4px] text-[#111111]">
          Blocca l&apos;app {toName(name)}
        </DialogTitle>
        <p className="mt-2 text-[14px] font-medium leading-[1.45] text-[#6a6a6a]">
          Non entra più nell&apos;app finché non ridai il via. Le guide già prenotate restano.
        </p>

        <label htmlFor={noteId} className="mb-[7px] ml-0.5 mt-[22px] block text-[14px] font-medium text-[#222222]">
          Nota
        </label>
        <textarea
          id={noteId}
          value={note}
          maxLength={REVOKE_NOTE_MAX}
          rows={3}
          disabled={saving}
          placeholder="Facoltativa: la legge l'allievo"
          data-testid="block-app-note"
          onChange={(event) => setNote(event.target.value)}
          className="w-full resize-none rounded-[18px] border-0 bg-white px-3.5 py-3 text-[15px] font-medium leading-[1.4] text-[#222222] shadow-clay-sink outline-none placeholder:text-[#b0b0b0] focus:shadow-clay-focus disabled:opacity-60"
        />

        <div className="mt-7 flex justify-end gap-2.5">
          <Button type="button" variant="ghost" size="bare" className={fascicoloButtonClass} disabled={saving} onClick={() => onOpenChange(false)}>
            Annulla
          </Button>
          <Button
            type="button"
            size="bare"
            className={fascicoloButtonClass}
            data-testid="block-app-confirm"
            loading={saving}
            onClick={() => void handleConfirm()}
          >
            Blocca app
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
