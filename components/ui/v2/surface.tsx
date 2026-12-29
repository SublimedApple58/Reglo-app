import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

/**
 * Card v2 = `Card` del mobile (`src/components/v2/Card.tsx`, piano ui/006):
 * - `hero`: la protagonista della schermata (una sola), bianca, ombra card,
 *   raggio 24, padding 24;
 * - `white`: card bianca vera (toccabile o con contenuto vero), ombra card,
 *   raggio 20, padding 8 attorno alla miniatura;
 * - `fill`: superficie tenue piatta #F2F2F2 per raggruppare senza rilievo,
 *   raggio 20, padding 16;
 * - `outline`: card a filo dentro un dialog o un drawer (mai ombra), filo
 *   #DDDDDD, raggio 24, padding 24.
 * Le righe NON sono card: per gli elenchi `ListSection`/`ListRow`.
 */
export const surfaceVariants = cva("relative block text-ink", {
  variants: {
    tone: {
      hero: "rounded-hero bg-white p-6 shadow-[var(--shadow-v2-card)]",
      white: "rounded-card bg-white p-2 shadow-[var(--shadow-v2-card)]",
      fill: "rounded-card bg-fill p-4",
      outline: "rounded-hero bg-white p-6 shadow-[inset_0_0_0_1px_#dddddd]",
      plain: "rounded-card",
    },
    interactive: {
      true: "cursor-pointer transition-[box-shadow,transform] duration-200 ease-v2 active:scale-[0.98]",
      false: "",
    },
  },
  compoundVariants: [
    { tone: ["hero", "white"], interactive: true, className: "hover:shadow-[var(--shadow-v2-card-hover)]" },
    { tone: "fill", interactive: true, className: "hover:bg-fill-pressed" },
    { tone: "outline", interactive: true, className: "hover:shadow-[inset_0_0_0_1px_#222222]" },
  ],
  defaultVariants: { tone: "white", interactive: false },
});

export function Surface({
  tone,
  interactive,
  className,
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof surfaceVariants>) {
  return <div data-slot="surface" className={cn(surfaceVariants({ tone, interactive }), className)} {...props} />;
}
