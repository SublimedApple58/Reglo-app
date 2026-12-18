"use client";

import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { Bone, Button, IconChevron, cx } from "@/components/sala-quiz/ui";
import s from "@/components/sala-quiz/sala.module.css";
import type { VeilFill } from "@/components/Layout/space-transition";

/**
 * Skeleton della home di Aula per il velo del passaggio dalla web app
 * (`components/Layout/space-transition.ts`). Stessa impalcatura e stesse
 * classi della pagina vera (testata, titolo, hero, due card, argomenti), con i
 * testi fissi già scritti e un `Bone` dove arrivano i dati: quando il velo
 * sfuma sulla pagina vera non si sposta niente.
 */
function AulaSkeleton({ school }: { school: string }) {
  return (
    <div className={s.root}>
      <header className={s.top}>
        <div className={s.brand}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/nav/logo-reglo-tight.png" alt="" />
          Aula
          {school ? <span className={s.school}>{school}</span> : null}
        </div>
        <Button variant="outline" size="pill">
          Torna a Reglo
        </Button>
      </header>
      <main className={s.screen} style={{ paddingTop: 48, paddingBottom: 72, overflow: "hidden" }}>
        <h1 className={s.largeTitle}>Aula</h1>
        <p className={s.callout} style={{ marginTop: 8 }}>
          Le lezioni di teoria, pronte da presentare in classe.
        </p>
        <section className={cx(s.hero, s.heroAction)}>
          <Bone w={132} h={132} r={24} style={{ flex: "none" }} />
          <div className={s.heroText}>
            <Bone w="55%" h={28} r={8} />
            <Bone w="80%" h={18} r={6} style={{ marginTop: 14 }} />
          </div>
        </section>
        <div className={s.cards2}>
          {[
            { icon: "/images/3d/aula-quiz-classe-3d.png", title: "Quiz in classe", sub: "La classe risponde dal telefono" },
            { icon: "/images/3d/aula-presentazioni-3d.png", title: "Le tue presentazioni", sub: null },
          ].map((c) => (
            <div key={c.title} className={s.rowcard}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={c.icon} alt="" />
              <div style={{ minWidth: 0, flex: 1 }}>
                <div className={s.rcTitle}>{c.title}</div>
                {c.sub ? <div className={s.rcSub}>{c.sub}</div> : <Bone w="70%" h={14} r={5} style={{ marginTop: 6 }} />}
              </div>
              <span className={s.chev}>
                <IconChevron />
              </span>
            </div>
          ))}
        </div>
        <div className={s.sectionHead}>
          <h2 className={s.section}>Argomenti</h2>
        </div>
        <div className={s.rows}>
          {Array.from({ length: 8 }, (_, k) => (
            <div key={k} className={s.row} style={{ cursor: "default" }}>
              <Bone w={40} h={40} r={10} style={{ flex: "none" }} />
              <Bone w="60%" h={18} r={6} />
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}

/** Riempimento del velo con lo skeleton di Aula. */
export const aulaVeilFill =
  (school: string): VeilFill =>
  (panel) => {
    const root = createRoot(panel);
    // Subito nel DOM: il velo parte già con lo skeleton.
    flushSync(() => root.render(<AulaSkeleton school={school} />));
    return () => setTimeout(() => root.unmount(), 0);
  };
