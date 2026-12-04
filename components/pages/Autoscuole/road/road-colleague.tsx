"use client";

import * as React from "react";

import { RoadApiError } from "@/lib/autoscuole/road/client";
import { OTHER_INSTRUCTOR_CONFIRM_CODE } from "@/lib/autoscuole/lesson-sheet-text";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

/** «Annulla» sull'avviso «Guida di <nome>»: non è un errore da mostrare. */
export class RoadColleagueCancelled extends Error {}

/**
 * Una scrittura sulle segnalazioni: `confirm` = l'avviso è già stato accettato
 * e va mandato al server (`confirmOtherInstructor`).
 */
export type RoadColleagueWrite = <T>(call: (confirm: boolean) => Promise<T>) => Promise<T>;

/**
 * REG-834 — le segnalazioni della guida di un collega (come nell'app,
 * `percorsoEdit.ts`): prima di toccarle l'istruttore conferma l'avviso «Guida
 * di <nome>», una volta sola per guida; da lì in poi le scritture portano la
 * conferma. Titolare e titolare-istruttore non lo vedono mai (lo decide il
 * server: `edit.otherInstructor`).
 *
 * - `guard(run)`: prima di aprire una modifica (aggiungi, «⋯»).
 * - `write(call)`: ogni scrittura. Se il server chiede comunque la conferma
 *   (dettaglio letto prima che la guida cambiasse istruttore), l'avviso compare
 *   qui e la scrittura riparte.
 */
export function useRoadColleagueConfirm({
  sessionId,
  other,
  instructorName,
}: {
  sessionId: string;
  other: boolean;
  instructorName: string | null | undefined;
}) {
  const confirmed = React.useRef(new Set<string>());
  const [pending, setPending] = React.useState<{ resolve: (yes: boolean) => void } | null>(null);

  const ask = React.useCallback(
    () => new Promise<boolean>((resolve) => setPending({ resolve })),
    [],
  );
  const answer = (yes: boolean) => {
    pending?.resolve(yes);
    setPending(null);
  };

  const guard = React.useCallback(
    (run: () => void) => {
      if (!other || confirmed.current.has(sessionId)) return run();
      void ask().then((yes) => {
        if (!yes) return;
        confirmed.current.add(sessionId);
        run();
      });
    },
    [ask, other, sessionId],
  );

  const write = React.useCallback<RoadColleagueWrite>(
    async (call) => {
      try {
        return await call(confirmed.current.has(sessionId));
      } catch (e) {
        const needsConfirm = e instanceof RoadApiError && e.code === OTHER_INSTRUCTOR_CONFIRM_CODE;
        if (!needsConfirm || confirmed.current.has(sessionId)) throw e;
        if (!(await ask())) throw new RoadColleagueCancelled();
        confirmed.current.add(sessionId);
        return call(true);
      }
    },
    [ask, sessionId],
  );

  const dialog = (
    <AlertDialog open={pending != null} onOpenChange={(open) => !open && answer(false)}>
      <AlertDialogContent data-testid="road-colleague-confirm">
        <AlertDialogHeader>
          <AlertDialogTitle>{instructorName ? `Guida di ${instructorName}` : "Guida di un collega"}</AlertDialogTitle>
          <AlertDialogDescription>Questa guida non l&apos;hai fatta tu. Vuoi modificarla lo stesso?</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Annulla</AlertDialogCancel>
          <AlertDialogAction onClick={() => answer(true)}>Modifica</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );

  return { guard, write, dialog };
}
