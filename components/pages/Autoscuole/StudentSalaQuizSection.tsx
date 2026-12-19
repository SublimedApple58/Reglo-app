"use client";

import * as React from "react";
import {
  getStudentSalaQuiz,
  regenerateStudentQuizCode,
  regenerateStudentSchede,
} from "@/lib/actions/sala-quiz.actions";
import { formatQuizCode } from "@/lib/sala-quiz/quiz-code-format";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { cn } from "@/lib/utils";
import { sectionLabelClass } from "./student-detail-ui";

type Schede = { regeneratedAt: string | null; done: number; total: number };
type Data = { code: string; schede: Schede | null };

function dayLabel(iso: string) {
  return new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", day: "numeric", month: "long" }).format(
    new Date(iso),
  );
}

/** Riga con titolo, valore, nota e un comando che chiede conferma sul posto. */
function ConfirmRow({
  title,
  value,
  note,
  action,
  confirmLabel,
  confirmNote,
  busy,
  onConfirm,
  testId,
}: {
  title: string;
  value: React.ReactNode;
  note: string;
  action: string;
  confirmLabel: string;
  confirmNote: string;
  busy: boolean;
  onConfirm: () => Promise<boolean>;
  testId: string;
}) {
  const [confirming, setConfirming] = React.useState(false);
  return (
    <div data-testid={testId}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="min-w-0 flex-1">
          <div className="text-[15px] font-medium text-[#222222]">{title}</div>
          {value}
          <p className="mt-1 text-[13px] leading-[1.5] text-[#6a6a6a]">{note}</p>
        </div>
        {confirming ? (
          <div className="flex gap-2">
            <Button
              variant="secondary"
              size="bare"
              className="h-10 px-4 text-[14px]"
              onClick={() => setConfirming(false)}
            >
              Annulla
            </Button>
            <Button
              size="bare"
              className="h-10 px-4 text-[14px]"
              loading={busy}
              onClick={() => void onConfirm().then((ok) => ok && setConfirming(false))}
              data-testid={`${testId}-confirm`}
            >
              {confirmLabel}
            </Button>
          </div>
        ) : (
          <Button
            variant="secondary"
            size="bare"
            className="h-10 px-4 text-[14px]"
            onClick={() => setConfirming(true)}
            data-testid={`${testId}-action`}
          >
            {action}
          </Button>
        )}
      </div>
      {confirming ? <p className="mt-3 text-[13px] leading-[1.5] text-[#6a6a6a]">{confirmNote}</p> : null}
    </div>
  );
}

/**
 * Tab Quiz dell'allievo › «Sala quiz» (REG-975): il codice quiz personale che
 * l'allievo scrive sul PC della sala quiz («Nuovo codice») e le sue schede
 * («Rigenera le schede»). Solo il titolare (`OWNER`): per gli altri ruoli
 * l'action risponde «non consentito» e la sezione non compare.
 * Vedi docs/features/sala-quiz.md.
 */
export function StudentSalaQuizSection({ studentId }: { studentId: string }) {
  const toast = useFeedbackToast();
  const [data, setData] = React.useState<"loading" | "hidden" | Data>("loading");
  const [busy, setBusy] = React.useState<"code" | "schede" | null>(null);

  React.useEffect(() => {
    let alive = true;
    setData("loading");
    void getStudentSalaQuiz(studentId).then((res) => {
      if (!alive) return;
      setData(res.success && res.data.code ? { code: res.data.code, schede: res.data.schede } : "hidden");
    });
    return () => {
      alive = false;
    };
  }, [studentId]);

  if (data === "hidden") return null;

  const newCode = async () => {
    setBusy("code");
    const res = await regenerateStudentQuizCode(studentId);
    setBusy(null);
    if (!res.success) {
      toast.error({ description: res.message ?? "Impossibile creare il codice." });
      return false;
    }
    setData((d) => (typeof d === "object" ? { ...d, code: res.data.code } : d));
    toast.success({ description: "Nuovo codice creato. Quello vecchio non vale più." });
    return true;
  };

  const newSchede = async () => {
    setBusy("schede");
    const res = await regenerateStudentSchede(studentId);
    setBusy(null);
    if (!res.success) {
      toast.error({ description: res.message ?? "Impossibile rigenerare le schede." });
      return false;
    }
    setData((d) => (typeof d === "object" ? { ...d, schede: res.data.schede } : d));
    toast.success({ description: "Schede rigenerate." });
    return true;
  };

  return (
    <section className="border-b border-[#f2f2f2] py-7" data-testid="student-sala-quiz">
      <p className={cn(sectionLabelClass, "mb-3")}>Sala quiz</p>
      {data === "loading" ? (
        <div className="space-y-3">
          <Skeleton className="h-5 w-28" />
          <Skeleton className="h-8 w-36" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      ) : (
        <div className="space-y-6">
          <ConfirmRow
            testId="student-quiz-code"
            title="Codice quiz"
            value={
              <div
                className="mt-1 font-sans text-[28px] font-semibold tracking-[0.12em] text-[#222222] tabular-nums"
                data-testid="student-quiz-code-value"
              >
                {formatQuizCode(data.code)}
              </div>
            }
            note="L'allievo lo scrive sul PC della sala quiz per ritrovare i quiz nel suo profilo."
            action="Nuovo codice"
            confirmLabel="Crea nuovo codice"
            confirmNote="Il codice di adesso smette di valere e, se l'allievo è collegato in sala quiz, esce."
            busy={busy === "code"}
            onConfirm={newCode}
          />
          {data.schede ? (
            <div className="border-t border-[#f2f2f2] pt-6">
              <ConfirmRow
                testId="student-schede"
                title="Schede"
                value={
                  <div className="mt-1 text-[15px] text-[#222222]">
                    {data.schede.done} di {data.schede.total} fatte
                    <span className="text-[#6a6a6a]">
                      {" · "}
                      {data.schede.regeneratedAt
                        ? `rigenerate il ${dayLabel(data.schede.regeneratedAt)}`
                        : "schede standard"}
                    </span>
                  </div>
                }
                note="Rigenerale quando le ha finite: riparte con domande in un ordine nuovo."
                action="Rigenera le schede"
                confirmLabel="Rigenera"
                confirmNote="Le schede già fatte restano nello storico e le statistiche non cambiano. Se ne ha una in corso la finisce; dalla prossima usa quelle nuove, anche nell'app."
                busy={busy === "schede"}
                onConfirm={newSchede}
              />
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
}
