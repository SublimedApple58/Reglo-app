"use client";

import { LoadingDots } from "@/components/ui/loading-dots";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/v2/empty-state";
import type { Icon3DName } from "@/components/ui/v2/icon-3d";

/**
 * Stati di pagina v2 = `EmptyState` del mobile: niente riquadri, niente card
 * attorno; titolo 18/600 e una riga grigia 16 centrati, icona 3D facoltativa,
 * azione sotto. Per i caricamenti veri usa lo skeleton con l'impalcatura della
 * pagina (`skeleton-v2.tsx`): questo resta per i casi senza forma nota.
 */
export function PageLoadingState({
  label = "Caricamento in corso...",
  className,
}: {
  label?: string;
  className?: string;
}) {
  return (
    <div className={cn("flex min-h-[220px] w-full items-center justify-center p-6", className)}>
      <div className="flex items-center gap-3 text-t-meta text-ink-2">
        <LoadingDots />
        <span className="sr-only">{label}</span>
      </div>
    </div>
  );
}

export function PageEmptyState({
  title = "Nessun risultato",
  description = "Non ci sono elementi da mostrare.",
  icon,
  className,
  action,
}: {
  title?: string;
  description?: string;
  icon?: Icon3DName;
  className?: string;
  action?: { label: string; onClick: () => void };
}) {
  return (
    <EmptyState
      icon={icon}
      title={title}
      text={description}
      className={cn("min-h-[240px] w-full justify-center", className)}
      action={
        action ? (
          <Button type="button" variant="secondary" size="sm" onClick={action.onClick}>
            {action.label}
          </Button>
        ) : undefined
      }
    />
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
    <EmptyState
      title={title}
      text={description}
      className={cn("min-h-[240px] w-full justify-center", className)}
      action={
        action ? (
          <Button type="button" variant="secondary" size="sm" onClick={action.onClick}>
            {action.label}
          </Button>
        ) : undefined
      }
    />
  );
}
