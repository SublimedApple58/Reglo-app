"use client";

/**
 * Passaggio fra la web app e uno spazio a tutto schermo (Reglo Aula).
 *
 * Il velo è un pannello bianco a tutto schermo, ritagliato con `clip-path`:
 * il suo contenuto (lo skeleton dello spazio, con la stessa impalcatura della
 * pagina vera) resta impaginato a schermo intero mentre il ritaglio si apre o
 * si chiude, e un `drop-shadow` sul contenitore ne disegna il bordo.
 *
 * Ingresso: il pannello si apre dalla voce del menu a tutto schermo (260 ms,
 * niente overshoot) mentre lo skeleton entra in dissolvenza; a pannello pieno
 * si naviga; montato lo spazio, il velo sfuma e lo scopre (220 ms).
 * Uscita: il velo, con lo skeleton, entra in dissolvenza sopra lo spazio
 * (200 ms); si torna alla pagina da cui si era entrati; quando la pagina ha
 * qualcosa da mostrare (niente segnaposto `data-space-pending`) il pannello si
 * richiude dentro il bottone del menu.
 *
 * Il velo è fuori da React, appeso a <body>: sopravvive al cambio di layout.
 * Niente `prefers-reduced-motion`: le animazioni restano sempre.
 */

import { useState } from "react";

const VEIL_ID = "reglo-space-veil";
const RETURN_KEY = "reglo-aula-return";
const EASE = "cubic-bezier(0.2, 0, 0, 1)";
const GROW_MS = 260;
const FADE_MS = 220;
const COVER_MS = 200;
const READY_MAX_MS = 1200;
const SAFETY_MS = 8000;
const SHADOW = "drop-shadow(0 12px 32px rgba(0,0,0,0.16)) drop-shadow(0 0 1px rgba(0,0,0,0.08))";
const NO_SHADOW = "drop-shadow(0 0 0 rgba(0,0,0,0)) drop-shadow(0 0 0 rgba(0,0,0,0))";

/** Riempie il pannello (es. lo skeleton di Aula); restituisce come svuotarlo. */
export type VeilFill = (panel: HTMLElement) => () => void;

type Veil = { root: HTMLDivElement; panel: HTMLDivElement; content: HTMLDivElement };

let safety: ReturnType<typeof setTimeout> | null = null;
let growing: Promise<unknown> = Promise.resolve();
let unfill: (() => void) | null = null;

const FULL = "inset(0px 0px 0px 0px round 0px)";
const inset = (r: DOMRect | null, radius: number) =>
  r
    ? `inset(${r.top}px ${innerWidth - r.right}px ${innerHeight - r.bottom}px ${r.left}px round ${radius}px)`
    : FULL;

function current(): Veil | null {
  const root = document.getElementById(VEIL_ID) as HTMLDivElement | null;
  if (!root) return null;
  const panel = root.firstElementChild as HTMLDivElement;
  return { root, panel, content: panel.firstElementChild as HTMLDivElement };
}

function veil(fill?: VeilFill): Veil {
  let v = current();
  if (!v) {
    const root = document.createElement("div");
    root.id = VEIL_ID;
    root.setAttribute("aria-hidden", "true");
    Object.assign(root.style, { position: "fixed", inset: "0", zIndex: "2147483000", pointerEvents: "auto" });
    const panel = document.createElement("div");
    Object.assign(panel.style, {
      position: "absolute",
      inset: "0",
      background: "#ffffff",
      overflow: "hidden",
      clipPath: FULL,
    });
    const content = document.createElement("div");
    Object.assign(content.style, { position: "absolute", inset: "0" });
    panel.appendChild(content);
    root.appendChild(panel);
    document.body.appendChild(root);
    v = { root, panel, content };
  }
  for (const el of [v.root, v.panel, v.content]) el.getAnimations().forEach((a) => a.cancel());
  if (fill && !unfill) unfill = fill(v.content);
  // Se la navigazione non arriva mai, il velo non deve restare a coprire.
  if (safety) clearTimeout(safety);
  safety = setTimeout(removeVeil, SAFETY_MS);
  return v;
}

function removeVeil() {
  if (safety) clearTimeout(safety);
  safety = null;
  const u = unfill;
  unfill = null;
  document.getElementById(VEIL_ID)?.remove();
  u?.();
}

const twoFrames = (fn: () => void) => requestAnimationFrame(() => requestAnimationFrame(fn));

/** Entra nello spazio: il pannello si apre dalla voce toccata, poi `go()` naviga. */
export function enterSpace(from: Element | null, go: () => void, fill?: VeilFill) {
  try {
    sessionStorage.setItem(RETURN_KEY, location.pathname + location.search);
  } catch {
    /* storage non disponibile: «Torna a Reglo» porterà all'agenda */
  }
  const v = veil(fill);
  v.root.dataset.phase = "enter";
  const r = from?.getBoundingClientRect() ?? null;
  const grow = v.panel.animate([{ clipPath: inset(r, 12) }, { clipPath: FULL }], { duration: GROW_MS, easing: EASE });
  v.root.animate([{ filter: SHADOW }, { filter: SHADOW, offset: 0.8 }, { filter: NO_SHADOW }], {
    duration: GROW_MS,
    easing: EASE,
  });
  // Lo skeleton entra mentre il pannello si apre: niente pannello vuoto.
  v.content.animate([{ opacity: 0 }, { opacity: 0, offset: 0.15 }, { opacity: 1 }], {
    duration: GROW_MS,
    easing: EASE,
  });
  growing = grow.finished.catch(() => undefined);
  // Si naviga solo a pannello pieno: se lo spazio (precaricato) si montasse
  // prima, spunterebbe dagli angoli ancora scoperti.
  grow.onfinish = go;
}

/**
 * Porta a fine, sotto il velo, le animazioni d'ingresso della pagina appena
 * montata (es. la cascata della home di Aula): mentre il velo sfuma la pagina
 * è ferma al suo posto e coincide con lo skeleton, niente testi sdoppiati. Le
 * animazioni infinite (lo skeleton che respira) restano.
 */
function settlePage() {
  for (const anim of document.getAnimations()) {
    const target = (anim.effect as KeyframeEffect | null)?.target as Element | null;
    if (!target || target.closest(`#${VEIL_ID}`)) continue;
    const end = anim.effect?.getComputedTiming().endTime;
    if (typeof end === "number" && Number.isFinite(end)) anim.finish();
  }
}

/** Lo spazio è montato: il velo (se c'è, entrando) sfuma e lo scopre. */
export function revealSpace() {
  const v = current();
  if (!v || v.root.dataset.phase !== "enter") return;
  v.root.dataset.phase = "reveal";
  void growing.then(() =>
    twoFrames(() => {
      settlePage();
      const a = v.root.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE_MS, easing: EASE, fill: "forwards" });
      a.onfinish = removeVeil;
    }),
  );
}

type Prefetcher = { prefetch: (href: string, options?: never) => void };

/**
 * Precarica la pagina intera (dati compresi), non solo lo scheletro: così,
 * finito il velo, la navigazione non lascia lo schermo ad aspettare il
 * server. `kind: "full"` è il PrefetchKind.FULL dell'app router.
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

/** Esce dallo spazio: il velo (con lo skeleton) copre, poi `go()` torna alla web app. */
export function leaveSpace(go: () => void, fill?: VeilFill) {
  const v = veil(fill);
  v.root.dataset.phase = "leave";
  const a = v.root.animate([{ opacity: 0 }, { opacity: 1 }], { duration: COVER_MS, easing: EASE });
  a.onfinish = go;
}

/** Aspetta che sotto ci sia qualcosa da mostrare: niente segnaposto di caricamento. */
function whenReady(done: () => void) {
  const t0 = performance.now();
  const check = () => {
    const pending = document.querySelector("[data-space-pending]");
    if (!pending || performance.now() - t0 > READY_MAX_MS) twoFrames(done);
    else requestAnimationFrame(check);
  };
  requestAnimationFrame(check);
}

/** La shell è montata: il pannello (se c'è, uscendo) si richiude nel bottone del menu. */
export function landInShell(target: Element | null) {
  const v = current();
  if (!v || v.root.dataset.phase !== "leave") return;
  v.root.dataset.phase = "land";
  whenReady(() => {
    const r = target?.getBoundingClientRect() ?? null;
    if (!r) {
      const a = v.root.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE_MS, easing: EASE, fill: "forwards" });
      a.onfinish = removeVeil;
      return;
    }
    const shrink = v.panel.animate([{ clipPath: FULL }, { clipPath: inset(r, r.height / 2) }], {
      duration: GROW_MS,
      easing: EASE,
      fill: "forwards",
    });
    v.root.animate(
      [
        { filter: NO_SHADOW, opacity: 1 },
        { filter: SHADOW, opacity: 1, offset: 0.2 },
        { filter: SHADOW, opacity: 1, offset: 0.8 },
        { filter: NO_SHADOW, opacity: 0 },
      ],
      { duration: GROW_MS, easing: EASE, fill: "forwards" },
    );
    // Lo skeleton se ne va mentre il pannello si chiude.
    v.content.animate([{ opacity: 1 }, { opacity: 0, offset: 0.7 }, { opacity: 0 }], {
      duration: GROW_MS,
      easing: EASE,
      fill: "forwards",
    });
    shrink.onfinish = removeVeil;
  });
}

/**
 * true se il componente si monta sotto il velo mentre si torna da uno spazio:
 * la pagina dev'essere già al suo posto quando il pannello si richiude, quindi
 * le sue animazioni d'ingresso (PageWrapper, FadeIn) partono già finite. Si
 * guarda una volta sola, al montaggio.
 */
export function useArrivedUnderVeil(): boolean {
  const [under] = useState(() => {
    if (typeof document === "undefined") return false;
    const phase = current()?.root.dataset.phase;
    return phase === "leave" || phase === "land";
  });
  return under;
}
