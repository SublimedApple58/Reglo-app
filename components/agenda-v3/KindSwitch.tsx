"use client";

import * as React from "react";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { UnderlineTabs } from "@/components/ui/underline-tabs";

/**
 * REG-1005 — il tipo del pannello «Nuovo» (Guida, Gruppo, Esame, Blocco) e la
 * sua variante (Esame di guida / di teoria, Auto / Moto) non sono più due
 * segmentati grigi uguali uno sopra l'altro (Tiziano, 27/12/2026): sopra le
 * capsule (`UnderlineTabs`, spenta grigia, accesa nera), sotto il segmentato
 * unico trascinabile (`SegmentedControl fluid`).
 */

type Item<T extends string> = { value: T; label: string };

/** Livello alto: il tipo. */
export function KindTop<T extends string>({ items, value, onChange }: { items: Item<T>[]; value: T; onChange: (v: T) => void }) {
  return (
    <UnderlineTabs
      ariaLabel="Tipo"
      items={items.map((i) => ({ key: i.value, label: i.label }))}
      value={value}
      onChange={(k) => onChange(k)}
    />
  );
}

/** Livello basso: la variante dentro il tipo. */
export function KindSub<T extends string>({ items, value, onChange }: { items: Item<T>[]; value: T; onChange: (v: T) => void }) {
  return (
    <div style={{ marginTop: 16 }}>
      <SegmentedControl fluid value={value} onChange={onChange} options={items} />
    </div>
  );
}
