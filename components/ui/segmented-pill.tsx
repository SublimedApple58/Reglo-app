"use client";

import * as React from "react";
import { SegmentedControl, type SegmentedOption } from "@/components/ui/segmented-control";

/** Alias storico: è il segmentato unico ({@link SegmentedControl}). */
export function SegmentedPill<T extends string>(props: {
  value: T;
  onChange: (value: T) => void;
  options: Array<SegmentedOption<T>>;
  className?: string;
  size?: "default" | "sm";
}) {
  return <SegmentedControl {...props} />;
}
