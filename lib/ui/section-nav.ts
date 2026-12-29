"use client";

import * as React from "react";

/**
 * Sezioni principali e secondarie della web app (Tiziano, 23/12/2026).
 *
 * Principali (Agenda, Allievi, Road, Segretaria e le tab del consorzio): hanno
 * la testata. Secondarie (Impostazioni, Utenti, Ore guida, Centro assistenza):
 * tutto schermo, in alto a destra solo «Fatto», che riporta all'ultima
 * schermata principale (indirizzo e scorrimento) o, se non si sa, all'Agenda.
 *
 * Una pagina secondaria nuova si aggiunge a `SECONDARY_PAGES`: testata,
 * «Fatto» e transizione arrivano da `AutoscuoleShell`.
 */
const SECONDARY_PAGES = ["utenti", "ore-guida", "assistenza"];
const SECONDARY_TABS = ["settings", "disponibilita", "payments"];

/** Uscita del contenuto di prima e entrata di quello nuovo (ms, solo opacità). */
export const SECTION_OUT_MS = 110;
export const SECTION_IN_MS = 200;
/** Se la pagina non arriva, il contenuto di prima torna visibile. */
const PENDING_TIMEOUT_MS = 8000;
const RETURN_KEY = "reglo-main-return";

export type SectionKind = "main" | "secondary";

export function sectionKind(pathname: string, search: string): SectionKind {
  const sub = pathname.match(/\/user\/autoscuole(?:\/([^/]+))?\/?$/);
  if (!sub) return "main";
  if (sub[1]) return SECONDARY_PAGES.includes(sub[1]) ? "secondary" : "main";
  return SECONDARY_TABS.includes(new URLSearchParams(search).get("tab") ?? "") ? "secondary" : "main";
}

/* ── ritorno ── */

type Return = { href: string; y: number };
let last: Return | null = null;

function saveReturn(next: Return) {
  last = next;
  try {
    sessionStorage.setItem(RETURN_KEY, JSON.stringify(next));
  } catch {
    /* storage non disponibile: resta la memoria del modulo */
  }
}

/** Ricorda l'ultima schermata principale (le secondarie non contano). */
export function rememberMain(pathname: string, search: string) {
  if (sectionKind(pathname, search) === "main") saveReturn({ href: `${pathname}${search}`, y: 0 });
}

export function mainReturn(fallback: string): Return {
  if (last) return last;
  try {
    const v = JSON.parse(sessionStorage.getItem(RETURN_KEY) ?? "null") as Return | null;
    if (v && typeof v.href === "string" && v.href.startsWith("/") && !v.href.startsWith("//")) {
      return { href: v.href, y: Number(v.y) || 0 };
    }
  } catch {
    /* niente */
  }
  return { href: fallback, y: 0 };
}

/* ── passaggio in corso ── */

type Pending = { kind: SectionKind; path: string; y: number };
let pending: Pending | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function setPending(next: Pending | null) {
  clearTimeout(timer);
  pending = next;
  if (next) timer = setTimeout(() => setPending(null), PENDING_TIMEOUT_MS);
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

export function usePendingSection() {
  return React.useSyncExternalStore(
    subscribe,
    () => pending,
    () => null,
  );
}

/* ── copertura delle Impostazioni ── */

/**
 * Aprire le Impostazioni smonta la schermata di prima e ne monta una pesante:
 * il lavoro tiene fermo il thread per qualche decimo. Al tocco entra quindi lo
 * skeleton totale, disegnato dal guscio e animato dal compositor, e resta sopra
 * finché la pagina è pronta: poi se ne va con una sola dissolvenza.
 */
type Cover = { pane: string; leaving: boolean };
let cover: Cover | null = null;
let coverTimer: ReturnType<typeof setTimeout> | undefined;
/** Durata della dissolvenza skeleton → pagina. */
export const COVER_OUT_MS = 240;

function setCover(next: Cover | null) {
  clearTimeout(coverTimer);
  cover = next;
  if (next) coverTimer = next.leaving ? setTimeout(() => setCover(null), COVER_OUT_MS + 20) : setTimeout(releaseSettingsCover, PENDING_TIMEOUT_MS);
  listeners.forEach((l) => l());
}

/** Le Impostazioni sono montate e il riquadro ha i suoi dati. */
export function releaseSettingsCover() {
  if (cover && !cover.leaving) setCover({ ...cover, leaving: true });
}

export function useSettingsCover() {
  return React.useSyncExternalStore(
    subscribe,
    () => cover,
    () => null,
  );
}

/** Il riquadro da coprire se l'indirizzo apre le Impostazioni. */
export function settingsPaneOf(pathname: string, search: string): string | null {
  const params = new URLSearchParams(search);
  if (!/\/user\/autoscuole\/?$/.test(pathname) || params.get("tab") !== "settings") return null;
  return params.get("pane") ?? "profilo";
}

/** La pagina chiesta è a schermo: chiude il passaggio e dice a che altezza scorrere. */
export function sectionArrived(pathname: string, search: string): { y: number } | null {
  if (!pending || pending.path !== pathname || pending.kind !== sectionKind(pathname, search)) return null;
  const { y } = pending;
  setPending(null);
  return { y };
}

/** Torna all'altezza di prima appena la pagina è abbastanza lunga (al massimo 1,5 s, o finché la persona non scorre). */
export function restoreScroll(y: number) {
  const until = performance.now() + 1500;
  let stop = false;
  const cancel = () => {
    stop = true;
  };
  window.addEventListener("wheel", cancel, { once: true, passive: true });
  window.addEventListener("touchstart", cancel, { once: true, passive: true });
  window.addEventListener("keydown", cancel, { once: true });
  const step = () => {
    const tall = document.documentElement.scrollHeight - window.innerHeight >= y;
    if (!stop && tall) window.scrollTo(0, y);
    if (!stop && !tall && performance.now() < until) return requestAnimationFrame(step);
    window.removeEventListener("wheel", cancel);
    window.removeEventListener("touchstart", cancel);
    window.removeEventListener("keydown", cancel);
  };
  step();
}

type Router = {
  push: (href: string, options?: { scroll?: boolean }) => void;
  replace: (href: string, options?: { scroll?: boolean }) => void;
};

/**
 * Cambia sezione: la testata reagisce subito, il contenuto esce e la pagina
 * nuova entra in dissolvenza. Fra le tab della stessa pagina si scrive solo
 * l'indirizzo, senza giro sul server (Next aggiorna `useSearchParams`).
 */
export function goToSection(router: Router, href: string, y = 0) {
  const url = new URL(href, window.location.origin);
  const kind = sectionKind(url.pathname, url.search);
  const { pathname, search } = window.location;
  if (sectionKind(pathname, search) === "main") saveReturn({ href: `${pathname}${search}`, y: window.scrollY });
  if (url.pathname === pathname && url.search === search) {
    // ripensamento prima che la pagina arrivi
    if (pending) {
      setPending(null);
      releaseSettingsCover();
      router.replace(href, { scroll: false });
    }
    return;
  }
  const mine: Pending = { kind, path: url.pathname, y };
  setPending(mine);
  const pane = settingsPaneOf(url.pathname, url.search);
  if (pane) setCover({ pane, leaving: false });
  else releaseSettingsCover();
  if (url.pathname === pathname) {
    setTimeout(() => {
      if (pending === mine) window.history.pushState(null, "", href);
    }, SECTION_OUT_MS);
  } else {
    router.push(href, { scroll: y === 0 });
  }
}
