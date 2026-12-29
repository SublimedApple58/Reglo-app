"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { cx } from "@/components/sala-quiz/ui";
import s from "@/components/sala-quiz/sala.module.css";
import { useAulaBase } from "../base";
import { useLessonMaybe } from "./LessonProvider";
import l from "./lesson.module.css";

/**
 * «● Segnali di pericolo · 16 in aula ⌄» nella testata di Aula, su ogni pagina durante una lezione (03-v3, 01-v3).
 * Mostra l'argomento live quando c'è (200 ms di dissolvenza al cambio). Il menu ha «Mostra QR»; «Termina lezione»
 * e il countdown nella stessa capsula arrivano con la Fase 5 (14-unita).
 */
export function LessonPill() {
  const ctx = useLessonMaybe();
  const BASE = useAulaBase();
  const router = useRouter();
  const pathname = usePathname() ?? "";
  const search = useSearchParams();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const lesson = ctx?.lesson;
  if (!ctx || !lesson) return null;
  const label = lesson.topic?.title ?? "Lezione";
  const here = `${pathname.slice(BASE.length)}${search && search.toString() ? `?${search.toString()}` : ""}`;

  return (
    <div ref={ref} className={l.topRight}>
      <button type="button" className={l.lessonBtn} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className={cx(l.dot, !ctx.online && l.dotOff)} aria-hidden />
        <span key={label} className={l.swapText}>
          {label}
        </span>
        <span className={cx(l.n, s.num)}>· {lesson.present.count} in aula</span>
        <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden className={cx(l.chev, open && l.chevUp)}>
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>
      {open ? (
        <div className={l.menu} role="menu">
          <button
            type="button"
            role="menuitem"
            className={l.menuItem}
            onClick={() => {
              setOpen(false);
              ctx.setReturnTo(here || "");
              router.push(`${BASE}/lezione`);
            }}
          >
            Mostra QR
            <small>Per chi arriva adesso</small>
          </button>
        </div>
      ) : null}
    </div>
  );
}
