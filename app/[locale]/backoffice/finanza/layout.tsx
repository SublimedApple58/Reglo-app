import type { ReactNode } from "react";
import { redirect } from "next/navigation";

import { FinanceTabs } from "@/components/pages/Backoffice/finance/FinanceTabs";

/**
 * Sezione Finanza del backoffice (REG-413): i conti di Reglo. L'accesso è
 * già protetto dal layout del backoffice (`requireGlobalAdmin`).
 *
 * SEZIONE SPENTA dal 2026-11-30 (richiesta di Gabriele, ok di Tiziano): tutte
 * le pagine sotto /backoffice/finanza rimandano alla home del backoffice.
 * Codice, azioni e dati restano: per riaccenderla metti `SECTION_OFF` a
 * `false` e rimetti la voce in `BackofficeHeader.tsx`.
 */
const SECTION_OFF: boolean = true;

export default async function FinanceLayout({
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

  return (
    <div className="mx-auto max-w-7xl px-4 pb-16 pt-8 lg:px-6">
      <div className="mb-5">
        <h1 className="text-[26px] font-semibold tracking-[-0.01em] text-[#111111]">Finanza</h1>
        <p className="mt-1 text-sm text-[#71717a]">
          Entrate, uscite e previsioni di Reglo · importi IVA inclusa
        </p>
      </div>
      <FinanceTabs />
      {children}
    </div>
  );
}
