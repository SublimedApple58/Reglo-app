"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button, Sheet, cx } from "@/components/sala-quiz/ui";
import s from "@/components/sala-quiz/sala.module.css";
import { NameAvatar } from "@/components/ui/name-avatar";
import { TimePickerInput } from "@/components/ui/time-picker";
import { LessonApiError, lessonApi, newRequestId, romeTime, type InstructorNow, type InstructorsNow } from "./api";
import l from "./lesson.module.css";

/**
 * «Chi fa la lezione?» con «Fine prevista» (anteprime 11-v5 e 12). Dice per ogni istruttore fino a che ora è
 * disponibile o cosa ha adesso, letto dall'agenda vera; il campo «Fino alle…» propone solo orari che il server
 * accetta (`endsAtRange`). Gli errori di una corsa (qualcuno ha prenotato nel frattempo) aggiornano il foglio.
 */

const romeDay = (d: Date) => d.toLocaleDateString("it-IT", { timeZone: "Europe/Rome" });
const romeHour = (d: Date) => Number(romeTime(d).slice(0, 2));

function line(i: InstructorNow, now: Date): string {
  if (i.busy) {
    const until = new Date(i.busy.until);
    const allDay = romeDay(until) !== romeDay(now);
    const at = romeTime(until);
    switch (i.busy.kind) {
      case "guida":
        return `In guida fino alle ${at}`;
      case "lezione":
        return `In lezione teorica fino alle ${at}`;
      case "ferie":
        return allDay ? "In ferie oggi" : `In ferie fino alle ${at}`;
      case "malattia":
        return allDay ? "In malattia oggi" : `In malattia fino alle ${at}`;
      default:
        return allDay ? "Occupato oggi" : `Occupato fino alle ${at}`;
    }
  }
  if (!i.endsAtRange) return `Disponibile solo fino alle ${i.freeUntil ? romeTime(i.freeUntil) : "—"}`;
  if (!i.freeUntil) return romeHour(now) >= 17 ? "Disponibile per tutta la sera" : "Disponibile per tutto il giorno";
  return `Disponibile fino alle ${romeTime(i.freeUntil)}`;
}

const selectable = (i: InstructorNow) => !i.busy && !!i.endsAtRange;

/** Fine proposta: il massimo, sceso al quarto d'ora (19:37 → 19:30), mai sotto il minimo. */
function defaultUntil(range: { min: string; max: string }): string {
  const max = new Date(range.max);
  const down = new Date(Math.floor(max.getTime() / (15 * 60_000)) * 15 * 60_000);
  return romeTime(down.getTime() >= new Date(range.min).getTime() ? down : max);
}

/** «HH:MM» di Roma → istante, a partire da adesso (al massimo 24 h dopo). */
function endsAtFrom(hhmm: string, now: Date): Date {
  const floor = new Date(Math.floor(now.getTime() / 60_000) * 60_000);
  const [h, m] = hhmm.split(":").map(Number);
  const [nh, nm] = romeTime(floor).split(":").map(Number);
  let diff = h * 60 + m - (nh * 60 + nm);
  if (diff < 0) diff += 24 * 60;
  return new Date(floor.getTime() + diff * 60_000);
}

export function StartSheet({
  open,
  onClose,
  offset,
  onStarted,
}: {
  open: boolean;
  onClose: () => void;
  /** Scarto dell'orologio del server (ms). */
  offset: number;
  onStarted: (code: string) => Promise<void>;
}) {
  const [data, setData] = useState<InstructorsNow | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [until, setUntil] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const requestId = useRef(newRequestId());

  const load = useCallback(async (keep?: string | null) => {
    try {
      const next = await lessonApi.instructorsNow();
      setData(next);
      const list = next.instructors;
      const still = keep ? list.find((i) => i.id === keep && selectable(i)) : null;
      const chosen = still ?? list.find(selectable) ?? null;
      setPicked(chosen?.id ?? null);
      setUntil(chosen?.endsAtRange ? defaultUntil(chosen.endsAtRange) : null);
    } catch {
      /* il foglio resta com'era: si riprova alla prossima apertura */
    }
  }, []);

  // Pronto prima del tocco: la lista si legge appena la card c'è, e di nuovo a ogni apertura.
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    if (!open) return;
    requestId.current = newRequestId();
    setNote(null);
    void load(picked);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const now = data ? new Date(Date.now() + offset) : null;
  const current = useMemo(() => data?.instructors.find((i) => i.id === picked) ?? null, [data, picked]);
  const range = current?.endsAtRange ?? null;
  const minTime = range ? romeTime(range.min) : undefined;
  const maxRaw = range ? romeTime(range.max) : undefined;
  // Il campo non attraversa la mezzanotte: oltre, si ferma alle 23:45.
  const maxTime = minTime && maxRaw && maxRaw < minTime ? "23:45" : maxRaw;

  const firstName = current?.name.trim().split(/\s+/)[0] ?? "";

  const start = async () => {
    if (!current || !until) return;
    setBusy(true);
    setNote(null);
    try {
      const res = await lessonApi.startNow({
        instructorId: current.id,
        endsAt: endsAtFrom(until, new Date(Date.now() + offset)).toISOString(),
        requestId: requestId.current,
      });
      await onStarted(res.code);
    } catch (e) {
      const err = e instanceof LessonApiError ? e : null;
      if (err?.code === "TEACHER_HAS_LESSON" && typeof err.extra.code === "string") {
        await onStarted(err.extra.code);
        return;
      }
      requestId.current = newRequestId();
      if (err && ["INSTRUCTOR_BUSY", "TOO_LITTLE_TIME", "INVALID_ENDS_AT"].includes(err.code)) {
        // Qualcuno ha prenotato nel frattempo: si rilegge l'agenda, la riga e il campo si aggiornano da soli.
        await load(current.id);
      } else {
        setNote(err?.code === "NETWORK" ? "Senza connessione: riprova tra poco." : "Non è partita. Riprova.");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet plain start open={open} onClose={onClose} label="Chi fa la lezione?">
      <h2 className={s.title}>Chi fa la lezione?</h2>
      <div className={l.insList} data-scroll-ok style={{ minHeight: data ? undefined : 68 * 3 }}>
        {data && now ? (
          <div className={s.fade}>
            {[...data.instructors.filter(selectable), ...data.instructors.filter((i) => !selectable(i))].map((i) => {
              const ok = selectable(i);
              const on = i.id === picked;
              return (
                <button
                  key={i.id}
                  type="button"
                  className={cx(l.insRow, !ok && l.off)}
                  disabled={!ok}
                  aria-pressed={on}
                  onClick={() => {
                    setPicked(i.id);
                    setUntil(i.endsAtRange ? defaultUntil(i.endsAtRange) : null);
                  }}
                >
                  <NameAvatar name={i.name} instructorId={i.id} size={40} className={l.av} />
                  <span className={l.t}>
                    {i.name}
                    <small>{line(i, now)}</small>
                  </span>
                  {ok ? <span className={cx(l.radio, on && l.radioOn)} aria-hidden /> : null}
                </button>
              );
            })}
          </div>
        ) : null}
      </div>
      <div className={l.endRow}>
        <div className={l.t}>Fine prevista</div>
        {range && until ? (
          <TimePickerInput variant="until" value={until} minTime={minTime} maxTime={maxTime} onChange={setUntil} />
        ) : null}
      </div>
      {note ? <p className={l.sheetError}>{note}</p> : null}
      <div className={l.cta}>
        <Button block busy={busy} disabled={!current || !until} className={l.dark} onClick={() => void start()}>
          {firstName && !current?.isMe ? `Avvia la lezione con ${firstName}` : "Avvia la lezione"}
        </Button>
      </div>
    </Sheet>
  );
}
