"use client";

import * as React from "react";

import { FilterDialog, FilterMenuButton, type FilterEntry } from "@/components/agenda-v3/filter-menu";
import { Choice } from "@/components/agenda-v3/kit";

export type UserSort = "recent" | "name";

/**
 * «Filtri» di Utenti: lo stesso menu di Allievi, con «Ordina per» come prima voce
 * (Tiziano, 25/12/2026). Il ruolo è uno solo perché così lo legge la pagina.
 */
export function UserFilters<R extends string>({
  sort,
  onSort,
  role,
  onRole,
  roles,
}: {
  sort: UserSort;
  onSort: (s: UserSort) => void;
  role: R | null;
  onRole: (r: R | null) => void;
  roles: { value: R; label: string }[];
}) {
  const [open, setOpen] = React.useState(false);
  const [k, setK] = React.useState<"sort" | "role">("sort");
  const [draftSort, setDraftSort] = React.useState(sort);
  const [draftRole, setDraftRole] = React.useState<R | null>(role);

  const entries: FilterEntry[] = [
    { key: "sort", label: "Ordina per", summary: sort === "name" ? "Nome" : "Più recenti", active: false },
    { key: "role", label: "Ruolo", summary: roles.find((r) => r.value === role)?.label ?? "Tutti", active: role !== null, sepBefore: true },
  ];

  return (
    <>
      <FilterMenuButton
        entries={entries}
        onPick={(key) => {
          setDraftSort(sort);
          setDraftRole(role);
          setK(key as "sort" | "role");
          setOpen(true);
        }}
        onClearAll={() => onRole(null)}
      />
      <FilterDialog
        open={open}
        onClose={() => setOpen(false)}
        title={k === "sort" ? "Ordina per" : "Ruolo"}
        onReset={() => (k === "sort" ? setDraftSort("recent") : setDraftRole(null))}
        resetDisabled={k === "sort" ? draftSort === "recent" : draftRole === null}
        cta="Applica"
        onApply={() => {
          if (k === "sort" && draftSort !== sort) onSort(draftSort);
          if (k === "role" && draftRole !== role) onRole(draftRole);
          setOpen(false);
        }}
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
        ) : (
          <Choice<R | "all"> value={draftRole ?? "all"} onChange={(v) => setDraftRole(v === "all" ? null : v)} options={[{ value: "all", label: "Tutti" }, ...roles]} />
        )}
      </FilterDialog>
    </>
  );
}
