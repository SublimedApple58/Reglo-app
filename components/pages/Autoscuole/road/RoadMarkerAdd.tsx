"use client";

import * as React from "react";

import { roadApi, type RoadMarker } from "@/lib/autoscuole/road/client";
import { CUSTOM_KIND_PREFIX, ROAD_BASE_MARKERS, type RoadCustomMarker } from "@/lib/autoscuole/road/catalog";
import { roadMarkerSymbol } from "@/lib/autoscuole/road/symbols";
import { cn } from "@/lib/utils";
import { LoadingDots } from "@/components/ui/loading-dots";
import { Btn } from "@/components/agenda-v3/kit";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { ROAD_FLOAT, RoadSectionTitle } from "./road-v2";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { hhmm } from "./road-ui";
import { RoadColleagueCancelled, type RoadColleagueWrite } from "./road-colleague";

/**
 * REG-834 — «Aggiungi segnalazione» a una guida Road finita, dal web. Come
 * nell'app (REG-832): prima «dove» (mirino fermo al centro, si muove la mappa;
 * l'ora è quella del passaggio più vicino sul percorso), poi «cosa» (giudizio
 * e tipo: un clic sul tipo salva). Nota e tratto si mettono dopo, dal pannello
 * di modifica che si apre sulla segnalazione nuova. Anteprima approvata da
 * Tiziano il 4/12/2026: misure e colori sono quelli dell'anteprima.
 */

/** Il punto scelto col mirino, in attesa del tipo. */
export type RoadAddPoint = { lat: number; lng: number; street: string | null; atMs: number };

const EASE = "cubic-bezier(0.2, 0, 0, 1)";

export function RoadMarkerAddStyles() {
  return (
    <style>{`
.road-add-cross{position:absolute;left:50%;top:50%;width:0;height:0;z-index:4;pointer-events:none;animation:road-add-fade 220ms ${EASE} backwards}
.road-add-cross i{position:absolute;display:block;background:#5b5a57;box-shadow:0 0 0 1.5px rgba(255,255,255,.9)}
.road-add-cross .h{width:64px;height:2px;left:-32px;top:-1px}
.road-add-cross .v{width:2px;height:64px;left:-1px;top:-32px}
.road-add-cross .r{width:44px;height:44px;left:-22px;top:-22px;border-radius:50%;background:rgba(255,255,255,.3);border:2px solid #5b5a57;box-shadow:0 0 0 1.5px rgba(255,255,255,.9),0 4px 14px rgba(0,0,0,.18)}
.road-add-cross .d{width:6px;height:6px;left:-3px;top:-3px;border-radius:50%}
.road-add-pin{width:22px;height:22px;border-radius:50%;background:#fff;border:5px solid #5b5a57;box-shadow:0 2px 8px rgba(0,0,0,.28);animation:road-add-fade 220ms ${EASE} backwards}
.road-add-card{animation:road-add-up 240ms ${EASE} backwards}
.road-add-panel{animation:road-add-down 220ms ${EASE} backwards}
@keyframes road-add-fade{from{opacity:0}to{opacity:1}}
@keyframes road-add-up{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
@keyframes road-add-down{from{opacity:0;transform:translateY(-4px)}to{opacity:1;transform:none}}
`}</style>
  );
}

/** Il comando sotto la lista «Segnalazioni»: secondario vero, largo quanto la colonna. */
export function RoadAddButton({ disabled, onClick }: { disabled?: boolean; onClick: () => void }) {
  return (
    <Btn variant="secondary" block onClick={onClick} disabled={disabled} data-testid="road-marker-add" className="!mt-4">
      Aggiungi segnalazione
    </Btn>
  );
}

/** Passo 1, sopra la mappa: mirino al centro e card «Dove è successo?». */
export function RoadAddWhere({
  street,
  atMs,
  onCancel,
  onPlace,
}: {
  /** Via sotto il mirino (null = non ancora nota). */
  street: string | null;
  /** Ora del passaggio; null = il mirino è fuori dal percorso. */
  atMs: number | null;
  onCancel: () => void;
  onPlace: () => void;
}) {
  const on = atMs != null;
  return (
    <>
      <div className="road-add-cross" aria-hidden>
        <i className="r" />
        <i className="h" />
        <i className="v" />
        <i className="d" />
      </div>
      <div
        role="dialog"
        aria-label="Dove è successo?"
        data-testid="road-add-where"
        className={cn(
          ROAD_FLOAT,
          "road-add-card pointer-events-auto absolute bottom-3 left-3 right-3 z-[5] p-5 leading-[1.25] sm:bottom-4 sm:left-4 sm:right-auto sm:w-[380px]",
        )}
      >
        <b className="block text-[18px] font-semibold text-[#222222]">Dove è successo?</b>
        <p className="mt-1 text-[14px] leading-[1.45] text-[#6a6a6a]">Muovi la mappa sotto il mirino</p>
        <div className="mt-4 border-t border-[#ebebeb] pt-4">
          <span className="block truncate text-[14px] text-[#6a6a6a]" data-testid="road-add-street">
            {on ? street ?? "Sul percorso" : "Avvicina il mirino al percorso"}
          </span>
          <b
            className="mt-0.5 block text-[20px] font-semibold tabular-nums tracking-[-0.4px] text-[#222222]"
            data-testid="road-add-when"
          >
            {on ? `Passato qui alle ${hhmm(new Date(atMs))}` : "Fuori dal percorso"}
          </b>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <Btn variant="secondary" onClick={onCancel}>
            Annulla
          </Btn>
          <Btn variant="primary" onClick={onPlace} disabled={!on} data-testid="road-add-place">
            Metti qui
          </Btn>
        </div>
      </div>
    </>
  );
}

type Sentiment = "good" | "bad";
type Item = { kind: string; label: string };

/**
 * Passo 2: giudizio e griglia dei tipi, un clic sul tipo salva. UI v2: è il
 * contenuto del pannello laterale del kit (la X è del pannello, che chiama
 * `onClose`).
 */
export function RoadAddKindPanel({
  sessionId,
  point,
  custom,
  write,
  onClose,
  onAdded,
}: {
  sessionId: string;
  point: RoadAddPoint;
  custom: RoadCustomMarker[];
  write: RoadColleagueWrite;
  onClose: () => void;
  onAdded: (marker: RoadMarker) => Promise<void> | void;
}) {
  const toast = useFeedbackToast();
  const [sentiment, setSentiment] = React.useState<Sentiment>("bad");
  const [busy, setBusy] = React.useState<string | null>(null);
  // Un solo id per questo punto: un doppio invio non crea due segnalazioni.
  const [clientId] = React.useState(() => crypto.randomUUID());

  const base: Item[] = ROAD_BASE_MARKERS.map((b) => ({ kind: b.key, label: b.label }));
  const own: Item[] = custom.map((c) => ({ kind: `${CUSTOM_KIND_PREFIX}${c.id}`, label: c.label }));

  const commit = async (item: Item) => {
    if (busy) return;
    setBusy(item.kind);
    try {
      const marker = await write((confirm) =>
        roadApi.addMarker(sessionId, {
          clientId,
          kind: item.kind,
          label: item.label,
          lat: point.lat,
          lng: point.lng,
          street: point.street,
          sentiment,
          manual: true,
          ...(confirm ? { confirmOtherInstructor: true } : {}),
        }),
      );
      await onAdded(marker);
    } catch (e) {
      setBusy(null);
      if (!(e instanceof RoadColleagueCancelled)) {
        toast.error({ description: e instanceof Error && e.message ? e.message : "Segnalazione non aggiunta." });
      }
    }
  };

  const grid = (items: Item[]) => (
    <div className="grid grid-cols-4 gap-x-1.5 gap-y-3.5">
      {items.map((item) => (
        <button
          key={item.kind}
          type="button"
          onClick={() => void commit(item)}
          disabled={busy != null}
          data-testid={`road-add-kind-${item.kind}`}
          className="group flex cursor-pointer flex-col items-center gap-[7px] disabled:cursor-default"
        >
          <span
            className={cn(
              "grid size-16 place-items-center rounded-[var(--radius)] bg-[#f2f2f2] transition-[background-color,opacity] duration-200",
              busy == null && "group-hover:bg-[#e8e8e8]",
              busy != null && busy !== item.kind && "opacity-50",
            )}
          >
            {busy === item.kind ? (
              <LoadingDots />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={roadMarkerSymbol(item.kind)} alt="" className="size-[42px] object-contain" draggable={false} />
            )}
          </span>
          <span className="text-center text-[13px] leading-4 text-[#222222]">{item.label}</span>
        </button>
      ))}
    </div>
  );

  return (
    <div data-testid="road-add-kind">
      <h2 className="text-[22px] font-semibold leading-7 tracking-[-0.4px] text-[#222222]">
        {sentiment === "good" ? "Cosa è andato bene?" : "Cosa è da migliorare?"}
      </h2>
      <p className="mt-1 truncate text-[15px] text-[#6a6a6a]">
        {[hhmm(new Date(point.atMs)), point.street].filter(Boolean).join(" · ")}
      </p>

      <SegmentedControl
        fluid
        className="mt-6"
        value={sentiment}
        onChange={(v) => busy == null && setSentiment(v)}
        options={[
          { value: "bad" as const, label: "Da migliorare" },
          { value: "good" as const, label: "Fatto bene" },
        ]}
      />

      <div className="mt-6">{grid(base)}</div>
      {own.length ? (
        <>
          <RoadSectionTitle title="Della tua autoscuola" className="mt-8" />
          <div className="mt-4">{grid(own)}</div>
        </>
      ) : null}
    </div>
  );
}

/** REG-832: «Modificata da Chiara Marino · 3 dic, 17:40» (o «Aggiunta da …»), come nell'app. */
export function roadEditSignature(edited: RoadMarker["edited"]): string | null {
  if (!edited) return null;
  const d = new Date(edited.at);
  if (Number.isNaN(d.getTime())) return null;
  const day = new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", day: "numeric", month: "short" })
    .format(d)
    .replace(".", "");
  return `${edited.added ? "Aggiunta" : "Modificata"}${edited.by ? ` da ${edited.by}` : ""} · ${day}, ${hhmm(d)}`;
}
