"use client";

import { createContext, useContext, useEffect, type ReactNode } from "react";
import { revealWhenReady } from "@/components/Layout/space-transition";

const AulaBaseContext = createContext("/it/aula");

/** Percorso di base di Aula (`/<lingua>/aula`), dato dal layout. */
export function AulaBase({ base, children }: { base: string; children: ReactNode }) {
  // Entrando dal menu della web app: la schermata di caricamento sfuma ad Aula pronta.
  useEffect(() => {
    revealWhenReady();
  }, []);
  return <AulaBaseContext.Provider value={base}>{children}</AulaBaseContext.Provider>;
}

export const useAulaBase = () => useContext(AulaBaseContext);
