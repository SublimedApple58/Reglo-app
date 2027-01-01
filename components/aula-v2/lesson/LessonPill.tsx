"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { cx } from "@/components/sala-quiz/ui";
import s from "@/components/sala-quiz/sala.module.css";
import { TimePickerInput } from "@/components/ui/time-picker";
import { useAulaBase } from "../base";
import { BusyLabel } from "../BusyLabel";
import { useWait } from "../useWait";
import { endsAtFrom, lessonApi, romeTime, type EndsAtInfo } from "./api";
import { useLessonMaybe } from "./LessonProvider";
import l from "./lesson.module.css";
import { isToastTarget } from "@/lib/ui/toast-guard";

/**
 * La capsula unita della lezione (anteprime 14-unita-1-normale e -2-sforamento): a sinistra
 * «● Segnali di pericolo · 16 in aula ⌄» col menu (Mostra QR, Termina lezione), a destra il countdown.
 * Il countdown cambia una volta al minuto, ogni secondo nell'ultimo; ambra negli ultimi 10', terracotta
 * nell'ultimo minuto e oltre la fine. Non chiude mai la lezione: un tocco apre «Fino alle…» (`PATCH ends-at`).
 * `float` = in presentazione, bianca con ombra.
 */

type Phase = "normal" | "warn" | "over";

function countdown(endsAt: number, startedAt: number, now: number) {
  const left = endsAt - now;
  const total = Math.max(60_000, endsAt - startedAt);
  const until = romeTime(endsAt);
  if (left <= 0) {
    const over = Math.max(1, Math.floor(-left / 60_000));
    return { phase: "over" as Phase, main: `${over} min oltre`, sub: `· prevista ${until}`, f: 1, left };
  }
  const f = Math.min(1, left / total);
  if (left <= 60_000) {
    const secs = Math.ceil(left / 1000);
    return { phase: "over" as Phase, main: `0:${String(secs).padStart(2, "0")}`, sub: `· fino alle ${until}`, f, left };
  }
  const mins = Math.ceil(left / 60_000);
  const main = mins >= 60 ? `${Math.floor(mins / 60)} h ${String(mins % 60).padStart(2, "0")}` : `${mins} min`;
  return { phase: (mins <= 10 ? "warn" : "normal") as Phase, main, sub: `· fino alle ${until}`, f, left };
}

const NEXT_KIND: Record<string, string> = {
  guida: "una guida",
  lezione: "una lezione",
  blocco: "un impegno",
  ferie: "le ferie",
  malattia: "un'assenza",
};

/** Il countdown ridisegna solo quando cambia il testo: al minuto, al secondo nell'ultimo. */
function useNow(offset: number, endsAt: number | null) {
  const [now, setNow] = useState(() => Date.now() + offset);
  useEffect(() => {
    if (endsAt === null) return;
    let t: ReturnType<typeof setTimeout>;
    const step = () => {
      const n = Date.now() + offset;
      setNow(n);
      const left = endsAt - n;
      const wait = left > 0 && left <= 61_000 ? 1000 - (n % 1000) + 5 : 60_000 - (Math.abs(left) % 60_000) + 5;
      t = setTimeout(step, Math.max(250, Math.min(wait, 60_000)));
    };
    step();
    return () => clearTimeout(t);
  }, [offset, endsAt]);
  return now;
}

export function LessonPill({ float = false }: { float?: boolean }) {
  const ctx = useLessonMaybe();
  const BASE = useAulaBase();
  const router = useRouter();
  const pathname = usePathname() ?? "";
  const search = useSearchParams();
  const [open, setOpen] = useState(false);
  const wait = useWait();
  const [range, setRange] = useState<EndsAtInfo | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  const lesson = ctx?.lesson ?? null;
  const code = lesson?.code ?? null;
  // La fine prevista: oltre, il server allunga `endsAt` a passi di 15', ma il countdown dice «N min oltre».
  const plannedIso = lesson?.plannedEndsAt ?? lesson?.endsAt ?? null;
  const endsAtMs = plannedIso ? new Date(plannedIso).getTime() : null;
  const now = useNow(ctx?.offset ?? 0, endsAtMs);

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

  // I limiti del campo «Fino alle…» sono pronti prima del tocco, e si rileggono all'apertura.
  const loadRange = useCallback(async () => {
    if (!code) return;
    try {
      setRange(await lessonApi.endsAtRange(code));
    } catch {
      /* resta l'ultimo noto */
    }
  }, [code]);
  useEffect(() => {
    void loadRange();
  }, [loadRange, endsAtMs]);

  if (!ctx || !lesson || endsAtMs === null) return null;
  // In presentazione l'argomento è già a sinistra nella barra: la capsula dice «Lezione» (14-unita-2).
  const label = float ? "Lezione" : (lesson.topic?.title ?? "Lezione");
  const here = `${pathname.slice(BASE.length)}${search && search.toString() ? `?${search.toString()}` : ""}`;
  const startedMs = new Date(lesson.startedAt ?? lesson.now).getTime();
  const cd = countdown(endsAtMs, startedMs, now);
  const warning = ctx.warning;
  const note =
    warning && cd.phase !== "normal" && cd.left > 0
      ? `Alle ${romeTime(warning.startsAt)} hai ${NEXT_KIND[warning.kind] ?? "un impegno"}`
      : null;

  const r = range?.endsAtRange ?? null;
  const minTime = r ? romeTime(r.min) : undefined;
  const maxRaw = r ? romeTime(r.max) : undefined;
  const maxTime = minTime && maxRaw && maxRaw < minTime ? "23:59" : maxRaw;
  const present = lesson.present.count;

  const cdInner = (
    <>
      <span className={l.pie} style={{ ["--f" as string]: cd.f }} aria-hidden />
      <span>{cd.main}</span>
      <span className={l.until}>{cd.sub}</span>
    </>
  );

  return (
    <div ref={ref} className={l.topRight}>
      {note ? (
        <span key={note} className={l.cdNote}>
          {note}
        </span>
      ) : null}
      <div className={cx(l.duo, float && l.duoFloat, cd.phase !== "normal" && l.duoTinted)}>
        <button type="button" className={l.dseg} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          <span className={cx(l.dot, !ctx.online && l.dotOff)} aria-hidden />
          <span key={label} className={l.swapText}>
            {label}
          </span>
          <span className={cx(l.n, s.num)}>· {present} in aula</span>
          <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden className={cx(l.chev, open && l.chevUp)}>
            <path d="M6 9l6 6 6-6" />
          </svg>
        </button>
        <span className={l.sep} aria-hidden />
        {r ? (
          <TimePickerInput
            variant="until"
            minuteStep={5}
            value={romeTime(endsAtMs)}
            minTime={minTime}
            maxTime={maxTime}
            side={float ? "top" : "bottom"}
            onOpen={() => void loadRange()}
            onChange={(v) =>
              wait.run("ends", () => ctx.setEndsAt(endsAtFrom(v, new Date(Date.now() + ctx.offset)).toISOString()))
            }
            trigger={
              <button
                type="button"
                className={cx(l.dseg, l.cdS, l[cd.phase])}
                aria-label={`Fine della lezione: ${cd.main} ${cd.sub}`}
                aria-busy={wait.busy === "ends" || undefined}
              >
                <BusyLabel on={wait.busy === "ends"}>{cdInner}</BusyLabel>
              </button>
            }
          />
        ) : (
          <span className={cx(l.dseg, l.cdS, l.cdStatic, l[cd.phase])}>{cdInner}</span>
        )}
      </div>
      {open ? (
        <div className={cx(l.menu, float && l.menuUp)} role="menu">
          <button
            type="button"
            role="menuitem"
            className={l.menuItem}
            aria-busy={wait.busy === "qr" || undefined}
            onClick={() =>
              // Il menu resta aperto coi puntini finché la sala d'attesa non è a schermo.
              wait.run("qr", () => {
                setOpen(false);
                ctx.setReturnTo(here || "");
                router.push(`${BASE}/lezione`);
              })
            }
          >
            <BusyLabel on={wait.busy === "qr"}>
              Mostra QR
              <small>Per chi arriva adesso</small>
            </BusyLabel>
          </button>
          <button
            type="button"
            role="menuitem"
            className={l.menuItem}
            onClick={() => {
              setOpen(false);
              ctx.askTerminate();
            }}
          >
            Termina lezione
            <small>Le presenze restano</small>
          </button>
        </div>
      ) : null}

    </div>
  );
}
