"use client";

import * as React from "react";
import { Plus, X } from "lucide-react";

import { roadApi, type RoadMarker } from "@/lib/autoscuole/road/client";
import { CUSTOM_KIND_PREFIX, ROAD_BASE_MARKERS, type RoadCustomMarker } from "@/lib/autoscuole/road/catalog";
import { roadMarkerSymbol } from "@/lib/autoscuole/road/symbols";
import { cn } from "@/lib/utils";
import { LoadingDots } from "@/components/ui/loading-dots";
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
.road-add-cross i{position:absolute;display:block;background:#111;box-shadow:0 0 0 1.5px rgba(255,255,255,.9)}
.road-add-cross .h{width:64px;height:2px;left:-32px;top:-1px}
.road-add-cross .v{width:2px;height:64px;left:-1px;top:-32px}
.road-add-cross .r{width:44px;height:44px;left:-22px;top:-22px;border-radius:50%;background:rgba(255,255,255,.3);border:2px solid #111;box-shadow:0 0 0 1.5px rgba(255,255,255,.9),0 4px 14px rgba(0,0,0,.18)}
.road-add-cross .d{width:6px;height:6px;left:-3px;top:-3px;border-radius:50%}
.road-add-pin{width:22px;height:22px;border-radius:50%;background:#fff;border:5px solid #111;box-shadow:0 2px 8px rgba(0,0,0,.28);animation:road-add-fade 220ms ${EASE} backwards}
.road-add-card{animation:road-add-up 240ms ${EASE} backwards}
.road-add-panel{animation:road-add-down 220ms ${EASE} backwards}
@keyframes road-add-fade{from{opacity:0}to{opacity:1}}
@keyframes road-add-up{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
@keyframes road-add-down{from{opacity:0;transform:translateY(-4px)}to{opacity:1;transform:none}}
`}</style>
  );
}

/** Il comando in fondo alla card «Segnalazioni»: secondario, largo quanto la card. */
export function RoadAddButton({ disabled, onClick }: { disabled?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      data-testid="road-marker-add"
      className="mt-2.5 flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-[var(--radius)] bg-[#f2f2f2] text-[14.5px] font-semibold text-[#222222] transition-[background-color,opacity] duration-200 hover:bg-[#e8e8e8] disabled:cursor-default disabled:opacity-40 disabled:hover:bg-[#f2f2f2]"
    >
      <Plus className="size-4" strokeWidth={2.2} />
      Aggiungi segnalazione
    </button>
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
        data-testid="road-add-where"
        className="road-add-card absolute bottom-3 left-3 right-3 z-[5] rounded-[var(--radius)] bg-white px-[18px] py-4 leading-[1.25] shadow-[0_4px_24px_rgba(0,0,0,0.16)] sm:bottom-4 sm:left-4 sm:right-auto sm:w-[380px]"
      >
        <b className="block text-[15.5px] font-semibold text-[#222222]">Dove è successo?</b>
        <p className="mt-1 text-[13.5px] leading-[1.45] text-[#6a6a6a]">Muovi la mappa sotto il mirino</p>
        <div className="mt-3.5 border-t border-[#f2f2f2] pt-3.5">
          <span className="block truncate text-[13px] text-[#6a6a6a]" data-testid="road-add-street">
            {on ? street ?? "Sul percorso" : "Avvicina il mirino al percorso"}
          </span>
          <b
            className="mt-0.5 block text-[19px] font-semibold tabular-nums tracking-[-0.4px] text-[#222222]"
            data-testid="road-add-when"
          >
            {on ? `Passato qui alle ${hhmm(new Date(atMs))}` : "Fuori dal percorso"}
          </b>
        </div>
        <div className="mt-3.5 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="h-11 cursor-pointer rounded-[var(--radius)] text-[14.5px] font-semibold text-[#222222] transition-colors duration-200 hover:bg-[#f6f6f6]"
          >
            Annulla
          </button>
          <button
            type="button"
            onClick={onPlace}
            disabled={!on}
            data-testid="road-add-place"
            className="h-11 cursor-pointer rounded-[var(--radius)] bg-[#222222] text-[14.5px] font-semibold text-white transition-colors duration-200 hover:bg-[#2a2a2a] disabled:cursor-default disabled:bg-[#e9e9e9] disabled:text-[#a3a3a3]"
          >
            Metti qui
          </button>
        </div>
      </div>
    </>
  );
}

type Sentiment = "good" | "bad";
type Item = { kind: string; label: string };

/** Passo 2, nella colonna sotto la lista: giudizio e griglia dei tipi. Un clic sul tipo salva. */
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
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, []);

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
              "grid size-16 place-items-center rounded-[var(--radius)] bg-[#f4f4f2] transition-[background-color,opacity] duration-200",
              busy == null && "group-hover:bg-[#ebebe8]",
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
          <span className="text-center text-[12.5px] leading-[15px] text-[#3a3a3c]">{item.label}</span>
        </button>
      ))}
    </div>
  );

  return (
    <div ref={ref} className="road-add-panel rounded-[var(--radius)] border border-[#ebebeb] p-[18px]" data-testid="road-add-kind">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <b className="block text-[17px] font-semibold tracking-[-0.2px] text-[#222222]">
            {sentiment === "good" ? "Cosa è andato bene?" : "Cosa è da migliorare?"}
          </b>
          <span className="block truncate text-[13px] text-[#6a6a6a]">
            {[hhmm(new Date(point.atMs)), point.street].filter(Boolean).join(" · ")}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          disabled={busy != null}
          aria-label="Chiudi"
          className="grid size-[30px] cursor-pointer place-items-center rounded-full bg-transparent text-[#222222] transition-colors duration-200 hover:bg-[#f7f7f7]"
        >
          <X className="size-4" strokeWidth={2} />
        </button>
      </div>

      <div className="mt-3.5 flex rounded-[var(--radius)] bg-[#f2f2f2] p-[3px]" role="radiogroup" aria-label="Giudizio">
        {(
          [
            ["bad", "Da migliorare"],
            ["good", "Fatto bene"],
          ] as const
        ).map(([v, label]) => {
          const on = sentiment === v;
          return (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={on}
              disabled={busy != null}
              onClick={() => setSentiment(v)}
              data-testid={`road-add-${v}`}
              className={cn(
                "flex h-9 flex-1 cursor-pointer items-center justify-center rounded-[9px] text-[14px] transition-[background-color,box-shadow,color] duration-200",
                on ? "bg-white font-medium text-[#222222] shadow-[0_1px_2px_rgba(0,0,0,0.14),0_0_0_0.5px_rgba(0,0,0,0.05)]" : "text-[#6a6a6a] hover:text-[#222222]",
              )}
            >
              {label}
            </button>
          );
        })}
      </div>

      <div className="mt-4">{grid(base)}</div>
      {own.length ? (
        <>
          <span className="mt-[18px] block text-[12.5px] font-semibold text-[#6a6a6a]">Della tua autoscuola</span>
          <div className="mt-2.5">{grid(own)}</div>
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
