"use client";

/**
 * Filtri condivisi di Agenda e Allievi (piano 005, 20/12/2026). Come i filtri di
 * produzione (`filters/ToolbarFilters.tsx`): il bottone «Filtri» apre un menu
 * con un filtro per riga (a destra cosa è scelto), ogni filtro si cambia in un
 * dialog stretto con «Azzera» e la CTA nera; in fondo «Rimuovi filtri».
 * Ripuliti in v2: menu e dialog del kit, caselle `Check`, niente pillole.
 * La pagina possiede i valori: il dialog lavora su una bozza e scrive solo
 * con la CTA.
 */

import * as React from "react";

import { cn } from "@/lib/utils";

import { Btn, Check, IcoCheck, IcoFilters, Menu, MenuItem, MenuSep, Sheet, TextLink, TipIconBtn, styles as s } from "./kit";

/**
 * «Filtri» di tutta la web app: solo icona, come la lente della ricerca. Ogni
 * cosa che filtra mostra lo stato attivo: col numero dei filtri nel pallino
 * lime, il solo tocco di lime (review 1b).
 */
export const FilterIconButton = React.forwardRef<
  HTMLButtonElement,
  React.ButtonHTMLAttributes<HTMLButtonElement> & { count: number; label?: string }
>(function FilterIconButton({ count, label = "Filtri", className, ...rest }, ref) {
  return (
    <TipIconBtn ref={ref} label={count > 0 ? `${label}: ${count} attivi` : label} tip={label} className={cn(s.fbtn, className)} {...rest}>
      <IcoFilters size={20} />
      {count > 0 ? <span className={s.fbadge}>{count}</span> : null}
    </TipIconBtn>
  );
});

export type FilterEntry = {
  key: string;
  label: string;
  /** Cosa è scelto, a destra nel menu: «Tutti», «Giulia Conti», «3 di 12». */
  summary: string;
  active: boolean;
  /** Separatore prima della voce (es. «Vista» dell'Agenda). */
  sepBefore?: boolean;
  /** Si accende e si spegne sul posto, senza dialog: il menu resta aperto e a destra c'è la casella. `summary` = quanti sono. */
  toggle?: () => void;
};

export function FilterMenuButton({
  entries,
  onPick,
  onClearAll,
  label = "Filtri",
  className,
}: {
  entries: FilterEntry[];
  onPick: (key: string) => void;
  onClearAll: () => void;
  label?: string;
  className?: string;
}) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLButtonElement>(null);
  const count = entries.filter((e) => e.active).length;
  const active = count > 0;
  const close = React.useCallback(() => setOpen(false), []);
  return (
    <>
      <FilterIconButton
        ref={ref}
        count={count}
        label={label}
        className={className}
        aria-haspopup="menu"
        aria-expanded={open}
        data-testid="filters-button"
        onClick={() => setOpen((o) => !o)}
      />
      <Menu open={open} onClose={close} anchor={ref}>
        <div className={s.fmenu}>
          {entries.map((e) => (
            <React.Fragment key={e.key}>
              {e.sepBefore && <MenuSep />}
              {e.toggle ? (
                <button type="button" role="menuitemcheckbox" aria-checked={e.active} className={cn(s.mi, e.active && s.on)} onClick={e.toggle}>
                  <span className={s.grow}>{e.label}</span>
                  <span className={s.fsum}>{e.summary}</span>
                  <span className={s.box}>
                    <IcoCheck />
                  </span>
                </button>
              ) : (
                <MenuItem
                  onClick={() => {
                    setOpen(false);
                    onPick(e.key);
                  }}
                  trailing={<span className={s.fsum}>{e.summary}</span>}
                >
                  {e.label}
                </MenuItem>
              )}
            </React.Fragment>
          ))}
          {active && (
            <>
              <MenuSep />
              <MenuItem
                onClick={() => {
                  setOpen(false);
                  onClearAll();
                }}
              >
                Rimuovi filtri
              </MenuItem>
            </>
          )}
        </div>
      </Menu>
    </>
  );
}

/** Dialog stretto di un filtro: titolo, contenuto, «Azzera» e la CTA. */
export function FilterDialog({
  open,
  onClose,
  title,
  onReset,
  resetDisabled,
  cta,
  onApply,
  ctaDisabled,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  onReset?: () => void;
  resetDisabled?: boolean;
  cta: string;
  onApply: () => void;
  ctaDisabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      narrow
      footer={
        <>
          {onReset ? (
            <TextLink onClick={onReset} disabled={resetDisabled} style={resetDisabled ? { opacity: 0.4, cursor: "default" } : undefined}>
              Azzera
            </TextLink>
          ) : (
            <span />
          )}
          <Btn variant="primary" size="lg" disabled={ctaDisabled} onClick={onApply} data-testid="filter-apply">
            {cta}
          </Btn>
        </>
      }
    >
      {children}
    </Sheet>
  );
}

export type FilterOption = { value: string; label: string; face?: boolean; color?: string | null };

/**
 * Elenco a caselle. `selected` vuoto = «Tutti» (nessun filtro), come in prod:
 * la prima riga «Tutti» azzera, le altre aggiungono o tolgono.
 */
export function FilterChecklist({
  options,
  selected,
  onChange,
  allLabel = "Tutti",
}: {
  options: FilterOption[];
  selected: string[];
  onChange: (next: string[]) => void;
  allLabel?: string;
}) {
  const flip = (v: string) => onChange(selected.includes(v) ? selected.filter((x) => x !== v) : [...selected, v]);
  return (
    <div className={s.flist}>
      <Check checked={selected.length === 0} onChange={() => onChange([])}>
        {allLabel}
      </Check>
      {options.map((o) => (
        <Check key={o.value} face={o.face ? { name: o.label, color: o.color } : undefined} checked={selected.includes(o.value)} onChange={() => flip(o.value)}>
          {o.label}
        </Check>
      ))}
    </div>
  );
}

/** «Tutti», «Giulia Conti», «Giulia Conti, Luca Ferrari», «3 scelti». */
export function summaryOf(selected: string[], options: { value: string; label: string }[], all = "Tutti") {
  if (!selected.length) return all;
  const names = selected.map((v) => options.find((o) => o.value === v)?.label ?? v);
  return names.length > 2 ? `${names.length} scelti` : names.join(", ");
}
