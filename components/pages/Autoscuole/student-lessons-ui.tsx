"use client";

import * as React from "react";
import { Check, ChevronDown, Users, X } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * REG-823 — il linguaggio dell'elenco guide nei drawer allievo (autoscuole,
 * consorzio, ex allievi): righe piatte raggruppate per mese, il giorno grande a
 * sinistra, a destra pagamento e stato in TESTO (niente pillole né badge),
 * filtri in una riga di testo. Una riga può aprirsi sul proprio contenuto.
 */

const EASE_CSS = "ease-[cubic-bezier(0.22,1,0.36,1)]";

/** Capsula bianca in rilievo, 34px: i bottoni secondari dell'elenco guide. */
export const lessonCapsuleClass =
  "inline-flex h-[34px] shrink-0 cursor-pointer items-center justify-center whitespace-nowrap rounded-full bg-white px-[15px] text-[13.5px] font-semibold text-[#222222] shadow-clay-raise-sm transition-transform duration-200 ease-out active:scale-[0.98] disabled:cursor-default disabled:opacity-50";

/** Capsula lime (CTA primaria), 34px: l'azione principale dentro una guida aperta. */
export const lessonInkClass =
  "inline-flex h-[34px] shrink-0 cursor-pointer items-center justify-center whitespace-nowrap rounded-full bg-brand px-[15px] text-[13.5px] font-semibold text-brand-on hover:bg-brand-hover transition-transform duration-200 ease-out active:scale-[0.98] disabled:cursor-default disabled:opacity-50";

/** Bottone di solo testo grigio («Modifica», «Annulla»). */
export const lessonGhostClass =
  "inline-flex h-7 shrink-0 cursor-pointer items-center justify-center rounded-full px-2.5 text-[13.5px] font-semibold text-[#6a6a6a] transition-colors duration-200 ease-out hover:text-[#222222] disabled:cursor-default disabled:opacity-50";

/** Apertura morbida: l'altezza passa da 0 al contenuto in 280 ms, senza misurarla. */
export function Fold({ open, children }: { open: boolean; children: React.ReactNode }) {
  return (
    <div
      className={cn(
        "grid transition-[grid-template-rows] duration-[280ms]",
        EASE_CSS,
        open ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
      )}
    >
      <div
        className={cn(
          "min-h-0 overflow-hidden transition-opacity duration-[220ms] ease-out",
          open ? "opacity-100" : "opacity-0",
        )}
        // Chiusa, la riga non deve prendere il fuoco da tastiera.
        inert={!open}
      >
        {children}
      </div>
    </div>
  );
}

/** Freccia che si gira quando la riga è aperta. */
export function FoldChevron({ open, className }: { open: boolean; className?: string }) {
  return (
    <ChevronDown
      aria-hidden
      strokeWidth={2.2}
      className={cn(
        "size-[18px] shrink-0 transition-[transform,color] duration-[260ms]",
        EASE_CSS,
        open ? "rotate-180 text-[#222222]" : "text-[#9a9a9a]",
        className,
      )}
    />
  );
}

/** Filtri dell'elenco: solo testo, l'attivo è nero, gli altri grigi, col contatore. */
export function LessonFilters<T extends string>({
  value,
  onChange,
  options,
  className,
}: {
  value: T;
  onChange: (value: T) => void;
  options: Array<{ value: T; label: string; count: number }>;
  className?: string;
}) {
  return (
    <div
      role="tablist"
      data-testid="lesson-filters"
      className={cn(
        "flex gap-[22px] overflow-x-auto pb-1.5 tabular-nums [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
        className,
      )}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={active}
            data-testid={`lesson-filter-${option.value}`}
            onClick={() => onChange(option.value)}
            className={cn(
              "cursor-pointer whitespace-nowrap pb-1.5 text-[14px] transition-[color,box-shadow] duration-200 ease-out",
              active ? "font-semibold text-[#222222] shadow-[inset_0_-2px_0_#222222]" : "font-medium text-[#929292] hover:text-[#222222]",
            )}
          >
            {option.label}
            <span className={cn("ml-[5px]", active ? "font-semibold text-[#222222]" : "font-medium text-[#b4b4b4]")}>
              {option.count}
            </span>
          </button>
        );
      })}
    </div>
  );
}

const MONTHS = [
  "Gennaio",
  "Febbraio",
  "Marzo",
  "Aprile",
  "Maggio",
  "Giugno",
  "Luglio",
  "Agosto",
  "Settembre",
  "Ottobre",
  "Novembre",
  "Dicembre",
];
const DAYS = ["dom", "lun", "mar", "mer", "gio", "ven", "sab"];

const toDate = (value: string | Date) => (value instanceof Date ? value : new Date(value));

/** Raggruppa per mese un elenco già ordinato: «Dicembre», «Novembre 2025» fuori dall'anno in corso. */
export function groupByMonth<T>(rows: T[], startsAt: (row: T) => string | Date) {
  const year = new Date().getFullYear();
  const groups: Array<{ key: string; label: string; rows: T[] }> = [];
  for (const row of rows) {
    const d = toDate(startsAt(row));
    const key = `${d.getFullYear()}-${d.getMonth()}`;
    const last = groups[groups.length - 1];
    if (last?.key === key) last.rows.push(row);
    else {
      groups.push({
        key,
        label: `${MONTHS[d.getMonth()]}${d.getFullYear() !== year ? ` ${d.getFullYear()}` : ""}`,
        rows: [row],
      });
    }
  }
  return groups;
}

export function LessonMonth({ first, children }: { first?: boolean; children: React.ReactNode }) {
  return (
    <p className={cn("pb-1 text-[12.5px] font-semibold text-[#929292]", first ? "pt-1" : "pt-[22px]")}>{children}</p>
  );
}

/**
 * Una guida nell'elenco. Chiusa è SOLO lettura (REG-824): giorno, orario, chi e
 * con cosa su una riga sola, una terza riga grigia (`meta`), la miniatura del
 * percorso e a destra due righe di testo (sopra il pagamento, sotto lo stato),
 * nere quando c'è qualcosa da fare. Ogni azione sta dentro la riga aperta.
 */
export function LessonRow({
  startsAt,
  title,
  lead,
  subtitle,
  meta,
  thumb,
  statusTop,
  statusTopQuiet,
  statusBottom,
  statusBottomStrong,
  off,
  open = false,
  onToggle,
  children,
  testId,
}: {
  startsAt: string | Date;
  title: React.ReactNode;
  /** REG-833: la riga che dice di che guida si tratta (`LessonGroupLine`); con lei il sottotitolo scende di un livello. */
  lead?: React.ReactNode;
  subtitle?: React.ReactNode;
  meta?: React.ReactNode;
  thumb?: React.ReactNode;
  statusTop?: React.ReactNode;
  /** Il testo in alto a destra è un'informazione (grigia), non una cosa da fare (nera). */
  statusTopQuiet?: boolean;
  statusBottom?: React.ReactNode;
  /** La seconda riga è una cosa da fare («Presenza da segnare»): nera. */
  statusBottomStrong?: boolean;
  /** Guida che non c'è stata (annullata, assenza): orario barrato e giorno grigio. */
  off?: boolean;
  open?: boolean;
  onToggle?: () => void;
  /** Il contenuto della riga aperta: una funzione, così esiste solo mentre serve (una mappa alla volta). */
  children?: (() => React.ReactNode) | null;
  testId?: string;
}) {
  const d = toDate(startsAt);
  // Alla chiusura il contenuto resta il tempo dell'animazione, poi si smonta.
  const [shown, setShown] = React.useState(open);
  React.useEffect(() => {
    if (open) {
      setShown(true);
      return;
    }
    const timer = window.setTimeout(() => setShown(false), 300);
    return () => window.clearTimeout(timer);
  }, [open]);
  const body = (
    <>
      <span className="block tabular-nums">
        <b
          className={cn(
            "block text-[22px] font-semibold leading-none tracking-[-0.2px]",
            off ? "text-[#a3a3a3]" : "text-[#222222]",
          )}
        >
          {d.getDate()}
        </b>
        <span className="mt-1.5 block text-[12.5px] leading-none text-[#8a8a8a]">{DAYS[d.getDay()]}</span>
      </span>
      <span className="block min-w-0">
        <span
          className={cn(
            "block whitespace-nowrap text-[15.5px] font-semibold tabular-nums",
            off ? "text-[#a3a3a3] line-through decoration-[#cfcfcf]" : "text-[#222222]",
          )}
        >
          {title}
        </span>
        {lead}
        {/* REG-833: mai tagliato, il testo lungo va a capo. */}
        {subtitle ? (
          <span
            className={cn(
              "block text-pretty",
              lead
                ? "mt-[3px] text-[13px] leading-[1.4] text-[#8a8a8a]"
                : "mt-[5px] text-[13.5px] leading-[1.35] text-[#6a6a6a]",
            )}
            data-testid="lesson-subtitle"
          >
            {subtitle}
          </span>
        ) : null}
        {meta ? (
          <span
            className="mt-1 block text-pretty text-[12.5px] leading-[1.35] tabular-nums text-[#929292]"
            data-testid="lesson-meta"
          >
            {meta}
          </span>
        ) : null}
      </span>
      <span className="flex items-center gap-3.5">
        {thumb}
        <span className="block whitespace-nowrap text-right">
          {statusTop ? (
            <span
              className={cn(
                "block text-[14.5px]",
                statusTopQuiet ? "font-medium text-[#6a6a6a]" : "font-semibold text-[#222222]",
              )}
              data-testid="lesson-status-top"
            >
              {statusTop}
            </span>
          ) : null}
          {statusBottom ? (
            <span
              className={cn(
                "mt-[5px] block text-[13px] tabular-nums",
                statusBottomStrong ? "font-medium text-[#222222]" : "text-[#8a8a8a]",
              )}
              data-testid="lesson-status-bottom"
            >
              {statusBottom}
            </span>
          ) : null}
        </span>
        {onToggle ? <FoldChevron open={open} className="size-4" /> : null}
      </span>
    </>
  );
  const rowClass = cn(
    "grid w-full grid-cols-[46px_minmax(0,1fr)_auto] items-center gap-3.5 pt-[18px] text-left transition-[padding] duration-[260ms]",
    EASE_CSS,
    open ? "pb-2.5" : "pb-[18px]",
  );
  return (
    <div
      // Il filo separa una guida dalla successiva: sotto l'ultima dell'elenco non serve (REG-833).
      className="border-b border-[#ececec] last:border-b-0"
      data-testid={testId}
      // La data intera per chi cerca la riga (test, automazioni): a schermo c'è solo il giorno.
      data-date={`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`}
    >
      {onToggle ? (
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          data-testid="lesson-row-toggle"
          className={cn(rowClass, "cursor-pointer")}
        >
          {body}
        </button>
      ) : (
        <div className={rowClass}>{body}</div>
      )}
      {children ? (
        <Fold open={open}>
          <div className="pb-[22px] pl-[60px] max-sm:pl-0">{open || shown ? children() : null}</div>
        </Fold>
      ) : null}
    </div>
  );
}

/**
 * REG-833 — la riga che fa riconoscere una guida di gruppo nell'elenco: glifo e
 * nome in nero (secondo livello), i posti in grigio. Niente pillole.
 */
export function LessonGroupLine({ label, seats }: { label: string; seats?: string | null }) {
  return (
    <span className="mt-1.5 block text-[13.5px] font-medium leading-[1.3] text-[#222222]" data-testid="lesson-group-line">
      <span className="whitespace-nowrap">
        <Users aria-hidden strokeWidth={2} className="mr-[7px] inline-block size-[15px] align-[-2px]" />
        {label}
      </span>
      {/* Lo spazio sta FUORI dai due blocchi: è l'unico punto in cui la riga può andare a capo. */}
      {seats ? <> <span className="whitespace-nowrap font-normal tabular-nums text-[#6a6a6a]">· {seats}</span></> : null}
    </span>
  );
}

/** Le iniziali di un nome, per il dischetto di un posto. */
export const seatInitials = (name: string | null | undefined) =>
  (name ?? "")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join("");

/**
 * REG-833 — un posto della guida di gruppo: dischetto con le iniziali, nome (e
 * sotto la moto), a destra la presenza in testo. `me` = l'allievo della scheda,
 * in nero; `onClick` apre la scheda di un compagno; senza `name` è un posto libero.
 */
export function LessonSeat({
  name,
  detail,
  right,
  rightStrong,
  me,
  free,
  onClick,
  testId,
}: {
  name: React.ReactNode;
  detail?: React.ReactNode;
  right?: React.ReactNode;
  /** Il testo a destra è una cosa da fare («Da segnare»): nero. */
  rightStrong?: boolean;
  me?: boolean;
  free?: boolean;
  onClick?: () => void;
  testId?: string;
}) {
  const initials = typeof name === "string" ? seatInitials(name) : "";
  const nameClass = cn(
    "text-left text-[14.5px] leading-[1.3]",
    free ? "text-[#8a8a8a]" : me ? "font-semibold text-[#222222]" : "text-[#222222]",
  );
  return (
    <div
      className="grid grid-cols-[30px_minmax(0,1fr)_auto] items-center gap-3 border-t border-[#f2f2f2] py-[9px] first:border-t-0"
      data-testid={testId}
    >
      <span
        aria-hidden
        className={cn(
          "grid size-[30px] place-items-center rounded-full text-[11.5px] font-semibold",
          free
            ? "bg-white shadow-[inset_0_0_0_1.5px_#dcdcdc]"
            : me
              ? "bg-[#222222] text-white"
              : "bg-[#f1f1f1] text-[#4a4a4a]",
        )}
      >
        {free ? null : initials}
      </span>
      <span className="min-w-0">
        {onClick ? (
          <button
            type="button"
            onClick={onClick}
            className={cn(nameClass, "block cursor-pointer transition-colors duration-200 ease-out hover:text-[#6a6a6a]")}
          >
            {name}
          </button>
        ) : (
          <span className={cn(nameClass, "block")}>{name}</span>
        )}
        {detail ? <span className="mt-0.5 block text-[12.5px] text-[#8a8a8a]">{detail}</span> : null}
      </span>
      <span
        className={cn(
          "whitespace-nowrap text-[13.5px]",
          rightStrong ? "font-medium text-[#222222]" : "text-[#6a6a6a]",
        )}
      >
        {right}
      </span>
    </div>
  );
}

/** REG-833 — riga «etichetta — valore» di sola lettura (istruttore, veicolo): il valore va a capo, non si taglia. */
export function LessonInfoRow({ label, value, first }: { label: React.ReactNode; value: React.ReactNode; first?: boolean }) {
  return (
    <div
      className={cn(
        "grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-[18px] py-[13px] text-[14.5px] text-[#222222]",
        !first && "border-t border-[#f2f2f2]",
      )}
    >
      <span>{label}</span>
      <span className="text-balance text-right leading-[1.35] text-[#6a6a6a]">{value}</span>
    </div>
  );
}

/** Un blocco dentro la guida aperta (Nota, Pagellino…): titolo piccolo nero, a destra un valore o un bottone. */
export function LessonSection({
  title,
  right,
  first,
  children,
  testId,
}: {
  title?: React.ReactNode;
  right?: React.ReactNode;
  first?: boolean;
  children?: React.ReactNode;
  testId?: string;
}) {
  return (
    <div className={cn(!first && "mt-4 border-t border-[#f2f2f2] pt-4")} data-testid={testId}>
      {title || right ? (
        <div className="mb-2 flex items-baseline justify-between gap-3">
          <b className="text-[14px] font-semibold text-[#222222]">{title}</b>
          {typeof right === "string" ? (
            <span className="text-[13px] tabular-nums text-[#6a6a6a]">{right}</span>
          ) : (
            right
          )}
        </div>
      ) : null}
      {children}
    </div>
  );
}

/** Una voce del pagellino: etichetta, barra nera, voto. `score` null = non valutabile. */
export function LessonScore({
  label,
  score,
  scaleMax,
  muted,
}: {
  label: React.ReactNode;
  score: number | null;
  scaleMax: number;
  muted?: boolean;
}) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_120px_30px] items-center gap-3 py-1.5 tabular-nums">
      <span className={cn("truncate text-[13.5px]", muted || score == null ? "text-[#a8a8a8]" : "text-[#222222]")}>
        {label}
      </span>
      <span className="h-1.5 overflow-hidden rounded-full bg-[#efefef]">
        {score != null ? (
          <span className="block h-full rounded-full bg-[#222222]" style={{ width: `${(score / scaleMax) * 100}%` }} />
        ) : null}
      </span>
      <span className={cn("text-right text-[13.5px]", score != null ? "font-semibold text-[#222222]" : "text-[#a8a8a8]")}>
        {score != null ? `${score}/${scaleMax}` : "—"}
      </span>
    </div>
  );
}

/** Riga «etichetta — valore» dentro la guida aperta; con `onClick` si apre (freccia). */
export function LessonKeyRow({
  label,
  value,
  strong,
  open,
  onClick,
  first,
  disabled,
  testId,
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  /** Valore in nero semibold (uno stato che conta), altrimenti grigio. */
  strong?: boolean;
  open?: boolean;
  onClick?: () => void;
  first?: boolean;
  disabled?: boolean;
  testId?: string;
}) {
  const cls = cn(
    "grid w-full grid-cols-[minmax(0,1fr)_auto_16px] items-center gap-2.5 py-[13px] text-left text-[14.5px] text-[#222222]",
    first ? "pt-0" : "border-t border-[#f2f2f2]",
  );
  const body = (
    <>
      <span>{label}</span>
      <span className={strong ? "font-semibold text-[#222222]" : "text-[#6a6a6a]"}>{value}</span>
      {onClick ? <FoldChevron open={Boolean(open)} className="size-4" /> : <span />}
    </>
  );
  return onClick ? (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={open}
      disabled={disabled}
      data-testid={testId}
      className={cn(cls, "cursor-pointer disabled:cursor-default disabled:opacity-60")}
    >
      {body}
    </button>
  ) : (
    <div className={cls} data-testid={testId}>
      {body}
    </div>
  );
}

/* ───────────── REG-824 — i controlli dentro la guida aperta ───────────── */

/** Link rosso di solo testo: l'azione che toglie («Rimuovi dallo storico», «Annulla guida»). */
export const lessonDangerLinkClass =
  "cursor-pointer text-[13.5px] font-semibold text-[#b3261e] transition-opacity duration-200 ease-out hover:opacity-70 disabled:cursor-default disabled:opacity-50";

/** Azione secondaria di solo testo accanto alla CTA («Copri con credito»). */
export const lessonQuietActionClass =
  "inline-flex h-[38px] shrink-0 cursor-pointer items-center whitespace-nowrap rounded-full px-3 text-[13.5px] font-semibold text-[#6a6a6a] transition-colors duration-200 ease-out hover:text-[#222222] disabled:cursor-default disabled:opacity-50";

/** Link piccolo grigio della riga sotto il pagamento («Storico», «Segna da pagare»). */
export const lessonMinorLinkClass =
  "cursor-pointer whitespace-nowrap text-[13px] font-semibold text-[#6a6a6a] transition-colors duration-200 ease-out hover:text-[#222222] disabled:cursor-default disabled:opacity-50";

/** La CTA nera della guida aperta: misure da passare al `Button` di base. */
export const lessonCtaSizeClass = "h-[38px] px-[18px] text-[14px]";

/**
 * Una riga della guida aperta: a sinistra etichetta (e una riga grigia sotto),
 * a destra il controllo. Alta 68px, separata da un filo.
 */
export function LessonField({
  label,
  caption,
  first,
  children,
  testId,
}: {
  label: React.ReactNode;
  caption?: React.ReactNode;
  first?: boolean;
  children?: React.ReactNode;
  testId?: string;
}) {
  return (
    <div
      className={cn("flex min-h-[68px] items-center justify-between gap-4", !first && "border-t border-[#eeeeee]")}
      data-testid={testId}
    >
      <div className="min-w-0">
        <div className="text-[14.5px] font-semibold text-[#222222]">{label}</div>
        {caption ? <div className="mt-[3px] text-[13px] tabular-nums text-[#8a8a8a]">{caption}</div> : null}
      </div>
      {children}
    </div>
  );
}

export type LessonPresenceValue = "checked_in" | "no_show" | null;

const PRESENCE_OPTIONS = [
  { value: "checked_in", label: "Presente", Icon: Check, on: "text-[#1c6a3b]" },
  { value: "no_show", label: "Assente", Icon: X, on: "text-[#a5322b]" },
] as const;

/**
 * Presente / Assente: un selettore incassato con il cursore che scorre e prende
 * una tinta tenue (verde, rosa). Senza scelta il cursore non c'è.
 */
export function LessonPresence({
  value,
  onChange,
  disabled,
}: {
  value: LessonPresenceValue;
  onChange: (value: "checked_in" | "no_show") => void;
  disabled?: boolean;
}) {
  return (
    <div
      role="radiogroup"
      aria-label="Presenza"
      data-testid="lesson-outcome"
      className="relative grid h-[42px] w-[236px] shrink-0 grid-cols-2 max-sm:w-[190px] rounded-[13px] bg-[#f3f3f3] p-[3px] shadow-[inset_0_1px_2px_rgba(0,0,0,0.07),inset_0_0_0_1px_rgba(0,0,0,0.025)]"
    >
      <span
        aria-hidden
        className={cn(
          "absolute left-[3px] top-[3px] h-9 w-[calc(50%-3px)] rounded-[10px] shadow-[0_1px_2px_rgba(0,0,0,0.08),0_4px_10px_-4px_rgba(0,0,0,0.14),inset_0_0_0_1px_rgba(0,0,0,0.03)] transition-[transform,background-color,opacity] duration-[260ms]",
          EASE_CSS,
          value === "checked_in"
            ? "bg-[#e6f4ea] opacity-100"
            : value === "no_show"
              ? "translate-x-full bg-[#fbe9e8] opacity-100"
              : "bg-white opacity-0",
        )}
      />
      {PRESENCE_OPTIONS.map(({ value: option, label, Icon, on }) => {
        const active = value === option;
        return (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={disabled}
            data-testid={`lesson-outcome-${option}`}
            onClick={() => onChange(option)}
            className={cn(
              "relative z-[1] flex cursor-pointer items-center justify-center gap-[7px] text-[14px] transition-colors duration-[220ms] ease-out disabled:cursor-default",
              active
                ? cn("font-semibold", on)
                : value
                  ? "font-medium text-[#6a6a6a] hover:text-[#222222]"
                  : "font-medium text-[#333333] hover:text-[#222222]",
            )}
          >
            <Icon
              aria-hidden
              strokeWidth={2.4}
              className={cn(
                "size-[15px] transition-opacity duration-[220ms] ease-out",
                active ? "opacity-100" : value ? "opacity-55" : "opacity-70",
              )}
            />
            {label}
          </button>
        );
      })}
    </div>
  );
}

/** Una scelta con la casella quadrata arrotondata (i tipi di guida): piccola, di terzo livello. */
export function LessonCheck({
  checked,
  onClick,
  disabled,
  children,
  testId,
}: {
  checked: boolean;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
  testId?: string;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      disabled={disabled}
      data-testid={testId}
      onClick={onClick}
      className={cn(
        "inline-flex cursor-pointer items-center gap-2 py-1.5 text-[13.5px] transition-colors duration-200 ease-out disabled:cursor-default",
        checked ? "font-medium text-[#222222]" : "text-[#6a6a6a] hover:text-[#222222]",
      )}
    >
      <span
        aria-hidden
        className={cn(
          "grid size-[18px] shrink-0 place-items-center rounded-[6px] border-[1.5px] transition-colors duration-[220ms] ease-out",
          checked ? "border-[#222222] bg-[#222222]" : "border-[#c4c4c4] bg-white",
        )}
      >
        <Check
          strokeWidth={3.6}
          className={cn(
            "size-[11px] text-white transition-[opacity,transform] duration-[220ms]",
            EASE_CSS,
            checked ? "scale-100 opacity-100" : "scale-75 opacity-0",
          )}
        />
      </span>
      {children}
    </button>
  );
}

/**
 * La nota della guida: un campo sempre pronto, che si salva da sé quando si
 * esce (o con ⌘/Ctrl+Invio). Esc rimette il testo salvato.
 */
export function LessonNote({
  value,
  onSave,
  disabled,
}: {
  value: string;
  onSave: (text: string) => void;
  disabled?: boolean;
}) {
  const [draft, setDraft] = React.useState(value);
  React.useEffect(() => setDraft(value), [value]);
  return (
    <div className="pt-5" data-testid="lesson-note">
      <div className="text-[14.5px] font-semibold text-[#222222]">Nota</div>
      <textarea
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          if (draft.trim() !== value.trim()) onSave(draft);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            setDraft(value);
            e.currentTarget.blur();
          } else if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.currentTarget.blur();
          }
        }}
        placeholder="Scrivi una nota"
        disabled={disabled}
        rows={2}
        className="mt-2.5 block min-h-[72px] w-full resize-none rounded-[var(--radius)] border-0 bg-[#f6f6f6] px-4 py-3.5 text-[14.5px] leading-[1.45] text-[#222222] outline-none transition-[background-color,box-shadow] duration-200 ease-out [field-sizing:content] placeholder:text-[#9a9a9a] focus:bg-white focus:shadow-[inset_0_0_0_1.5px_#222222] disabled:opacity-70"
      />
    </div>
  );
}

/**
 * La riga «Pagamento» della guida aperta. Da pagare: a destra «Copri con
 * credito» in grigio e la CTA nera «Segna pagata». Pagata: «✓ Pagata il …» e,
 * sotto, chi l'ha segnata con «Storico» e «Segna da pagare».
 */
export function LessonPayment({
  first,
  amount,
  settled,
  when,
  whenTitle,
  note,
  cta,
  quietAction,
  trail,
  history,
  undo,
}: {
  first?: boolean;
  /** L'importo, solo se la scheda lo conosce. */
  amount?: React.ReactNode;
  /** Lo stato chiuso da mostrare a destra («Pagata», «Coperta da credito»); null = c'è da incassare. */
  settled?: string | null;
  /** «il 14 nov», accanto allo stato chiuso. */
  when?: string | null;
  /** Data e ora intere, al passaggio del mouse sullo stato chiuso. */
  whenTitle?: string;
  /** Testo grigio a destra quando non c'è né stato chiuso né CTA («Pagamento automatico»). */
  note?: React.ReactNode;
  /** La CTA nera («Segna pagata»). */
  cta?: React.ReactNode;
  /** L'azione secondaria accanto alla CTA («Copri con credito»). */
  quietAction?: React.ReactNode;
  /** Riga sotto, a sinistra: chi ha fatto l'ultimo gesto. */
  trail?: React.ReactNode;
  /** Riga sotto, a destra: «Storico». */
  history?: React.ReactNode;
  /** Riga sotto, a destra: «Segna da pagare». */
  undo?: React.ReactNode;
}) {
  const minor = trail || history || undo;
  return (
    <>
      <LessonField first={first} label="Pagamento" caption={amount} testId="lesson-payment">
        {settled ? (
          <div
            key="settled"
            className="flex items-center gap-[7px] whitespace-nowrap text-[14.5px] font-medium text-[#222222] duration-[260ms] animate-in fade-in-0 slide-in-from-bottom-1"
            data-testid="lesson-payment-state"
            title={whenTitle}
          >
            <Check aria-hidden strokeWidth={2.4} className="size-[15px]" />
            {settled}
            {when ? <span className="font-normal text-[#8a8a8a]">{when}</span> : null}
          </div>
        ) : cta || quietAction ? (
          <div className="flex shrink-0 items-center gap-1.5">
            {quietAction}
            {cta}
          </div>
        ) : note ? (
          <div className="whitespace-nowrap text-[14.5px] text-[#6a6a6a]" data-testid="lesson-payment-state">
            {note}
          </div>
        ) : null}
      </LessonField>
      {minor ? (
        <div
          className="-mt-1.5 flex items-center justify-between gap-4 pb-3.5 text-[13px] text-[#8a8a8a]"
          data-testid="lesson-payment-trail"
        >
          <div className="min-w-0 truncate">{trail}</div>
          <div className="flex shrink-0 items-center gap-[18px]">
            {history}
            {undo}
          </div>
        </div>
      ) : null}
    </>
  );
}
