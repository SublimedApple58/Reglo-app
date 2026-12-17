"use client";

import { useCallback, useRef } from "react";

/**
 * Lo stato del quiz si rilegge ogni 1,5 s e ogni volta il server firma di nuovo
 * l'URL delle figure: cambiando src l'immagine ricomincia a caricarsi e non si
 * vede mai. Si tiene il primo URL ricevuto per ogni domanda (le firme durano ore).
 */
export function useStableImage() {
  const seen = useRef(new Map<string, string>());
  return useCallback((q: { id: string; imageUrl: string | null }) => {
    if (!q.imageUrl) return null;
    if (!seen.current.has(q.id)) seen.current.set(q.id, q.imageUrl);
    return seen.current.get(q.id)!;
  }, []);
}
