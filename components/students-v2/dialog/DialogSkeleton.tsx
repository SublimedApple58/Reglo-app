"use client";

/** Lo skeleton totale del dialog: stesse colonne, sezioni e piede; si scambia tutto insieme (`Reveal`). */

import * as React from "react";
import { SkBlock, SkCircle, SkGhost, useSkSync } from "@/components/ui/skeleton-v2";
import { LessonItemSkeleton } from "@/components/ui/v2/lesson-item";
import p from "../profile.module.css";
import { DialogFrame } from "./ProfileDialog";
import d from "./dialog.module.css";

export function DialogSkeleton({
  name,
  meta,
  flag,
  figures,
  facts,
  steps = 0,
  lessons,
  due,
  done,
  tiles,
  tabs,
  tab = "panoramica",
}: {
  name: string;
  meta: string;
  flag?: string | null;
  figures: string[];
  facts: string[];
  /** Righe di «Prossimi passi» sotto la protagonista. */
  steps?: number;
  /** C'è «Prossime guide» con il suo bottone. */
  lessons?: boolean;
  due: number;
  done: number;
  tiles: string[];
  /** Le pill in cima; senza (ex allievi) la colonna è una sola. */
  tabs?: string[];
  tab?: "panoramica" | "guide" | "quiz" | "fascicolo";
}) {
  const sync = useSkSync();
  const rows = (n: number, state = false) => Array.from({ length: n }, (_, i) => <LessonItemSkeleton key={i} state={state} />);
  return (
    <DialogFrame
      style={sync}
      tabs={
        tabs ? (
          <div className="flex gap-x-2 py-0.5">
            {tabs.map((k) => (
              <div key={k} className="relative h-10 px-4 text-[13px] font-medium leading-10">
                <SkBlock className="absolute inset-0 rounded-full" />
                <span className="invisible">{k}</span>
              </div>
            ))}
          </div>
        ) : undefined
      }
      aside={
        <>
          <div className={d.who}>
            <SkCircle size={128} />
            <div className={d.name}>
              <SkGhost>{name || "Nome Cognome"}</SkGhost>
            </div>
            <div className={d.meta}>
              <SkGhost>{meta}</SkGhost>
            </div>
            {flag ? (
              <div className={d.flag}>
                <SkGhost>{flag}</SkGhost>
              </div>
            ) : null}
          </div>
          <div className={figures.length ? d.figures : `${d.figures} ${d.figuresNone}`}>
            {figures.map((k, i) => (
              <React.Fragment key={k}>
                <div className={d.figure}>
                  <SkGhost>{k}</SkGhost>
                  <SkGhost>{i ? "12" : "1 di 6"}</SkGhost>
                </div>
                {i === 0 ? <span className={d.meter} style={{ background: "#f2f2f2" }} /> : null}
              </React.Fragment>
            ))}
          </div>
          <div className={d.facts}>
            {facts.map((k, i) => (
              <div key={i} className={d.fact}>
                <SkCircle size={22} />
                <span>
                  <SkGhost>{k}</SkGhost>
                </span>
              </div>
            ))}
          </div>
        </>
      }
    >
      <div className={tabs ? "lg:pt-6" : undefined}>
        {tab === "guide" ? (
          <section className={d.section}>
            <Title>Guide fatte</Title>
            {rows(6, true)}
          </section>
        ) : tab !== "panoramica" ? (
          <>
            <SkBlock className="h-[96px] w-full rounded-[20px]" />
            <div className="mt-6">
              {Array.from({ length: 6 }, (_, i) => (
                <div key={i} className={d.kv} style={{ gridTemplateColumns: "minmax(0,1fr) auto" }}>
                  <SkGhost>Codice fiscale</SkGhost>
                  <SkGhost>Un valore</SkGhost>
                </div>
              ))}
            </div>
          </>
        ) : (
          <>
            {tabs ? (
              <div data-kind="" className={p.hero} style={{ boxShadow: "inset 0 0 0 1px #ebebeb" }}>
                <SkBlock className={p.heroArt} />
                <div className={p.heroTx}>
                  <h3>
                    <SkGhost>Nessuna guida in programma</SkGhost>
                  </h3>
                  <p>
                    <SkGhost>Dal 11 settembre</SkGhost>
                  </p>
                </div>
                <SkBlock className={`${p.heroBtn} h-12 w-[140px]`} />
              </div>
            ) : null}
            {steps > 0 ? (
              <section className={d.section}>
                <Title>Prossimi passi</Title>
                {Array.from({ length: steps }, (_, i) => (
                  <div key={i} className={d.kv}>
                    <SkGhost>Pronto per l&apos;esame</SkGhost>
                    <span>
                      <SkGhost>Mancano 5 ore di guida</SkGhost>
                    </span>
                    <SkBlock className="h-10 w-[91px]" />
                  </div>
                ))}
              </section>
            ) : null}
            {lessons ? (
              <section className={d.section}>
                <Title>Prossime guide</Title>
                <p className={d.none}>
                  <SkGhost>Nessuna guida in programma</SkGhost>
                </p>
                <SkBlock className={`${d.more} h-10 w-[130px]`} />
              </section>
            ) : null}
            {due > 0 ? (
              <section className={d.section}>
                <Title>Da pagare {due}</Title>
                {rows(Math.min(3, due))}
                {due > 3 ? <SkBlock className={`${d.more} h-10 w-[250px]`} /> : null}
              </section>
            ) : null}
            {!tabs && done > 0 ? (
              <section className={d.section}>
                <Title>Guide</Title>
                {rows(Math.min(4, done), true)}
                <SkBlock className={`${d.more} h-10 w-[200px]`} />
              </section>
            ) : null}
            <section className={d.section}>
              <Title>Dati</Title>
              {tiles.map((k) => (
                <div key={k} className={d.kv}>
                  <SkGhost>{k}</SkGhost>
                  <span>
                    <SkGhost>Un valore di esempio qui</SkGhost>
                  </span>
                  <SkBlock className="h-10 w-[91px]" />
                </div>
              ))}
            </section>
          </>
        )}
      </div>
    </DialogFrame>
  );
}

function Title({ children }: { children: React.ReactNode }) {
  return (
    <h2 className={d.title}>
      <SkGhost>{children}</SkGhost>
    </h2>
  );
}
