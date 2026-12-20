"use client";

import React from "react";
import Image from "next/image";

import { sendBroadcastPush } from "@/lib/actions/autoscuole.actions";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

const DEST_OPTIONS = [
  { value: "all", label: "Tutti gli utenti" },
  { value: "STUDENT", label: "Solo Allievi" },
  { value: "INSTRUCTOR", label: "Solo Istruttori" },
  { value: "OWNER", label: "Solo Titolari" },
] as const;

const fieldClass =
  "h-12 w-full rounded-[var(--radius)] border-0 bg-white px-4 text-[16px] font-normal text-foreground shadow-clay-sink outline-none transition-shadow duration-200 focus:shadow-clay-focus";

/**
 * "Invia comunicato" dal menu hamburger (stile proto): notifica push broadcast
 * agli utenti dell'autoscuola — usa la sendBroadcastPush esistente.
 */
export function ComunicatoDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const toast = useFeedbackToast();
  const [dest, setDest] = React.useState<string>("all");
  const [titolo, setTitolo] = React.useState("");
  const [messaggio, setMessaggio] = React.useState("");
  const [sending, setSending] = React.useState(false);
  const [sent, setSent] = React.useState(false);

  const destLabel = DEST_OPTIONS.find((o) => o.value === dest)?.label ?? "Tutti gli utenti";
  const canSend = Boolean(titolo.trim() && messaggio.trim()) && !sending;

  const handleOpenChange = (next: boolean) => {
    onOpenChange(next);
    if (!next) {
      // reset alla chiusura
      setTimeout(() => {
        setSent(false);
        setTitolo("");
        setMessaggio("");
        setDest("all");
      }, 250);
    }
  };

  const handleSend = async () => {
    if (!canSend) return;
    setSending(true);
    const res = await sendBroadcastPush({
      title: titolo.trim(),
      body: messaggio.trim(),
      role: dest === "all" ? null : (dest as "OWNER" | "INSTRUCTOR" | "STUDENT"),
    });
    setSending(false);
    if (!res.success) {
      toast.error({ description: res.message ?? "Errore invio comunicato." });
      return;
    }
    const d = res.data!;
    if (d.failed) {
      toast.error({
        description: `${d.targeted} destinatari, ${d.sent} ricevute, ${d.failed} fallite.`,
      });
    }
    setSent(true);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-[520px]">
        {!sent ? (
          <>
            <DialogHeader>
              <DialogTitle>Invia comunicato</DialogTitle>
            </DialogHeader>
            <p className="text-sm font-normal leading-[1.45] text-[#6a6a6a]">
              Una notifica agli utenti della tua autoscuola.
            </p>
            <div className="space-y-4">
              <div>
                <div className="mb-2 text-[14px] font-normal text-[#222222]">Destinatari</div>
                <Select value={dest} onValueChange={setDest}>
                  <SelectTrigger className="h-12 w-full text-[16px] font-normal">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {DEST_OPTIONS.map((o) => (
                      <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <div className="mb-2 text-[14px] font-normal text-[#222222]">Titolo</div>
                <input
                  value={titolo}
                  onChange={(e) => setTitolo(e.target.value)}
                  placeholder="Titolo notifica"
                  maxLength={80}
                  className={fieldClass}
                />
              </div>
              <div>
                <div className="mb-2 text-[14px] font-normal text-[#222222]">Messaggio</div>
                <textarea
                  value={messaggio}
                  onChange={(e) => setMessaggio(e.target.value)}
                  placeholder="Corpo del messaggio"
                  maxLength={300}
                  className={cn(fieldClass, "h-auto min-h-[104px] resize-none py-3 leading-[1.5]")}
                />
              </div>
            </div>
            <DialogFooter>
              <Button
                type="button"
                onClick={handleSend}
                disabled={!canSend && !sending}
                loading={sending}
                className="h-12 min-w-[160px] px-6 text-base"
              >
                Invia notifica
              </Button>
            </DialogFooter>
          </>
        ) : (
          <div className="flex flex-col items-center px-2 pb-4 pt-6 text-center">
            <Image
              src="/images/menu/bell-gold.png"
              alt=""
              width={96}
              height={96}
              className="mx-auto mb-5 block h-24 w-24 object-contain"
            />
            <DialogTitle className="mb-2 text-[22px] font-semibold tracking-[-0.3px] text-[#222222]">
              Comunicato inviato
            </DialogTitle>
            <p className="text-base font-normal leading-[1.5] text-[#6a6a6a]">
              Inviato a <span className="text-[#222222]">{destLabel}</span>.
            </p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
