"use client";

import { FolderOpen } from "lucide-react";

import { Checkbox } from "@/components/animate-ui/radix/checkbox";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import type { ExistingStudentsMode } from "@/lib/autoscuole/fascicolo/existing-students";
import { cn } from "@/lib/utils";

/**
 * REG-961 — interruttore del modulo Reglo Gestionale nel dettaglio autoscuola
 * del backoffice. Stesso schema della card «Reglo Road»: nasce spento e si
 * applica con «Salva modifiche» del drawer.
 *
 * REG-872 — col modulo acceso, la scelta sugli allievi già iscritti
 * all'accensione. Si cambia solo da qui; se manca, la fa il titolare una
 * volta nella web app (finché manca vale «Lasciali come sono»).
 */
const EXISTING_OPTIONS: Array<{ value: ExistingStudentsMode; title: string; text: string }> = [
  {
    value: "skip",
    title: "Lasciali come sono",
    text: "Usano l'app come oggi, senza fascicolo da compilare. La segreteria lo completa se vuole.",
  },
  {
    value: "dossier",
    title: "Fascicolo a tutti",
    text: "Compilano il fascicolo e restano bloccati finché la segreteria non dà il via.",
  },
];

export function BackofficeGestionaleCard({
  enabled,
  onChange,
  existingStudents,
  onExistingStudentsChange,
}: {
  enabled: boolean;
  onChange: (next: boolean) => void;
  /** null = non ancora scelta. */
  existingStudents: ExistingStudentsMode | null;
  onExistingStudentsChange: (next: ExistingStudentsMode) => void;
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

      {/* Si apre e si chiude con l'interruttore: altezza animata, niente scatti. */}
      <div
        className={cn(
          "grid transition-[grid-template-rows,opacity] duration-200 ease-out",
          enabled ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
        )}
        aria-hidden={!enabled}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="pt-4">
            <p className="text-sm font-medium text-foreground">Allievi già iscritti</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {existingStudents
                ? "Chi era allievo prima dell'accensione. Il contratto e la firma del genitore su carta valgono come firmati."
                : "Se non scegli, lo chiediamo al titolare al prossimo accesso."}
            </p>
            <RadioGroup
              value={existingStudents ?? ""}
              onValueChange={(value) => onExistingStudentsChange(value as ExistingStudentsMode)}
              className="mt-2.5 gap-2"
              disabled={!enabled}
            >
              {EXISTING_OPTIONS.map((option) => {
                const id = `gestionale-existing-${option.value}`;
                const selected = existingStudents === option.value;
                return (
                  <label
                    key={option.value}
                    htmlFor={id}
                    className={cn(
                      "flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border bg-white px-3 py-2.5 transition-colors duration-200 hover:bg-gray-50/60",
                      selected ? "border-foreground" : "border-border",
                    )}
                  >
                    <RadioGroupItem id={id} value={option.value} className="mt-0.5 shrink-0 border-foreground text-foreground" />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium text-foreground">{option.title}</span>
                      <span className="block text-xs text-muted-foreground">{option.text}</span>
                    </span>
                  </label>
                );
              })}
            </RadioGroup>
          </div>
        </div>
      </div>
    </section>
  );
}
