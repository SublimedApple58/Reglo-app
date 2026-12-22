"use client";

/**
 * Road v2 (piano plans/ui/005-giro-finale-v2.md, punto 3) — i pezzi comuni
 * delle schede di Road nello stile delle sezioni già v2 (Allievi, Agenda v3,
 * Impostazioni): barra della vista con «Filtri», righe piatte a filo, stati
 * vuoti e d'errore, skeleton con l'impalcatura vera, foglio dei filtri del kit.
 */

import * as React from "react";

import { Btn, Choice, FieldInput, IcoFilters, IcoPrev, IcoSearch, IconBtn, Row, Rows, Sheet, TextLink } from "@/components/agenda-v3/kit";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { SkBar, SkBlock, SkCircle } from "@/components/ui/skeleton-v2";
import { cn } from "@/lib/utils";
import type { RoadOption } from "./road-cache";

/**
 * Le variabili del kit (inchiostro, fili, raggio, curva) sulla radice delle
 * pagine Road: `Btn`, `Row` e compagni le leggono da qui.
 */
export const ROAD_VARS = {
  "--ink": "#222222",
  "--ink2": "#6a6a6a",
  "--ink3": "#929292",
  "--fill": "#f2f2f2",
  "--fill-pressed": "#e8e8e8",
  "--hover": "#f7f7f7",
  "--line": "#ebebeb",
  "--line-strong": "#dddddd",
  "--field": "#b0b0b0",
  "--r": "var(--radius)",
  "--ease": "cubic-bezier(0.2, 0, 0, 1)",
  "--danger": "#c13515",
} as React.CSSProperties;

/** Dissolvenza di entrata (200 ms, solo opacità): contenuti, viste, sotto-parti di un pannello. */
export const FADE = "animate-[settings-fade_200ms_cubic-bezier(0.2,0,0,1)_both]";

/** Card in evidenza (Airbnb): ombra corta e morbida, filo appena accennato. */
export const ROAD_CARD =
  "rounded-[var(--radius)] bg-white shadow-[var(--shadow-v2-card)]";

/** Ciò che galleggia sulla mappa (card della guida, mirino, tratto). */
export const ROAD_FLOAT =
  "rounded-[var(--radius)] bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.04),0_8px_28px_rgba(0,0,0,0.18)]";

/** Link con l'aspetto dei bottoni del kit (CTA nera, con il filo, grigio). */
export const LINK_PRIMARY =
  "inline-flex h-12 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-[var(--radius)] bg-[#222222] px-5 text-[16px] font-semibold text-white transition-[background-color,transform] duration-200 hover:bg-black active:scale-[0.97]";
export const LINK_OUTLINE =
  "inline-flex h-12 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-[var(--radius)] bg-white px-5 text-[16px] font-semibold text-[#222222] shadow-[inset_0_0_0_1px_#dddddd] transition-[box-shadow,transform] duration-200 hover:shadow-[inset_0_0_0_1px_#222222] active:scale-[0.97]";
export const LINK_SECONDARY =
  "inline-flex h-11 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-[var(--radius)] bg-[#f2f2f2] px-[18px] text-[15px] font-semibold text-[#222222] transition-[background-color,transform] duration-200 hover:bg-[#e8e8e8] active:scale-[0.97]";

/** Riga piatta a filo delle liste (stile Account Airbnb): intera cliccabile. */
export const ROAD_ROW =
  "w-full border-b border-[#ebebeb] text-left transition-colors duration-200 ease-[cubic-bezier(0.2,0,0,1)]";
export const ROAD_ROW_HOVER = "cursor-pointer hover:bg-[#f7f7f7]";

/** Titolo di sezione dentro una colonna (18 semibold) con la nota corta attaccata. */
export function RoadSectionTitle({ title, aside, className }: { title: React.ReactNode; aside?: React.ReactNode; className?: string }) {
  return (
    <h3 className={cn("flex items-baseline justify-between gap-3 text-[18px] font-semibold leading-6 tracking-[-0.2px] text-[#222222]", className)}>
      <span className="min-w-0">{title}</span>
      {aside ? <span className="shrink-0 text-[14px] font-normal tracking-normal text-[#6a6a6a]">{aside}</span> : null}
    </h3>
  );
}

/** Barra della vista: a sinistra i numeri (testo), a destra i comandi. Sempre alta 48. */
export function RoadToolbar({ left, right, className }: { left?: React.ReactNode; right?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex min-h-12 items-center justify-between gap-3 pb-4", className)}>
      <div className="min-w-0 truncate text-[14px] tabular-nums text-[#6a6a6a]">{left}</div>
      <div className="flex shrink-0 items-center gap-2">{right}</div>
    </div>
  );
}

/** «Filtri» come in Allievi: bottone con il filo, il numero dei filtri attivi accanto. */
export function FilterButton({ count, onClick, onHover }: { count: number; onClick: () => void; onHover?: () => void }) {
  return (
    <Btn variant="outline" onClick={onClick} onPointerEnter={onHover} data-testid="road-filters" className="relative !h-12 !px-5 !font-medium max-sm:!w-12 max-sm:!px-0">
      <IcoFilters />
      <span className="max-sm:hidden">Filtri</span>
      {count > 0 ? (
        <span className="inline-grid h-5 min-w-5 place-items-center rounded-[10px] bg-[#222222] px-1.5 text-[12px] font-semibold text-white max-sm:absolute max-sm:-right-1 max-sm:-top-1">
          {count}
        </span>
      ) : null}
    </Btn>
  );
}

/** Stato vuoto centrato: titolo, una riga corta, al più un comando. */
export function RoadEmpty({
  title,
  children,
  action,
  testId,
  className,
}: {
  title: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
  testId?: string;
  className?: string;
}) {
  return (
    <div data-testid={testId} className={cn("flex min-h-[240px] flex-col items-center justify-center px-4 text-center", className)}>
      <b className="text-[18px] font-semibold text-[#222222]">{title}</b>
      {children ? <p className="mt-1 max-w-[440px] text-[15px] leading-[1.45] text-[#6a6a6a]">{children}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function RoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <RoadEmpty
      title="Non siamo riusciti a caricare i dati"
      action={
        <Btn variant="outline" onClick={onRetry}>
          Riprova
        </Btn>
      }
    >
      {message}
    </RoadEmpty>
  );
}

/** Righe fantasma con la stessa impalcatura delle righe vere (avatar, due righe, a destra i numeri). */
export function RowsSkeleton({ rows = 6, lead = true, height = 76, car = false }: { rows?: number; lead?: boolean; height?: number; car?: boolean }) {
  return (
    <div aria-hidden>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-4 border-b border-[#ebebeb]" style={{ height }}>
          {lead ? <SkBar w={44} h={14} className="max-md:hidden" /> : null}
          {car ? <SkBlock className="size-14 shrink-0" /> : <SkCircle size={40} />}
          <div className="grid min-w-0 flex-1 gap-2">
            <SkBar w={`${42 - (i % 3) * 7}%`} h={14} />
            <SkBar w={`${30 - (i % 2) * 6}%`} h={12} />
          </div>
          <SkBar w={72} h={12} className="max-md:hidden" />
        </div>
      ))}
    </div>
  );
}

/** Le segnalazioni di una guida in testo: «3 segnalazioni · 1 da migliorare». */
export function markerSummary(count: number, bad?: number | null) {
  if (!count) return "Nessuna segnalazione";
  const base = count === 1 ? "1 segnalazione" : `${count} segnalazioni`;
  return bad ? `${base} · ${bad} da migliorare` : base;
}

/* ── foglio dei filtri ─────────────────────────────────────────────────── */

export type RoadFilterDef =
  | {
      kind: "segmented";
      key: string;
      title: string;
      value: string;
      options: RoadOption[];
      onChange: (v: string) => void;
    }
  | {
      kind: "pick";
      key: string;
      title: string;
      /** Etichetta di «nessun filtro» («Tutti gli istruttori»). */
      allLabel: string;
      value: string | null;
      /** `null` = ancora in arrivo. */
      options: RoadOption[] | null;
      onChange: (v: string | null) => void;
      /** In cima senza scrivere niente (es. gli allievi delle guide in elenco). */
      suggested?: RoadOption[];
      placeholder?: string;
    };

const ALL = "__all";

/**
 * Il foglio «Filtri» (Sheet del kit, come Allievi e Agenda): in alto le scelte
 * corte a segmentato, sotto le righe che aprono la loro vista di scelta (con la
 * ricerca aperta e i suggeriti subito). I filtri valgono al tocco; in fondo
 * «Cancella tutto» e il bottone che chiude.
 */
export function RoadFiltersSheet({
  open,
  onClose,
  filters,
  active,
  onClear,
  cta,
}: {
  open: boolean;
  onClose: () => void;
  filters: RoadFilterDef[];
  active: number;
  onClear: () => void;
  cta: string;
}) {
  const [sub, setSub] = React.useState<string | null>(null);
  const [query, setQuery] = React.useState("");
  const [fading, setFading] = React.useState(false);
  React.useEffect(() => {
    if (!open) {
      const t = window.setTimeout(() => {
        setSub(null);
        setQuery("");
      }, 260);
      return () => window.clearTimeout(t);
    }
  }, [open]);
  // la vista cambia in dissolvenza (160 ms), il foglio resta fermo
  const go = (next: string | null) => {
    setFading(true);
    window.setTimeout(() => {
      setSub(next);
      setQuery("");
      setFading(false);
    }, 140);
  };

  const pick = filters.find((f) => f.key === sub && f.kind === "pick") as Extract<RoadFilterDef, { kind: "pick" }> | undefined;

  const body = pick ? (
    <PickView def={pick} query={query} setQuery={setQuery} onBack={() => go(null)} onPicked={() => go(null)} />
  ) : (
    <div className="pb-2">
      {filters.map((f) =>
        f.kind === "segmented" ? (
          <section key={f.key} className="border-b border-[#ebebeb] py-6">
            <RoadSectionTitle title={f.title} />
            <SegmentedControl fluid className="mt-4" value={f.value} onChange={f.onChange} options={f.options} />
          </section>
        ) : null,
      )}
      <Rows className="!mt-0 !border-t-0">
        {filters.map((f) =>
          f.kind === "pick" ? (
            <Row key={f.key} k={f.title} onClick={() => go(f.key)}>
              {f.value ? f.options?.find((o) => o.value === f.value)?.label ?? "Scelto" : f.allLabel}
            </Row>
          ) : null,
        )}
      </Rows>
    </div>
  );

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Filtri"
      footer={
        <>
          <TextLink onClick={onClear} disabled={!active} className={cn("!inline-flex !h-10 !items-center !rounded-[12px] !bg-[#f2f2f2] !px-4 !text-[14px] !font-semibold !no-underline hover:!bg-[#e8e8e8]", !active && "cursor-default opacity-40")}>
            Cancella tutto
          </TextLink>
          <Btn variant="primary" onClick={onClose} data-testid="road-filters-done">
            {cta}
          </Btn>
        </>
      }
    >
      <div className={cn("transition-opacity duration-150 ease-[cubic-bezier(0.2,0,0,1)]", fading && "opacity-0")}>{body}</div>
    </Sheet>
  );
}

function PickView({
  def,
  query,
  setQuery,
  onBack,
  onPicked,
}: {
  def: Extract<RoadFilterDef, { kind: "pick" }>;
  query: string;
  setQuery: (v: string) => void;
  onBack: () => void;
  onPicked: () => void;
}) {
  const options = def.options;
  const long = (options?.length ?? 0) > 8;
  const term = query.trim().toLowerCase();
  const list = React.useMemo(() => {
    if (!options) return [];
    if (term) return options.filter((o) => o.label.toLowerCase().includes(term));
    const sug = (def.suggested ?? []).filter((s) => options.some((o) => o.value === s.value));
    const seen = new Set(sug.map((s) => s.value));
    return [...sug, ...options.filter((o) => !seen.has(o.value))];
  }, [options, term, def.suggested]);
  return (
    <div className="pb-2">
      <div className="-ml-3 flex items-center gap-1 pb-2">
        <IconBtn label="Indietro" onClick={onBack}>
          <IcoPrev />
        </IconBtn>
        <b className="text-[18px] font-semibold text-[#222222]">{def.title}</b>
      </div>
      {long ? (
        <FieldInput
          icon={<IcoSearch />}
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={def.placeholder ?? "Cerca"}
          aria-label={def.placeholder ?? "Cerca"}
          className="mb-2"
        />
      ) : null}
      {!options ? (
        <div className="grid gap-5 py-4">
          {[0, 1, 2, 3].map((i) => (
            <SkBar key={i} w={`${60 - i * 8}%`} h={14} />
          ))}
        </div>
      ) : (
        <Choice
          value={def.value ?? ALL}
          onChange={(v) => {
            def.onChange(v === ALL ? null : v);
            onPicked();
          }}
          options={[
            ...(term ? [] : [{ value: ALL, label: def.allLabel }]),
            ...list.map((o) => ({ value: o.value, label: o.label })),
          ]}
        />
      )}
      {options && term && !list.length ? <p className="py-6 text-center text-[15px] text-[#6a6a6a]">Nessun risultato</p> : null}
    </div>
  );
}
