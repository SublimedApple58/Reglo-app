"use client"

import * as React from "react"

import { TOAST_DURATION, TOAST_ERROR_DURATION, useToast } from "@/hooks/use-toast"
import {
  Toast,
  ToastClose,
  ToastDescription,
  ToastProvider,
  ToastTitle,
  ToastViewport,
} from "@/components/ui/toast"

/** Titoli che non dicono niente: se c'è il messaggio, si mostra solo quello. */
const GENERIC_TITLES = new Set(["operazione completata", "informazione", "errore", "fatto", "successo"])

const isGeneric = (title: React.ReactNode) =>
  typeof title === "string" && GENERIC_TITLES.has(title.trim().replace(/[.!]+$/, "").toLowerCase())

/*
 * Dove sta il toast (fix/toast-v2): in basso al CENTRO dell'area libera.
 * Perché: con un pannello laterale aperto l'area libera è quella a sinistra,
 * quindi il toast non tocca mai il pannello né le sue CTA e resta vicino allo
 * sguardo; quando l'area libera non c'è (telefono, pannello a tutta larghezza,
 * dialog che arriva in fondo) sale sopra il piede del pannello o la tab bar.
 */
const RIGHT_PANELS =
  '[data-side-panel="open"],[data-slot="sheet-content"][data-state="open"],[data-slot="drawer-content"][data-state="open"]'
const OBSTACLES =
  '[data-side-panel="open"],[data-slot="sheet-content"][data-state="open"],[data-slot="drawer-content"][data-state="open"],[role="dialog"][data-state="open"],section[role="dialog"][aria-hidden="false"],[data-bottom-tabbar]:not([aria-hidden="true"])'
const FOOTERS = '[data-panel-footer],[data-slot="sheet-footer"],[data-slot="drawer-footer"],[data-slot="dialog-footer"]'
const GAP = 12
const BASE_BOTTOM = 24
const MIN_FREE = 360

type Place = { left: number; right: number; bottom: number }

function measure(): Place {
  const vw = window.innerWidth
  const vh = window.innerHeight
  let right = 0
  for (const el of document.querySelectorAll<HTMLElement>(RIGHT_PANELS)) {
    const r = el.getBoundingClientRect()
    // pannelli ancorati a destra che lasciano spazio a sinistra
    if (r.width > 0 && r.right >= vw - 1 && r.left > 0 && r.left >= MIN_FREE) right = Math.max(right, vw - r.left)
  }
  const left = 0
  const mid = (left + (vw - right)) / 2
  const half = Math.min(280, (vw - right) / 2)
  let bottom = BASE_BOTTOM
  for (const el of document.querySelectorAll<HTMLElement>(OBSTACLES)) {
    const r = el.getBoundingClientRect()
    if (r.width === 0 || r.height === 0) continue
    // solo ciò che sta sotto il toast: stessa fascia orizzontale e vicino al fondo
    if (r.right <= mid - half || r.left >= mid + half) continue
    if (r.bottom < vh - bottom - 64) continue
    if (el.matches("[data-bottom-tabbar]")) {
      bottom = Math.max(bottom, vh - r.top + GAP)
      continue
    }
    const footer = Array.from(el.querySelectorAll<HTMLElement>(FOOTERS)).pop()
    const f = footer?.getBoundingClientRect()
    if (f && f.height > 0) bottom = Math.max(bottom, vh - f.top + GAP)
  }
  return { left, right, bottom }
}

function usePlacement(active: boolean) {
  const [place, setPlace] = React.useState<Place>({ left: 0, right: 0, bottom: BASE_BOTTOM })
  React.useLayoutEffect(() => {
    if (!active) return
    let frame = 0
    const update = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const next = measure()
        setPlace((cur) =>
          cur.left === next.left && cur.right === next.right && cur.bottom === next.bottom ? cur : next,
        )
      })
    }
    setPlace(measure())
    // un pannello che si apre o si chiude mentre il toast è visibile lo sposta (con la transizione)
    const mo = new MutationObserver(update)
    mo.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["data-state", "data-side-panel", "aria-hidden"],
    })
    window.addEventListener("resize", update)
    return () => {
      cancelAnimationFrame(frame)
      mo.disconnect()
      window.removeEventListener("resize", update)
    }
  }, [active])
  return place
}

export function Toaster() {
  const { toasts } = useToast()
  const place = usePlacement(toasts.length > 0)

  return (
    <ToastProvider swipeDirection="down" swipeThreshold={32} label="Notifica">
      {toasts.map(function ({ id, title, description, action, swaps = 0, duration, ...props }) {
        const destructive = props.variant === "destructive"
        const showTitle = title && !(description && isGeneric(title)) ? title : null
        const empty = !showTitle && !description
        return (
          <Toast
            key={id}
            {...props}
            // +swaps%2: una conferma che sostituisce quella aperta riavvia il conto (Radix lo riavvia al cambio di durata)
            duration={(duration ?? (destructive ? TOAST_ERROR_DURATION : TOAST_DURATION)) + (swaps % 2)}
          >
            <div key={swaps} className="reglo-toast-msg line-clamp-2 min-w-0 flex-1 py-0.5 pr-1">
              {showTitle && <ToastTitle>{showTitle}</ToastTitle>}
              {showTitle && description ? " " : null}
              {description && <ToastDescription>{description}</ToastDescription>}
              {empty && <ToastDescription>{destructive ? "Qualcosa non è andato." : "Fatto."}</ToastDescription>}
            </div>
            {action}
            <ToastClose />
          </Toast>
        )
      })}
      <ToastViewport style={{ left: place.left, right: place.right, bottom: place.bottom }} />
    </ToastProvider>
  )
}
