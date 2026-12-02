"use client";

import * as React from "react";
import * as PopoverPrimitive from "@radix-ui/react-popover";
import { motion } from "motion/react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { PaymentHistoryEvent, PaymentHistoryKind } from "@/lib/autoscuole/payment-history";

/**
 * REG-637 — "quando e da chi" sullo stato pagamento di una guida, nel tab
 * Guide del dettaglio allievo. Dal REG-824 la riga la disegna `LessonPayment`
 * (student-lessons-ui): qui restano i dati e lo storico.
 *
 * - `paymentTrailSummary`: l'ultimo gesto («Segnata pagata», quando, chi) e se
 *   racconta lo stato ATTUALE: se dopo l'ultimo gesto la guida è cambiata da
 *   sola (annullo, penale) la riga tacerebbe il vero e va nascosta.
 * - `PaymentHistoryLink`: con almeno 2 eventi, «Storico» apre la timeline.
 * - Guide senza storico (segnate prima di REG-637): niente, come prima.
 */

const KIND_LABEL: Record<PaymentHistoryKind, string> = {
  paid: "Segnata pagata",
  unpaid: "Segnata da pagare",
  cleared: "Stato pagamento rimosso",
  credit_applied: "Coperta da credito",
  credit_refunded: "Credito restituito",
};

const KIND_DOT: Record<PaymentHistoryKind, string> = {
  paid: "bg-[#1a7f50]",
  unpaid: "bg-[#c9a200]",
  cleared: "bg-[#b0b0b0]",
  credit_applied: "bg-[#7c3aed]",
  credit_refunded: "bg-[#b0b0b0]",
};

const ROME = "Europe/Rome";

const formatWhen = (iso: string, withYear: boolean) => {
  const d = new Date(iso);
  const day = new Intl.DateTimeFormat("it-IT", {
    day: "numeric",
    month: "short",
    ...(withYear ? { year: "numeric" } : {}),
    timeZone: ROME,
  }).format(d);
  const time = new Intl.DateTimeFormat("it-IT", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: ROME,
  }).format(d);
  return { day: day.replace(".", ""), time };
};

const romeYear = (d: Date) =>
  new Intl.DateTimeFormat("it-IT", { year: "numeric", timeZone: ROME }).format(d);

/** L'ultimo gesto è ancora vero? Altrimenti la riga mentirebbe. */
export const lastEventMatchesState = (
  event: PaymentHistoryEvent,
  state: { manualPaymentStatus: string | null; creditApplied: boolean },
) => {
  switch (event.kind) {
    case "paid":
      return state.manualPaymentStatus === "paid" && !state.creditApplied;
    case "unpaid":
      return state.manualPaymentStatus === "unpaid" && !state.creditApplied;
    case "cleared":
      return state.manualPaymentStatus == null && !state.creditApplied;
    case "credit_applied":
      return state.creditApplied;
    case "credit_refunded":
      return !state.creditApplied;
  }
};

/**
 * REG-824 — l'ultimo gesto a parole, per la riga «Pagamento» della guida
 * aperta. `current` = racconta lo stato attuale (vedi lastEventMatchesState).
 */
export function paymentTrailSummary(
  history: PaymentHistoryEvent[] | undefined,
  state: { manualPaymentStatus: string | null; creditApplied: boolean },
) {
  if (!history?.length) return null;
  const last = history[0];
  const thisYear = romeYear(new Date());
  const when = formatWhen(last.at, romeYear(new Date(last.at)) !== thisYear);
  return {
    kind: last.kind,
    label: KIND_LABEL[last.kind],
    day: when.day,
    time: when.time,
    actorName: last.actorName ?? null,
    current: lastEventMatchesState(last, state),
    count: history.length,
  };
}

/** «Storico» come link di testo: apre la timeline completa (solo con almeno 2 eventi). */
export function PaymentHistoryLink({
  history,
  lessonLabel,
  className,
}: {
  history: PaymentHistoryEvent[] | undefined;
  lessonLabel: string;
  className?: string;
}) {
  if (!history || history.length < 2) return null;
  return (
    <PaymentHistoryPopover
      history={history}
      lessonLabel={lessonLabel}
      thisYear={romeYear(new Date())}
      plainClassName={className}
    />
  );
}

function PaymentHistoryPopover({
  history,
  lessonLabel,
  thisYear,
  plainClassName,
}: {
  history: PaymentHistoryEvent[];
  lessonLabel: string;
  thisYear: string;
  /** Classe del link di solo testo che apre lo storico. */
  plainClassName?: string;
}) {
  const [open, setOpen] = React.useState(false);
  return (
    <PopoverPrimitive.Root open={open} onOpenChange={setOpen}>
      <PopoverPrimitive.Trigger asChild>
        <button type="button" data-testid="lesson-payment-history-trigger" className={plainClassName}>
          Storico
        </button>
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          side="bottom"
          align="end"
          sideOffset={8}
          collisionPadding={12}
          data-testid="lesson-payment-history"
          // z-[210]: sopra il DetailPanel del dettaglio allievo (z-[200]).
          className="z-[210] w-[312px] origin-[var(--radix-popover-content-transform-origin)] rounded-[16px] border border-[#ebebeb] bg-white shadow-[0_18px_48px_rgba(0,0,0,0.14)] outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95"
        >
          <div className="flex items-start justify-between gap-3 px-4 pb-3 pt-4">
            <div className="min-w-0">
              <div className="text-[15px] font-semibold leading-tight tracking-[-0.15px] text-[#222222]">
                Storico pagamento
              </div>
              <div className="mt-1 truncate text-[12.5px] text-[#6a6a6a]">{lessonLabel}</div>
            </div>
            <PopoverPrimitive.Close
              aria-label="Chiudi"
              className="-mr-1 -mt-1 flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#8a8a8a] transition-colors hover:bg-[#f2f2f2] hover:text-[#222222]"
            >
              <X className="size-4" strokeWidth={2.2} />
            </PopoverPrimitive.Close>
          </div>
          <div className="h-px bg-[#f0f0f0]" />
          <ol className="max-h-[320px] overflow-y-auto px-4 py-3">
            {history.map((event, i) => {
              const when = formatWhen(event.at, romeYear(new Date(event.at)) !== thisYear);
              const latest = i === 0;
              const lastItem = i === history.length - 1;
              return (
                <motion.li
                  key={event.id}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.22, delay: 0.04 + i * 0.035, ease: [0.22, 1, 0.36, 1] }}
                  className="relative grid grid-cols-[14px_1fr] gap-x-3"
                >
                  <span className="relative flex justify-center">
                    <span
                      aria-hidden
                      className={cn(
                        "relative z-[1] mt-[5px] size-2 rounded-full",
                        latest ? KIND_DOT[event.kind] : "border-[1.5px] border-[#cfcfcf] bg-white",
                        latest && "ring-[3px] ring-white",
                      )}
                    />
                    {!lastItem && (
                      <span aria-hidden className="absolute bottom-[-6px] top-[15px] w-px bg-[#ececec]" />
                    )}
                  </span>
                  <div className={cn("min-w-0", !lastItem && "pb-3.5")}>
                    <div
                      className={cn(
                        "text-[13.5px] leading-[18px]",
                        latest ? "font-semibold text-[#222222]" : "font-medium text-[#3d3d3d]",
                      )}
                    >
                      {KIND_LABEL[event.kind]}
                    </div>
                    <div className="mt-0.5 truncate text-[12px] leading-[17px] text-[#6a6a6a]">
                      <span className="tabular-nums">
                        {when.day} · {when.time}
                      </span>
                      {event.actorName && (
                        <>
                          <span aria-hidden className="mx-1 text-[#c4c4c4]">·</span>
                          {event.actorName}
                        </>
                      )}
                    </div>
                  </div>
                </motion.li>
              );
            })}
          </ol>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
