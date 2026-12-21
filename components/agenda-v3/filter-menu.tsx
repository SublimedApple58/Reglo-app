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

import { Btn, Check, IcoFilters, Menu, MenuItem, MenuSep, Sheet, TextLink, styles as s } from "./kit";

export type FilterEntry = {
  key: string;
  label: string;
  /** Cosa è scelto, a destra nel menu: «Tutti», «Giulia Conti», «3 di 12». */
  summary: string;
  active: boolean;
  /** Separatore prima della voce (es. «Vista» dell'Agenda). */
  sepBefore?: boolean;
};

export function FilterMenuButton({
  entries,
  onPick,
  onClearAll,
  label = "Filtri",
  className,
  labelClassName,
}: {
  entries: FilterEntry[];
  onPick: (key: string) => void;
  onClearAll: () => void;
  label?: string;
  className?: string;
  /** Classe dell'etichetta (Allievi la nasconde sul telefono). */
  labelClassName?: string;
}) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLButtonElement>(null);
  const active = entries.some((e) => e.active);
  const close = React.useCallback(() => setOpen(false), []);
  return (
    <>
      <Btn
        ref={ref}
        variant="outline"
        className={[s.fbtn, className].filter(Boolean).join(" ")}
        aria-haspopup="menu"
        aria-expanded={open}
        data-testid="filters-button"
        onClick={() => setOpen((o) => !o)}
      >
        <IcoFilters />
        <span className={labelClassName}>{label}</span>
        {active && <span className={s.fdot} aria-label="Filtri attivi" />}
      </Btn>
      <Menu open={open} onClose={close} anchor={ref}>
        <div className={s.fmenu}>
          {entries.map((e) => (
            <React.Fragment key={e.key}>
              {e.sepBefore && <MenuSep />}
              <MenuItem
                onClick={() => {
                  setOpen(false);
                  onPick(e.key);
                }}
                trailing={<span className={s.fsum}>{e.summary}</span>}
              >
                {e.label}
              </MenuItem>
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
