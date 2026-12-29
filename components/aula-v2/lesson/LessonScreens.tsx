"use client";

import { useEffect, useState } from "react";
import { Button, cx } from "@/components/sala-quiz/ui";
import s from "@/components/sala-quiz/sala.module.css";
import { AulaShell } from "../Shell";
import l from "./lesson.module.css";

/** Icona di Aula (libri), la stessa del menu della web app. */
export const AULA_BOOKS_ICON = "/images/nav/aula-3d.png";

/** Dopo un refresh: «✓ Lezione ripresa · 16 in aula» per 2,5 s, poi sparisce in dissolvenza (anteprima 15). */
export function LessonResumedToast({ count, onDone }: { count: number; onDone: () => void }) {
  const [gone, setGone] = useState(false);
  useEffect(() => {
    const a = setTimeout(() => setGone(true), 2500);
    const b = setTimeout(onDone, 2500 + 260);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, [onDone]);
  return (
    <div className={cx(l.toast, gone && l.toastGone)} role="status">
      <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M5 12l5 5L20 7" />
      </svg>
      Lezione ripresa
      <span className={s.num}>· {count} in aula</span>
    </div>
  );
}

/** Una sola scheda guida la lezione: l'altra mostra questo (anteprima 16). */
export function OtherTabScreen({ school, onContinue }: { school: string; onContinue: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  return (
    <div className={l.otherTab}>
      <AulaShell school={school} noLesson>
        <main className={l.otherBody} style={{ height: "calc(100dvh - 80px)" }}>
          <div className={l.otherInner}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={AULA_BOOKS_ICON} alt="" />
            <h1 className={s.title} style={{ marginTop: 20 }}>
              La lezione è aperta in un&apos;altra scheda
            </h1>
            <p className={s.callout} style={{ marginTop: 10 }}>
              Continua qui e l&apos;altra scheda si mette in pausa. Classe, slide e tempo restano uguali.
            </p>
            <div style={{ marginTop: 28 }}>
              <Button
                busy={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await onContinue();
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Continua qui
              </Button>
            </div>
          </div>
        </main>
      </AulaShell>
    </div>
  );
}
