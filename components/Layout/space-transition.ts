"use client";

/**
 * Passaggio fra la web app e uno spazio a tutto schermo (Reglo Aula).
 *
 * Prima si carica, poi si anima: niente che arrivi dopo l'animazione.
 *
 * Ingresso («Reglo Aula» nel menu): sulla voce compaiono i tre puntini e la
 * schermata di adesso si congela in una copia identica (il velo). Sotto si
 * naviga e Aula si carica TUTTA: dati, immagini e font visibili, animazioni
 * d'ingresso finite, DOM fermo. Solo allora un pannello con dentro Aula già
 * completa si allarga dalla voce del menu a tutto schermo (500 ms, easing
 * morbido senza overshoot); a fine corsa il velo sparisce e sotto c'è Aula,
 * identica. Si animano solo transform e opacity (compositor): niente layout
 * durante il movimento.
 *
 * Uscita («Torna a Reglo»): i puntini vanno sul pulsante, Aula si congela nel
 * velo, sotto si torna alla pagina da cui si era entrati e la si aspetta piena;
 * poi il pannello di Aula si richiude dentro il bottone del menu.
 *
 * Il velo è fuori da React, appeso a <body>: sopravvive al cambio di layout.
 * Le copie sono ferme (niente animazioni né transizioni), tranne i puntini di
 * caricamento, che continuano dal punto in cui erano. Niente
 * `prefers-reduced-motion`: le animazioni restano sempre.
 */

const VEIL_ID = "reglo-space-veil";
const STYLE_ID = "reglo-space-veil-style";
const RETURN_KEY = "reglo-aula-return";
const DOTS = '[aria-label="Caricamento"]';
const EASE = "cubic-bezier(0.32, 0.72, 0, 1)";
const GROW_MS = 500;
/** Il testo della voce sfuma via e i puntini entrano (150 ms) prima della copia. */
const DOTS_IN_MS = 180;
const QUIET_MS = 160;
const MAX_WAIT_MS = 5000;
const SAFETY_MS = 15000;
/** Ombra del pannello: a tutto schermo cade fuori dalla finestra, non si anima. */
const SHADOW = "0 24px 64px rgba(0,0,0,0.18), 0 0 0 1px rgba(0,0,0,0.04)";

let safety: ReturnType<typeof setTimeout> | null = null;
/** Rettangolo da cui parte il pannello d'ingresso (la voce del menu). */
let origin: DOMRect | null = null;

/**
 * Trasformazione che porta la pagina intera (origine in alto a sinistra) a
 * stare centrata su `r`, larga quanto `r` (al minimo `minScale`).
 */
function zoomTo(r: DOMRect, minScale: number) {
  const k = Math.max(r.width / innerWidth, minScale);
  const x = r.left + r.width / 2 - (innerWidth * k) / 2;
  const y = r.top + r.height / 2 - (innerHeight * k) / 2;
  return `translate3d(${x}px, ${y}px, 0) scale(${k})`;
}
const IDENTITY = "translate3d(0px, 0px, 0) scale(1)";
const wait = (ms: number) => new Promise<void>((res) => setTimeout(res, ms));
const twoFrames = () => new Promise<void>((res) => requestAnimationFrame(() => requestAnimationFrame(() => res())));

function ensureStyle() {
  if (document.getElementById(STYLE_ID)) return;
  const st = document.createElement("style");
  st.id = STYLE_ID;
  st.textContent = `#${VEIL_ID} *:not(${DOTS} *) { animation: none !important; transition: none !important; caret-color: transparent; }`;
  document.head.appendChild(st);
}

/**
 * Copia ferma di ciò che si vede adesso: i figli di <body> (pagina e portali,
 * es. il menu aperto) con le stesse classi del body, lo scroll della pagina e
 * dei riquadri interni, le testate sticky dove sono ora, i puntini di
 * caricamento allo stesso punto dell'animazione.
 */
function snapshot(): { el: HTMLDivElement; finish: () => void } {
  const box = document.createElement("div");
  box.className = document.body.className;
  Object.assign(box.style, {
    position: "absolute",
    left: `${-scrollX}px`,
    top: `${-scrollY}px`,
    width: `${document.documentElement.clientWidth}px`,
    minHeight: `${innerHeight + scrollY}px`,
    background: "#ffffff",
  });
  const fixes: (() => void)[] = [];
  for (const child of Array.from(document.body.children)) {
    if (child.id === VEIL_ID || /^(SCRIPT|STYLE|LINK|NEXT-ROUTE-ANNOUNCER|TEMPLATE)$/.test(child.tagName)) continue;
    const copy = child.cloneNode(true) as Element;
    box.appendChild(copy);
    const src = [child, ...Array.from(child.querySelectorAll("*"))];
    const dst = [copy, ...Array.from(copy.querySelectorAll("*"))];
    src.forEach((o, i) => {
      const c = dst[i] as HTMLElement | undefined;
      if (!c) return;
      if (o.scrollTop || o.scrollLeft) {
        const { scrollTop, scrollLeft } = o;
        fixes.push(() => {
          c.scrollTop = scrollTop;
          c.scrollLeft = scrollLeft;
        });
      }
      if (o instanceof HTMLCanvasElement && c instanceof HTMLCanvasElement) {
        try {
          c.getContext("2d")?.drawImage(o, 0, 0);
        } catch {
          /* canvas non copiabile: resta com'è */
        }
      }
      if (o.matches(DOTS)) {
        const live = Array.from(o.querySelectorAll<HTMLElement>("*"));
        const twins = Array.from(c.querySelectorAll<HTMLElement>("*"));
        live.forEach((d, k) => {
          const t = d.getAnimations()[0]?.currentTime;
          if (typeof t === "number" && twins[k]) twins[k].style.animationDelay = `${-t}ms`;
        });
      }
      if (o.tagName === "HEADER" || /\bsticky\b/.test(String((o as HTMLElement).className))) {
        if (getComputedStyle(o).position === "sticky") {
          const want = o.getBoundingClientRect().top;
          fixes.push(() => {
            c.style.position = "relative";
            c.style.top = `${want - c.getBoundingClientRect().top}px`;
          });
        }
      }
    });
  }
  return { el: box, finish: () => fixes.forEach((f) => f()) };
}

async function imagesDecoded(root: ParentNode) {
  await Promise.all(
    Array.from(root.querySelectorAll("img")).map((img) => (img.complete ? img.decode().catch(() => undefined) : undefined)),
  );
}

function removeVeil() {
  if (safety) clearTimeout(safety);
  safety = null;
  document.getElementById(VEIL_ID)?.remove();
}

/** Congela la schermata di adesso nel velo (identico, quindi invisibile come passaggio). */
async function freeze(phase: "enter" | "leave") {
  ensureStyle();
  document.getElementById(VEIL_ID)?.remove();
  const veil = document.createElement("div");
  veil.id = VEIL_ID;
  veil.dataset.phase = phase;
  veil.setAttribute("aria-hidden", "true");
  Object.assign(veil.style, {
    position: "fixed",
    inset: "0",
    zIndex: "2147483000",
    overflow: "hidden",
    pointerEvents: "auto",
    opacity: "0",
    background: "#ffffff",
  });
  const layer = document.createElement("div");
  Object.assign(layer.style, {
    position: "absolute",
    left: "0",
    top: "0",
    width: "100vw",
    height: "100vh",
    overflow: "hidden",
    background: "#ffffff",
    transformOrigin: "0 0",
  });
  const shot = snapshot();
  layer.appendChild(shot.el);
  veil.appendChild(layer);
  document.body.appendChild(veil);
  shot.finish();
  await imagesDecoded(veil);
  veil.style.opacity = "1";
  await twoFrames();
  if (safety) clearTimeout(safety);
  safety = setTimeout(removeVeil, SAFETY_MS);
}

/**
 * Entra nello spazio. Chi chiama ha già messo i puntini sulla voce `from`
 * (che resta della stessa misura); `go()` naviga sotto il velo.
 */
export async function enterSpace(from: Element | null, go: () => void) {
  try {
    sessionStorage.setItem(RETURN_KEY, location.pathname + location.search);
  } catch {
    /* storage non disponibile: «Torna a Reglo» porterà all'agenda */
  }
  origin = from?.getBoundingClientRect() ?? null;
  await wait(DOTS_IN_MS); // i puntini sono entrati del tutto prima della copia
  await freeze("enter");
  go();
}

/** Esce dallo spazio: chi chiama ha già messo i puntini sul pulsante. */
export async function leaveSpace(go: () => void) {
  await wait(DOTS_IN_MS);
  await freeze("leave");
  go();
}

const outside = (n: Node | null) => {
  if (!n) return false;
  const el = n instanceof Element ? n : n.parentElement;
  return !el?.closest(`#${VEIL_ID}`);
};

function inViewport(el: Element) {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
}

/** La pagina sotto il velo è tutta pronta: niente che carichi o si muova dopo. */
function pageSettled(lastMutation: number): boolean {
  if (performance.now() - lastMutation < QUIET_MS) return false;
  if (document.querySelector("[data-space-pending]")) return false;
  for (const sk of Array.from(document.querySelectorAll('[data-slot="skeleton"]'))) {
    if (outside(sk) && inViewport(sk)) return false;
  }
  for (const img of Array.from(document.images)) {
    if (outside(img) && inViewport(img) && !img.complete) return false;
  }
  for (const a of document.getAnimations()) {
    if (!outside((a.effect as KeyframeEffect | null)?.target ?? null)) continue;
    const end = a.effect?.getComputedTiming().endTime;
    if (a.playState === "running" && typeof end === "number" && Number.isFinite(end)) return false;
  }
  return true;
}

function finishPageAnimations() {
  for (const a of document.getAnimations()) {
    if (!outside((a.effect as KeyframeEffect | null)?.target ?? null)) continue;
    const end = a.effect?.getComputedTiming().endTime;
    if (typeof end === "number" && Number.isFinite(end)) a.finish();
  }
}

/** Aspetta che la pagina sotto il velo sia tutta pronta (al massimo 5 s). */
function whenSettled(): Promise<void> {
  return new Promise((resolve) => {
    let last = performance.now();
    const mo = new MutationObserver((rs) => {
      if (rs.some((r) => outside(r.target))) last = performance.now();
    });
    mo.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
    const t0 = performance.now();
    void (document.fonts?.ready ?? Promise.resolve()).then(() => {
      const check = () => {
        const late = performance.now() - t0 > MAX_WAIT_MS;
        if (!late && !pageSettled(last)) return void requestAnimationFrame(check);
        mo.disconnect();
        if (late) finishPageAnimations();
        resolve();
      };
      requestAnimationFrame(check);
    });
  });
}

/**
 * La pagina d'arrivo è montata. Entrando (Aula): quando è tutta pronta, un
 * pannello con la sua copia si allarga dalla voce del menu. Uscendo (shell):
 * quando è tutta pronta, il pannello di Aula si richiude in `target` (il
 * bottone del menu). Senza velo (es. tasto indietro) non fa niente.
 */
export async function spaceArrived(target?: Element | null) {
  const veil = document.getElementById(VEIL_ID) as HTMLDivElement | null;
  const phase = veil?.dataset.phase;
  if (!veil || (phase !== "enter" && phase !== "leave")) return;
  veil.dataset.phase = phase === "enter" ? "opening" : "closing";
  await whenSettled();
  if (!veil.isConnected) return;

  if (phase === "enter") {
    // Il pannello: copia di Aula, già completa, che si allarga dalla voce.
    const panel = document.createElement("div");
    const from = origin ? zoomTo(origin, 0.12) : "translate3d(0px, 24px, 0) scale(0.96)";
    Object.assign(panel.style, {
      position: "absolute",
      left: "0",
      top: "0",
      width: "100vw",
      height: "100vh",
      overflow: "hidden",
      background: "#ffffff",
      boxShadow: SHADOW,
      transformOrigin: "0 0",
      transform: from,
      opacity: "0",
      willChange: "transform, opacity",
      visibility: "hidden",
    });
    const shot = snapshot();
    panel.appendChild(shot.el);
    veil.appendChild(panel);
    shot.finish();
    await imagesDecoded(panel);
    await twoFrames();
    panel.style.visibility = "visible";
    const grow = panel.animate([{ transform: from }, { transform: IDENTITY }], {
      duration: GROW_MS,
      easing: EASE,
      fill: "forwards",
    });
    panel.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: "ease-out", fill: "forwards" });
    grow.onfinish = removeVeil;
    return;
  }

  // Uscita: sotto c'è la pagina piena; il pannello di Aula si richiude nel menu.
  veil.style.background = "transparent";
  const layer = veil.firstElementChild as HTMLDivElement;
  Object.assign(layer.style, { boxShadow: SHADOW, willChange: "transform, opacity" });
  const r = target?.getBoundingClientRect();
  const to = r ? zoomTo(r, 0.12) : "translate3d(0px, 24px, 0) scale(0.96)";
  const shrink = layer.animate([{ transform: IDENTITY }, { transform: to }], {
    duration: GROW_MS,
    easing: EASE,
    fill: "forwards",
  });
  layer.animate([{ opacity: 1 }, { opacity: 1, offset: 0.3 }, { opacity: 0 }], {
    duration: GROW_MS,
    easing: "linear",
    fill: "forwards",
  });
  shrink.onfinish = removeVeil;
}

type Prefetcher = { prefetch: (href: string, options?: never) => void };

/** Precarica la pagina intera (dati compresi). `kind: "full"` è il PrefetchKind.FULL dell'app router. */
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
