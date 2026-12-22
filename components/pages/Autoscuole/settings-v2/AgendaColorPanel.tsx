"use client";

import * as React from "react";
import { InlineToggle } from "@/components/ui/inline-toggle";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { ColorSwatchPicker } from "@/components/ui/color-swatch-picker";
import { Btn } from "@/components/agenda-v3/kit";
import {
  AGENDA_COLOR_EXCEPTIONS,
  DURATION_COLOR_ENTRIES,
  LICENSE_COLOR_ENTRIES,
  LICENSE_COLOR_GROUPS,
  agendaBlockStyle,
  resolveColorOverride,
  type AgendaColorCriterion,
  type AgendaColorEntry,
  type AgendaColorExceptions,
  type AgendaColorOverrides,
} from "@/lib/autoscuole/agenda-color-criterion";
import { FADE, PanelTitle, SettingsSidePanel } from "@/components/pages/Autoscuole/settings-v2/atoms";
import { cn } from "@/lib/utils";

/** Link sottolineato «Cambia» che fa da trigger del selettore colore (inoltra ref e props a Radix). */
export const ChangeLink = React.forwardRef<HTMLButtonElement, React.ComponentPropsWithoutRef<"button"> & { saving?: boolean }>(
  function ChangeLink({ className, saving, children = "Cambia", ...props }, ref) {
    return (
      <button
        ref={ref}
        type="button"
        {...props}
        className={cn(
          "inline-flex h-10 shrink-0 cursor-pointer items-center justify-center whitespace-nowrap rounded-[12px] bg-[#f2f2f2] px-4 text-[14px] font-semibold leading-[18px] text-[#222222] transition-[background-color,transform] duration-200 hover:bg-[#e8e8e8] active:scale-[0.97] disabled:cursor-default",
          saving && "opacity-40",
          className,
        )}
      >
        {children}
      </button>
    );
  },
);

/** Pallino colore (28, filo interno leggero). */
export const Swatch = ({ color, size = 28, className }: { color: string; size?: number; className?: string }) => (
  <span
    aria-hidden
    className={cn("block shrink-0 rounded-full shadow-[inset_0_0_0_1px_rgba(0,0,0,0.1)] transition-[background-color] duration-200", className)}
    style={{ width: size, height: size, backgroundColor: color }}
  />
);

const LICENSE_BY_KEY = new Map(LICENSE_COLOR_ENTRIES.map((e) => [e.key, e]));

type Draft = {
  criterion: AgendaColorCriterion;
  overrides: AgendaColorOverrides;
  exceptions: AgendaColorExceptions;
};

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Toglie/mette il colore di una voce nel namespace (null = colore standard). */
function withOverride(
  overrides: AgendaColorOverrides,
  namespace: keyof AgendaColorOverrides,
  key: string,
  hex: string | null,
): AgendaColorOverrides {
  const record: Record<string, string> = { ...(overrides[namespace] ?? {}) };
  if (hex) record[key] = hex;
  else delete record[key];
  const next: AgendaColorOverrides = { ...overrides };
  if (Object.keys(record).length) next[namespace] = record;
  else delete next[namespace];
  return next;
}

/**
 * Pannello «Colore delle guide» (piano 004 fase 9, tavola 15): criterio, colori
 * per voce ed eccezioni. Tutto resta in bozza e si scrive insieme con un solo
 * «Salva» (una richiesta); chiudere senza salvare non cambia niente.
 */
export function AgendaColorPanel({
  open,
  onClose,
  criterion,
  overrides,
  exceptions,
  save,
}: {
  open: boolean;
  onClose: () => void;
  criterion: AgendaColorCriterion;
  overrides: AgendaColorOverrides;
  exceptions: AgendaColorExceptions;
  /** Scrive solo i campi cambiati; false = rifiutato (l'errore lo mostra chi salva). */
  save: (patch: Partial<Draft>) => Promise<boolean>;
}) {
  const [draft, setDraft] = React.useState<Draft>({ criterion, overrides, exceptions });
  const [saving, setSaving] = React.useState(false);

  // A ogni apertura la bozza riparte da ciò che è salvato.
  React.useEffect(() => {
    if (open) setDraft({ criterion, overrides, exceptions });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const patch: Partial<Draft> = {};
  if (draft.criterion !== criterion) patch.criterion = draft.criterion;
  if (!same(draft.overrides, overrides)) patch.overrides = draft.overrides;
  if (!same(draft.exceptions, exceptions)) patch.exceptions = draft.exceptions;
  const dirty = Object.keys(patch).length > 0;

  const submit = async () => {
    if (!dirty) return;
    setSaving(true);
    const ok = await save(patch);
    setSaving(false);
    if (ok) onClose();
  };

  const setColor = (namespace: keyof AgendaColorOverrides, key: string, hex: string | null) =>
    setDraft((d) => ({ ...d, overrides: withOverride(d.overrides, namespace, key, hex) }));

  const colorRow = (entry: AgendaColorEntry, namespace: AgendaColorCriterion) => {
    const own = draft.overrides[namespace]?.[entry.key] ?? null;
    const effective = resolveColorOverride(entry, draft.overrides[namespace]);
    return (
      <div key={entry.key} className="flex h-14 items-center justify-between gap-4 border-b border-[#ebebeb]">
        <span className="flex min-w-0 items-center gap-3.5">
          <Swatch color={agendaBlockStyle(entry, effective).backgroundColor as string} />
          <span className="truncate text-[16px] text-[#222222]">{entry.label}</span>
        </span>
        <ColorSwatchPicker
          value={own}
          title={`Colore per ${entry.label}`}
          resetLabel={entry.parent ? "Come la patente madre" : "Colore standard"}
          onSelect={(hex) => setColor(namespace, entry.key, hex)}
          renderTrigger={({ saving: busy }) => (
            <ChangeLink saving={busy} data-testid={`color-chip-${entry.key}`} aria-label={`Cambia il colore di ${entry.label}`} />
          )}
        />
      </div>
    );
  };

  const applicable = AGENDA_COLOR_EXCEPTIONS.filter((exc) => exc.criteria.includes(draft.criterion));

  return (
    <SettingsSidePanel
      open={open}
      onClose={onClose}
      contentKey="agenda-colors"
      footer={
        <Btn variant="primary" size="lg" block loading={saving} disabled={!dirty} onClick={() => void submit()}>
          Salva
        </Btn>
      }
    >
      <div data-testid="agenda-color-panel">
        <PanelTitle
          title="Colore delle guide"
          sub="Le guide normali in agenda. Esami, gruppi e blocchi hanno sempre il loro colore."
        />
        <div className="mt-6">
          <SegmentedControl<AgendaColorCriterion>
            fluid
            value={draft.criterion}
            onChange={(v) => setDraft((d) => ({ ...d, criterion: v }))}
            options={[
              { value: "durata", label: "Per durata" },
              { value: "patente", label: "Per patente" },
            ]}
          />
        </div>

        <div className="mb-2.5 mt-7 text-[14px] font-semibold text-[#222222]">Colori</div>
        {/* Le due liste restano montate: si mostra quella scelta, che sfuma dentro. */}
        <div className={cn(FADE, draft.criterion !== "durata" && "hidden")}>
          {DURATION_COLOR_ENTRIES.map((entry) => colorRow(entry, "durata"))}
        </div>
        <div className={cn(FADE, draft.criterion !== "patente" && "hidden")} data-testid="license-color-groups">
          {LICENSE_COLOR_GROUPS.map((group) => (
            <div key={group.label}>
              <div className="mt-5 text-[14px] leading-5 text-[#6a6a6a] first:mt-1">{group.label}</div>
              {group.keys.map((key) => {
                const entry = LICENSE_BY_KEY.get(key);
                return entry ? colorRow(entry, "patente") : null;
              })}
            </div>
          ))}
        </div>

        <div className="mt-8 text-[14px] font-semibold text-[#222222]">Eccezioni</div>
        <div className="mt-1 text-[14px] leading-5 text-[#6a6a6a]">Vincono sul colore scelto sopra.</div>
        <div className="mt-1">
          {applicable.map((exc) => {
            const enabled = Boolean(draft.exceptions[exc.key]);
            return (
              <div key={exc.key} data-testid={`color-exception-${exc.key}`} className="border-b border-[#ebebeb] py-5">
                <div className="flex items-center justify-between gap-4">
                  <span className="text-[16px] leading-5 text-[#222222]">{exc.label}</span>
                  <InlineToggle
                    checked={enabled}
                    size="lg"
                    onChange={() => setDraft((d) => ({ ...d, exceptions: { ...d.exceptions, [exc.key]: !enabled } }))}
                  />
                </div>
                {enabled ? (
                  <div className={cn(FADE, "mt-4 flex items-center gap-3")}>
                    <Swatch color={agendaBlockStyle(exc.entry, draft.overrides.eccezioni?.[exc.key]).backgroundColor as string} />
                    <ColorSwatchPicker
                      value={draft.overrides.eccezioni?.[exc.key] ?? null}
                      title={`Colore per ${exc.entry.label}`}
                      resetLabel="Colore standard"
                      onSelect={(hex) => setColor("eccezioni", exc.key, hex)}
                      renderTrigger={({ saving: busy }) => (
                        <ChangeLink saving={busy} aria-label={`Cambia il colore di ${exc.label}`} />
                      )}
                    />
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
    </SettingsSidePanel>
  );
}
