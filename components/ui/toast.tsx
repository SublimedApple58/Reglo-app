"use client"

import * as React from "react"
import * as ToastPrimitives from "@radix-ui/react-toast"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"
import { CloseGlyph } from "@/components/ui/v2/close-glyph"

/*
 * Toast v2 (fix/toast-v2, 01/01/2027): una riga sola, nero morbido #222 con
 * testo bianco 15, raggio unico (--radius), ombra corta e morbida. Entrata e
 * uscita in `globals.css` (.reglo-toast, 240/200 ms, curva v2; «Riduci
 * movimento» non le spegne). La posizione la decide <Toaster>: in basso al
 * centro dell'area libera, mai sopra un pannello o il suo piede.
 */

const ToastProvider = ToastPrimitives.Provider

const ToastViewport = React.forwardRef<
  React.ElementRef<typeof ToastPrimitives.Viewport>,
  React.ComponentPropsWithoutRef<typeof ToastPrimitives.Viewport>
>(({ className, ...props }, ref) => (
  <ToastPrimitives.Viewport
    ref={ref}
    // `data-reglo-toast`: i «clic fuori» di pannelli e dialog lo ignorano (lib/ui/toast-guard.ts)
    data-reglo-toast=""
    className={cn(
      "reglo-toast-viewport pointer-events-none fixed z-[100] m-0 flex list-none flex-col items-center p-0 outline-none",
      className
    )}
    {...props}
  />
))
ToastViewport.displayName = ToastPrimitives.Viewport.displayName

const toastVariants = cva(
  "reglo-toast group pointer-events-auto relative flex min-h-12 w-max max-w-[min(560px,calc(100vw-32px))] items-center gap-3 rounded-[var(--radius)] bg-[#222222] py-2 pl-4 pr-2 text-[15px] leading-5 text-white shadow-[0_4px_16px_rgba(0,0,0,0.14),0_1px_3px_rgba(0,0,0,0.08)]",
  {
    variants: {
      variant: {
        default: "",
        success: "",
        destructive: "destructive",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

const Toast = React.forwardRef<
  React.ElementRef<typeof ToastPrimitives.Root>,
  React.ComponentPropsWithoutRef<typeof ToastPrimitives.Root> &
    VariantProps<typeof toastVariants>
>(({ className, variant, ...props }, ref) => {
  return (
    <ToastPrimitives.Root
      ref={ref}
      className={cn(toastVariants({ variant }), className)}
      {...props}
    />
  )
})
Toast.displayName = ToastPrimitives.Root.displayName

const ToastAction = React.forwardRef<
  React.ElementRef<typeof ToastPrimitives.Action>,
  React.ComponentPropsWithoutRef<typeof ToastPrimitives.Action>
>(({ className, ...props }, ref) => (
  <ToastPrimitives.Action
    ref={ref}
    className={cn(
      "inline-flex h-8 shrink-0 items-center justify-center rounded-[var(--radius)] px-2 text-[14px] font-semibold text-white underline underline-offset-2 transition-colors duration-200 ease-v2 hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60",
      className
    )}
    {...props}
  />
))
ToastAction.displayName = ToastPrimitives.Action.displayName

const ToastClose = React.forwardRef<
  React.ElementRef<typeof ToastPrimitives.Close>,
  React.ComponentPropsWithoutRef<typeof ToastPrimitives.Close>
>(({ className, ...props }, ref) => (
  <ToastPrimitives.Close
    ref={ref}
    aria-label="Chiudi"
    className={cn(
      "flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-white/70 transition-colors duration-200 ease-v2 hover:bg-white/10 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60",
      className
    )}
    toast-close=""
    {...props}
  >
    <CloseGlyph size={10} />
  </ToastPrimitives.Close>
))
ToastClose.displayName = ToastPrimitives.Close.displayName

const ToastTitle = React.forwardRef<
  React.ElementRef<typeof ToastPrimitives.Title>,
  React.ComponentPropsWithoutRef<typeof ToastPrimitives.Title>
>(({ className, ...props }, ref) => (
  <ToastPrimitives.Title
    ref={ref}
    className={cn("inline font-semibold", className)}
    {...props}
  />
))
ToastTitle.displayName = ToastPrimitives.Title.displayName

const ToastDescription = React.forwardRef<
  React.ElementRef<typeof ToastPrimitives.Description>,
  React.ComponentPropsWithoutRef<typeof ToastPrimitives.Description>
>(({ className, ...props }, ref) => (
  <ToastPrimitives.Description
    ref={ref}
    className={cn("inline", className)}
    {...props}
  />
))
ToastDescription.displayName = ToastPrimitives.Description.displayName

type ToastProps = React.ComponentPropsWithoutRef<typeof Toast>

type ToastActionElement = React.ReactElement<typeof ToastAction>

export {
  type ToastProps,
  type ToastActionElement,
  ToastProvider,
  ToastViewport,
  Toast,
  ToastTitle,
  ToastDescription,
  ToastClose,
  ToastAction,
}
