"use client";

import * as React from "react";
import { AnimatePresence, motion } from "motion/react";

import { Button } from "@/components/ui/button";
import type { FascicoloRow, StaffFascicolo } from "@/lib/autoscuole/fascicolo/staff-view";

import { FascicoloEntryDialog } from "./FascicoloEntryDialog";
import {
  FascicoloLeadCard,
  FascicoloRowItem,
  FascicoloSection,
  FascicoloSections,
  FascicoloSkeleton,
  FascicoloThumb,
  fascicoloButtonClass,
} from "./fascicolo-ui";

const EASE = [0.33, 1, 0.68, 1] as const;

/**
 * REG-865 — scheda «Fascicolo» del dettaglio allievo (anteprime w01–w02).
 * Si monta solo a modulo «Gestionale» acceso: a modulo spento la scheda non
 * esiste e non parte nessuna richiesta.
 *
 * Una sola cosa protagonista, nella card in alto: prima ciò che la segreteria
 * deve confermare, poi il via all'account (REG-866), poi ciò che manca. Le
 * righe sono in sola lettura; per confermare si apre la voce.
 */
export function StudentFascicoloTab({
  studentId,
  reloadKey,
  onGiveGo,
  onChanged,
}: {
  studentId: string;
  /** Cambia quando cambia qualcosa fuori da qui (es. la fase): si rilegge. */
  reloadKey?: string | number | null;
  /** «Dai il via»: apre il cambio fase della pagina. */
  onGiveGo: () => void;
  /** Dopo una conferma: chi sta sopra può aggiornare i suoi conteggi. */
  onChanged?: () => void;
}) {
  const [view, setView] = React.useState<StaffFascicolo | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [openEntry, setOpenEntry] = React.useState<string | null>(null);
  const requestRef = React.useRef(0);

  const load = React.useCallback(async () => {
    const request = ++requestRef.current;
    // GET, non azione del server: non resta in fila dietro alle azioni del dettaglio.
    let next: StaffFascicolo | null = null;
    let message = "Non siamo riusciti a leggere il fascicolo.";
    try {
      const response = await fetch(`/api/students/${studentId}/fascicolo`, { cache: "no-store" });
      const payload = (await response.json().catch(() => null)) as { fascicolo?: StaffFascicolo; error?: string } | null;
      if (response.ok && payload?.fascicolo) next = payload.fascicolo;
      else if (payload?.error) message = payload.error;
    } catch {
      // Rete caduta: resta il messaggio di sopra, con «Riprova».
    }
    if (request !== requestRef.current) return;
    if (next) {
      setView(next);
      setError(null);
    } else {
      setError(message);
    }
  }, [studentId]);

  // Allievo diverso: si riparte dallo skeleton. Stesso allievo: i dati di
  // prima restano a schermo finché arrivano quelli nuovi, senza sfarfallio.
  React.useEffect(() => {
    setView(null);
    setError(null);
    setOpenEntry(null);
  }, [studentId]);
  React.useEffect(() => {
    void load();
  }, [load, reloadKey]);

  if (!view) {
    if (error) {
      return (
        <div className="flex flex-col items-start gap-4" data-testid="fascicolo-error">
          <p className="text-[15px] font-medium text-[#6a6a6a]">{error}</p>
          <Button type="button" variant="outline" size="bare" className={fascicoloButtonClass} onClick={() => void load()}>
            Riprova
          </Button>
        </div>
      );
    }
    return <FascicoloSkeleton />;
  }

  const { lead, sections } = view;
  const entry = openEntry ? (view.entries[openEntry] ?? null) : null;

  const renderRow = (row: FascicoloRow) => (
    <FascicoloRowItem
      key={row.id}
      testId={`fascicolo-row-${row.id}`}
      leading={row.thumb ? <FascicoloThumb url={row.thumb.url} shape={row.thumb.shape} /> : undefined}
      label={row.label}
      description={row.description}
      value={row.value}
      strong={row.strong}
      sentBack={row.sentBack}
      onClick={row.entry ? () => setOpenEntry(row.entry) : undefined}
    />
  );

  return (
    <motion.div
      data-testid="student-fascicolo"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.24, ease: EASE }}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={`${lead.kind}:${lead.title}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2, ease: EASE }}
        >
          <FascicoloLeadCard
            testId={`fascicolo-lead-${lead.kind}`}
            icon={lead.kind === "complete" ? "chiave" : "cartellina"}
            title={lead.title}
            text={lead.text}
            actions={
              lead.kind === "review" ? (
                <Button
                  type="button"
                  size="bare"
                  className={fascicoloButtonClass}
                  data-testid="fascicolo-lead-cta"
                  onClick={() => setOpenEntry(lead.entry)}
                >
                  {lead.cta}
                </Button>
              ) : lead.kind === "go" ? (
                <Button
                  type="button"
                  size="bare"
                  className={fascicoloButtonClass}
                  data-testid="fascicolo-give-go"
                  // REG-965: il via si dà solo a fascicolo completo; il perché è nella riga sopra.
                  disabled={!lead.complete}
                  onClick={onGiveGo}
                >
                  Dai il via
                </Button>
              ) : undefined
            }
          />
        </motion.div>
      </AnimatePresence>

      <FascicoloSections className="mt-[22px]">
        <FascicoloSection title="Dati" testId="fascicolo-data">
          {sections.data.map(renderRow)}
        </FascicoloSection>
        <FascicoloSection title="Documenti" testId="fascicolo-documents">
          {sections.documents.map(renderRow)}
        </FascicoloSection>
        <FascicoloSection title="Firme" testId="fascicolo-signatures">
          {sections.signatures.map(renderRow)}
        </FascicoloSection>
      </FascicoloSections>

      <FascicoloEntryDialog
        studentId={view.studentId}
        studentName={view.studentName}
        entry={entry}
        open={entry !== null}
        onOpenChange={(open) => {
          if (!open) setOpenEntry(null);
        }}
        onSaved={() => {
          void load();
          onChanged?.();
        }}
      />
    </motion.div>
  );
}
