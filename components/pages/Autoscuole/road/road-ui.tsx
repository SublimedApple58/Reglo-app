"use client";

import * as React from "react";

import { roadCarImages, roadMarkerSymbol } from "@/lib/autoscuole/road/symbols";
import { cn } from "@/lib/utils";
import { SkBlock } from "@/components/ui/skeleton-v2";

/**
 * Pezzi condivisi delle viste Road (elenchi, dettaglio, scheda allievo).
 */

// ─── formattazione ──────────────────────────────────────────────────────────

const TZ = "Europe/Rome";
const pad = (n: number) => String(n).padStart(2, "0");

export function hhmm(iso: string | Date) {
  return new Intl.DateTimeFormat("it-IT", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }).format(
    new Date(iso),
  );
}

/** «lun 27 ott» */
export function shortDay(iso: string | Date) {
  const parts = new Intl.DateTimeFormat("it-IT", {
    timeZone: TZ,
    weekday: "short",
    day: "numeric",
    month: "short",
  }).formatToParts(new Date(iso));
  const get = (t: string) => parts.find((p) => p.type === t)?.value.replace(".", "") ?? "";
  return `${get("weekday")} ${get("day")} ${get("month")}`;
}

/** «Lunedì 27 ottobre» */
export function longDay(iso: string | Date) {
  const s = new Intl.DateTimeFormat("it-IT", {
    timeZone: TZ,
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date(iso));
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** YYYY-MM-DD del giorno italiano (per il deep link dell'agenda). */
export function romeYmd(iso: string | Date) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(
    new Date(iso),
  );
}

/** km con la virgola italiana: 6,3 */
export function km(meters: number) {
  return (meters / 1000).toLocaleString("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

export function minutesBetween(fromIso: string, to: number) {
  return Math.max(0, Math.floor((to - new Date(fromIso).getTime()) / 60000));
}

/**
 * REG-695: oltre questa età dell'ultimo punto l'auto ha perso il segnale (il
 * telefono manda i punti ogni pochi secondi). Si conta con l'ora del server
 * (`RoadLive.now`), non con quella del PC: niente sfasamenti d'orologio.
 */
export const ROAD_SIGNAL_STALE_MIN = 2;

/** Minuti dall'ultimo punto (dall'inizio se non ne è ancora arrivato nessuno). */
export function signalAgeMin(s: { startedAt: string; last: { at: string | null } | null }, serverNowIso: string) {
  const from = s.last?.at ?? s.startedAt;
  return Math.max(0, Math.floor((new Date(serverNowIso).getTime() - new Date(from).getTime()) / 60000));
}

/** «Ultimo segnale 4 min fa» / «Nessun segnale da 3 min»; null se il segnale c'è. */
export function signalLostLabel(s: { startedAt: string; last: { at: string | null } | null }, serverNowIso: string) {
  const age = signalAgeMin(s, serverNowIso);
  if (age < ROAD_SIGNAL_STALE_MIN) return null;
  const span = age >= 60 ? `${Math.floor(age / 60)} h ${age % 60} min` : `${age} min`;
  return s.last?.at ? `Ultimo segnale ${span} fa` : `Nessun segnale da ${span}`;
}

export function durationMin(sec: number) {
  return Math.max(0, Math.round(sec / 60));
}

/** Targa italiana leggibile: GA123AA → GA 123 AA */
export function formatPlate(plate: string | null | undefined) {
  if (!plate) return "";
  const p = plate.replace(/\s+/g, "").toUpperCase();
  return /^[A-Z]{2}\d{3}[A-Z]{2}$/.test(p) ? `${p.slice(0, 2)} ${p.slice(2, 5)} ${p.slice(5)}` : plate;
}

export const firstName = (name: string | null | undefined) => (name ?? "").trim().split(/\s+/)[0] ?? "";

/** «Luca, Marta e Giulia» (solo i nomi di battesimo). */
export function namesLine(names: readonly (string | null | undefined)[] | null | undefined) {
  const f = (names ?? []).map(firstName).filter(Boolean);
  if (f.length <= 1) return f[0] ?? "";
  return `${f.slice(0, -1).join(", ")} e ${f[f.length - 1]}`;
}

export const allieviLabel = (n: number) => (n === 1 ? "1 allievo" : `${n} allievi`);

/**
 * REG-801 — seconda riga di una guida di gruppo nelle liste: chi guida adesso
 * (a guida in corso, in auto), altrimenti i nomi; in piazzale lo dice.
 */
export function groupLine(group: { surface?: string; names?: string[]; driver?: { name: string } | null; participantCount?: number }) {
  const who = namesLine(group.names) || allieviLabel(group.participantCount ?? 0);
  if (group.driver) return `Alla guida ${firstName(group.driver.name)}`;
  return group.surface === "yard" ? `In piazzale · ${who}` : who;
}

/** «Marco · Giulia B.» — etichetta dell'auto sulla mappa. */
export function carLabel(instructor: string | null | undefined, student: string | null | undefined) {
  const s = (student ?? "").trim().split(/\s+/).filter(Boolean);
  const studentShort = s.length > 1 ? `${s[0]} ${s[s.length - 1][0]}.` : (s[0] ?? "");
  return [firstName(instructor), studentShort].filter(Boolean).join(" · ");
}

export function initials(name: string | null | undefined) {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

// Tinte di riserva per gli istruttori senza colore scelto (stesse dell'agenda).
export { pad };

// ─── componenti ─────────────────────────────────────────────────────────────

/** Pallino rosso «dal vivo». */
export function LiveDot({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-block size-[7px] shrink-0 rounded-full bg-[#e5484d] shadow-[0_0_0_3px_rgba(229,72,77,0.16)]",
        className,
      )}
    />
  );
}

export const SENTIMENT_GOOD = "#16a34a";
export const SENTIMENT_BAD = "#dc2626";

/** Pollice bianco nel pallino verde/rosso (segno della segnalazione). */
export function SentimentBadge({ sentiment, className }: { sentiment: "good" | "bad"; className?: string }) {
  return (
    <span
      aria-label={sentiment === "good" ? "Fatto bene" : "Da migliorare"}
      className={cn("grid size-[18px] place-items-center rounded-full border-2 border-white", className)}
      style={{ background: sentiment === "good" ? SENTIMENT_GOOD : SENTIMENT_BAD }}
    >
      <svg
        width="9"
        height="9"
        viewBox="0 0 24 24"
        fill="none"
        stroke="#fff"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        style={sentiment === "bad" ? { transform: "rotate(180deg)" } : undefined}
      >
        <path d="M7 11v9M7 11l4-8a2 2 0 0 1 3 2l-1 5h5.5a2 2 0 0 1 2 2.3l-1.2 6A2 2 0 0 1 17.3 20H7" />
      </svg>
    </span>
  );
}

/** Simbolo 3D su fondo grigio (liste segnalazioni). */
export function SymbolTile({
  kind,
  size = 34,
  sentiment,
}: {
  kind: string;
  size?: 34 | 40 | 48;
  sentiment?: "good" | "bad" | null;
}) {
  return (
    <div
      className={cn(
        "relative grid shrink-0 place-items-center",
        size === 48 ? "size-12 rounded-[12px] bg-[#f7f7f7]" : size === 40 ? "size-10 rounded-[var(--radius)] bg-[#f2f2f2]" : "size-[34px] rounded-[11px] bg-[#f2f2f2]",
      )}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={roadMarkerSymbol(kind)}
        alt=""
        className={cn("object-contain", size === 48 ? "size-9" : size === 40 ? "size-7" : "size-6")}
        draggable={false}
      />
      {sentiment ? <SentimentBadge sentiment={sentiment} className="absolute -bottom-1 -right-1" /> : null}
    </div>
  );
}

export type RoadStatusKind = "todo" | "live" | "done" | "missed" | "auto";

const ZoomGlyph = ({ plus }: { plus?: boolean }) => (
  <svg width={18} height={18} viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" aria-hidden>
    <path d={plus ? "M9 3v12M3 9h12" : "M3 9h12"} />
  </svg>
);

/** Zoom +/− in basso a destra. Sul telefono si pizzica: lì coprirebbe solo la mappa. */
export function ZoomControls({ onIn, onOut }: { onIn: () => void; onOut: () => void }) {
  return (
    <div className={"absolute bottom-4 right-4 z-[3] grid w-11 overflow-hidden rounded-[var(--radius)] bg-white shadow-[var(--shadow-v2-card)] max-md:hidden"}>
      <button
        type="button"
        aria-label="Avvicina"
        onClick={onIn}
        className="grid h-11 cursor-pointer place-items-center text-[#222222] transition-colors hover:bg-[#f7f7f7]"
      >
        <ZoomGlyph plus />
      </button>
      <button
        type="button"
        aria-label="Allontana"
        onClick={onOut}
        className="grid h-11 cursor-pointer place-items-center border-t border-[#ebebeb] text-[#222222] transition-colors hover:bg-[#f7f7f7]"
      >
        <ZoomGlyph />
      </button>
    </div>
  );
}

/** CSS dei marker HTML della mappa (come `.wcar/.wlab/.wsg/.sede` del prototipo). */
export function RoadMarkerStyles() {
  return (
    <style>{`
.road-car{width:0;height:0}
.road-car .halo{position:absolute;left:-27px;top:-27px;width:54px;height:54px;border-radius:50%;background:rgba(200,241,105,.5);box-shadow:0 0 0 3px #fff;opacity:0;animation:road-pulse 2.6s cubic-bezier(.2,0,0,1) infinite;pointer-events:none}
@keyframes road-pulse{0%{transform:scale(.5);opacity:.95}100%{transform:scale(1.25);opacity:0}}
.road-car .body{position:absolute;left:-15px;top:-23px;width:30px;height:46px;cursor:pointer}
.road-car .body img{width:30px;display:block;filter:drop-shadow(0 4px 4px rgba(60,44,12,.35))}
.road-car .lab{position:absolute;left:0;top:32px;transform:translateX(-50%);white-space:nowrap;padding:8px 12px;border-radius:12px;background:#fff;font-size:14px;line-height:18px;font-weight:600;box-shadow:0 0 0 1px rgba(0,0,0,.035),0 6px 24px rgba(60,44,12,.18);color:#222;cursor:pointer;font-family:inherit}
.road-car .body img,.road-car .halo{transition:filter .3s ease-out,opacity .3s ease-out}
.road-car.stale .body img{filter:grayscale(1) drop-shadow(0 4px 4px rgba(0,0,0,.2));opacity:.6}
.road-car.stale .halo{animation:none;opacity:0}
.road-sg{position:relative;width:40px;height:40px;border-radius:50%;background:#fff;display:grid;place-items:center;box-shadow:0 2px 8px rgba(60,44,12,.28)}
.road-sg img{width:26px;height:26px;object-fit:contain}
.road-sg.good::after,.road-sg.bad::after{content:"";position:absolute;right:-3px;bottom:-3px;width:15px;height:15px;border-radius:50%;border:2.5px solid #fff;background:#3f9a4c}
.road-sg.bad::after{background:#c13515}
.road-sede{display:flex;flex-direction:column;align-items:center}
.road-sede img{width:64px;filter:drop-shadow(0 5px 5px rgba(60,44,12,.22))}
.road-sede.small img{width:46px}
/* partenza vuota, arrivo lime: il bordo bianco tiene il lime staccato dalla grafite */
.road-start{width:14px;height:14px;border-radius:50%;background:#fff;border:3px solid #5b5a57;box-shadow:0 0 0 2px #fff,0 1px 5px 2px rgba(60,44,12,.3)}
.road-end{width:20px;height:20px;border-radius:50%;background:#c8f169;border:4px solid #fff;box-shadow:0 1px 6px rgba(60,44,12,.42)}
.road-stop{width:12px;height:12px;border-radius:50%;background:#fff;box-shadow:0 1px 5px rgba(60,44,12,.45)}
.road-luogo{display:flex;flex-direction:column;align-items:center;transform:translateY(15px);pointer-events:none}
.road-luogo .pin{width:30px;height:30px;border-radius:50%;background:#fff;color:#3a3a3a;display:grid;place-items:center;box-shadow:0 0 0 1.5px rgba(17,17,17,.1),0 2px 8px rgba(0,0,0,.16)}
.road-luogo .pin svg{width:16px;height:16px}
.road-luogo span{margin-top:4px;max-width:160px;overflow:hidden;text-overflow:ellipsis;height:22px;line-height:22px;padding:0 9px;border-radius:11px;background:rgba(255,255,255,.94);color:#3a3a3a;font-size:11.5px;font-weight:600;white-space:nowrap;box-shadow:0 1px 4px rgba(0,0,0,.12);font-family:inherit}
`}</style>
  );
}

export function RoadMapFallback({ failed }: { failed: boolean }) {
  return (
    <div className="absolute inset-0 grid place-items-center text-[14px] text-[#6a6a6a]">
      {failed ? "Mappa non disponibile in questo momento." : <SkBlock className="absolute inset-0" />}
    </div>
  );
}

/** Nome di una guida Road; R4: una sessione Road Exam non ha un allievo («Esame · 3 allievi»). */
export function roadSessionName(
  lesson:
    | {
        student?: { name?: string | null } | null;
        exam?: { studentCount?: number | null } | null;
        group?: { kind?: string; participantCount?: number } | null;
      }
    | null
    | undefined,
) {
  // REG-801: una guida di gruppo non ha UN allievo.
  if (lesson?.group) return lesson.group.kind === "moto" ? "Guida di gruppo moto" : "Guida di gruppo";
  if (lesson?.exam) {
    const n = lesson.exam.studentCount ?? 0;
    return n === 1 ? "Esame · 1 allievo" : n > 1 ? `Esame · ${n} allievi` : "Esame di guida";
  }
  return lesson?.student?.name ?? "Allievo";
}

/**
 * Auto 3D della riga (Dal vivo, In sede, Oggi, Storico): il PNG trasparente
 * del colore del veicolo su un quadratino grigio tenue. Tornata il 20/12/2026
 * su richiesta di Tiziano (le iniziali al suo posto erano solo testo).
 * `stale`: segnale perso (REG-695) → auto grigia.
 */
export function RoadCarThumb({ color, stale, className }: { color?: string | null; stale?: boolean; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "grid size-12 shrink-0 place-items-center rounded-[var(--radius)] bg-[#f7f7f7] transition-[filter,opacity] duration-300 ease-out",
        stale && "opacity-60 grayscale",
        className,
      )}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={roadCarImages(color).threeQuarter} alt="" className="block w-10" draggable={false} />
    </span>
  );
}
