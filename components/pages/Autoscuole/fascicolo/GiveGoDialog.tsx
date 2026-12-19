"use client";

import * as React from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { DragSegmented } from "@/components/ui/drag-segmented";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { Skeleton } from "@/components/ui/skeleton";
import { approveStudentsDossier } from "@/lib/actions/autoscuole-fascicolo.actions";
import { keepsPhaseOnApproval } from "@/lib/autoscuole/fascicolo/gate-phase";
import { joinList } from "@/lib/autoscuole/fascicolo/staff-view";
import type { TodoPerson } from "@/lib/autoscuole/fascicolo/todo";

import { fascicoloButtonClass } from "./fascicolo-ui";

type GoPhase = "TEORIA" | "PRATICA" | "AWAITING";

const PHASE_LABELS: Record<GoPhase, string> = { TEORIA: "Teoria", PRATICA: "Foglio rosa", AWAITING: "In attesa" };

/**
 * REG-866 — «Dai il via»: approvare il fascicolo e dare il via sono un gesto
 * solo, per un allievo o per più insieme. Da quel momento l'allievo entra
 * nell'app (prima resta su «In attesa di conferma»).
 *
 * La fase la decide l'impostazione «Chi si registra dall'app parte da»: se è
 * Teoria o Foglio rosa (`forcedPhase`) ci passano da soli e qui non si sceglie
 * niente; se è «In attesa» si sceglie qui, compreso lasciarli In attesa. La
 * Teoria usa una licenza quiz a testa: se non bastano il bottone resta spento
 * e lo dice, invece di far partire solo qualcuno.
 *
 * REG-965 — chi ha già una fase (l'ha creato la segreteria e aspetta la
 * conferma dopo il «Primo accesso») la tiene: per lui non si sceglie niente.
 */
export function GiveGoDialog({
  students,
  open,
  onOpenChange,
  phasesEnabled,
  forcedPhase,
  quizSeatsAvailable,
  onDone,
}: {
  students: TodoPerson[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  phasesEnabled: Array<"TEORIA" | "PRATICA">;
  /**
   * La fase dell'impostazione dell'autoscuola; `null` = «In attesa», si sceglie
   * qui; `undefined` = impostazioni non ancora lette: non si indovina, si aspetta.
   */
  forcedPhase: "TEORIA" | "PRATICA" | null | undefined;
  quizSeatsAvailable: number;
  /** Dopo il via: chi sta sopra rilegge elenco e conteggi. */
  onDone: (doneIds: string[]) => void;
}) {
  const toast = useFeedbackToast();
  const choices = React.useMemo<GoPhase[]>(
    () => [
      ...(phasesEnabled.includes("TEORIA") ? (["TEORIA"] as const) : []),
      ...(phasesEnabled.includes("PRATICA") ? (["PRATICA"] as const) : []),
      "AWAITING",
    ],
    [phasesEnabled],
  );
  const initial: GoPhase = forcedPhase ?? choices[0];
  const [phase, setPhase] = React.useState<GoPhase>(initial);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (open) setPhase(initial);
  }, [open, initial]);

  const count = students.length;
  // Quanti sono ancora «In attesa»: solo per loro si sceglie (o si applica) la fase.
  const starting = students.filter((s) => !keepsPhaseOnApproval({ studentPhase: s.phase ?? "AWAITING" })).length;
  const keeping = count - starting;
  const settingsReady = forcedPhase !== undefined || starting === 0;
  const seatsShort = starting > 0 && phase === "TEORIA" && quizSeatsAvailable < starting;
  const keptPhase = keeping === 1 ? students.find((s) => keepsPhaseOnApproval({ studentPhase: s.phase ?? "AWAITING" }))?.phase : null;
  const names = joinList(students.slice(0, 4).map((s) => s.name));
  const goNote = count === 1 ? (students[0]?.goNote ?? null) : null;
  const others = count - 4;

  const handleConfirm = async () => {
    if (saving || seatsShort || !settingsReady) return;
    setSaving(true);
    const result = await approveStudentsDossier({ studentIds: students.map((s) => s.studentId), phase });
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
        description:
          starting === 0 || !result.data.phase || result.data.phase === "AWAITING"
            ? done.length === 1
              ? "Fascicolo approvato: ora entra nell'app."
              : "Fascicoli approvati: ora entrano nell'app."
            : `Fascicolo approvato, fase: ${PHASE_LABELS[result.data.phase]}.`,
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
        <DialogTitle className="pr-10 text-[22px] font-semibold leading-[1.2] tracking-[-0.4px] text-[#222222]">
          {count === 1 ? `Dai il via a ${students[0]?.firstName || students[0]?.name}` : `Dai il via a ${count} allievi`}
        </DialogTitle>
        <p className="mt-2 text-[14px] font-medium leading-[1.45] text-[#6a6a6a]">
          {count === 1
            ? goNote
              ? "Da adesso entra nell'app."
              : "Approvi il fascicolo: da adesso entra nell'app."
            : `Approvi il fascicolo di ${others > 0 ? `${names} e altri ${others}` : names}: da adesso entrano nell'app.`}
        </p>

        {goNote ? (
          // REG-981: il via a fascicolo incompleto (solo dalla scheda): cosa manca, lo carica dall'app.
          <p className="ml-0.5 mt-[18px] text-[14px] font-medium leading-[1.45] text-[#222222]" data-testid="give-go-incomplete">
            {goNote}
          </p>
        ) : null}

        {starting === 0 ? (
          <p className="ml-0.5 mt-[18px] text-[14px] font-medium text-[#222222]" data-testid="give-go-keeps">
            {count === 1
              ? `Resta in ${PHASE_LABELS[(keptPhase as GoPhase) ?? "PRATICA"] ?? "fase"}.`
              : "Restano nella fase che hanno."}
          </p>
        ) : !settingsReady ? (
          <Skeleton className="mt-[22px] h-11 w-full rounded-full" />
        ) : forcedPhase ? (
          <p className="ml-0.5 mt-[18px] text-[14px] font-medium text-[#222222]" data-testid="give-go-forced">
            {starting === 1 ? "Parte" : "Partono"} da {PHASE_LABELS[forcedPhase]}, come scelto nelle impostazioni.
          </p>
        ) : (
          <div className="mt-[22px]">
            <p className="mb-[7px] ml-0.5 text-[14px] font-medium text-[#222222]">In che fase {starting === 1 ? "lo metti" : "li metti"}</p>
            <DragSegmented<GoPhase>
              value={phase}
              onChange={setPhase}
              options={choices.map((value) => ({ value, label: PHASE_LABELS[value] }))}
            />
          </div>
        )}

        {starting > 0 && keeping > 0 ? (
          <p className="ml-0.5 mt-3 text-[13px] font-medium leading-[1.45] text-[#6a6a6a]">
            Chi ha già una fase la tiene.
          </p>
        ) : null}

        {starting > 0 && settingsReady && phase === "AWAITING" ? (
          <p className="ml-0.5 mt-3 text-[13px] font-medium leading-[1.45] text-[#6a6a6a]">
            {starting === 1 ? "Entra" : "Entrano"} nell&apos;app e {starting === 1 ? "resta" : "restano"} «In attesa»: la fase la scegli dopo.
          </p>
        ) : null}

        {starting > 0 && settingsReady && phase === "TEORIA" ? (
          <p className="ml-0.5 mt-3 text-[13px] font-medium leading-[1.45] text-[#6a6a6a]" data-testid="give-go-seats">
            {seatsShort
              ? `Servono ${starting} licenze quiz e ne hai ${Math.max(0, quizSeatsAvailable)}. Aggiungi licenze, oppure scegli un'altra fase.`
              : starting === 1
                ? "Usa una licenza quiz."
                : `Usano ${starting} licenze quiz: ne hai ${quizSeatsAvailable}.`}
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
            disabled={seatsShort || !settingsReady}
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
