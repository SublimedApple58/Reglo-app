"use client";

import { Button } from "@/components/sala-quiz/ui";
import s from "@/components/sala-quiz/sala.module.css";
import { APP_STORE_URL, PLAY_STORE_URL } from "@/lib/autoscuole/instructor-link-deeplink";
import a from "./aula.module.css";

/**
 * Lezioni v2 (08-B): il codice di una LEZIONE aperto dal browser. La presenza si segna solo dall'app (QR che
 * ruota): qui si spiega e si porta allo store. Se nella lezione c'è un quiz aperto la pagina va dritta al quiz.
 */
export function LessonOnApp() {
  const store = () => (/android/i.test(navigator.userAgent) ? PLAY_STORE_URL : APP_STORE_URL);
  return (
    <div className={s.root}>
      <div className={a.phone}>
        <header className={s.top}>
          <div className={s.brand}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/nav/logo-reglo-tight.png" alt="" />
            Lezione di teoria
          </div>
        </header>
        <main className={a.phoneMain} style={{ justifyContent: "center", textAlign: "center" }}>
          <h1 className={s.title}>La lezione si segue dall&apos;app</h1>
          <p className={a.phoneWait}>Apri l&apos;app Reglo e inquadra il QR sullo schermo dell&apos;aula: la presenza si segna da sola.</p>
          <div style={{ marginTop: 24 }}>
            <Button onClick={() => (window.location.href = store())}>Scarica l&apos;app</Button>
          </div>
          <p className={a.phoneAway}>Quando parte un quiz, lo trovi anche qui con il codice sullo schermo.</p>
        </main>
      </div>
    </div>
  );
}
