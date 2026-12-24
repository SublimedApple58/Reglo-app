"use client";

import * as React from "react";
import { IconChevronRight } from "@tabler/icons-react";

import Link from "next/link";

import { Button } from "@/components/ui/button";
import { rememberShape } from "@/lib/ui/shape-memory";
import { cn } from "@/lib/utils";

/**
 * I due soli modi di mostrare un elenco di dati nella web app (Tiziano, 24/12/2026).
 *
 * - `DataList` + `DataRow`: la LISTA. Una persona (o un mezzo) per riga: volto, nome, UNA riga
 *   grigia sotto e a destra UNA cosa sola: un valore, un'azione o la freccia.
 *   Si usa quando di ognuno conta un solo dato, o quando c'è un'azione da fare.
 * - `DataTable`: la TABELLA. Colonne ordinabili; si usa quando ci sono due o più dati da
 *   confrontare fra le righe. Sul telefono la stessa vista diventa una `DataList`.
 *
 * Spazi (token in `globals.css`), sempre misurati sul contenuto che si vede, non sulla riga:
 * `--sp-controls` comandi → primo contenuto, `--sp-title` titolo → righe, `--sp-section` fra
 * sezioni, `--row-list` / `--row-table` passo delle righe. Li mettono `DataBody` e `DataSection`:
 * nelle pagine mai margini a mano fra questi pezzi.
 *
 * Caricamento: `SkList` e `SkTable` (`../skeleton-v2.tsx`), gli unici due skeleton, dentro
 * `Reveal`. Con lo stesso `shape` la vista vera ricorda righe e colonne e lo skeleton le riusa:
 * i dati entrano con una sola dissolvenza e niente si sposta.
 */

/** Il contenuto sotto i comandi della pagina (capsule, filtri): sezioni e liste alla distanza giusta. */
export function DataBody({ className, ...rest }: React.ComponentProps<"div">) {
  return <div {...rest} className={cn("v2-body", className)} />;
}

/** Titolo (o una nota, `head`) e le sue righe, sempre insieme. Con `n={0}` non c'è. */
export function DataSection({
  title,
  n,
  head,
  action,
  testId,
  children,
}: {
  title?: React.ReactNode;
  n?: number;
  /** Al posto del titolo: una riga di contesto (es. le licenze quiz). */
  head?: React.ReactNode;
  /** A destra del titolo («Mostra tutti»). */
  action?: React.ReactNode;
  testId?: string;
  children: React.ReactNode;
}) {
  if (n === 0) return null;
  return (
    <section className="v2-section" data-testid={testId}>
      {title ? (
        <div className="flex min-h-6 items-center gap-2">
          <h2 className="text-[18px] font-semibold leading-6 text-ink">{title}</h2>
          {n !== undefined ? <span className="text-[16px] leading-6 tabular-nums text-ink-2">{n}</span> : null}
          {action ? <span className="ml-auto">{action}</span> : null}
        </div>
      ) : (
        head
      )}
      {children}
    </section>
  );
}

export function DataList({ className, shape, ...rest }: React.ComponentProps<"div"> & { shape?: string }) {
  const n = React.Children.count(rest.children);
  React.useEffect(() => {
    if (shape && n) rememberShape(shape, { n });
  }, [shape, n]);
  return <div {...rest} className={cn("v2-list", className)} />;
}

/** Righe che si aprono in altezza e opacità, sempre montate. Chiuse, non si toccano né si leggono. */
export function Expand({ open, children, ...rest }: { open: boolean; children: React.ReactNode; "data-testid"?: string }) {
  return (
    <div {...rest} className="v2-expand" data-open={open} inert={!open}>
      <div>{children}</div>
    </div>
  );
}

/**
 * L'unico «Mostra tutte» che apre sul posto (Tiziano, 24/12/2026): le prime righe, poi il
 * bottone secondario grigio col totale; aperte, «Nascondi» richiude con lo stesso movimento.
 */
export function MoreRows({
  rows,
  cap = 5,
  label = "Mostra tutti",
  resetOn,
  className,
}: {
  rows: React.ReactNode[];
  cap?: number;
  label?: string;
  /** Quando cambia (es. una ricerca nuova) si riparte dalle prime righe. */
  resetOn?: unknown;
  /** Al posto di `v2-list`, per le liste con righe proprie. */
  className?: string;
}) {
  const [open, setOpen] = React.useState(false);
  React.useEffect(() => setOpen(false), [resetOn]);
  const rest = rows.slice(cap);
  return (
    <>
      <div className={className ?? "v2-list"}>
        {rows.slice(0, cap)}
        {rest.length ? <Expand open={open}>{rest}</Expand> : null}
      </div>
      {rest.length ? (
        <div>
          <Button type="button" variant="secondary" size="sm" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? "Nascondi" : `${label} (${rows.length})`}
          </Button>
        </div>
      ) : null}
    </>
  );
}

const Check = ({ size = 14 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="m5 12 5 5 9-10" />
  </svg>
);

export type RowSelect = { on: boolean; onToggle: () => void; label: string };

/** Il volto è la casella: sulla riga sotto il mouse, o da selezionato, mostra la spunta. */
export function SelectFace({ face, select, size = 18 }: { face: React.ReactNode; select?: RowSelect; size?: number }) {
  if (!select) return <span className="flex-none">{face}</span>;
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={select.on}
      aria-label={select.label}
      className="v2-face"
      onClick={(e) => {
        e.stopPropagation();
        select.onToggle();
      }}
    >
      {face}
      <span aria-hidden className="v2-face-check">
        <Check size={size} />
      </span>
    </button>
  );
}

export function DataRow({
  face,
  title,
  sub,
  value,
  strong,
  action,
  chevron,
  select,
  on,
  dimmed,
  wrap,
  href,
  hrefLabel,
  route,
  disabled,
  onClick,
  onHover,
  testId,
}: {
  /** Volto 48 (o la miniatura del mezzo). */
  face?: React.ReactNode;
  title: React.ReactNode;
  sub?: React.ReactNode;
  /** A destra, uno solo fra valore, azione e freccia. */
  value?: React.ReactNode;
  /** Il valore chiede un gesto: nero. */
  strong?: boolean;
  action?: React.ReactNode;
  /** La freccia c'è se la riga si apre e a destra non c'è altro. */
  chevron?: boolean;
  /** Il volto seleziona la riga (come Gmail). */
  select?: RowSelect;
  /** Riga aperta o selezionata. */
  on?: boolean;
  dimmed?: boolean;
  /** Testi che si leggono interi (notifiche, luoghi, guide sul telefono): fino a due righe invece dei puntini. */
  wrap?: boolean | "phone";
  /** La riga intera è un link (apri in una scheda nuova compreso). */
  href?: string;
  hrefLabel?: string;
  /** Il quadratino è un percorso Road (`data-route`, per i test). */
  route?: boolean;
  disabled?: boolean;
  onClick?: (row: HTMLElement) => void;
  onHover?: () => void;
  testId?: string;
}) {
  const hasValue = value !== undefined && value !== null;
  const opens = Boolean(onClick || href);
  const arrow = chevron ?? (opens && !hasValue && !action);
  return (
    <div
      role={onClick ? "button" : undefined}
      tabIndex={onClick && !disabled ? 0 : undefined}
      aria-disabled={disabled || undefined}
      data-route={route ? "" : undefined}
      aria-pressed={select && onClick ? select.on : undefined}
      data-on={on || select?.on || undefined}
      data-testid={testId}
      onPointerEnter={onHover}
      onClick={onClick && !disabled ? (e) => onClick(e.currentTarget) : undefined}
      onKeyDown={
        onClick && !disabled
          ? (e) => {
              if (e.target !== e.currentTarget || (e.key !== "Enter" && e.key !== " ")) return;
              e.preventDefault();
              onClick(e.currentTarget);
            }
          : undefined
      }
      className={cn("v2-item", opens && "v2-row outline-none")}
    >
      {href ? <Link href={href} aria-label={hrefLabel} className="absolute inset-y-0 -inset-x-4 z-0 rounded-[14px] max-sm:-inset-x-3" /> : null}
      {face ? (
        <span className={cn("flex flex-none", dimmed && "opacity-50")}>
          <SelectFace face={face} select={select} />
        </span>
      ) : null}
      <span className={cn("min-w-0 flex-1", dimmed && "opacity-50")}>
        <span className={cn("text-[16px] leading-5 text-ink", wrap === true ? "line-clamp-2" : "block truncate")}>{title}</span>
        {sub ? <span className={cn("mt-0.5 text-[14px] leading-[18px] tabular-nums text-ink-2", wrap === true ? "line-clamp-2" : action || wrap ? "block truncate max-sm:line-clamp-2 max-sm:whitespace-normal" : "block truncate")}>{sub}</span> : null}
      </span>
      {action ? (
        <span className="relative z-[1] flex flex-none items-center gap-2" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
          {action}
        </span>
      ) : hasValue ? (
        <span className={cn("max-w-[45%] flex-none truncate text-right text-[16px] leading-5 tabular-nums max-sm:text-[14px]", strong ? "text-ink" : "text-ink-2")}>{value}</span>
      ) : null}
      {arrow ? <IconChevronRight aria-hidden size={20} stroke={1.6} className="flex-none text-ink-3" /> : null}
    </div>
  );
}

/* ── tabella ─────────────────────────────────────────────────────────────── */

export type DataCol<T> = {
  key: string;
  label: string;
  width?: number | string;
  /** Numeri a destra. */
  right?: boolean;
  /** Dato di contorno: grigio. */
  muted?: boolean;
  cell: (row: T) => React.ReactNode;
  /** Riga grigia sotto il dato. */
  sub?: (row: T) => React.ReactNode;
  /** Con la chiave la colonna si ordina toccando l'intestazione. */
  sortBy?: (row: T) => string | number;
};

export type DataSort = { key: string; dir: 1 | -1 };

/** Testo di cella: puntini e, solo se tagliato, il testo intero al passaggio. */
export function TruncText({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span
      className={cn("block min-w-0 truncate", className)}
      onPointerEnter={(e) => {
        const el = e.currentTarget;
        if (el.scrollWidth > el.clientWidth + 1) el.title = el.textContent ?? "";
        else el.removeAttribute("title");
      }}
    >
      {children}
    </span>
  );
}

/** Prima cella: volto 40 e nome. */
export function PersonCell({ face, name, sub, select }: { face?: React.ReactNode; name: React.ReactNode; sub?: React.ReactNode; select?: RowSelect }) {
  return (
    <span className="flex min-w-0 items-center gap-3">
      <SelectFace face={face} select={select} size={16} />
      <span className="min-w-0">
        <TruncText>{name}</TruncText>
        {sub ? <TruncText className="mt-0.5 text-[14px] leading-[18px] text-ink-2">{sub}</TruncText> : null}
      </span>
    </span>
  );
}

export function DataTable<T>({
  cols,
  rows,
  rowKey,
  onRow,
  onHover,
  isOn,
  initialSort = null,
  limit,
  select,
  expanded,
  className,
  testId,
  rowTestId,
  shape,
}: {
  cols: Array<DataCol<T>>;
  rows: T[];
  rowKey: (row: T) => string;
  onRow?: (row: T) => void;
  onHover?: (row: T) => void;
  isOn?: (row: T) => boolean;
  initialSort?: DataSort | null;
  /** Righe mostrate (l'ordine vale su tutte). */
  limit?: number;
  /** La casella è il volto della prima cella (`PersonCell select`); mentre si seleziona il tocco sulla riga sceglie. */
  select?: { selected: ReadonlySet<string>; onToggle: (id: string) => void };
  /** Dettaglio sotto la riga, se aperto. */
  expanded?: (row: T) => React.ReactNode;
  className?: string;
  testId?: string;
  rowTestId?: string;
  /** Nome con cui lo skeleton (`SkTable`) ritrova colonne e righe. */
  shape?: string;
}) {
  const [sort, setSort] = React.useState<DataSort | null>(initialSort);
  const by = sort ? cols.find((c) => c.key === sort.key)?.sortBy : undefined;
  const sorted = by && sort ? [...rows].sort((a, b) => ((x, y) => (x < y ? -1 : x > y ? 1 : 0) * sort.dir)(by(a), by(b))) : rows;
  const visible = limit ? sorted.slice(0, limit) : sorted;
  const selecting = Boolean(select && select.selected.size > 0);
  const colsKey = shape ? JSON.stringify(cols.map(({ label, width, right }) => ({ label, width, right }))) : "";
  React.useEffect(() => {
    if (shape && rows.length) rememberShape(shape, { cols: JSON.parse(colsKey), n: rows.length });
  }, [shape, colsKey, rows.length]);
  // numeri: al primo tocco dal più alto; nomi e testi: dalla A
  const toggle = (c: DataCol<T>) => setSort((cur) => (cur?.key === c.key ? { key: c.key, dir: cur.dir === 1 ? -1 : 1 } : { key: c.key, dir: c.right ? -1 : 1 }));
  return (
    <table className={cn("v2-table v2-data-table w-full table-fixed border-collapse text-left", className)} data-testid={testId}>
      <colgroup>
        {cols.map((c) => (
          <col key={c.key} style={{ width: c.width }} />
        ))}
      </colgroup>
      <thead>
        <tr className="border-b border-[#ebebeb] text-[14px] leading-[18px] text-ink-2">
          {cols.map((c, i) => {
            const active = sort?.key === c.key;
            return (
              <th
                key={c.key}
                className={cn("py-3 font-normal", c.right ? "text-right" : i < cols.length - 1 && "pr-4", c.right && "pl-4")}
                aria-sort={active ? (sort?.dir === 1 ? "ascending" : "descending") : undefined}
              >
                {c.sortBy ? (
                  <button
                    type="button"
                    onClick={() => toggle(c)}
                    className={cn(
                      "inline-flex max-w-full cursor-pointer items-center gap-1 whitespace-nowrap transition-colors duration-150 hover:text-ink",
                      active && "text-ink",
                      // la freccia sta verso l'interno: la scritta resta a filo dei numeri
                      c.right && "flex-row-reverse",
                    )}
                  >
                    {c.label}
                    <span aria-hidden className={cn("inline-block w-3 text-[10px] transition-opacity duration-150", active ? "opacity-100" : "opacity-0")}>
                      {active && sort?.dir === -1 ? "▼" : "▲"}
                    </span>
                  </button>
                ) : (
                  c.label
                )}
              </th>
            );
          })}
        </tr>
      </thead>
      <tbody>
        {visible.map((row) => {
          const id = rowKey(row);
          const on = select?.selected.has(id) ?? false;
          const more = expanded?.(row);
          return (
            <React.Fragment key={id}>
              <tr
                data-testid={rowTestId}
                aria-selected={select ? on : undefined}
                data-on={on || isOn?.(row) || undefined}
                onPointerEnter={onHover && !selecting ? () => onHover(row) : undefined}
                onClick={selecting && select ? () => select.onToggle(id) : onRow ? () => onRow(row) : undefined}
                className={cn("h-[var(--row-table)] border-b border-[#ebebeb] text-[16px] leading-5 text-ink", (onRow || select) && "v2-row")}
              >
                {cols.map((c, i) => {
                  const sub = c.sub?.(row);
                  return (
                    <td key={c.key} className={cn("py-2 align-middle", c.right ? "pl-4 text-right tabular-nums" : i < cols.length - 1 && "pr-4", c.muted && "text-ink-2")}>
                      {i === 0 ? c.cell(row) : <TruncText>{c.cell(row)}</TruncText>}
                      {sub ? <TruncText className="mt-0.5 text-[14px] leading-[18px] text-ink-2">{sub}</TruncText> : null}
                    </td>
                  );
                })}
              </tr>
              {more ? (
                <tr className="border-b border-[#ebebeb]">
                  <td colSpan={cols.length} className="pb-5 pt-1">
                    {more}
                  </td>
                </tr>
              ) : null}
            </React.Fragment>
          );
        })}
      </tbody>
    </table>
  );
}
