"use client";

/**
 * Passaggio fra la web app e uno spazio a tutto schermo (Reglo Aula).
 *
 * Al tocco compare una schermata di caricamento bianca a tutto schermo con i
 * tre puntini (150 ms), poi si naviga. La schermata resta finché la pagina
 * d'arrivo non è COMPLETAMENTE pronta: niente segnaposto né skeleton, font e
 * immagini visibili caricati, nessuna animazione d'ingresso in corso, DOM
 * fermo. Solo allora sfuma (200 ms) e la pagina appare già tutta al suo posto.
 * Vale all'andata («Reglo Aula» nel menu) e al ritorno («Torna a Reglo»).
 *
 * La schermata è fuori da React, appesa a <body>: sopravvive al cambio di
 * layout. Niente `prefers-reduced-motion`: le animazioni restano sempre.
 */

const LOADER_ID = "reglo-space-loader";
const RETURN_KEY = "reglo-aula-return";
const EASE = "cubic-bezier(0.2, 0, 0, 1)";
const IN_MS = 150;
const OUT_MS = 200;
const QUIET_MS = 160;
const MAX_WAIT_MS = 4000;
const SAFETY_MS = 10000;

let safety: ReturnType<typeof setTimeout> | null = null;

function loader(): HTMLDivElement {
  let el = document.getElementById(LOADER_ID) as HTMLDivElement | null;
  if (!el) {
    el = document.createElement("div");
    el.id = LOADER_ID;
    el.setAttribute("role", "status");
    el.setAttribute("aria-label", "Caricamento");
    Object.assign(el.style, {
      position: "fixed",
      inset: "0",
      zIndex: "2147483000",
      background: "#ffffff",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      gap: "8px",
      pointerEvents: "auto",
    });
    for (let i = 0; i < 3; i++) {
      const dot = document.createElement("span");
      Object.assign(dot.style, { width: "9px", height: "9px", borderRadius: "999px", background: "#222222" });
      dot.animate(
        [
          { transform: "scale(0.4)", opacity: 0.35 },
          { transform: "scale(1)", opacity: 1, offset: 0.4 },
          { transform: "scale(0.4)", opacity: 0.35, offset: 0.8 },
          { transform: "scale(0.4)", opacity: 0.35 },
        ],
        { duration: 1000, delay: i * 160, iterations: Infinity, easing: "ease-in-out" },
      );
      el.appendChild(dot);
    }
    document.body.appendChild(el);
  }
  el.getAnimations().forEach((a) => a.cancel());
  if (safety) clearTimeout(safety);
  safety = setTimeout(removeLoader, SAFETY_MS);
  return el;
}

function removeLoader() {
  if (safety) clearTimeout(safety);
  safety = null;
  document.getElementById(LOADER_ID)?.remove();
}

/** Copre con la schermata di caricamento, poi `go()` naviga. */
function cover(go: () => void) {
  const el = loader();
  el.dataset.phase = "loading";
  const a = el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: IN_MS, easing: EASE });
  a.onfinish = go;
}

/** Entra nello spazio dalla web app. */
export function enterSpace(go: () => void) {
  try {
    sessionStorage.setItem(RETURN_KEY, location.pathname + location.search);
  } catch {
    /* storage non disponibile: «Torna a Reglo» porterà all'agenda */
  }
  cover(go);
}

/** Esce dallo spazio verso la pagina da cui si era entrati. */
export function leaveSpace(go: () => void) {
  cover(go);
}

const outside = (n: Node | null) => {
  if (!n) return false;
  const el = n instanceof Element ? n : n.parentElement;
  return !el?.closest(`#${LOADER_ID}`);
};

function inViewport(el: Element) {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
}

/** La pagina sotto è tutta pronta: niente che carichi o si muova dopo. */
function pageSettled(lastMutation: number): boolean {
  if (performance.now() - lastMutation < QUIET_MS) return false;
  if (document.querySelector("[data-space-pending]")) return false;
  for (const sk of document.querySelectorAll('[data-slot="skeleton"]')) if (inViewport(sk)) return false;
  for (const img of Array.from(document.images)) {
    if (!outside(img) || !inViewport(img)) continue;
    if (!img.complete) return false;
  }
  for (const a of document.getAnimations()) {
    if (!outside((a.effect as KeyframeEffect | null)?.target ?? null)) continue;
    const end = a.effect?.getComputedTiming().endTime;
    if (a.playState === "running" && typeof end === "number" && Number.isFinite(end)) return false;
  }
  return true;
}

/** Ferma al suo posto ciò che è ancora in movimento sotto la schermata. */
function finishPageAnimations() {
  for (const a of document.getAnimations()) {
    if (!outside((a.effect as KeyframeEffect | null)?.target ?? null)) continue;
    const end = a.effect?.getComputedTiming().endTime;
    if (typeof end === "number" && Number.isFinite(end)) a.finish();
  }
}

/**
 * La pagina d'arrivo è montata (Aula o la shell della web app): quando è
 * tutta pronta, la schermata di caricamento sfuma. Senza schermata (es. tasto
 * indietro del browser) non fa niente.
 */
export function revealWhenReady() {
  const el = document.getElementById(LOADER_ID) as HTMLDivElement | null;
  if (!el || el.dataset.phase !== "loading") return;
  el.dataset.phase = "waiting";

  let lastMutation = performance.now();
  const mo = new MutationObserver((records) => {
    if (records.some((r) => outside(r.target))) lastMutation = performance.now();
  });
  mo.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
  const t0 = performance.now();
  const fonts = document.fonts?.ready ?? Promise.resolve();

  void fonts.then(() => {
    const check = () => {
      const late = performance.now() - t0 > MAX_WAIT_MS;
      if (!late && !pageSettled(lastMutation)) {
        requestAnimationFrame(check);
        return;
      }
      mo.disconnect();
      if (late) finishPageAnimations();
      el.dataset.phase = "out";
      requestAnimationFrame(() => {
        const a = el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: OUT_MS, easing: EASE, fill: "forwards" });
        a.onfinish = removeLoader;
      });
    };
    requestAnimationFrame(check);
  });
}

type Prefetcher = { prefetch: (href: string, options?: never) => void };

/**
 * Precarica la pagina intera (dati compresi): la schermata di caricamento
 * dura il meno possibile. `kind: "full"` è il PrefetchKind.FULL dell'app router.
 */
export function prefetchFull(router: Prefetcher, href: string) {
  router.prefetch(href, { kind: "full" } as never);
}

/** Pagina da cui si era entrati nello spazio (o `fallback`). */
export function spaceReturnHref(fallback: string): string {
  try {
    const v = sessionStorage.getItem(RETURN_KEY);
    if (v && v.startsWith("/") && !v.startsWith("//")) return v;
  } catch {
    /* niente */
  }
  return fallback;
}
