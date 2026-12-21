"use client";

/**
 * Allievi v2, scheda allievo: tab «Fascicolo» (piano plans/ui/003-allievi-v2.md,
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
import { createPortal } from "react-dom";
import { Btn, SidePanel, TextLink } from "@/components/agenda-v3/kit";
import { EntryBody } from "@/components/pages/Autoscuole/fascicolo/FascicoloEntryDialog";
import { SkBar } from "@/components/ui/skeleton-v2";
import type { FascicoloRow, StaffFascicolo } from "@/lib/autoscuole/fascicolo/staff-view";
import { cn } from "@/lib/utils";
import { PortalePratica } from "./ProfilePortalePratica";
import t from "./tabs.module.css";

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

export function FascicoloTab({
  studentId,
  reloadKey,
  host,
  onGiveGo,
  onBlock,
  onChanged,
}: {
  studentId: string;
  /** Cambia quando cambia la riga dell'allievo (fase, via, blocco): si rilegge. */
  reloadKey: unknown;
  host: HTMLElement | null;
  onGiveGo: (goNote: string | null, view: StaffFascicolo) => void;
  onBlock: (view: StaffFascicolo) => void;
  onChanged: () => void;
}) {
  const [view, setView] = React.useState<StaffFascicolo | null | undefined>(() => cache.get(studentId)?.data);
  const [openKey, setOpenKey] = React.useState<string | null>(null);
  const first = React.useRef(true);
  React.useEffect(() => {
    let live = true;
    // la prima volta usa ciò che è già partito; dopo, rilegge
    void loadFascicolo(studentId, !first.current).then((x) => live && setView(x));
    first.current = false;
    return () => {
      live = false;
    };
  }, [studentId, reloadKey]);
  const reload = () => loadFascicolo(studentId, true).then(setView);

  const entry = view && openKey ? view.entries[openKey] ?? null : null;
  const last = React.useRef(entry);
  if (entry) last.current = entry;
  const shown = entry ?? last.current;

  if (view === undefined) return <FascicoloSkeleton />;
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
  const row = (r: FascicoloRow) => (
    <button
      key={r.id}
      type="button"
      className={cn(t.item, !r.entry && t.itemStatic, r.entry && r.entry === openKey && t.itemOn)}
      onClick={r.entry ? () => setOpenKey(r.entry!) : undefined}
      tabIndex={r.entry ? 0 : -1}
    >
      <span>{r.label}</span>
      <span className={cn((r.strong || r.sentBack) && t.todo)}>{r.value}</span>
    </button>
  );
  const heroCta =
    lead.kind === "review" ? (
      <Btn variant="primary" size="lg" onClick={() => setOpenKey(lead.entry)}>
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
          {lead.text && <p>{lead.text}</p>}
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

      <PortalePratica
        studentId={studentId}
        reloadKey={view}
        entryKeys={Object.keys(view.entries)}
        onOpenEntry={(key) => setOpenKey(key)}
      />

      {(view.revokedLine || view.canRevoke) && (
        <div className={t.foot}>
          <div>
            {view.revokedLine && <b>{view.revokedLine}</b>}
            {view.revoked?.note && <span>«{view.revoked.note}»</span>}
          </div>
          {view.canRevoke && <TextLink onClick={() => onBlock(view)}>Blocca l&apos;app</TextLink>}
        </div>
      )}

      {host &&
        createPortal(
          <SidePanel open={entry !== null} onClose={() => setOpenKey(null)} contentKey={shown?.key ?? "none"}>
            {shown ? (
              <div className={t.entry}>
                <EntryBody
                  key={shown.key}
                  inPanel
                  studentId={view.studentId}
                  studentName={view.studentName}
                  entry={shown}
                  onClose={() => setOpenKey(null)}
                  onSaved={() => {
                    void reload();
                    onChanged();
                  }}
                />
              </div>
            ) : null}
          </SidePanel>,
          host,
        )}
    </div>
  );
}

function FascicoloSkeleton() {
  return (
    <div aria-hidden>
      <div className={t.hero}>
        <div>
          <SkBar w={180} h={20} />
          <p style={{ marginTop: 10 }}>
            <SkBar w={240} h={12} />
          </p>
        </div>
      </div>
      <div className={t.cols}>
        {[0, 1].map((c) => (
          <section key={c}>
            <SkBar w={120} h={22} />
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className={cn(t.item, t.itemStatic)}>
                <SkBar w={140} h={14} />
                <SkBar w={80} h={14} />
              </div>
            ))}
          </section>
        ))}
      </div>
    </div>
  );
}
