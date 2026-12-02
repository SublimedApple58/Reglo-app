"use client";

import * as React from "react";
import { ChevronDown } from "lucide-react";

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
  "inline-flex h-[34px] shrink-0 cursor-pointer items-center justify-center whitespace-nowrap rounded-full bg-white px-[15px] text-[13.5px] font-semibold text-[#111111] shadow-clay-raise-sm transition-transform duration-200 ease-out active:scale-[0.98] disabled:cursor-default disabled:opacity-50";

/** Capsula nera con volume, 34px: l'azione principale dentro una guida aperta. */
export const lessonInkClass =
  "inline-flex h-[34px] shrink-0 cursor-pointer items-center justify-center whitespace-nowrap rounded-full bg-[#1e1e1e] px-[15px] text-[13.5px] font-semibold text-white shadow-clay-cta transition-transform duration-200 ease-out active:scale-[0.98] disabled:cursor-default disabled:opacity-50";

/** Bottone di solo testo grigio («Modifica», «Annulla»). */
export const lessonGhostClass =
  "inline-flex h-7 shrink-0 cursor-pointer items-center justify-center rounded-full px-2.5 text-[13.5px] font-semibold text-[#6a6a6a] transition-colors duration-200 ease-out hover:text-[#111111] disabled:cursor-default disabled:opacity-50";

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
        "size-[18px] shrink-0 transition-transform duration-[260ms]",
        EASE_CSS,
        open ? "rotate-180 text-[#111111]" : "text-[#b0b0b0]",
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
              "cursor-pointer whitespace-nowrap text-[14px] transition-colors duration-200 ease-out",
              active ? "font-semibold text-[#111111]" : "font-medium text-[#929292] hover:text-[#111111]",
            )}
          >
            {option.label}
            <span className={cn("ml-[5px]", active ? "font-semibold text-[#111111]" : "font-medium text-[#b4b4b4]")}>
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
 * Una guida nell'elenco. Chiusa: giorno, orario, chi e con cosa, una terza riga
 * grigia (`meta`), la miniatura del percorso, e a destra due righe di testo
 * (sopra il pagamento, sotto lo stato). `action` è il bottone che resta fuori
 * anche a riga chiusa («Segna pagata»). Con `children` la riga si apre.
 */
export function LessonRow({
  startsAt,
  title,
  subtitle,
  meta,
  thumb,
  statusTop,
  statusTopQuiet,
  statusBottom,
  off,
  open = false,
  onToggle,
  action,
  children,
  testId,
}: {
  startsAt: string | Date;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  meta?: React.ReactNode;
  thumb?: React.ReactNode;
  statusTop?: React.ReactNode;
  /** Il testo in alto a destra è un'informazione (grigia), non una cosa da fare (nera). */
  statusTopQuiet?: boolean;
  statusBottom?: React.ReactNode;
  /** Guida che non c'è stata (annullata, assenza): orario barrato e giorno grigio. */
  off?: boolean;
  open?: boolean;
  onToggle?: () => void;
  action?: React.ReactNode;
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
            "block text-[22px] font-semibold leading-none tracking-[-0.5px]",
            off ? "text-[#a3a3a3]" : "text-[#111111]",
          )}
        >
          {d.getDate()}
        </b>
        <span className="mt-1 block text-[12.5px] text-[#929292]">{DAYS[d.getDay()]}</span>
      </span>
      <span className="block min-w-0">
        <span
          className={cn(
            "block whitespace-nowrap text-[15.5px] font-semibold tracking-[-0.1px] tabular-nums",
            off ? "text-[#a3a3a3] line-through decoration-[#cfcfcf]" : "text-[#111111]",
          )}
        >
          {title}
        </span>
        {subtitle ? <span className="mt-[3px] block text-[13.5px] leading-[1.35] text-[#6a6a6a]">{subtitle}</span> : null}
        {meta ? (
          <span className="mt-1.5 block truncate text-[12.5px] tabular-nums text-[#929292]" data-testid="lesson-meta">
            {meta}
          </span>
        ) : null}
      </span>
      <span className="block">{thumb}</span>
      <span className="block text-right">
        {statusTop ? (
          <b
            className={cn(
              "block whitespace-nowrap text-[13.5px]",
              statusTopQuiet ? "font-medium text-[#6a6a6a]" : "font-semibold text-[#111111]",
            )}
            data-testid="lesson-status-top"
          >
            {statusTop}
          </b>
        ) : null}
        {statusBottom ? (
          <span className="mt-[3px] block text-[13px] tabular-nums text-[#6a6a6a]" data-testid="lesson-status-bottom">
            {statusBottom}
          </span>
        ) : null}
      </span>
      {onToggle ? <FoldChevron open={open} className="mt-px" /> : <span />}
    </>
  );
  const rowClass =
    "grid w-full grid-cols-[46px_minmax(0,1fr)_60px_134px_18px] items-start gap-3 py-4 text-left";
  return (
    <div
      className="border-b border-[#efefef]"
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
      {action && !open ? (
        <div className={cn("pointer-events-none mb-3.5 mr-[30px] flex justify-end", meta ? "-mt-[30px]" : "-mt-1")}>
          <span className="pointer-events-auto flex items-center gap-2">{action}</span>
        </div>
      ) : null}
      {children ? (
        <Fold open={open}>
          <div className="pb-6 pl-[58px] pt-0.5">{open || shown ? children() : null}</div>
        </Fold>
      ) : null}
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
          <b className="text-[14px] font-semibold text-[#111111]">{title}</b>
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
      <span className={cn("truncate text-[13.5px]", muted || score == null ? "text-[#a8a8a8]" : "text-[#111111]")}>
        {label}
      </span>
      <span className="h-1.5 overflow-hidden rounded-full bg-[#efefef]">
        {score != null ? (
          <span className="block h-full rounded-full bg-[#1e1e1e]" style={{ width: `${(score / scaleMax) * 100}%` }} />
        ) : null}
      </span>
      <span className={cn("text-right text-[13.5px]", score != null ? "font-semibold text-[#111111]" : "text-[#a8a8a8]")}>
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
    "grid w-full grid-cols-[minmax(0,1fr)_auto_16px] items-center gap-2.5 py-[13px] text-left text-[14.5px] text-[#111111]",
    first ? "pt-0" : "border-t border-[#f2f2f2]",
  );
  const body = (
    <>
      <span>{label}</span>
      <span className={strong ? "font-semibold text-[#111111]" : "text-[#6a6a6a]"}>{value}</span>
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
