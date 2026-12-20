"use client";

/**
 * Agenda v3, fase 6 — «Nuova guida» nello stesso pannello del dettaglio
 * (anteprime `agenda-create`, `agenda-examform`). La bozza grigia in griglia è
 * il «Quando»: si disegna, si trascina, si allunga.
 */

import * as React from "react";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Btn, styles as s } from "./kit";
import type { Slot } from "./Grid";
import type { Boot, PanelContent } from "./panel-kit";

export type NewType = "guida" | "gruppo" | "esame" | "blocco";
export type NewSeed = {
  slot: Slot;
  type: NewType;
  /** «Assegna sostituto», richiesta di guida: allievo già scelto. */
  studentId?: string | null;
};

export type NewCtx = {
  boot: Boot;
  seed: NewSeed;
  instructorName: (id: string) => string;
  isOutside: (slot: Slot) => boolean;
  onSeed: (seed: NewSeed) => void;
  onChanged: () => Promise<void> | void;
  onClose: () => void;
  vehiclesEnabled: boolean;
};

export const NEW_TITLE: Record<NewType, string> = { guida: "Nuova guida", gruppo: "Nuova guida di gruppo", esame: "Nuovo esame", blocco: "Nuovo blocco" };

export function useNew(c: NewCtx | null): PanelContent | null {
  if (!c) return null;
  const { seed } = c;
  const body = (
    <>
      <h2 className={s.ptitle}>{NEW_TITLE[seed.type]}</h2>
      <div className={s.sec} style={{ marginTop: 20 }}>
        <SegmentedControl
          fluid
          className={s.segLg}
          value={seed.type}
          onChange={(type) => c.onSeed({ ...seed, type })}
          options={[
            { value: "guida", label: "Guida" },
            { value: "gruppo", label: "Gruppo" },
            { value: "esame", label: "Esame" },
            { value: "blocco", label: "Blocco" },
          ]}
        />
      </div>
    </>
  );
  return {
    key: `new:${seed.type}`,
    body,
    footer: (
      <Btn variant="primary" size="lg" block disabled>
        Crea guida
      </Btn>
    ),
  };
}
