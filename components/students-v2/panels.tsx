"use client";

/**
 * Allievi v2 — filtri della lista (menu + dialog condivisi con l'Agenda) e
 * contenuto del pannello laterale per il blocco di massa delle prenotazioni.
 */

import * as React from "react";

import { Btn, Choice } from "@/components/agenda-v3/kit";
import { FilterChecklist, FilterDialog, FilterMenuButton, summaryOf, type FilterEntry } from "@/components/agenda-v3/filter-menu";
import { DatePickerInput } from "@/components/ui/date-picker";

import { NO_VALUE, type ListFilters, type Sort } from "./model";
import s from "./students.module.css";

type Option = { value: string; label: string };


/**
 * Filtri della lista (piano 005, 20/12/2026): da pannello laterale a menu +
 * dialog stretto, lo stesso componente dell'Agenda (`agenda-v3/filter-menu`).
 * Ogni filtro si cambia nel suo dialog e si scrive con la CTA «Mostra N allievi»,
 * contata sulla bozza.
 */
type FKey = "sort" | "license" | "transmission" | "instructor" | "location";
const NO_FILTERS: ListFilters = { license: [], transmission: [], location: [], instructor: [], onlyReady: false };

export function StudentFilters({
  filters,
  onFilters,
  sort,
  onSort,
  licenses,
  instructors,
  locations,
  countFor,
  className,
}: {
  filters: ListFilters;
  onFilters: (f: ListFilters) => void;
  sort: Sort;
  onSort: (s: Sort) => void;
  licenses: string[];
  instructors: Option[];
  locations: Option[];
  countFor: (f: ListFilters) => number;
  className?: string;
}) {
  const [open, setOpen] = React.useState(false);
  const [k, setK] = React.useState<FKey>("sort");
  const [draft, setDraft] = React.useState<ListFilters>(filters);
  const [draftSort, setDraftSort] = React.useState<Sort>(sort);
  const f = filters;
  const set = (patch: Partial<ListFilters>) => setDraft((d) => ({ ...d, ...patch }));

  const insOpts = [...instructors.map((o) => ({ ...o, face: true })), { value: NO_VALUE, label: "Senza istruttore" }];
  const locOpts = [...locations, { value: NO_VALUE, label: "Senza luogo" }];
  const licOpts = licenses.map((l) => ({ value: l, label: l }));
  const trans = (t: string[]) => (t.length === 1 ? (t[0] === "manual" ? "Manuale" : "Automatico") : "Tutti");

  const ready = countFor({ ...f, onlyReady: true });
  const unpaid = countFor({ ...f, onlyUnpaid: true });

  const entries: FilterEntry[] = [
    { key: "sort", label: "Ordina per", summary: sort === "name" ? "Nome" : "Più recenti", active: false },
    ...(licenses.length > 1
      ? [{ key: "license", label: "Patente", summary: summaryOf(f.license, licOpts, "Tutte"), active: f.license.length > 0, sepBefore: true }]
      : []),
    { key: "transmission", label: "Cambio", summary: trans(f.transmission), active: f.transmission.length > 0, sepBefore: licenses.length <= 1 },
    ...(instructors.length > 0
      ? [{ key: "instructor", label: "Istruttore", summary: summaryOf(f.instructor, insOpts), active: f.instructor.length > 0 }]
      : []),
    ...(locations.length > 1 ? [{ key: "location", label: "Luogo", summary: summaryOf(f.location, locOpts), active: f.location.length > 0 }] : []),
    // prima erano pill accanto alle fasi (Tiziano, 24/12/2026): si accendono qui, col numero di chi c'è
    // nella fase aperta e con gli altri filtri; si sommano fra loro
    ...(ready > 0 || f.onlyReady
      ? [{ key: "ready", label: "Pronti per l'esame", summary: String(ready), active: f.onlyReady, sepBefore: true, toggle: () => onFilters({ ...f, onlyReady: !f.onlyReady }) }]
      : []),
    ...(unpaid > 0 || f.onlyUnpaid
      ? [{ key: "unpaid", label: "Guide da pagare", summary: String(unpaid), active: Boolean(f.onlyUnpaid), sepBefore: !(ready > 0 || f.onlyReady), toggle: () => onFilters({ ...f, onlyUnpaid: !f.onlyUnpaid }) }]
      : []),
  ];

  const pick = (key: string) => {
    setDraft(filters);
    setDraftSort(sort);
    setK(key as FKey);
    setOpen(true);
  };
  const apply = () => {
    if (k === "sort") onSort(draftSort);
    else onFilters(draft);
    setOpen(false);
  };
  const total = countFor(draft);
  const title = { sort: "Ordina per", license: "Patente", transmission: "Cambio", instructor: "Istruttore", location: "Luogo" }[k];
  const resetDisabled =
    k === "sort"
      ? draftSort === "recent"
      : k === "transmission"
        ? !draft.transmission.length
        : !draft[k].length;
  const reset = () => {
    if (k === "sort") setDraftSort("recent");
    else set({ [k]: [] });
  };

  return (
    <>
      <FilterMenuButton entries={entries} onPick={pick} onClearAll={() => onFilters(NO_FILTERS)} className={className} />
      <FilterDialog
        open={open}
        onClose={() => setOpen(false)}
        title={title}
        onReset={reset}
        resetDisabled={resetDisabled}
        cta={k === "sort" ? "Applica" : total === 1 ? "Mostra 1 allievo" : `Mostra ${total} allievi`}
        onApply={apply}
      >
        {k === "sort" ? (
          <Choice
            value={draftSort}
            onChange={setDraftSort}
            options={[
              { value: "recent", label: "Più recenti" },
              { value: "name", label: "Nome" },
            ]}
          />
        ) : k === "transmission" ? (
          <Choice
            value={draft.transmission.length === 1 ? draft.transmission[0]! : "all"}
            onChange={(v) => set({ transmission: v === "all" ? [] : [v] })}
            options={[
              { value: "all", label: "Tutti" },
              { value: "manual", label: "Manuale" },
              { value: "automatic", label: "Automatico" },
            ]}
          />
        ) : (
          <FilterChecklist
            options={k === "license" ? licOpts : k === "instructor" ? insOpts : locOpts}
            selected={draft[k]}
            onChange={(sel) => set({ [k]: sel })}
            allLabel={k === "license" ? "Tutte" : k === "instructor" ? "Tutti gli istruttori" : "Tutti i luoghi"}
          />
        )}
      </FilterDialog>
    </>
  );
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
