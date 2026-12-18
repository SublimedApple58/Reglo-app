"use client";

/**
 * Passaggio fra la web app e uno spazio a tutto schermo (Reglo Aula).
 *
 * Ingresso: un velo bianco (lo sfondo di Aula) parte dal rettangolo della voce
 * del menu e si allarga a tutto schermo (260 ms, niente overshoot); sotto si
 * naviga; quando lo spazio è montato il velo sfuma e lo scopre (220 ms).
 * Uscita: il percorso inverso. Il velo copre lo spazio, si torna alla pagina
 * da cui si era entrati e, montata la shell, il velo si stringe dentro il
 * bottone del menu e sparisce.
 *
 * Il velo è un nodo fuori da React, appeso a <body>: sopravvive al cambio di
 * layout. Niente `prefers-reduced-motion`: le animazioni restano sempre.
 */

const VEIL_ID = "reglo-space-veil";
const RETURN_KEY = "reglo-aula-return";
const EASE = "cubic-bezier(0.2, 0, 0, 1)";
const GROW_MS = 260;
const FADE_MS = 220;
const SAFETY_MS = 6000;
// Il velo è bianco su pagine bianche: l'ombra ne disegna il bordo mentre cresce.
const SHADOW = "0 0 0 1px rgba(0,0,0,0.04), 0 12px 40px rgba(0,0,0,0.14)";
const NO_SHADOW = "0 0 0 0 rgba(0,0,0,0), 0 0 0 rgba(0,0,0,0)";

type Box = { top: number; left: number; width: number; height: number; radius: number };

const full = (): Box => ({ top: 0, left: 0, width: innerWidth, height: innerHeight, radius: 0 });
const boxOf = (r: DOMRect, radius: number): Box => ({
  top: r.top,
  left: r.left,
  width: r.width,
  height: r.height,
  radius,
});
const frame = (b: Box, extra: Keyframe = {}): Keyframe => ({
  top: `${b.top}px`,
  left: `${b.left}px`,
  width: `${b.width}px`,
  height: `${b.height}px`,
  borderRadius: `${b.radius}px`,
  ...extra,
});

let safety: ReturnType<typeof setTimeout> | null = null;
// Fine della crescita del velo: Aula si scopre solo a velo pieno.
let growing: Promise<unknown> = Promise.resolve();

function veil(): HTMLDivElement {
  let el = document.getElementById(VEIL_ID) as HTMLDivElement | null;
  if (!el) {
    el = document.createElement("div");
    el.id = VEIL_ID;
    el.setAttribute("aria-hidden", "true");
    Object.assign(el.style, {
      position: "fixed",
      top: "0",
      left: "0",
      width: "100vw",
      height: "100dvh",
      background: "#ffffff",
      zIndex: "2147483000",
      pointerEvents: "auto",
      willChange: "top, left, width, height, border-radius, opacity",
    });
    document.body.appendChild(el);
  }
  el.getAnimations().forEach((a) => a.cancel());
  // Se la navigazione non arriva mai, il velo non deve restare a coprire.
  if (safety) clearTimeout(safety);
  safety = setTimeout(() => removeVeil(), SAFETY_MS);
  return el;
}

function removeVeil() {
  if (safety) clearTimeout(safety);
  safety = null;
  document.getElementById(VEIL_ID)?.remove();
}

function pin(el: HTMLElement, b: Box, opacity = 1) {
  Object.assign(el.style, {
    top: `${b.top}px`,
    left: `${b.left}px`,
    width: `${b.width}px`,
    height: `${b.height}px`,
    borderRadius: `${b.radius}px`,
    opacity: String(opacity),
  });
}

/** Entra nello spazio: il velo si allarga dalla voce toccata, poi `go()` naviga. */
export function enterSpace(from: Element | null, go: () => void) {
  try {
    sessionStorage.setItem(RETURN_KEY, location.pathname + location.search);
  } catch {
    /* storage non disponibile: «Torna a Reglo» porterà all'agenda */
  }
  const el = veil();
  el.dataset.phase = "enter";
  const start = from ? boxOf(from.getBoundingClientRect(), 12) : { ...full(), radius: 0 };
  const end = full();
  pin(el, end);
  const anim = el.animate(
    [
      frame(start, { opacity: from ? 1 : 0, boxShadow: SHADOW }),
      { ...frame(end), opacity: 1, boxShadow: SHADOW, offset: 0.8 },
      frame(end, { opacity: 1, boxShadow: NO_SHADOW }),
    ],
    { duration: GROW_MS, easing: EASE },
  );
  growing = anim.finished.catch(() => undefined);
  // La navigazione parte a metà crescita: il montaggio della pagina (già
  // precaricata) si sovrappone al velo invece di venire dopo.
  setTimeout(go, GROW_MS / 2);
}

/** Lo spazio è montato: il velo (se c'è, entrando) sfuma e lo scopre. */
export function revealSpace() {
  const el = document.getElementById(VEIL_ID) as HTMLDivElement | null;
  if (!el || el.dataset.phase !== "enter") return;
  el.dataset.phase = "reveal";
  void growing.then(() =>
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const a = el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE_MS, easing: EASE, fill: "forwards" });
        a.onfinish = removeVeil;
      }),
    ),
  );
}

type Prefetcher = { prefetch: (href: string, options?: never) => void };

/**
 * Precarica la pagina intera (dati compresi), non solo lo scheletro: così,
 * finito il velo, la navigazione non lascia lo schermo bianco ad aspettare
 * il server. `kind: "full"` è il PrefetchKind.FULL dell'app router.
 */
export function prefetchFull(router: Prefetcher, href: string) {
  router.prefetch(href, { kind: "full" } as never);
}

/** Pagina da cui si era entrati in Aula (o la home della web app). */
export function spaceReturnHref(fallback: string): string {
  try {
    const v = sessionStorage.getItem(RETURN_KEY);
    if (v && v.startsWith("/") && !v.startsWith("//")) return v;
  } catch {
    /* niente */
  }
  return fallback;
}

/** Esce dallo spazio: il velo copre, poi `go()` torna alla web app. */
export function leaveSpace(go: () => void) {
  const el = veil();
  el.dataset.phase = "leave";
  pin(el, full());
  const a = el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: FADE_MS, easing: EASE });
  a.onfinish = go;
}

/** La shell è montata: il velo (se c'è, uscendo) si stringe nel bottone del menu. */
export function landInShell(target: Element | null) {
  const el = document.getElementById(VEIL_ID) as HTMLDivElement | null;
  if (!el || el.dataset.phase !== "leave") return;
  el.dataset.phase = "land";
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      const r = target?.getBoundingClientRect();
      const end = r ? boxOf(r, r.height / 2) : null;
      const a = end
        ? el.animate(
            [
              frame(full(), { opacity: 1, boxShadow: NO_SHADOW }),
              { ...frame(end), opacity: 1, boxShadow: SHADOW, offset: 0.75 },
              frame(end, { opacity: 0, boxShadow: NO_SHADOW }),
            ],
            { duration: GROW_MS, easing: EASE, fill: "forwards" },
          )
        : el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE_MS, easing: EASE, fill: "forwards" });
      a.onfinish = removeVeil;
    }),
  );
}
