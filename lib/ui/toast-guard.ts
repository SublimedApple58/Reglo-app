/**
 * Toast e pannelli (fix/toast-v2, 01/01/2027): toccare un toast (clic, swipe, X)
 * non chiude MAI un foglio, un drawer, un dialog o un pannello laterale aperto.
 *
 * Punto unico: il viewport dei toast porta `data-reglo-toast`; ogni
 * «clic fuori» della web app chiede `isToastTarget` prima di chiudere.
 * - Radix (Sheet, Dialog, AlertDialog, Drawer): `guardToastOutside` nei
 *   componenti base di `components/ui/`, quindi vale per tutti i loro usi.
 * - Pannelli e menu fatti a mano (`SidePanel` dell'Agenda v3, tip, menu):
 *   `isToastTarget(e.target)` nel loro ascoltatore di `pointerdown`.
 */
export const TOAST_SELECTOR = "[data-reglo-toast]";

export function isToastTarget(target: EventTarget | null | undefined): boolean {
  return target instanceof Element && target.closest(TOAST_SELECTOR) !== null;
}

type OutsideEvent = { target: EventTarget | null; preventDefault: () => void };

/** Avvolge `onPointerDownOutside` / `onInteractOutside` di Radix: un tocco sul toast non chiude. */
export function guardToastOutside<E extends OutsideEvent>(handler?: (e: E) => void) {
  return (e: E) => {
    if (isToastTarget(e.target)) {
      e.preventDefault();
      return;
    }
    handler?.(e);
  };
}
