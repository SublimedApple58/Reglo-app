import type { ReactNode } from "react";
import { redirect } from "next/navigation";

/**
 * Round pre-seed: l'outreach agli investitori. Dati riservati: l'accesso è
 * protetto dal layout del backoffice (`requireGlobalAdmin`) e ogni action lo
 * ripete; nessun endpoint pubblico.
 *
 * SEZIONE SPENTA dal 2026-11-30 (richiesta di Gabriele, ok di Tiziano): tutte
 * le pagine sotto /backoffice/round rimandano alla home del backoffice.
 * Codice, azioni e dati restano: per riaccenderla metti `SECTION_OFF` a
 * `false` e rimetti la voce in `BackofficeHeader.tsx`.
 */
const SECTION_OFF: boolean = true;

export const dynamic = "force-dynamic";

export default async function RoundLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  if (SECTION_OFF) {
    const { locale } = await params;
    redirect(`/${locale}/backoffice`);
  }

  return <div className="mx-auto max-w-[1080px] overflow-hidden px-4 pb-24 pt-10 sm:px-6 md:pt-14">{children}</div>;
}
