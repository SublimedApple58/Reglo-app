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
  hero,
  due,
  theory,
  done,
  tiles,
  sub,
  cta = true,
}: {
  name: string;
  meta: string;
  flag?: string | null;
  figures: string[];
  facts: string[];
  hero?: boolean;
  due: number;
  theory?: boolean;
  done: number;
  tiles: string[];
  /** Aperta già su una sotto-vista. */
  sub?: boolean;
  cta?: boolean;
}) {
  const sync = useSkSync();
  const rows = (n: number, state = false) => Array.from({ length: n }, (_, i) => <LessonItemSkeleton key={i} state={state} />);
  return (
    <DialogFrame
      style={sync}
      back={sub}
      footer={cta && !sub ? <SkBlock className="h-12 w-[160px]" /> : undefined}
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
          <div className={d.figures}>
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
      {sub ? (
        <>
          <Title>Tutte le guide</Title>
          {rows(7, true)}
        </>
      ) : (
        <>
          {hero ? (
            <div className={p.hero} style={{ boxShadow: "inset 0 0 0 1px #ebebeb" }}>
              <SkBlock className={p.heroArt} />
              <div className={p.heroTx}>
                <h3>
                  <SkGhost>Pronto per l&apos;esame</SkGhost>
                </h3>
                <p>
                  <SkGhost>Dal 11 settembre</SkGhost>
                </p>
              </div>
            </div>
          ) : null}
          {theory ? null : (
            <section className={d.section}>
              <Title>Prossime guide</Title>
              <p className={d.none}>
                <SkGhost>Nessuna guida in programma</SkGhost>
              </p>
            </section>
          )}
          {due > 0 ? (
            <section className={d.section}>
              <Title>Da pagare {due}</Title>
              {rows(Math.min(3, due))}
              {due > 3 ? <SkBlock className={`${d.more} h-10 w-[250px]`} /> : null}
            </section>
          ) : null}
          {done > 0 ? (
            <section className={d.section}>
              <Title>Guide fatte</Title>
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
