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
import { Btn, Check, TextArea, styles as kit } from "@/components/agenda-v3/kit";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { activateFascicolo, deactivateFascicolo } from "@/components/pages/Autoscuole/fascicolo/fascicolo-save";
import { EntryBody } from "@/components/pages/Autoscuole/fascicolo/FascicoloEntryDialog";
import type { FascicoloRow, StaffFascicolo } from "@/lib/autoscuole/fascicolo/staff-view";
import { cn } from "@/lib/utils";
import { PortalePratica } from "../ProfilePortalePratica";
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

export function FascicoloTab({
  view,
  reload,
  onEntry,
  onBlock,
  onAsk,
  onChanged,
}: {
  view: StaffFascicolo | null | undefined;
  reload: () => Promise<unknown>;
  onEntry: (key: string) => void;
  onBlock: (view: StaffFascicolo) => void;
  /** Piano 012: apre «Cosa chiedere» (attivazione parziale). */
  onAsk: () => void;
  /** Dopo un'attivazione o una disattivazione: la riga dell'allievo e i «Da fare» cambiano. */
  onChanged: () => void;
}) {
  const toast = useFeedbackToast();
  const [busy, setBusy] = React.useState<"full" | "off" | null>(null);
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

  const { sections, activation } = view;
  const row = (r: FascicoloRow) => <FascRow key={r.id} r={r} onEntry={onEntry} />;
  const run = async (what: "full" | "off") => {
    if (busy) return;
    setBusy(what);
    try {
      if (what === "full") await activateFascicolo(view.studentId, { mode: "full" });
      else await deactivateFascicolo(view.studentId);
      await reload();
      onChanged();
    } catch (error) {
      toast.error({ description: error instanceof Error ? error.message : "Non siamo riusciti a salvare. Riprova." });
    } finally {
      setBusy(null);
    }
  };
  /**
   * Fuori dal fascicolo pieno (piano 012, «non disturbarli») la tab mostra solo
   * ciò che è stato chiesto: niente «Dati» né «Documenti e firme» (Tiziano,
   * 26/12: «se non l'ho chiesto non lo devo vedere»; nome e cognome stanno già
   * nella scheda accanto).
   */
  // Chiesto tutto (con «Chiedi altro») = si vede tutto, come con «Attiva tutto il fascicolo» (Tiziano, 26/12).
  const onlyAsked = view.scope !== "full" && !view.allAsked;
  const docs = onlyAsked ? [] : [...sections.documents, ...sections.signatures];
  const data = onlyAsked ? [] : sections.data;
  // «Richieste» elenca TUTTE le richieste, anche quella che la protagonista fa confermare:
  // con una sola richiesta la sezione vuota sembrava «niente da fare» (Tiziano, 26/12).
  // Piano 012: lo stato del fascicolo di un già iscritto «non disturbarli», in testa alla tab.
  const state = activation.canActivate || activation.canDeactivate ? (
    <section className={t.state} data-testid="fascicolo-state" data-scope={view.scope}>
      <h3 className={t.colTitle}>
        {view.scope === "full" ? "Fascicolo attivo" : view.lead.kind === "off" || view.lead.kind === "waiting" ? view.lead.title : "Richieste"}
      </h3>
      {view.scope === "off" ? (
        <p className={t.stateText}>{view.lead.text}</p>
      ) : view.scope === "full" ? (
        <p className={t.stateText}>{activation.line ?? "L'app gli chiede tutto il fascicolo."}</p>
      ) : (
        <div>
          {/* Ogni voce chiesta apre la sua finestra: conferma, «Chiedi di rifare», sostituisci o ritiro; anche quando è già confermata. */}
          {view.requests.map((r) => (
            <button
              key={r.target}
              type="button"
              className={cn(t.item, !r.entry && t.itemStatic)}
              onClick={r.entry ? () => onEntry(r.entry!) : undefined}
              tabIndex={r.entry ? 0 : -1}
              data-testid="fascicolo-request"
            >
              <span>{r.name}</span>
              {/* Lo stato lo scrive il server guardando tutte le parti chieste (foto e firma insieme). */}
              <span className={cn(r.strong && t.todo)}>{r.value}</span>
            </button>
          ))}
        </div>
      )}
      <div className={t.stateBtns}>
        {activation.canActivate && (
        <Btn variant="secondary" loading={busy === "full"} disabled={busy !== null} onClick={() => void run("full")} data-testid="fascicolo-activate-full">
          {view.scope === "off" ? "Attiva il fascicolo" : "Attiva tutto il fascicolo"}
        </Btn>
        )}
        {activation.canActivate && view.askable.length > 0 && (
          <Btn variant="secondary" disabled={busy !== null} onClick={onAsk} data-testid="fascicolo-activate-partial">
            {view.scope === "off" ? "Scegli cosa chiedere" : "Chiedi altro"}
          </Btn>
        )}
        {activation.canDeactivate && (
          <Btn variant="secondary" loading={busy === "off"} disabled={busy !== null} onClick={() => void run("off")} data-testid="fascicolo-deactivate">
            {view.scope === "full" ? "Disattiva il fascicolo" : "Ritira le richieste"}
          </Btn>
        )}
      </div>
    </section>
  ) : null;
  const foot = view.revokedLine || view.canRevoke;

  return (
    <div className={t.pane}>
      {state}
      {(data.length > 0 || docs.length > 0) && (
        <div className={t.cols}>
          {data.length > 0 && (
            <section>
              <h3 className={t.colTitle}>Dati</h3>
              {data.map(row)}
            </section>
          )}
          {docs.length > 0 && (
            <section>
              <h3 className={t.colTitle}>Documenti e firme</h3>
              {docs.map(row)}
            </section>
          )}
        </div>
      )}

      {/* REG-882: la pratica sul Portale (richiesta d'esame, invio, riga della coda). */}
      <PortalePratica studentId={view.studentId} reloadKey={view} entryKeys={Object.keys(view.entries)} onOpenEntry={onEntry} />

      {foot && (
        <div className={t.foot}>
          <div>
            {view.revokedLine && <b>{view.revokedLine}</b>}
            {view.revoked?.note && <span>«{view.revoked.note}»</span>}
          </div>
          <div className={t.footBtns}>
            {view.canRevoke && <Btn variant="secondary" onClick={() => onBlock(view)}>Blocca l&apos;app</Btn>}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Piano 012 — «Cosa chiedere»: l'attivazione parziale. Più voci insieme, una
 * nota facoltativa; all'allievo parte una sola notifica.
 */
export function AskView({
  view,
  onBack,
  onDone,
  ...layer
}: { view: StaffFascicolo | null | undefined; onBack: () => void; onDone: () => void } & LayerState) {
  const toast = useFeedbackToast();
  const [picked, setPicked] = React.useState<string[]>([]);
  const [note, setNote] = React.useState("");
  const [sending, setSending] = React.useState(false);
  const firstName = view?.studentFirstName ?? "";
  const send = async () => {
    if (!view || !picked.length || sending) return;
    setSending(true);
    try {
      await activateFascicolo(view.studentId, { mode: "partial", targets: picked, note: note.trim() || null });
      onDone();
    } catch (error) {
      toast.error({ description: error instanceof Error ? error.message : "Non siamo riusciti a salvare. Riprova." });
    } finally {
      setSending(false);
    }
  };
  return (
    <Layer
      {...layer}
      onBack={() => !sending && onBack()}
      footer={
        <Btn variant="primary" size="lg" block disabled={!picked.length} loading={sending} onClick={() => void send()} data-testid="fascicolo-ask-send">
          {firstName ? `Chiedi a ${firstName}` : "Chiedi"}
        </Btn>
      }
    >
      <h2 className={kit.ptitle}>Cosa chiedere</h2>
      <p className={kit.psub}>Riceve una notifica e nell&apos;app vede solo queste voci.</p>
      <div className={t.askList}>
        {(view?.askable ?? []).map((a) => (
          <Check
            key={a.target}
            checked={picked.includes(a.target)}
            onChange={(on) => setPicked((prev) => (on ? [...prev, a.target] : prev.filter((x) => x !== a.target)))}
          >
            {a.name}
            <small className={kit.small}>{a.present ? "Da rifare" : "Da caricare"}</small>
          </Check>
        ))}
      </div>
      <TextArea value={note} maxLength={300} rows={3} disabled={sending} placeholder="Nota facoltativa: la legge l'allievo" onChange={(e) => setNote(e.target.value)} className={t.askNote} />
    </Layer>
  );
}
