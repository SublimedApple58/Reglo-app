"use client";

import * as React from "react";

/**
 * La forma dell'ultima volta (quante righe, se c'era la striscia in alto…), così
 * lo skeleton ha già le misure della pagina che arriva. È una comodità del
 * browser: senza, si usa la forma di partenza. Solo numeri e sì/no, mai dati.
 */
const key = (name: string) => `reglo:shape:${name}`;

export function rememberShape(name: string, shape: Record<string, number | boolean>) {
  try {
    window.localStorage.setItem(key(name), JSON.stringify(shape));
  } catch {
    // memoria non disponibile: resta la forma di partenza
  }
}

export function useShape<T extends Record<string, number | boolean>>(name: string, initial: T): T {
  // il server non conosce la forma: si legge prima del primo disegno
  const [shape, setShape] = React.useState(initial);
  React.useLayoutEffect(() => {
    try {
      const raw = window.localStorage.getItem(key(name));
      if (raw) setShape((s) => ({ ...s, ...(JSON.parse(raw) as Partial<T>) }));
    } catch {
      // idem
    }
  }, [name]);
  return shape;
}
