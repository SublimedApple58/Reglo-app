"use client";

import React from "react";
import Image from "next/image";
import { useRouter, usePathname } from "next/navigation";
import { Check } from "lucide-react";

import { sendSupportMessage } from "@/lib/actions/support.actions";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { Button } from "@/components/ui/button";

/**
 * Stato "Segretaria AI non ancora attivata sull'autoscuola" (feature flag off),
 * condiviso tra la pagina Segretaria e il pane Impostazioni. Stesso linguaggio
 * dell'onboarding linea del proto: icona 3D, pitch, CTA. La CTA invia una
 * richiesta reale al team Reglo tramite la chat del centro assistenza.
 */
export function VoiceInactiveState() {
  const toast = useFeedbackToast();
  const router = useRouter();
  const pathname = usePathname() ?? "";

  const [sending, setSending] = React.useState(false);
  const [sent, setSent] = React.useState(false);

  // Funziona sia da /user/autoscuole (overlay impostazioni) sia da /user/autoscuole/voice.
  const assistenzaUrl = `${pathname.replace(/\/voice\/?$/, "")}/assistenza`;

  const requestActivation = async () => {
    if (sending) return;
    setSending(true);
    const res = await sendSupportMessage({
      body: "Vorrei attivare la Segretaria AI sulla mia autoscuola. Potete ricontattarmi per l'attivazione?",
    });
    setSending(false);
    if (!res.success) {
      toast.error({ description: res.message ?? "Impossibile inviare la richiesta." });
      return;
    }
    setSent(true);
  };

  return (
    <div className="flex min-h-[55vh] flex-col items-center justify-center px-6 py-10 text-center">
      <Image
        src="/images/nav/segretaria-3d.png"
        alt=""
        width={128}
        height={128}
        className="mb-5 select-none object-contain"
      />
      <div className="text-t-title text-ink">Segretaria</div>
      <div className="mt-2 max-w-[460px] text-[16px] leading-[22px] text-ink-2 [text-wrap:pretty]">
        Risponde al telefono al posto tuo, 24 ore su 24.
      </div>
      {sent ? (
        <div className="mt-6 flex flex-col items-center">
          <div className="flex items-center gap-2.5">
            <Check className="size-4 text-[#222222]" strokeWidth={2.2} />
            <span className="text-base font-normal text-[#222222]">
              Richiesta inviata! Il team Reglo ti ricontatterà a breve.
            </span>
          </div>
          <button
            type="button"
            onClick={() => router.push(assistenzaUrl)}
            className="mt-4 cursor-pointer text-sm font-semibold text-foreground underline decoration-1 underline-offset-2 hover:decoration-2"
          >
            Apri il centro assistenza
          </button>
        </div>
      ) : (
        <Button
          type="button"
          size="bare"
          onClick={requestActivation}
          loading={sending}
          className="mt-6 px-[26px] py-3 text-[15px]"
        >
          Richiedi attivazione
        </Button>
      )}
    </div>
  );
}
