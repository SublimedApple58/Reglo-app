"use client";

import { FolderOpen } from "lucide-react";

import { Checkbox } from "@/components/animate-ui/radix/checkbox";

/**
 * REG-961 — interruttore del modulo Reglo Gestionale nel dettaglio autoscuola
 * del backoffice. Stesso schema della card «Reglo Road»: nasce spento e si
 * applica con «Salva modifiche» del drawer.
 */
export function BackofficeGestionaleCard({
  enabled,
  onChange,
}: {
  enabled: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <section className="rounded-2xl border border-border bg-white p-5 shadow-[var(--shadow-card)]">
      <div className="mb-3 flex items-center gap-2.5">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gray-100">
          <FolderOpen className="h-4 w-4 text-gray-900" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-foreground">Reglo Gestionale</p>
          <p className="text-xs text-muted-foreground">
            Fascicolo digitale, cassa e fatture, pratiche con la Motorizzazione.
          </p>
        </div>
      </div>
      <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-xl border border-border bg-white px-3 py-2.5 hover:bg-gray-50/60">
        <div className="min-w-0">
          <p className="text-sm font-medium text-foreground">Modulo attivo</p>
          <p className="text-xs text-muted-foreground">
            {enabled
              ? "L'autoscuola vede il gestionale. Si applica con «Salva modifiche»."
              : "Spento: l'autoscuola usa Reglo come oggi, senza niente del gestionale."}
          </p>
        </div>
        <Checkbox checked={enabled} onCheckedChange={(checked) => onChange(Boolean(checked))} />
      </label>
    </section>
  );
}
