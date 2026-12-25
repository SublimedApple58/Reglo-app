import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { LoadingDots } from "@/components/ui/loading-dots";
import { cn } from "@/lib/utils";

/**
 * Bottone v2 = `Button` del mobile (piano ui/006): piatto, raggio 12.
 * Primaria = `brand` del mobile («Cerca orari»): lime PIENO `--brand`, testo e
 * icona verde scuro `--brand-on`, 600 (Tiziano, 23/12/2026); nelle sezioni
 * secondarie a tutto schermo e in ogni foglio, pannello o dialog è NERA #222 (token
 * `--cta`, globals.css): il lime è solo della CTA principale della pagina; una sola per
 * schermata, mai a contatto col nero. Secondaria = grigio pieno #F2F2F2 senza
 * bordo a OGNI misura (Tiziano, 23/12/2026: la bianca col filo non esiste più);
 * soli icona = tondi grigi (`icon`, `iconLg`) o nudi (`ghost`). `destructive`
 * bianca con filo e testo #C13515; `brand` = la
 * primaria larga almeno 130 delle barre in fondo. Spento = grigio tenue col testo #B0B0B0. Al
 * tocco scala 0,97 in 200 ms, curva v2, senza rimbalzo.
 */
const buttonVariants = cva(
  "reglo-focus-ring relative inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-[var(--radius)] text-[15px] font-semibold transition-[transform,background-color,color,box-shadow,opacity] duration-200 ease-v2 active:scale-[0.97] disabled:pointer-events-none disabled:cursor-default [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default:
          "bg-cta text-cta-on hover:bg-cta-hover disabled:bg-[#f2f2f2] disabled:text-[#b0b0b0]",
        brand:
          "min-w-[130px] bg-cta text-cta-on hover:bg-cta-hover disabled:bg-[#f2f2f2] disabled:text-[#b0b0b0]",
        destructive:
          "bg-white text-[#c13515] shadow-[inset_0_0_0_1px_#c13515] hover:bg-[#fff1ee] disabled:opacity-50",
        secondary:
          "bg-[#f2f2f2] text-foreground hover:bg-[#e8e8e8] disabled:text-[#b0b0b0]",
        ghost: "font-medium text-foreground hover:bg-[#f7f7f7] disabled:opacity-50",
        link: "h-auto px-0 font-medium text-foreground underline decoration-1 underline-offset-[3px] hover:text-black disabled:opacity-50",
      },
      size: {
        /** CTA: alta 48, raggio 12, etichetta 16/600 (`V2_CTA_HEIGHT`). */
        default: "min-h-[48px] px-6 py-2.5 text-[16px] leading-5 tracking-[-0.2px] has-[>svg]:px-5",
        /** = `medium`/`small` del mobile: alto 40, raggio 12, etichetta 14/600. */
        sm: "h-10 gap-1.5 px-4 text-[14px] leading-[18px] tracking-[-0.1px]",
        /** = `pill` del mobile: alto 40 a capsula, il «Modifica» in testata. */
        pill: "h-10 gap-1.5 rounded-full px-4 text-[14px] leading-[18px] tracking-[-0.1px]",
        lg: "min-h-[56px] px-7 has-[>svg]:px-6 text-base",
        icon: "size-9 rounded-full",
        /** Solo icona accanto a una CTA da 48: tondo pieno, stessa altezza. */
        iconLg: "size-12 rounded-full [&_svg:not([class*='size-'])]:size-5",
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
      data-cta={!variant || variant === "default" || variant === "brand" ? "" : undefined}
      data-size={size ?? "default"}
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
