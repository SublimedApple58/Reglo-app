"use client";

import React from "react";
import Image from "next/image";
import { useRouter, usePathname } from "next/navigation";
import { Check } from "lucide-react";

import { sendSupportMessage } from "@/lib/actions/support.actions";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Stato "Segretaria AI non ancora attivata sull'autoscuola" (feature flag off),
 * condiviso tra la pagina Segretaria e il pane Impostazioni. Stesso linguaggio
 * dell'onboarding linea del proto: icona 3D, pitch, CTA. La CTA invia una
 * richiesta reale al team Reglo tramite la chat del centro assistenza.
 */
export function VoiceInactiveState({ hideTitle }: { hideTitle?: boolean } = {}) {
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

  // Piano ui/009: sul desktop due colonne, a sinistra cosa fa e la CTA, a destra una chiamata d'esempio.
  return (
    <div
      className={cn(
        "grid gap-10 px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)] lg:gap-16 lg:px-0",
        // nella pagina sta al centro della finestra; dentro le Impostazioni parte subito sotto il titolo
        hideTitle ? "items-start py-2" : "min-h-[55vh] items-center py-10",
      )}
    >
      <div className="flex flex-col items-center text-center lg:items-start lg:text-left">
        <Image
          src="/images/nav/segretaria-3d.png"
          alt=""
          width={96}
          height={96}
          className="mb-5 select-none object-contain"
        />
        {hideTitle ? null : <h2 className="text-[32px] font-semibold leading-9 tracking-[-0.6px] text-ink">Segretaria</h2>}
        <p className="mt-2 max-w-[420px] text-[18px] leading-6 text-ink-2 [text-wrap:pretty]">
          Risponde al telefono al posto tuo, 24 ore su 24.
        </p>
        {sent ? (
          <div className="mt-6 flex flex-col items-center lg:items-start">
            <div className="flex items-center gap-2.5">
              <Check className="size-4 text-[#222222]" strokeWidth={2.2} />
              <span className="text-base font-normal text-[#222222]">
                Richiesta inviata! Il team Reglo ti ricontatterà a breve.
              </span>
            </div>
            <Button type="button" variant="secondary" size="sm" onClick={() => router.push(assistenzaUrl)} className="mt-4">
              Apri il centro assistenza
            </Button>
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
      <ExampleCall />
    </div>
  );
}

/** Una chiamata d'esempio, come la vedrebbe il titolare nella Segretaria accesa. */
function ExampleCall() {
  const lines: Array<{ who: "caller" | "ai"; text: string }> = [
    { who: "caller", text: "Buongiorno, vorrei prenotare una guida per giovedì pomeriggio." },
    { who: "ai", text: "Certo. Giovedì alle 15:00 c'è posto con Luca. Gliela segno?" },
    { who: "caller", text: "Perfetto, grazie." },
  ];
  return (
    <div className="hidden rounded-card bg-white p-6 shadow-[var(--shadow-v2-card)] lg:block" aria-hidden>
      <div className="flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-full bg-tile">
          <Image src="/images/nav/segretaria-3d.png" alt="" width={28} height={28} className="object-contain" />
        </span>
        <div className="min-w-0">
          <div className="text-[16px] leading-5 text-ink">Giulia Rossi</div>
          <div className="text-[14px] leading-[18px] text-ink-2">Oggi · 9:42</div>
        </div>
      </div>
      <div className="mt-5 flex flex-col gap-2">
        {lines.map((l, i) => (
          <div
            key={i}
            className={
              l.who === "ai"
                ? "max-w-[85%] self-end rounded-[18px] bg-[#222222] px-4 py-2.5 text-[15px] leading-5 text-white"
                : "max-w-[85%] self-start rounded-[18px] bg-[#f2f2f2] px-4 py-2.5 text-[15px] leading-5 text-ink"
            }
          >
            {l.text}
          </div>
        ))}
      </div>
      <div className="mt-5 flex items-center gap-2.5 border-t border-line pt-4 text-[15px] leading-5 text-ink">
        <Check className="size-4" strokeWidth={2.2} />
        Guida prenotata · giovedì 15:00 con Luca
      </div>
    </div>
  );
}
