"use client";

import * as React from "react";

import { FilterDialog, FilterMenuButton } from "@/components/agenda-v3/filter-menu";
import { Choice, FieldInput, IcoSearch } from "@/components/agenda-v3/kit";
import { SkBar } from "@/components/ui/skeleton-v2";
import type { RoadOption } from "./road-cache";
import type { RoadChip } from "./road-frame";

/** Un filtro a scelta singola. `value` null = nessun filtro; col periodo `fallback` è quello di partenza. */
export type RoadFilter = {
  key: string;
  title: string;
  /** «Tutti gli istruttori»: la voce che toglie il filtro (non c'è se `fallback`). */
  allLabel?: string;
  fallback?: string;
  value: string | null;
  /** `null` = ancora in arrivo. */
  options: RoadOption[] | null;
  /** In cima, prima di scrivere (es. gli allievi delle guide in elenco). */
  suggested?: RoadOption[];
  placeholder?: string;
  onChange: (v: string | null) => void;
};

const ALL = "__all";
const isOn = (f: RoadFilter) => (f.fallback != null ? f.value !== f.fallback : f.value != null);
const labelOf = (f: RoadFilter) => f.options?.find((o) => o.value === f.value)?.label ?? f.title;

/** I filtri diversi dal solito, come capsule da togliere. */
export const filterChips = (filters: RoadFilter[]): RoadChip[] =>
  filters.filter(isOn).map((f) => ({ key: f.key, label: labelOf(f), onRemove: () => f.onChange(f.fallback ?? null) }));

/** «Filtri» di Road: lo stesso menu di Agenda e Allievi, un filtro per riga e la scelta nel suo dialog. */
export function RoadFilters({ filters, cta, onWarm, onClear }: { filters: RoadFilter[]; cta: string; onWarm?: () => void; onClear: () => void }) {
  const [openKey, setOpenKey] = React.useState<string | null>(null);
  const [shownKey, setShownKey] = React.useState<string | null>(null);
  const [draft, setDraft] = React.useState<string>(ALL);
  const [query, setQuery] = React.useState("");
  // mentre il dialog si chiude il contenuto resta quello
  const f = filters.find((x) => x.key === shownKey) ?? null;
  const none = f?.fallback ?? ALL;
  const close = () => setOpenKey(null);

  const term = query.trim().toLowerCase();
  const list = React.useMemo(() => {
    const options = f?.options ?? [];
    if (term) return options.filter((o) => o.label.toLowerCase().includes(term));
    const top = (f?.suggested ?? []).filter((s) => options.some((o) => o.value === s.value));
    const seen = new Set(top.map((s) => s.value));
    return [...top, ...options.filter((o) => !seen.has(o.value))];
  }, [f, term]);

  return (
    <div onPointerEnter={onWarm} data-testid="road-filters">
      <FilterMenuButton
        entries={filters.map((x) => ({
          key: x.key,
          label: x.title,
          summary: isOn(x) || x.fallback != null ? labelOf(x) : "Tutti",
          active: isOn(x),
        }))}
        onPick={(key) => {
          onWarm?.();
          setShownKey(key);
          setDraft(filters.find((x) => x.key === key)?.value ?? ALL);
          setQuery("");
          setOpenKey(key);
        }}
        onClearAll={onClear}
      />
      <FilterDialog
        open={openKey !== null}
        onClose={close}
        title={f?.title ?? ""}
        onReset={() => setDraft(none)}
        resetDisabled={draft === none}
        cta={cta}
        onApply={() => {
          f?.onChange(draft === ALL ? null : draft);
          close();
        }}
      >
        {f && (f.options?.length ?? 0) > 8 ? (
          <FieldInput
            icon={<IcoSearch />}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={f.placeholder ?? "Cerca"}
            aria-label={f.placeholder ?? "Cerca"}
            className="mb-2"
          />
        ) : null}
        {/* con la ricerca l'elenco cambia, il dialog no */}
        <div className={(f?.options?.length ?? 0) > 8 ? "h-[340px] overflow-y-auto" : undefined}>
          {f && !f.options ? (
            <div className="grid gap-5 py-4">
              {[0, 1, 2, 3].map((i) => (
                <SkBar key={i} w={`${60 - i * 8}%`} h={14} />
              ))}
            </div>
          ) : (
            <Choice value={draft} onChange={setDraft} options={[...(term || !f?.allLabel ? [] : [{ value: ALL, label: f.allLabel }]), ...list]} />
          )}
          {term && !list.length ? <p className="py-6 text-center text-[16px] text-ink-2">Nessun risultato</p> : null}
        </div>
      </FilterDialog>
    </div>
  );
}
