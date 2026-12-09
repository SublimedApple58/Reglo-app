import type { Metadata } from "next";

import { guardianPageState, resolveGuardianLink } from "@/lib/autoscuole/enrollment/guardian-page-service";

import { EndState } from "./end-state";
import { GuardianFlow } from "./guardian-flow";

/**
 * REG-861 — pagina del genitore aperta dal link che l'allievo gli condivide (REG-860): conferma i
 * suoi dati, fotografa il documento e lo scrive a mano (niente AI, scelta 7.7),
 * poi firma contratto e privacy con la casella di conferma. Pubblica (niente login): la
 * protegge il token nell'URL, di cui il server tiene solo l'impronta. Vale solo
 * a modulo Gestionale acceso e finché l'allievo è minorenne.
 */
export const metadata: Metadata = {
  title: "Reglo",
  robots: { index: false, follow: false, nocache: true },
};
export const dynamic = "force-dynamic";

export default async function GuardianLinkPage({ params }: { params: Promise<{ locale: string; token: string }> }) {
  const { token } = await params;
  const link = await resolveGuardianLink(token);
  if (link.status !== "open") {
    return (
      <EndState
        state={link.status}
        school={link.status === "invalid" ? null : link.school}
        student={link.status === "invalid" ? null : link.student}
        parent={link.status === "invalid" ? null : link.parent}
        complete={link.status === "completed" ? link.complete : undefined}
      />
    );
  }
  return <GuardianFlow token={token} parent={link.parent} initial={await guardianPageState(link)} />;
}
