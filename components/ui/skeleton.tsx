import { cn } from "@/lib/utils";

/**
 * Skeleton v2: osso grigio #F2F2F2 che respira come il mobile (`SkeletonPulse`).
 * Drop-in: stessa API di prima, si dimensiona con className. Per le forme
 * vere usa `skeleton-v2.tsx`.
 */
function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      className={cn(
        "rounded-[8px] bg-[#f2f2f2] animate-[v2-pulse_1.4s_ease-in-out_infinite]",
        className,
      )}
      {...props}
    />
  );
}

export { Skeleton };
