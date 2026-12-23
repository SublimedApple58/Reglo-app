"use client";

/**
 * Allievi v2, scheda allievo: vista «Fascicolo» e voce aperta (piano plans/ui/003-allievi-v2.md,
 * fase 5). Anteprime `f-lista` e `f-voce`.
 *
 * Stessi dati della tab di oggi (GET `/api/students/[id]/fascicolo`, REG-865),
 * avviati all'apertura della scheda e tenuti in cache per allievo. In cima una
 * sola card in evidenza (cosa guardare, oppure «Dai il via»), poi «Dati» e
 * «Documenti e firme» in due colonne; in fondo il via e «Blocca l'app».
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

type Actions = { onEntry: (key: string) => void; onGiveGo: (goNote: string | null, view: StaffFascicolo) => void };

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

export function FascicoloTab({ view, reload, onEntry, onGiveGo, onBlock }: { view: StaffFascicolo | null | undefined; reload: () => Promise<unknown>; onBlock: (view: StaffFascicolo) => void } & Actions) {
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

  const { lead, sections } = view;
  const row = (r: FascicoloRow) => <FascRow key={r.id} r={r} onEntry={onEntry} />;
  /* una riga sola: cosa manca sta già sotto, in «Dati» e «Documenti e firme» */
  const { load, redo } = view.todoCount;
  const things = (n: number) => (n === 1 ? "1 cosa" : `${n} cose`);
  const leadText =
    lead.kind === "review"
      ? lead.text
      : lead.kind === "complete"
        ? null
        : lead.kind === "go" && lead.complete
          ? "Manca solo il tuo via"
          : load
            ? `${things(load)} da caricare dall'app${redo ? `, ${redo} da rifare` : ""}`
            : redo
              ? `${things(redo)} da rifare dall'app`
              : lead.text;
  const heroCta =
    lead.kind === "review" ? (
      <Btn variant="primary" size="lg" onClick={() => onEntry(lead.entry)}>
        {lead.cta}
      </Btn>
    ) : lead.kind === "go" ? (
      <Btn variant="primary" size="lg" onClick={() => onGiveGo(view.goNote, view)}>
        Dai il via
      </Btn>
    ) : null;

  return (
    <div className={t.pane}>
      <div key={`${lead.kind}:${lead.title}`} className={cn(t.hero, t.fade)}>
        <div>
          <h3>{lead.title}</h3>
          {leadText && <p>{leadText}</p>}
        </div>
        {heroCta}
      </div>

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
