"use client";

import { LoadingDots } from "@/components/ui/loading-dots";
import { AlertTriangle, Inbox } from "lucide-react";
import { motion } from "motion/react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { fadeInUp, spring } from "@/lib/motion";

export function PageLoadingState({
  label = "Caricamento in corso...",
  className,
}: {
  label?: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex min-h-[220px] w-full items-center justify-center rounded-lg border border-border bg-white p-6 shadow-card",
        className,
      )}
    >
      <div className="flex items-center gap-3 text-sm text-muted-foreground">
        <LoadingDots />
        <span>{label}</span>
      </div>
    </div>
  );
}

export function PageEmptyState({
  title = "Nessun risultato",
  description = "Non ci sono elementi da mostrare.",
  className,
  action,
}: {
  title?: string;
  description?: string;
  className?: string;
  action?: { label: string; onClick: () => void };
}) {
  return (
    <motion.div
      variants={fadeInUp}
      initial="hidden"
      animate="show"
      className={cn(
        "flex min-h-[240px] w-full items-center justify-center rounded-lg border border-border bg-white p-6 shadow-card",
        className,
      )}
    >
      <div className="max-w-md space-y-3 text-center">
        <Inbox className="mx-auto h-8 w-8 text-[#222222]" strokeWidth={1.5} />
        <p className="text-[18px] font-semibold text-[#222222]">{title}</p>
        <p className="text-[15px] text-[#6a6a6a]">{description}</p>
        {action ? (
          <div className="pt-1">
            <Button type="button" variant="outline" onClick={action.onClick}>
              {action.label}
            </Button>
          </div>
        ) : null}
      </div>
    </motion.div>
  );
}

export function PageErrorState({
  title = "Errore nel caricamento",
  description = "Si è verificato un problema durante il caricamento dei dati.",
  className,
  action,
}: {
  title?: string;
  description?: string;
  className?: string;
  action?: { label: string; onClick: () => void };
}) {
  return (
    <motion.div
      variants={fadeInUp}
      initial="hidden"
      animate="show"
      className={cn(
        "flex min-h-[240px] w-full items-center justify-center rounded-lg border border-border bg-white p-6 shadow-card",
        className,
      )}
    >
      <div className="max-w-md space-y-3 text-center">
        <AlertTriangle className="mx-auto h-8 w-8 text-[#222222]" strokeWidth={1.5} />
        <p className="text-[18px] font-semibold text-[#222222]">{title}</p>
        <p className="text-[15px] text-[#6a6a6a]">{description}</p>
        {action ? (
          <div className="pt-1">
            <Button type="button" variant="outline" onClick={action.onClick}>
              {action.label}
            </Button>
          </div>
        ) : null}
      </div>
    </motion.div>
  );
}
