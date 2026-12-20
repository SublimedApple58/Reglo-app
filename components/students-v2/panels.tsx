"use client";

/**
 * Allievi v2 — contenuti del pannello laterale della lista (anteprime l-filtri e
 * s-blocco): Filtri, con istruttore e luogo in una vista a parte (scelta lunga =
 * vista a parte con i suggeriti), e il blocco di massa delle prenotazioni.
 * Il pannello è uno solo (`SidePanel` del kit), cambia solo il contenuto.
 */

import * as React from "react";

import { Back } from "@/components/agenda-v3/panel-kit";
import { Btn, Check, Choice, Row, Rows, Switch } from "@/components/agenda-v3/kit";
import { DatePickerInput } from "@/components/ui/date-picker";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { cn } from "@/lib/utils";

import { NO_VALUE, type ListFilters, type Sort } from "./model";
import s from "./students.module.css";

type Option = { value: string; label: string };

const flip = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
const summary = (values: string[], options: Option[], none: string) => {
  if (!values.length) return "Tutti";
  const names = values.map((v) => (v === NO_VALUE ? none : options.find((o) => o.value === v)?.label ?? v));
  return names.length > 2 ? `${names.slice(0, 2).join(", ")} e altri ${names.length - 2}` : names.join(", ");
};

export type FiltersSub = "main" | "instructor" | "location";

export function filtersPanel({
  sub,
  setSub,
  filters,
  onFilters,
  sort,
  onSort,
  licenses,
  instructors,
  locations,
  total,
  onClose,
}: {
  sub: FiltersSub;
  setSub: (v: FiltersSub) => void;
  filters: ListFilters;
  onFilters: (f: ListFilters) => void;
  sort: Sort;
  onSort: (s: Sort) => void;
  licenses: string[];
  instructors: Option[];
  locations: Option[];
  total: number;
  onClose: () => void;
}) {
  const f = filters;
  const set = (patch: Partial<ListFilters>) => onFilters({ ...f, ...patch });
  const footer = (
    <div className={s.pfRow}>
      <Btn
        variant="secondary"
        size="lg"
        style={{ flex: "0 0 auto" }}
        onClick={() => onFilters({ license: [], transmission: [], location: [], instructor: [], onlyReady: false })}
      >
        Azzera
      </Btn>
      <Btn variant="primary" size="lg" onClick={onClose}>
        {total === 1 ? "Mostra 1 allievo" : `Mostra ${total} allievi`}
      </Btn>
    </div>
  );

  if (sub !== "main") {
    const isIns = sub === "instructor";
    const options = isIns ? instructors : locations;
    const key = isIns ? "instructor" : "location";
    const values = f[key];
    return {
      key: `filters-${sub}`,
      footer,
      body: (
        <>
          <Back onClick={() => setSub("main")} />
          <div className={s.ptitle}>{isIns ? "Istruttore" : "Luogo"}</div>
          <Check checked={values.length === 0} onChange={() => set({ [key]: [] })}>
            {isIns ? "Tutti gli istruttori" : "Tutti i luoghi"}
          </Check>
          {options.map((o) => (
            <Check
              key={o.value}
              face={isIns ? { name: o.label } : undefined}
              checked={values.includes(o.value)}
              onChange={() => set({ [key]: flip(values, o.value) })}
            >
              {o.label}
            </Check>
          ))}
          <Check checked={values.includes(NO_VALUE)} onChange={() => set({ [key]: flip(values, NO_VALUE) })}>
            {isIns ? "Senza istruttore" : "Senza luogo"}
          </Check>
        </>
      ),
    };
  }

  const transmission = f.transmission.length === 1 ? f.transmission[0]! : "all";
  return {
    key: "filters",
    footer,
    body: (
      <>
        <div className={s.ptitle}>Filtri</div>
        <div className={s.lbl}>Ordina per</div>
        <SegmentedControl
          fluid
          value={sort}
          onChange={onSort}
          options={[
            { value: "recent", label: "Più recenti" },
            { value: "name", label: "Nome" },
          ]}
        />
        {licenses.length > 1 && (
          <>
            <div className={s.lbl}>Patente</div>
            <div className={s.chips}>
              <button type="button" className={cn(s.chip, !f.license.length && s.chipOn)} onClick={() => set({ license: [] })}>
                Tutte
              </button>
              {licenses.map((l) => (
                <button
                  key={l}
                  type="button"
                  aria-pressed={f.license.includes(l)}
                  className={cn(s.chip, f.license.includes(l) && s.chipOn)}
                  onClick={() => set({ license: flip(f.license, l) })}
                >
                  {l}
                </button>
              ))}
            </div>
          </>
        )}
        <div className={s.lbl}>Cambio</div>
        <SegmentedControl
          fluid
          value={transmission}
          onChange={(v) => set({ transmission: v === "all" ? [] : [v] })}
          options={[
            { value: "all", label: "Tutti" },
            { value: "manual", label: "Manuale" },
            { value: "automatic", label: "Automatico" },
          ]}
        />
        <div style={{ marginTop: 12 }}>
          <Rows>
            {instructors.length > 0 && (
              <Row k="Istruttore" onClick={() => setSub("instructor")}>
                {summary(f.instructor, instructors, "Senza istruttore")}
              </Row>
            )}
            {locations.length > 1 && (
              <Row k="Luogo" onClick={() => setSub("location")}>
                {summary(f.location, locations, "Senza luogo")}
              </Row>
            )}
          </Rows>
          <Switch checked={f.onlyReady} onChange={(v) => set({ onlyReady: v })}>
            Solo pronti per l&apos;esame
          </Switch>
        </div>
      </>
    ),
  };
}

/* ── blocco di massa ─────────────────────────────────────────────────────── */

export function bulkBlockPanel({
  count,
  mode,
  onMode,
  until,
  onUntil,
  saving,
  onSubmit,
}: {
  count: number;
  mode: "indefinite" | "date";
  onMode: (m: "indefinite" | "date") => void;
  until: string;
  onUntil: (v: string) => void;
  saving: boolean;
  onSubmit: () => void;
}) {
  const who = count === 1 ? "1 allievo" : `${count} allievi`;
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  return {
    key: "bulk-block",
    footer: (
      <Btn variant="primary" size="lg" block disabled={mode === "date" && !until} loading={saving} onClick={onSubmit}>
        Blocca {who}
      </Btn>
    ),
    body: (
      <>
        <div className={s.ptitle}>Blocca le prenotazioni</div>
        <p className={s.plead}>Per {who}: non potranno prenotare dall&apos;app. Le guide già prese restano.</p>
        <Choice
          value={mode}
          onChange={onMode}
          options={[
            { value: "indefinite", label: "Finché non li sblocchi" },
            { value: "date", label: "Fino a una data" },
          ]}
        />
        {mode === "date" && (
          <div style={{ marginTop: 12 }}>
            <DatePickerInput value={until} onChange={onUntil} minDate={tomorrow} placeholder="Ultimo giorno bloccato" />
          </div>
        )}
      </>
    ),
  };
}
