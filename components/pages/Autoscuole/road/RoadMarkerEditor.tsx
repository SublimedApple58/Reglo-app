"use client";

import * as React from "react";

import { roadApi, type RoadMarker } from "@/lib/autoscuole/road/client";
import { CUSTOM_KIND_PREFIX, ROAD_BASE_MARKERS, type RoadCustomMarker } from "@/lib/autoscuole/road/catalog";
import { Btn, Choice, IcoPrev, IconBtn, Rows, Row, Sheet, TextArea, TextLink } from "@/components/agenda-v3/kit";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { cn } from "@/lib/utils";
import { hhmm, SymbolTile } from "./road-ui";
import { roadEditSignature } from "./RoadMarkerAdd";
import { RoadColleagueCancelled, type RoadColleagueWrite } from "./road-colleague";
import { RoadSectionTitle } from "./road-v2";

type Busy = null | "sentiment" | "kind" | "note" | "extent" | "remove";
type Sentiment = "bad" | "good";
type Extent = "point" | "50" | "100" | "200";

const SENTIMENTS: Array<{ value: Sentiment; label: string }> = [
  { value: "bad", label: "Da migliorare" },
  { value: "good", label: "Fatto bene" },
];
const EXTENTS: Array<{ value: Extent; label: string }> = [
  { value: "point", label: "Punto" },
  { value: "50", label: "50 m" },
  { value: "100", label: "100 m" },
  { value: "200", label: "200 m" },
];
const toExtent = (m: number | null | undefined): Extent => (m === 50 || m === 100 || m === 200 ? (String(m) as Extent) : "point");

/**
 * Road novembre R3 (anteprima r3-r7-web approvata da Tiziano il 10/11/2026) —
 * modifica di una segnalazione dal dettaglio guida: giudizio, tipo, nota,
 * «Sposta sulla mappa» (clic sulla mappa, lo gestisce la pagina) ed
 * «Elimina». Ogni modifica si salva subito; la pagina ricarica il dettaglio
 * con `onChanged`. Titolare e istruttore della guida, senza limite di tempo
 * (il server rifiuta gli altri con un messaggio).
 *
 * REG-834: ogni scrittura passa da `write` (avviso «Guida di <nome>» sulle
 * guide dei colleghi) e sopra i comandi c'è la firma «Modificata da / Aggiunta
 * da Nome · data», come nell'app.
 *
 * UI v2 (piano 005): è il contenuto del pannello laterale del kit (la X è del
 * pannello). Giudizio e tratto sono segmentati: il cursore va dove tocchi e,
 * se il server dice di no, torna indietro. Il tipo si sceglie in una vista a
 * parte (elenco lungo), l'eliminazione si conferma nel foglio del kit.
 */
export function RoadMarkerEditor({
  sessionId,
  marker,
  custom,
  moving,
  onMove,
  onClose,
  onChanged,
  write,
}: {
  sessionId: string;
  marker: RoadMarker;
  custom: RoadCustomMarker[];
  moving: boolean;
  onMove: () => void;
  onClose: () => void;
  onChanged: () => Promise<void> | void;
  write: RoadColleagueWrite;
}) {
  const toast = useFeedbackToast();
  const [busy, setBusy] = React.useState<Busy>(null);
  const [note, setNote] = React.useState(marker.note ?? "");
  const [confirm, setConfirm] = React.useState(false);
  const [view, setView] = React.useState<"main" | "kind">("main");
  const [fading, setFading] = React.useState(false);
  // valore in attesa del server per i due segmentati (null = quello della segnalazione)
  const [pendingSentiment, setPendingSentiment] = React.useState<Sentiment | null>(null);
  const [pendingExtent, setPendingExtent] = React.useState<Extent | null>(null);
  React.useEffect(() => setNote(marker.note ?? ""), [marker.id, marker.note]);

  const go = (next: "main" | "kind") => {
    setFading(true);
    window.setTimeout(() => {
      setView(next);
      setFading(false);
    }, 140);
  };

  const run = async (what: Exclude<Busy, null>, fn: () => Promise<unknown>) => {
    if (busy) return false;
    setBusy(what);
    try {
      await fn();
      await onChanged();
      return true;
    } catch (e) {
      if (!(e instanceof RoadColleagueCancelled)) {
        toast.error({ description: e instanceof Error ? e.message : "Segnalazione non modificata." });
      }
      return false;
    } finally {
      setBusy(null);
    }
  };

  const patch = (what: Exclude<Busy, null>, body: Parameters<typeof roadApi.updateMarker>[2]) =>
    run(what, () =>
      write((confirm) =>
        roadApi.updateMarker(sessionId, marker.id, { ...body, ...(confirm ? { confirmOtherInstructor: true } : {}) }),
      ),
    );

  const saveNote = () => {
    const next = note.trim() ? note.trim() : null;
    if (next === (marker.note?.trim() || null)) return;
    void patch("note", { note: next });
  };

  const kinds = [
    ...ROAD_BASE_MARKERS.map((b) => ({ value: b.key as string, label: b.label })),
    ...custom.map((c) => ({ value: `${CUSTOM_KIND_PREFIX}${c.id}`, label: c.label })),
  ];
  if (!kinds.some((k) => k.value === marker.kind)) kinds.push({ value: marker.kind, label: marker.label });
  const signature = roadEditSignature(marker.edited);
  const sentiment = pendingSentiment ?? (marker.sentiment as Sentiment);
  const extent = pendingExtent ?? toExtent(marker.extentM);

  return (
    <div data-testid="road-marker-editor">
      <div className={cn("transition-opacity duration-150 ease-[cubic-bezier(0.2,0,0,1)]", fading && "opacity-0")}>
        {view === "kind" ? (
          <div>
            <div className="-ml-3 flex items-center gap-1 pb-2">
              <IconBtn label="Indietro" onClick={() => go("main")}>
                <IcoPrev />
              </IconBtn>
              <b className="text-[18px] font-semibold text-[#222222]">Tipo</b>
            </div>
            <Choice
              value={marker.kind}
              onChange={(v) => {
                go("main");
                if (v !== marker.kind) void patch("kind", { kind: v });
              }}
              options={kinds}
            />
          </div>
        ) : (
          <div>
            <div className="flex items-center gap-3">
              <SymbolTile kind={marker.kind} size={40} sentiment={marker.sentiment} />
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-[22px] font-semibold leading-7 tracking-[-0.4px] text-[#222222]">{marker.label}</h2>
                <p className="truncate text-[15px] text-[#6a6a6a]">
                  {[hhmm(marker.recordedAt), marker.street].filter(Boolean).join(" · ")}
                </p>
              </div>
            </div>

            <RoadSectionTitle title="Giudizio" className="mt-8" />
            <SegmentedControl
              fluid
              className="mt-3"
              value={sentiment}
              options={SENTIMENTS}
              onChange={(v) => {
                if (busy || v === marker.sentiment) return;
                setPendingSentiment(v);
                void patch("sentiment", { sentiment: v }).finally(() => setPendingSentiment(null));
              }}
            />

            <Rows className="!mt-6">
              <Row k="Tipo" onClick={busy ? undefined : () => go("kind")}>
                {kinds.find((k) => k.value === marker.kind)?.label ?? marker.label}
              </Row>
            </Rows>

            <RoadSectionTitle title="Nota" className="mt-8" />
            <TextArea
              id="road-marker-note"
              aria-label="Nota"
              value={note}
              maxLength={500}
              disabled={busy === "note"}
              onChange={(e) => setNote(e.target.value)}
              onBlur={saveNote}
              placeholder="Aggiungi una nota"
              rows={3}
              className="mt-3"
            />

            {/* R7: punto o tratto della strada percorsa (Tiziano 10/11/2026). */}
            <RoadSectionTitle title="Dove" className="mt-8" />
            <SegmentedControl
              fluid
              className="mt-3"
              value={extent}
              options={EXTENTS}
              onChange={(v) => {
                if (busy || v === toExtent(marker.extentM)) return;
                setPendingExtent(v);
                void patch("extent", { extentM: v === "point" ? null : (Number(v) as 50 | 100 | 200) }).finally(() =>
                  setPendingExtent(null),
                );
              }}
            />
            <Btn variant="outline" block on={moving} aria-pressed={moving} disabled={Boolean(busy)} onClick={onMove} className="!mt-4">
              {moving ? "Clicca sulla mappa" : "Sposta sulla mappa"}
            </Btn>

            {signature ? (
              <p className="mt-8 text-[14px] text-[#6a6a6a]" data-testid="road-marker-signature">
                {signature}
              </p>
            ) : null}

            <div className={cn("flex justify-start", signature ? "mt-3" : "mt-8")}>
              <TextLink onClick={() => setConfirm(true)} disabled={Boolean(busy)} className="!inline-flex !h-10 !items-center !rounded-[12px] !bg-[#f2f2f2] !px-4 !text-[14px] !font-semibold !no-underline hover:!bg-[#e8e8e8] !text-[#c13515]">
                Elimina segnalazione
              </TextLink>
            </div>
          </div>
        )}
      </div>

      <Sheet
        open={confirm}
        onClose={() => setConfirm(false)}
        narrow
        footer={
          <>
            <TextLink className="!inline-flex !h-10 !items-center !rounded-[12px] !bg-[#f2f2f2] !px-4 !text-[14px] !font-semibold !no-underline hover:!bg-[#e8e8e8]" onClick={() => setConfirm(false)}>Annulla</TextLink>
            <Btn
              variant="primary"
              loading={busy === "remove"}
              onClick={async () => {
                if (await run("remove", () => write((confirm) => roadApi.removeMarker(sessionId, marker.id, confirm)))) {
                  setConfirm(false);
                  onClose();
                }
              }}
            >
              Elimina
            </Btn>
          </>
        }
      >
        <h2 className="text-[22px] font-semibold leading-7 tracking-[-0.4px] text-[#222222]">Eliminare «{marker.label}»?</h2>
        <p className="mt-2 text-[16px] leading-[1.45] text-[#6a6a6a]">Sparisce dal percorso e dai punti critici.</p>
      </Sheet>
    </div>
  );
}
