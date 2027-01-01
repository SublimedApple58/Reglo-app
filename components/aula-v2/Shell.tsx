"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, cx } from "@/components/sala-quiz/ui";
import { aulaReturnHref, crossfadeTo } from "./navigation";
import s from "@/components/sala-quiz/sala.module.css";
import a from "./aula.module.css";
import { AulaBase, useAulaBase } from "./base";
import { LessonPill } from "./lesson/LessonPill";
import l from "./lesson/lesson.module.css";
import { isToastTarget } from "@/lib/ui/toast-guard";

/**
 * Reglo Aula v2 (REG-978, piano 006). Stessa famiglia della sala quiz:
 * testata, zona che scorre, fogli, righe.
 */

export { AulaBase, useAulaBase };

export function AulaShell({
  school,
  children,
  noLesson = false,
}: {
  school: string;
  children: ReactNode;
  /** Senza la capsula della lezione (schermata «aperta in un'altra scheda», anteprima 16). */
  noLesson?: boolean;
}) {
  const BASE = useAulaBase();
  const router = useRouter();
  // «Torna a Reglo»: dissolvenza incrociata verso la pagina da cui si era
  // entrati (`./navigation.ts`).
  const home = `${BASE.replace(/\/aula$/, "")}/user/autoscuole`;
  // Rotta e codice della scheda di ritorno in anticipo: al ritorno la pagina
  // arriva già con la sua scheda, senza il segnaposto del caricamento.
  useEffect(() => {
    const ret = aulaReturnHref(home);
    router.prefetch(ret);
    if (ret.split("?")[0] === home) {
      const tab = new URLSearchParams(ret.split("?")[1] ?? "").get("tab");
      if (tab === "students") void import("@/components/pages/Autoscuole/AutoscuoleStudentsPage");
      else if (!tab || tab === "agenda") void import("@/components/pages/Autoscuole/AutoscuoleAgendaPage");
    }
  }, [router, home]);
  const back = () => crossfadeTo(() => router.push(aulaReturnHref(home)));
  return (
    <div className={s.root}>
      <header className={s.top}>
        <Link href={BASE} className={s.brand} style={{ color: "inherit", textDecoration: "none" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/nav/logo-reglo-tight.png" alt="" />
          Aula
          <span className={s.school}>{school}</span>
        </Link>
        <div className={l.topRight}>
          {noLesson ? null : <LessonPill />}
          <Button variant="secondary" size="pill" onClick={back}>
            Torna a Reglo
          </Button>
        </div>
      </header>
      {children}
    </div>
  );
}

/** Aula non si apre (non attiva, ruolo non ammesso): messaggio in pagina, niente errore grezzo. */
export function AulaClosed({ message }: { message: string }) {
  return (
    <AulaShell school="">
      <main className={s.screenHead} style={{ paddingTop: 64 }}>
        <h1 className={s.title}>{message}</h1>
      </main>
    </AulaShell>
  );
}

/** Freccia indietro nuda (niente tondo grigio): area di tocco 44 px. */
export function AulaBack({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className={a.back} aria-label="Indietro" onClick={onClick}>
      <svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M15 18l-6-6 6-6" />
      </svg>
    </button>
  );
}

export const IconMore = () => (
  <svg width={20} height={20} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
    <circle cx="5" cy="12" r="2" />
    <circle cx="12" cy="12" r="2" />
    <circle cx="19" cy="12" r="2" />
  </svg>
);

/** Menu «…» nostro: si chiude toccando fuori o con Esc. */
export function MoreMenu({
  items,
  right,
}: {
  items: { label: string; sub?: string; onClick: () => void }[];
  right?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node) && !isToastTarget(e.target)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);
  return (
    <div ref={ref} className={a.menuWrap}>
      <button
        type="button"
        className={s.iconBtn}
        style={{ width: 56, height: 56 }}
        aria-label="Altro"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <IconMore />
      </button>
      {open ? (
        <div className={cx(a.menu, right && a.menuRight)} role="menu">
          {items.map((it) => (
            <button
              key={it.label}
              type="button"
              role="menuitem"
              className={a.menuItem}
              onClick={() => {
                setOpen(false);
                it.onClick();
              }}
            >
              {it.label}
              {it.sub ? <small>{it.sub}</small> : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
