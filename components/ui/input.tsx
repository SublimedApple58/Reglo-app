import * as React from "react";

import { cn } from "@/lib/utils";

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        // UI v2: campo Airbnb, bianco col filo grigio #B0B0B0 (raggio 12); al focus
        // filo nero da 2px, niente anello esterno.
        "file:text-foreground placeholder:text-[#929292] selection:bg-primary selection:text-primary-foreground flex h-12 w-full min-w-0 rounded-[var(--radius)] border-0 bg-white px-4 py-3 text-[16px] font-normal text-[#222222] shadow-clay-sink outline-none transition-[box-shadow] duration-[180ms] ease-v2 file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50",
        "focus-visible:shadow-clay-focus",
        "aria-invalid:shadow-[inset_0_0_0_1.5px_var(--destructive)]",
        className,
      )}
      {...props}
    />
  );
}

export { Input };
