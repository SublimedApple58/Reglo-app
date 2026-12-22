"use client";

import * as React from "react";

import { RoadApiError } from "@/lib/autoscuole/road/client";
import { OTHER_INSTRUCTOR_CONFIRM_CODE } from "@/lib/autoscuole/lesson-sheet-text";
import { Btn, Sheet, TextLink } from "@/components/agenda-v3/kit";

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

  // UI v2: il foglio di conferma del kit (centrato, X, Esc e tocco fuori = Annulla).
  const dialog = (
    <Sheet
      open={pending != null}
      onClose={() => answer(false)}
      narrow
      footer={
        <>
          <TextLink className="!inline-flex !h-10 !items-center !rounded-[12px] !bg-[#f2f2f2] !px-4 !text-[14px] !font-semibold !no-underline hover:!bg-[#e8e8e8]" onClick={() => answer(false)}>Annulla</TextLink>
          <Btn variant="primary" onClick={() => answer(true)}>
            Modifica
          </Btn>
        </>
      }
    >
      <div data-testid="road-colleague-confirm">
        <h2 className="text-[22px] font-semibold leading-7 tracking-[-0.4px] text-[#222222]">
          {instructorName ? `Guida di ${instructorName}` : "Guida di un collega"}
        </h2>
        <p className="mt-2 text-[16px] leading-[1.45] text-[#6a6a6a]">Questa guida non l&apos;hai fatta tu. Vuoi modificarla lo stesso?</p>
      </div>
    </Sheet>
  );

  return { guard, write, dialog };
}
