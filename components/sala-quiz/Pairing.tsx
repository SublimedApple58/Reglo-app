"use client";

import { useState } from "react";
import { salaApi } from "./api";
import { Button, CodeBoxes, cx } from "./ui";
import s from "./sala.module.css";

/** Primo avvio del PC: il codice a 6 cifre delle impostazioni lo lega all'autoscuola. */
export function Pairing({ onPaired }: { onPaired: () => void }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(value = code) {
    if (value.length !== 6 || busy) return;
    setBusy(true);
    setError(null);
    try {
      await salaApi.pair(value, "");
      onPaired();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Codice non valido o scaduto.");
      setBusy(false);
    }
  }

  return (
    <main className={cx(s.moment, s.enter)} style={{ paddingTop: 80 }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/images/sala-quiz/sede.png" alt="" />
      <h1 className={s.title} style={{ marginTop: 24 }}>
        Collega questa postazione
      </h1>
      <p className={s.callout} style={{ marginTop: 10, maxWidth: 520 }}>
        Il codice lo trovi nella web app di Reglo, in Impostazioni › Sala quiz.
      </p>
      <form
        style={{ marginTop: 40, width: 520, maxWidth: "100%" }}
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <CodeBoxes
          autoFocus
          label="Codice della postazione"
          value={code}
          error={Boolean(error)}
          onChange={(v) => {
            setCode(v);
            setError(null);
          }}
        />
        <div className={s.errorText} role="alert">
          {error ?? ""}
        </div>
        <div style={{ marginTop: 16 }}>
          <Button type="submit" block busy={busy} disabled={code.length !== 6} testId="sala-pair">
            Continua
          </Button>
        </div>
      </form>
    </main>
  );
}
