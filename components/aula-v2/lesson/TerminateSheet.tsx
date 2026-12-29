"use client";

import { useState } from "react";
import { Button, Sheet } from "@/components/sala-quiz/ui";
import s from "@/components/sala-quiz/sala.module.css";
import l from "./lesson.module.css";

/** «Terminare la lezione?» (anteprima 05-termina-conferma). Vive nel provider: si apre anche dalla presentazione. */
export function TerminateSheet({
  open,
  present,
  quizOpen,
  onClose,
  onConfirm,
}: {
  open: boolean;
  present: number;
  quizOpen: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <Sheet plain open={open} onClose={onClose} label="Terminare la lezione?">
      <h2 className={s.title}>Terminare la lezione?</h2>
      <p className={s.callout} style={{ marginTop: 12, fontSize: 16, lineHeight: "24px", color: "#6a6a6a" }}>
        {quizOpen ? "Il quiz aperto si chiude e i risultati si salvano. " : ""}
        {present === 0
          ? "Le presenze restano nel registro."
          : `${present === 1 ? "Chi è in aula esce" : `I ${present} in aula escono`} dalla lezione sul telefono. Le presenze restano nel registro.`}
      </p>
      <div style={{ display: "grid", gap: 8, marginTop: 32 }}>
        <Button
          block
          busy={busy}
          className={l.dark}
          onClick={async () => {
            setBusy(true);
            try {
              await onConfirm();
            } finally {
              setBusy(false);
            }
          }}
        >
          Termina lezione
        </Button>
        <Button block variant="secondary" onClick={onClose}>
          Continua
        </Button>
      </div>
    </Sheet>
  );
}
