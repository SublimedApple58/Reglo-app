"use client";

/**
 * Allievi v2, scheda allievo: vista «Fascicolo» e voce aperta (piano plans/ui/003-allievi-v2.md,
 * fase 5). Anteprime `f-lista` e `f-voce`.
 *
 * Stessi dati della tab di oggi (GET `/api/students/[id]/fascicolo`, REG-865),
 * avviati all'apertura della scheda e tenuti in cache per allievo. «Dati» e
 * «Documenti e firme» in due colonne; in fondo «Blocca l'app». Cosa guardare e
 * «Dai il via» stanno nella protagonista della scheda, sopra le pill.
 *
 * La voce si apre nel pannello unico con il corpo di oggi (`EntryBody`, campi,
 * caricamenti, «Chiedi di rifare»): stesse scritture, stesso ordine. Dopo un
 * salvataggio la tab si rilegge in silenzio, senza skeleton.
 */

import * as React from "react";
import { Btn } from "@/components/agenda-v3/kit";
import { EntryBody } from "@/components/pages/Autoscuole/fascicolo/FascicoloEntryDialog";
import type { FascicoloRow, StaffFascicolo } from "@/lib/autoscuole/fascicolo/staff-view";
import { cn } from "@/lib/utils";
import { Layer, type LayerState } from "./ProfileDialog";
import t from "../tabs.module.css";

const cache = new Map<string, { data?: StaffFascicolo | null; inflight?: Promise<StaffFascicolo | null> }>();
export function loadFascicolo(studentId: string, force = false) {
  const e = cache.get(studentId) ?? {};
  cache.set(studentId, e);
  if (e.inflight && !force) return e.inflight;
  e.inflight = fetch(`/api/students/${studentId}/fascicolo`, { cache: "no-store" })
    .then((r) => r.json().catch(() => null))
    .then((r: { fascicolo?: StaffFascicolo } | null) => (e.data = r?.fascicolo ?? null))
    .catch(() => (e.data = null))
    .finally(() => {
      e.inflight = undefined;
    });
  return e.inflight;
}

/** Lo legge la scheda, una volta; `reloadKey` cambia con la riga dell'allievo (fase, via, blocco): si rilegge. */
export function useFascicolo(studentId: string, enabled: boolean, reloadKey: unknown) {
  const [view, setView] = React.useState<StaffFascicolo | null | undefined>(() => cache.get(studentId)?.data);
  const first = React.useRef(true);
  React.useEffect(() => {
    if (!enabled) return;
    let live = true;
    // la prima volta usa ciò che è già partito; dopo, rilegge
    void loadFascicolo(studentId, !first.current).then((x) => live && setView(x));
    first.current = false;
    return () => {
      live = false;
    };
  }, [studentId, enabled, reloadKey]);
  const reload = () => loadFascicolo(studentId, true).then(setView);
  return { view, reload };
}

function FascRow({ r, onEntry }: { r: FascicoloRow; onEntry: (key: string) => void }) {
  return (
    <button type="button" className={cn(t.item, !r.entry && t.itemStatic)} onClick={r.entry ? () => onEntry(r.entry!) : undefined} tabIndex={r.entry ? 0 : -1}>
      <span>{r.label}</span>
      <span className={cn((r.strong || r.sentBack) && t.todo)}>{r.value}</span>
    </button>
  );
}

/** Una voce aperta: il corpo di oggi (`EntryBody`). */
export function EntryView({ view, entryKey, onSaved, onBack, ...layer }: { view: StaffFascicolo | null | undefined; entryKey: string; onSaved: () => void; onBack: () => void } & LayerState) {
  const entry = view?.entries[entryKey] ?? null;
  return (
    <Layer {...layer} onBack={onBack}>
      {view && entry ? <EntryBody key={entry.key} inPanel studentId={view.studentId} studentName={view.studentName} entry={entry} onClose={onBack} onSaved={onSaved} /> : null}
    </Layer>
  );
}

export function FascicoloTab({ view, reload, onEntry, onBlock }: { view: StaffFascicolo | null | undefined; reload: () => Promise<unknown>; onEntry: (key: string) => void; onBlock: (view: StaffFascicolo) => void }) {
  if (view === undefined) return null; // lo skeleton lo tiene la scheda (`Reveal`)
  if (view === null)
    return (
      <div className={t.pane}>
        <p className={t.empty}>Non siamo riusciti a leggere il fascicolo.</p>
        <Btn variant="secondary" onClick={() => void reload()}>
          Riprova
        </Btn>
      </div>
    );

  const { sections } = view;
  const row = (r: FascicoloRow) => <FascRow key={r.id} r={r} onEntry={onEntry} />;

  return (
    <div className={t.pane}>
      <div className={t.cols}>
        <section>
          <h3 className={t.colTitle}>Dati</h3>
          {sections.data.map(row)}
        </section>
        <section>
          <h3 className={t.colTitle}>Documenti e firme</h3>
          {[...sections.documents, ...sections.signatures].map(row)}
        </section>
      </div>

      {(view.revokedLine || view.canRevoke) && (
        <div className={t.foot}>
          <div>
            {view.revokedLine && <b>{view.revokedLine}</b>}
            {view.revoked?.note && <span>«{view.revoked.note}»</span>}
          </div>
          {view.canRevoke && <Btn variant="secondary" onClick={() => onBlock(view)}>Blocca l&apos;app</Btn>}
        </div>
      )}
    </div>
  );
}
