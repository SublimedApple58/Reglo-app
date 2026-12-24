"use client";

/**
 * Agenda v3 — pezzi comuni dei pannelli (dettaglio, «Sposta», «Nuova guida»):
 * parole, date, «Indietro», lista di scelte.
 */

import * as React from "react";
import { cn } from "@/lib/utils";
import { BOOKABLE_LESSON_DURATIONS } from "@/lib/autoscuole/lesson-duration";
import type { AgendaBootstrapPayload } from "@/components/pages/Autoscuole/AutoscuoleAgendaPage";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Face, IcoPrev, TextLink, styles as s } from "./kit";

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

/** «Domani alle 09:00», «Tra 3 giorni»: quanto manca, per la card di stato. */
export function startsIn(start: Date, now: number) {
  const min = Math.ceil((start.getTime() - now) / 60_000);
  if (min <= 0) return `Iniziata alle ${hhmm(start)}`;
  if (min < 60) return `Inizia tra ${min} min`;
  const at0 = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const days = Math.round((at0(start) - at0(new Date(now))) / 86_400_000);
  return days === 0 ? `Oggi alle ${hhmm(start)}` : days === 1 ? `Domani alle ${hhmm(start)}` : `Tra ${days} giorni`;
}

/** Chi (o cosa) e quando, in cima al foglio. */
export function PanelHead({ title, when, person }: { title: string; when: React.ReactNode; person?: { name: string; userId?: string | null } }) {
  return (
    <div className={s.phead}>
      {person && <Face name={person.name} userId={person.userId} size={64} />}
      <div className={s.grow}>
        <h2 className={s.ptitle}>{title}</h2>
        <p className={cn(s.psub, s.num)}>{when}</p>
      </div>
    </div>
  );
}

/** La protagonista del foglio: lo stato vero e, se c'è, l'unica cosa da fare. */
export function StateCard({ title, sub, action, children }: { title: string; sub?: React.ReactNode; action?: React.ReactNode; children?: React.ReactNode }) {
  // mentre si richiude resta l'ultimo bottone, così sfuma invece di sparire
  const last = React.useRef<React.ReactNode>(null);
  if (action) last.current = action;
  return (
    <section className={s.state} data-testid="agenda-state">
      <h3>{title}</h3>
      {sub && <p className={s.num}>{sub}</p>}
      {children && <div className={s.stateIn}>{children}</div>}
      <div className={cn(s.fold, action && s.foldOn)} inert={!action}>
        <div>
          <div className={s.stateCta}>{action ?? last.current}</div>
        </div>
      </div>
    </section>
  );
}

export type Presence = "present" | "absent";
/**
 * Presente / Assente: si tocca o si trascina. Dopo il rilascio il cursore resta
 * dov'è mentre si salva; se il salvataggio non riesce torna al valore vero.
 */
export function PresenceSeg({ value, onChange, disabled, className }: { value: Presence | null; onChange: (v: Presence) => void; disabled?: boolean; className?: string }) {
  const [held, setHeld] = React.useState<Presence | null>(null);
  React.useEffect(() => {
    if (!disabled) setHeld(null);
  }, [disabled]);
  return (
    <div className={className} aria-busy={disabled || undefined} style={disabled ? { pointerEvents: "none" } : undefined}>
      <SegmentedControl
        fluid
        value={held ?? value}
        onChange={(v) => {
          setHeld(v);
          onChange(v);
        }}
        options={[
          { value: "present", label: "Presente" },
          { value: "absent", label: "Assente" },
        ]}
      />
    </div>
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


/** Motivi dei blocchi: stesse parole nel dettaglio e nella creazione. */
export const BLOCK_REASONS = [
  { value: "", label: "Blocco" },
  { value: "lesson_buffer", label: "Pausa" },
  { value: "ferie", label: "Ferie" },
  { value: "sick_leave", label: "Malattia" },
  { value: "theory_lesson", label: "Lezione teorica" },
] as const;
