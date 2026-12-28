"use client";

/**
 * Agenda v3 — pezzi comuni dei pannelli (dettaglio, «Sposta», «Nuova guida»):
 * parole, date, «Indietro», lista di scelte.
 */

import * as React from "react";
import { cn } from "@/lib/utils";
import { BOOKABLE_LESSON_DURATIONS } from "@/lib/autoscuole/lesson-duration";
import type { AgendaBootstrapPayload } from "@/components/pages/Autoscuole/AutoscuoleAgendaPage";
import { Face, IcoChev, IcoPrev, TextArea, TextLink, styles as s } from "./kit";

export type Boot = AgendaBootstrapPayload;
export type Appointment = Boot["appointments"][number];
export type PanelContent = { key: string; body: React.ReactNode; footer?: React.ReactNode; right?: React.ReactNode; sheet?: React.ReactNode };

/* ── parole e date ────────────────────────────────────────────────────── */

export const DAY_LONG = ["Domenica", "Lunedì", "Martedì", "Mercoledì", "Giovedì", "Venerdì", "Sabato"];
export const MONTHS = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
export const MON_SHORT = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"];
export const pad = (n: number) => String(n).padStart(2, "0");
export const toDate = (v: string | Date) => (v instanceof Date ? v : new Date(v));
export const hhmm = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const endOf = (a: { startsAt: string | Date; endsAt?: string | Date | null }) =>
  a.endsAt ? toDate(a.endsAt) : new Date(toDate(a.startsAt).getTime() + 30 * 60_000);
export const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();
export function whenLabel(start: Date, end: Date) {
  const day = `${DAY_LONG[start.getDay()]} ${start.getDate()} ${MONTHS[start.getMonth()]}`;
  if (start.getHours() === 0 && start.getMinutes() === 0 && end.getTime() - start.getTime() >= 86_400_000 - 60_000) return `${day}, tutto il giorno`;
  return sameDay(start, end) ? `${day}, ${hhmm(start)} – ${hhmm(end)}` : `${day}, ${hhmm(start)} – ${end.getDate()} ${MONTHS[end.getMonth()]}, ${hhmm(end)}`;
}
export const stamp = (iso: string) => {
  const d = new Date(iso);
  return `${d.getDate()} ${MON_SHORT[d.getMonth()]}, ${hhmm(d)}`;
};
export const firstName = (n: string) => n.trim().split(/\s+/)[0] ?? n;

export const LESSON_TYPES = [
  { value: "manovre", label: "Manovre" },
  { value: "urbano", label: "Urbano" },
  { value: "extraurbano", label: "Extraurbano" },
  { value: "notturna", label: "Notturna" },
  { value: "autostrada", label: "Autostrada" },
  { value: "parcheggio", label: "Parcheggio" },
  { value: "altro", label: "Altro" },
] as const;
export const TYPE_VALUES = new Set<string>(LESSON_TYPES.map((t) => t.value));
export const typeLabel = (types: string[]) =>
  types.length ? types.map((t) => LESSON_TYPES.find((x) => x.value === t)?.label ?? t).join(", ") : "Guida"; // senza tipi specifici è una guida e basta (type "guida", come oggi)
export const initialTypes = (a: Appointment) => {
  const list = (a.types ?? []).filter((t) => TYPE_VALUES.has(t));
  return list.length ? list : TYPE_VALUES.has(a.type) ? [a.type] : [];
};

export const STATUS_NOTE: Record<string, string> = {
  proposal: "Proposta all'allievo, in attesa di risposta",
  consortium_pending: "Richiesta al consorzio, in attesa",
  consortium_rejected: "Rifiutata dal consorzio",
  consortium_cancelled: "Annullata dal consorzio",
  consortium_busy: "Occupato da un'altra autoscuola del consorzio",
};

export const sameList = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);
/** Durate della «Nuova guida»: quelle dell'istruttore in gestione autonoma, poi dell'autoscuola, poi tutte. */
export const lessonDurations = (boot: Boot | null, instructorId: string): number[] => {
  const d = boot?.bookingDurations;
  const own = d?.byInstructor?.[instructorId];
  if (own?.length) return own;
  if (d?.company?.length) return d.company;
  return [...BOOKABLE_LESSON_DURATIONS];
};
export const durLabel = (m: number) => (m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)} h ${m % 60}` : m === 60 ? "1 ora" : `${m / 60} ore`);
/** Opzioni del segmentato durate: una durata fuori lista compare in fondo, già scelta («personalizzata»). */
export const durationOptions = (list: number[], dur: number) =>
  (list.includes(dur) || dur <= 0 ? list : [...list, dur]).map((m) => ({ value: String(m), label: durLabel(m) }));
export const fail = (r: { success: boolean; message?: string }) => (r.success ? null : r.message ?? "Non è andata. Riprova.");

/** Rete caduta a metà: si dice, e il comando torna libero. */
export const OFFLINE = () => ({ success: false as const, message: "Non è andata. Controlla la connessione e riprova." });

/* ── pezzi comuni ─────────────────────────────────────────────────────── */

export function Back({ onClick }: { onClick: () => void }) {
  return (
    <TextLink className={s.back} onClick={onClick} style={{ textDecoration: "none" }}>
      <IcoPrev size={18} />
      Indietro
    </TextLink>
  );
}

/** Lista di scelte a una riga (istruttore, veicolo, partenza…). */
export function PickList<T extends string | null>({
  items,
  value,
  onPick,
}: {
  items: { value: T; label: string; sub?: string; face?: boolean; color?: string | null }[];
  value: T;
  onPick: (v: T) => void;
}) {
  return (
    <div className={s.list}>
      {items.map((it) => (
        <button key={String(it.value)} type="button" className={cn(s.it, it.value === value && s.itOn)} onClick={() => onPick(it.value)}>
          {it.face && <Face name={it.label} color={it.color} />}
          <span className={s.grow}>
            {it.label}
            {it.sub && <small>{it.sub}</small>}
          </span>
          {it.value === value && (
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="m5 12 5 5 9-10" />
            </svg>
          )}
        </button>
      ))}
    </div>
  );
}


/* ── pannelli «Nuovo» a step (Tiziano, 27/12/2026) ─────────────────────
   Prima la scelta principale (step 1), poi i dettagli (step 2) che stanno
   nel pannello senza scorrere a 1440×900: in cima la riga della scelta, che
   si tocca per cambiarla. Il passaggio è la stessa dissolvenza delle
   sotto-pagine (cambia la `key` del contenuto). */

/**
 * Step 1: titolo e voci. Nessuna voce parte scelta (Tiziano 27/12): ognuna ha
 * il chevron come le righe che aprono qualcosa e il tocco porta allo step 2.
 * Tornando dallo step 2 la voce scelta resta evidenziata, senza avanzare da sola.
 */
export function ChoiceStep<T extends string>({
  head,
  title,
  items,
  value,
  onPick,
}: {
  head: React.ReactNode;
  title: string;
  items: { value: T; label: string; sub?: string }[];
  /** La voce scelta prima (null all'apertura: niente preselezione). */
  value: T | null;
  onPick: (v: T) => void;
}) {
  return (
    <>
      {head}
      <div className={s.sec}>
        <p className={s.lbl}>{title}</p>
        <div className={s.list}>
          {items.map((it) => (
            <button key={it.value} type="button" className={cn(s.it, it.value === value && s.itOn)} onClick={() => onPick(it.value)}>
              <span className={s.grow}>
                {it.label}
                {it.sub && <small>{it.sub}</small>}
              </span>
              <IcoChev />
            </button>
          ))}
        </div>
      </div>
    </>
  );
}

/** Freccia nuda in alto a sinistra dello step 2: torna allo step 1. */
export function StepBack({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className={s.stepBack} aria-label="Indietro" onClick={onClick}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M19 12H5M11 18l-6-6 6-6" />
      </svg>
    </button>
  );
}

/** Sotto-pagina di testo dello step 2 (Nota, Descrizione): nel modulo resta una riga. */
export function TextStep({ title, value, onChange, onBack, maxLength = 500, hint }: { title: string; value: string; onChange: (v: string) => void; onBack: () => void; maxLength?: number; hint?: string }) {
  return (
    <>
      <Back onClick={onBack} />
      <h2 className={s.ptitle}>{title}</h2>
      <div className={s.sec} style={{ marginTop: 20 }}>
        <TextArea value={value} maxLength={maxLength} placeholder="Facoltativa" autoFocus onChange={(e) => onChange(e.target.value)} />
        {hint && <p className={s.fieldHint}>{hint}</p>}
      </div>
    </>
  );
}

/** REG-1009: la nota di una lezione teorica la leggono gli allievi nell'app. */
export const THEORY_NOTE_HINT = "La nota la vedono anche gli allievi";

/** Testo corto di una nota nella sua riga. */
export const noteLabel = (v: string) => {
  const t = v.trim().replace(/\s+/g, " ");
  return t ? (t.length > 32 ? `${t.slice(0, 31)}…` : t) : null;
};

/** Motivi dei blocchi: stesse parole nel dettaglio e nella creazione. */
export const BLOCK_REASONS = [
  { value: "", label: "Blocco" },
  { value: "lesson_buffer", label: "Pausa" },
  { value: "ferie", label: "Ferie" },
  { value: "sick_leave", label: "Malattia" },
  { value: "theory_lesson", label: "Lezione teorica" },
] as const;
