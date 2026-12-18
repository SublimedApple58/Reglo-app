"use client";

/**
 * Passaggio fra la web app e Reglo Aula: una dissolvenza incrociata di 200 ms
 * (solo opacity) fatta con le View Transitions del browser. La pagina di
 * partenza resta ferma finché quella d'arrivo non è montata, poi le due si
 * sfumano una nell'altra. Le animazioni d'ingresso della pagina d'arrivo si
 * chiudono subito: durante la dissolvenza non si muove nient'altro.
 * Browser senza View Transitions: si naviga e basta.
 * Niente `prefers-reduced-motion`: la dissolvenza resta sempre.
 */

const RETURN_KEY = "reglo-aula-return";
const TIMEOUT_MS = 3000;

let finish: (() => void) | null = null;
let crossfading = false;

type ViewTransitionDoc = Document & {
  startViewTransition?: (update: () => Promise<void>) => { finished: Promise<void> };
};

/** Naviga con la dissolvenza incrociata: `go()` cambia pagina. */
export function crossfadeTo(go: () => void) {
  const doc = document as ViewTransitionDoc;
  if (!doc.startViewTransition || crossfading) {
    go();
    return;
  }
  crossfading = true;
  document.documentElement.dataset.crossfade = "";
  const vt = doc.startViewTransition(
    () =>
      new Promise<void>((resolve) => {
        const timer = setTimeout(done, TIMEOUT_MS);
        function done() {
          clearTimeout(timer);
          finish = null;
          resolve();
        }
        finish = done;
        go();
      }),
  );
  void vt.finished.finally(() => {
    crossfading = false;
    delete document.documentElement.dataset.crossfade;
  });
}

/** La pagina d'arrivo è montata: parte la dissolvenza. */
export function crossfadeArrived() {
  if (!finish) return;
  for (const a of document.getAnimations()) {
    const end = a.effect?.getComputedTiming().endTime;
    if (typeof end === "number" && Number.isFinite(end)) a.finish();
  }
  finish();
}

/** Vero mentre è in corso la dissolvenza (le pagine saltano la loro entrata). */
export const isCrossfading = () => crossfading;

/** Ricorda la pagina da cui si entra in Aula. */
export function rememberAulaReturn() {
  try {
    sessionStorage.setItem(RETURN_KEY, location.pathname + location.search);
  } catch {
    /* storage non disponibile: «Torna a Reglo» porterà all'agenda */
  }
}

/** Pagina da cui si era entrati in Aula (o `fallback`). */
export function aulaReturnHref(fallback: string): string {
  try {
    const v = sessionStorage.getItem(RETURN_KEY);
    if (v && v.startsWith("/") && !v.startsWith("//")) return v;
  } catch {
    /* niente */
  }
  return fallback;
}
