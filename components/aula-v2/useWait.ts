"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

/**
 * Attesa dei bottoni di Aula (correzione di Tiziano, 29/12/2026): ogni bottone che fa attendere qualcosa mostra i tre
 * puntini (`Button busy`) dal clic fino all'arrivo, e non riparte con un secondo clic.
 *
 * Tutto gira in una transizione di React: `busy` resta acceso finché la chiamata finisce E la pagina d'arrivo è
 * montata (il `router.push` fatto dentro, anche dopo un `await`, si lega alla stessa transizione). Così i puntini non
 * si spengono più fra la risposta dell'API e la pagina nuova, che era il momento del «clicco e non succede nulla».
 *
 * `busy` = la chiave del bottone in attesa (più bottoni nella stessa vista), oppure null.
 */
export function useWait() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [key, setKey] = useState<string | null>(null);
  // Blocca il secondo clic prima ancora che React ridisegni il bottone coi puntini.
  const lock = useRef(false);

  useEffect(() => {
    if (!pending) lock.current = false;
  }, [pending]);

  /** Esegue `fn` coi puntini sul bottone `k`. Gli errori li gestisce `fn`: qui si scrivono solo in console. */
  const run = useCallback((k: string, fn: () => unknown) => {
    if (lock.current) return;
    lock.current = true;
    setKey(k);
    startTransition(async () => {
      try {
        await fn();
      } catch (e) {
        console.error(e);
      }
    });
  }, []);

  /** Porta a `href` coi puntini sul bottone `k` finché la pagina non è arrivata. */
  const go = useCallback((k: string, href: string, replace = false) => run(k, () => (replace ? router.replace(href) : router.push(href))), [run, router]);

  const busy = pending ? key : null;

  /** Per `Button`, `Row`, `RowCard`: `{...wait.nav(href)}` = puntini su quel bottone finché la pagina non arriva. */
  const nav = (href: string) => ({ busy: busy === href, onClick: () => go(href, href) });

  return { busy, run, go, nav, router };
}
