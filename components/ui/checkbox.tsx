"use client";

import * as React from "react";
import * as CheckboxPrimitive from "@radix-ui/react-checkbox";
import { CheckIcon, MinusIcon } from "lucide-react";

import { cn } from "@/lib/utils";

function Checkbox({
  className,
  ...props
}: React.ComponentProps<typeof CheckboxPrimitive.Root>) {
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      className={cn(
        // = `Checkbox` del mobile v2: 24, raggio 6, vuota col filo 1 #B0B0B0, piena nera con la spunta bianca e nessun filo
        "peer size-6 shrink-0 cursor-pointer rounded-[6px] bg-white text-white shadow-[inset_0_0_0_1px_#b0b0b0] outline-none transition-[background-color,box-shadow] duration-200 ease-v2 data-[state=checked]:bg-[#222222] data-[state=checked]:shadow-none data-[state=indeterminate]:bg-[#222222] data-[state=indeterminate]:shadow-none focus-visible:ring-2 focus-visible:ring-[#222222] focus-visible:ring-offset-2 aria-invalid:shadow-[inset_0_0_0_1px_#c13515] disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator
        data-slot="checkbox-indicator"
        className="flex items-center justify-center text-current transition-none"
      >
        {/* Selezione parziale (es. "seleziona tutti" con solo alcune righe
            spuntate): trattino, non spunta — altrimenti è indistinguibile da
            "tutto selezionato". */}
        {props.checked === "indeterminate" ? (
          <MinusIcon className="size-3.5" />
        ) : (
          <CheckIcon className="size-3.5" />
        )}
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}

export { Checkbox };
