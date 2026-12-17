"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/sala-quiz/ui";
import s from "@/components/sala-quiz/sala.module.css";
import a from "./aula.module.css";

/** «Scrivete il codice»: porta al quiz in classe senza inquadrare il QR. */
export function AulaLiveCode() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const clean = code.toUpperCase().replace(/[^A-Z0-9]/g, "");

  return (
    <div className={s.root}>
      <div className={a.phone}>
        <header className={s.top}>
          <div className={s.brand}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/nav/logo-reglo-tight.png" alt="" />
            Quiz in classe
          </div>
        </header>
        <form
          className={a.phoneMain}
          onSubmit={(e) => {
            e.preventDefault();
            if (clean.length !== 6) return;
            setBusy(true);
            router.push(`/aula-live/${clean}`);
          }}
        >
          <h1 className={s.largeTitle}>Scrivi il codice</h1>
          <p className={s.callout} style={{ marginTop: 8 }}>
            Lo vedi sullo schermo dell&apos;aula: sei lettere e numeri.
          </p>
          <input
            className={`${a.phoneField} ${a.codeField}`}
            placeholder="ABC 123"
            value={code}
            maxLength={9}
            onChange={(e) => setCode(e.target.value)}
            autoCapitalize="characters"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="go"
          />
          <div style={{ marginTop: "auto", paddingTop: 24 }}>
            <Button block type="submit" busy={busy} disabled={clean.length !== 6}>
              Entra
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
