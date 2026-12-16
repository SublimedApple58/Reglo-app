"use client";

import { useEffect, useState } from "react";
import { QUIZ_CODE_ALPHABET, QUIZ_CODE_LENGTH } from "@/lib/sala-quiz/quiz-code-format";
import { salaApi, SalaApiError, type SalaStudent } from "./api";
import { Button, CodeBoxes, Sheet } from "./ui";
import s from "./sala.module.css";

type Step = { name: "code" } | { name: "noQuiz" };

/**
 * «Collega il tuo profilo»: l'allievo scrive il suo codice quiz personale
 * (6 caratteri, lo trova nell'app Reglo o glielo dà la segreteria) ed entra
 * subito. Niente codici via SMS o email.
 */
export function LinkSheet({
  open,
  onClose,
  onLinked,
}: {
  open: boolean;
  onClose: () => void;
  onLinked: (student: SalaStudent) => void;
}) {
  const [step, setStep] = useState<Step>({ name: "code" });
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Ogni apertura riparte da zero: alla postazione passa un'altra persona.
  useEffect(() => {
    if (!open) return;
    setStep({ name: "code" });
    setCode("");
    setError(null);
    setBusy(false);
  }, [open]);

  async function link(value = code) {
    if (busy || value.length !== QUIZ_CODE_LENGTH) return;
    setBusy(true);
    setError(null);
    try {
      const r = await salaApi.link(value);
      onLinked(r.student);
    } catch (e) {
      if (e instanceof SalaApiError && e.code === "NO_QUIZ") {
        setStep({ name: "noQuiz" });
      } else {
        setError(e instanceof Error ? e.message : "Codice non valido. Controllalo e riprova.");
        setCode("");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open={open} label="Collega il tuo profilo" onClose={onClose}>
      {step.name === "code" ? (
        <form
          className={s.fade}
          key="code"
          onSubmit={(e) => {
            e.preventDefault();
            void link();
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/3d/chiave-3d.png" alt="" width={96} height={96} />
          <h2 className={s.title} style={{ marginTop: 16 }}>
            Collega il tuo profilo
          </h2>
          <p className={s.callout} style={{ marginTop: 8 }}>
            Scrivi il tuo codice quiz: lo trovi nell&apos;app Reglo, nel tuo profilo, oppure chiedilo in segreteria. I
            quiz che fai qui li ritrovi nell&apos;app.
          </p>
          <div style={{ marginTop: 28 }}>
            <CodeBoxes
              autoFocus
              alphabet={QUIZ_CODE_ALPHABET}
              label="Il tuo codice quiz"
              value={code}
              error={Boolean(error)}
              onChange={(v) => {
                setCode(v);
                setError(null);
              }}
              onComplete={(v) => void link(v)}
            />
          </div>
          <div className={s.errorText} role="alert">
            {error ?? ""}
          </div>
          <div style={{ marginTop: 8 }}>
            <Button
              type="submit"
              block
              busy={busy}
              disabled={code.length !== QUIZ_CODE_LENGTH}
              testId="sala-link-submit"
            >
              Collegati
            </Button>
          </div>
        </form>
      ) : null}

      {step.name === "noQuiz" ? (
        <div className={s.fade} key="noquiz">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/3d/barriera-3d.png" alt="" width={96} height={96} />
          <h2 className={s.title} style={{ marginTop: 16 }}>
            Non hai ancora i quiz attivi
          </h2>
          <p className={s.callout} style={{ marginTop: 8 }}>
            Chiedi in segreteria di attivarli. Intanto puoi allenarti qui senza collegarti: le risposte non vengono salvate.
          </p>
          <div style={{ marginTop: 32 }}>
            <Button block onClick={onClose}>
              Allenati senza profilo
            </Button>
          </div>
        </div>
      ) : null}
    </Sheet>
  );
}
