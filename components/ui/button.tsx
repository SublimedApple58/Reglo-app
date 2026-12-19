import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { LoadingDots } from "@/components/ui/loading-dots";
import { cn } from "@/lib/utils";

/**
 * UI v2 (20/12/2026) — bottoni piatti come Airbnb: raggio unico 12, niente
 * volume. Primaria nera #222 (hover nero pieno), secondaria grigia #F2F2F2,
 * `outline` bianca col filo grigio, `brand` lime SOLO per la CTA principale di
 * una barra d'azione fissa in fondo (testo verde scuro: il lime non tocca il
 * nero). Al tocco scala 0,98 in 200 ms, senza rimbalzo.
 */
const buttonVariants = cva(
  "reglo-focus-ring relative inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-[var(--radius)] text-[15px] font-semibold transition-[transform,background-color,color,box-shadow,opacity] duration-200 ease-out active:scale-[0.98] disabled:pointer-events-none disabled:cursor-default [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default:
          "bg-[#222222] text-white hover:bg-black disabled:bg-[#dddddd] disabled:text-white",
        brand:
          "min-w-[130px] bg-brand text-brand-on hover:brightness-[0.97] disabled:bg-[#dddddd] disabled:text-white",
        destructive:
          "bg-[#f2f2f2] text-[#c13515] hover:bg-[#e8e8e8] disabled:opacity-50",
        outline:
          "bg-white text-foreground shadow-[inset_0_0_0_1px_#dddddd] hover:shadow-[inset_0_0_0_1px_#222222] disabled:opacity-50",
        secondary:
          "bg-[#f2f2f2] text-foreground hover:bg-[#e8e8e8] disabled:text-[#b0b0b0]",
        ghost: "font-medium text-foreground hover:bg-[#f7f7f7] disabled:opacity-50",
        link: "h-auto px-0 font-medium text-foreground underline decoration-1 underline-offset-[3px] hover:text-black disabled:opacity-50",
      },
      size: {
        default: "min-h-[48px] px-6 py-2.5 text-[16px] has-[>svg]:px-5",
        sm: "h-9 gap-1.5 px-4 has-[>svg]:px-3 text-sm",
        lg: "min-h-[56px] px-7 has-[>svg]:px-6 text-base",
        icon: "size-9 rounded-full",
        /** Misure decise da chi lo usa: niente altezza né padding. */
        bare: "",
      },
    },
    compoundVariants: [{ variant: "link", className: "min-h-0 px-0 py-0" }],
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

function Button({
  className,
  variant,
  size,
  asChild = false,
  loading = false,
  disabled,
  children,
  onClick,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
    /**
     * In attesa della risposta: i puntini prendono il posto dell'etichetta, che
     * resta invisibile e tiene la larghezza (mai cambio di testo). Il bottone
     * non reagisce ai clic ma non si sbiadisce.
     */
    loading?: boolean;
  }) {
  const Comp = asChild ? Slot : "button";
  const showLoading = loading && !asChild;

  return (
    <Comp
      data-slot="button"
      data-loading={showLoading ? "" : undefined}
      aria-busy={showLoading || undefined}
      aria-disabled={showLoading || undefined}
      disabled={disabled}
      onClick={
        showLoading
          ? (event: React.MouseEvent<HTMLButtonElement>) => event.preventDefault()
          : onClick
      }
      className={cn(buttonVariants({ variant, size, className }), showLoading && "pointer-events-none")}
      {...props}
    >
      {showLoading ? (
        <>
          <span className="invisible inline-flex items-center gap-[inherit]">{children}</span>
          <span className="absolute inset-0 flex items-center justify-center">
            <LoadingDots className="scale-[0.85]" />
          </span>
        </>
      ) : (
        children
      )}
    </Comp>
  );
}

export { Button, buttonVariants };
