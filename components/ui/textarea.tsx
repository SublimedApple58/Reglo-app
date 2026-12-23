import * as React from "react"

import { cn } from "@/lib/utils"

const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.ComponentProps<"textarea">
>(({ className, ...props }, ref) => {
  return (
    <textarea
      className={cn(
        "flex min-h-[96px] w-full rounded-[var(--radius)] border-0 bg-white px-4 py-3 text-[16px] font-normal text-[#222222] shadow-clay-sink outline-none placeholder:text-[#929292] transition-[box-shadow] duration-[180ms] ease-v2 focus-visible:shadow-clay-focus disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      ref={ref}
      {...props}
    />
  )
})
Textarea.displayName = "Textarea"

export { Textarea }
