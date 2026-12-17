import type { ReactNode } from "react";
import { AulaBase } from "@/components/aula-v2/base";

// Anteprime di Aula v2 (fase 2): si tolgono in fase 6.
export default function AulaPreviewLayout({ children }: { children: ReactNode }) {
  return <AulaBase base="/it/aula/anteprima">{children}</AulaBase>;
}
