"use client";

import * as React from "react";
import { getStudentSalaQuiz, regenerateStudentQuizCode } from "@/lib/actions/sala-quiz.actions";
import { formatQuizCode } from "@/lib/sala-quiz/quiz-code-format";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { cn } from "@/lib/utils";
import { sectionLabelClass } from "./student-detail-ui";

/**
 * Tab Quiz dell'allievo › «Sala quiz» (REG-975): il codice quiz personale che
 * l'allievo scrive sul PC della sala quiz, con «Nuovo codice». Solo il
 * titolare (`OWNER`): per gli altri ruoli l'action risponde «non consentito» e
 * la sezione non compare. Vedi docs/features/sala-quiz.md.
 */
export function StudentSalaQuizSection({ studentId }: { studentId: string }) {
  const toast = useFeedbackToast();
  const [state, setState] = React.useState<"loading" | "hidden" | { code: string }>("loading");
  const [confirming, setConfirming] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    let alive = true;
    setState("loading");
    setConfirming(false);
    void getStudentSalaQuiz(studentId).then((res) => {
      if (!alive) return;
      setState(res.success && res.data.code ? { code: res.data.code } : "hidden");
    });
    return () => {
      alive = false;
    };
  }, [studentId]);

  if (state === "hidden") return null;

  const regenerate = async () => {
    setBusy(true);
    const res = await regenerateStudentQuizCode(studentId);
    setBusy(false);
    setConfirming(false);
    if (!res.success) {
      toast.error({ description: res.message ?? "Impossibile creare il codice." });
      return;
    }
    setState({ code: res.data.code });
    toast.success({ description: "Nuovo codice creato. Quello vecchio non vale più." });
  };

  return (
    <section className="border-b border-[#f2f2f2] py-7" data-testid="student-sala-quiz">
      <p className={cn(sectionLabelClass, "mb-3")}>Sala quiz</p>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="min-w-0 flex-1">
          <div className="text-[15px] font-medium text-[#222222]">Codice quiz</div>
          {state === "loading" ? (
            <Skeleton className="mt-2 h-8 w-36" />
          ) : (
            <div
              className="mt-1 font-sans text-[28px] font-semibold tracking-[0.12em] text-[#111111] tabular-nums"
              data-testid="student-quiz-code"
            >
              {formatQuizCode(state.code)}
            </div>
          )}
          <p className="mt-1 text-[13px] leading-[1.5] text-[#6a6a6a]">
            L&apos;allievo lo scrive sul PC della sala quiz per ritrovare i quiz nel suo profilo.
          </p>
        </div>
        {state === "loading" ? null : confirming ? (
          <div className="flex gap-2">
            <Button
              variant="secondary"
              size="bare"
              className="h-10 px-4 text-[14px]"
              onClick={() => setConfirming(false)}
            >
              Annulla
            </Button>
            <Button size="bare" className="h-10 px-4 text-[14px]" loading={busy} onClick={() => void regenerate()}>
              Crea nuovo codice
            </Button>
          </div>
        ) : (
          <Button
            variant="secondary"
            size="bare"
            className="h-10 px-4 text-[14px]"
            onClick={() => setConfirming(true)}
          >
            Nuovo codice
          </Button>
        )}
      </div>
      {confirming ? (
        <p className="mt-3 text-[13px] leading-[1.5] text-[#6a6a6a]">
          Il codice di adesso smette di valere e, se l&apos;allievo è collegato in sala quiz, esce.
        </p>
      ) : null}
    </section>
  );
}
