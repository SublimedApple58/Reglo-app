"use client";

import React from "react";
import { useParams } from "next/navigation";
import { Check } from "lucide-react";

import { cn } from "@/lib/utils";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { activateCompanyMaintenance } from "@/lib/actions/maintenance.actions";
import { confirmsCompanyName, type MaintenanceScope } from "@/lib/maintenance";

const SCOPE_OPTIONS: Array<{ value: MaintenanceScope; title: string; body: string }> = [
  {
    value: "OWNER_ONLY",
    title: "Solo te",
    body: "Web e app del titolare. Istruttori e allievi continuano a usare l'app.",
  },
  {
    value: "EVERYONE",
    title: "Tutti",
    body: "Anche istruttori e allievi. Si fermano promemoria, WhatsApp e segreteria.",
  },
];

/**
 * REG-773 — riga «Modalità manutenzione» in fondo a Informazioni aziendali, con
 * il dialogo di conferma (ambito + nome dell'autoscuola scritto). È un'azione
 * che il titolare non può annullare: lo sblocco lo fa solo il backoffice.
 * Vedi docs/features/maintenance-mode.md.
 */
export function MaintenanceSection({ companyName }: { companyName: string }) {
  const toast = useFeedbackToast();
  const params = useParams<{ locale?: string }>();
  const [open, setOpen] = React.useState(false);
  const [scope, setScope] = React.useState<MaintenanceScope>("OWNER_ONLY");
  const [typed, setTyped] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  const confirmed = confirmsCompanyName(typed, companyName);

  const reset = () => {
    setScope("OWNER_ONLY");
    setTyped("");
  };

  const handleConfirm = async () => {
    if (!confirmed || saving) return;
    setSaving(true);
    const res = await activateCompanyMaintenance({ scope, confirmName: typed });
    if (!res.success) {
      setSaving(false);
      toast.error({ description: res.message ?? "Non è stato possibile attivare la manutenzione." });
      return;
    }
    // Da qui ogni richiesta è bloccata: si va alla schermata dedicata.
    const locale = params?.locale ?? "it";
    window.location.assign(`/${locale}/manutenzione`);
  };

  return (
    <>
      <div className="py-6">
        <div className="flex w-full items-center justify-between gap-6">
          <div className="min-w-0">
            <p className="text-base font-normal text-[#222222]">Modalità manutenzione</p>
            <p className="mt-1 text-sm font-normal text-[#6a6a6a]">
              Blocca subito l&apos;accesso all&apos;account. Solo Reglo può riattivarlo.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="shrink-0 cursor-pointer whitespace-nowrap text-sm font-semibold text-[#222222] underline underline-offset-2 hover:decoration-2"
          >
            Attiva
          </button>
        </div>
      </div>

      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (saving) return;
          setOpen(next);
          if (!next) reset();
        }}
      >
        <DialogContent className="max-w-[520px] gap-0">
          <DialogHeader>
            <DialogTitle>Metti in manutenzione</DialogTitle>
          </DialogHeader>
          <DialogDescription className="mt-5 text-[16px] leading-[1.5] text-[#222222]">
            L&apos;account si blocca subito. Nessun dato viene cancellato, ma{" "}
            <span className="font-semibold text-foreground">non potrai riattivarlo tu</span>: lo
            sblocco lo fa solo Reglo.
          </DialogDescription>

          <p className="mb-1 mt-6 text-[18px] font-semibold text-[#222222]">Chi blocchi</p>
          <div
            role="radiogroup"
            className="bg-white"
          >
            {SCOPE_OPTIONS.map((option, index) => {
              const selected = scope === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setScope(option.value)}
                  className={cn(
                    "flex w-full cursor-pointer items-start gap-3 py-4 text-left",
                    index < SCOPE_OPTIONS.length - 1 && "border-b border-[#ebebeb]",
                  )}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-base font-normal text-[#222222]">{option.title}</span>
                    <span className="mt-1 block text-[14px] font-normal leading-[1.45] text-[#6a6a6a]">
                      {option.body}
                    </span>
                  </span>
                  <Check
                    className={cn(
                      "mt-0.5 size-5 shrink-0 text-foreground transition-opacity duration-200 ease-out",
                      selected ? "opacity-100" : "opacity-0",
                    )}
                    strokeWidth={2.4}
                  />
                </button>
              );
            })}
          </div>

          <label className="mt-5 block text-sm font-normal text-[#6a6a6a]">
            Per confermare scrivi <span className="font-semibold text-foreground">{companyName}</span>
            <input
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") void handleConfirm();
              }}
              placeholder={companyName}
              autoComplete="off"
              className="mt-2 block h-12 w-full rounded-[var(--radius)] bg-white px-4 text-base font-normal text-foreground shadow-clay-sink outline-none placeholder:text-[#929292] focus:shadow-clay-focus"
            />
          </label>

          <DialogFooter className="mt-6">
            <Button
              type="button"
              variant="ghost"
              size="bare"
              disabled={saving}
              onClick={() => {
                setOpen(false);
                reset();
              }}
              className="h-12 px-5 text-[16px] underline underline-offset-2"
            >
              Annulla
            </Button>
            <Button
              type="button"
              size="bare"
              disabled={!confirmed}
              loading={saving}
              onClick={() => void handleConfirm()}
              className="h-12 min-w-[220px] px-6 text-[16px]"
            >
              Metti in manutenzione
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
