"use client";

import * as React from "react";
import { SegmentedControl } from "@/components/ui/segmented-control";

/**
 * Segmentato trascinabile a tutta larghezza (pagina del genitore, via in
 * blocco). È il segmentato unico ({@link SegmentedControl}) in modalità `fluid`.
 */
export function DragSegmented<T extends string>({
  value,
  options,
  onChange,
}: {
  /** Un valore che non è tra le opzioni (es. `null`) = niente ancora scelto: il cursore non c'è. */
  value: T | null;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return <SegmentedControl fluid value={value} options={options} onChange={onChange} />;
}
