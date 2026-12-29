"use client";

import { cn } from "@/lib/utils";

/**
 * Interruttore v2, identico 1:1 al `Toggle` del mobile
 * (`reglo-mobile/src/components/v2/Toggle.tsx`, design system §2.4, Airbnb
 * «I miei timbri di viaggio»): binario 48 × 32 a capsula, acceso `#222`,
 * spento `#DDDDDD`; pallino bianco 28 con l'ombra `thumb` e, acceso, la spunta
 * `#222` dentro. Scorre in 220 ms (solo transform, colore e opacità), mai
 * spento da «Riduci movimento». `checked: null` = stato non ancora letto:
 * spento e fermo. Spento = opacità 0,5.
 *
 * È L'UNICO interruttore della web app: niente switch fatti a mano.
 */
type Props = {
  checked: boolean | null;
  onChange?: (next: boolean) => void;
  disabled?: boolean;
  /** Nome per i lettori di schermo quando non c'è un'etichetta accanto. */
  label?: string;
  testId?: string;
  className?: string;
  /**
   * Solo il disegno, dentro un controllo che fa già da interruttore (una riga
   * `<button role="switch">` con l'etichetta): nessun bottone dentro un bottone.
   */
  decorative?: boolean;
};

const TRACK =
  "relative inline-flex h-8 w-12 shrink-0 rounded-full p-0.5 transition-[background-color,opacity] duration-[220ms] ease-v2";
const KNOB =
  "grid size-7 place-items-center rounded-full bg-white shadow-[var(--shadow-thumb)] transition-transform duration-[220ms] ease-v2";

export function ToggleGlyph({ checked, disabled, className }: { checked: boolean | null; disabled?: boolean; className?: string }) {
  const on = checked === true;
  const off = disabled || checked === null;
  return (
    <span aria-hidden className={cn(TRACK, on ? "bg-[#222222]" : "bg-[#dddddd]", off && "opacity-50", className)}>
      <span className={cn(KNOB, on && "translate-x-4")}>
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="#222222"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={cn("transition-opacity duration-[220ms] ease-v2", on ? "opacity-100" : "opacity-0")}
        >
          <path d="M5 12.5 10 17.5 19 7" />
        </svg>
      </span>
    </span>
  );
}

export function Toggle({ checked, onChange, disabled, label, testId, className, decorative }: Props) {
  if (decorative) return <ToggleGlyph checked={checked} disabled={disabled} className={className} />;
  const off = disabled || checked === null;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked === true}
      aria-label={label}
      data-testid={testId}
      disabled={off}
      onClick={() => onChange?.(!checked)}
      className={cn("shrink-0 cursor-pointer rounded-full disabled:cursor-default", className)}
    >
      <ToggleGlyph checked={checked} disabled={off} />
    </button>
  );
}
