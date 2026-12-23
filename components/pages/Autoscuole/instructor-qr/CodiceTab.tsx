"use client";

import React from "react";
import { instructorLinkUrl } from "@/lib/autoscuole/instructor-initials";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Btn } from "@/components/agenda-v3/kit";
import { cn } from "@/lib/utils";
import {
  IcoCopy,
  SecondaryButton,
  RowLink,
  SectionHead,
} from "@/components/pages/Autoscuole/instructors-v2/shared";
import {
  InstructorQrCard,
  QR_CARD_FILMS,
  type QrCardFormat,
} from "@/components/pages/Autoscuole/instructor-qr/InstructorQrCard";
import {
  PRINT_CSS,
  downloadQrSheetPng,
  printQrSheet,
} from "@/components/pages/Autoscuole/instructor-qr/qr-card-export";

// REG-451 · UI v2 (fase 7, 20/12/2026) — scheda «Codice» del dettaglio istruttore,
// visibile solo con la gestione autonoma: chiave + link per gli allievi, e la card
// QR da stampare direttamente nella scheda (formato, sfondo, Scarica PNG, Stampa).
// Fonte: anteprima approvata f7.html, schermata `codice`.

const AMAZON_POCKET_URL = "https://www.amazon.it/s?k=porta+tessera+adesivo+trasparente+cruscotto+auto";

/** Larghezza della card nell'anteprima e altezza fissa della colonna (verticale scalata). */
const PREVIEW_W = 240;
const PREVIEW_H = 400;
/** Misure naturali delle due card (InstructorQrCard), per la scala. */
const NATURAL: Record<QrCardFormat, { w: number; h: number }> = {
  vert: { w: 392, h: 652 },
  horiz: { w: 600, h: 380 },
};
const FADE_MS = 200;

const FADE_CSS = `@keyframes qr-card-in{from{opacity:0}to{opacity:1}}@keyframes qr-card-out{from{opacity:1}to{opacity:0}}`;

type CardData = { code: string; instructorName: string; companyName: string };
type Layer = { id: number; format: QrCardFormat; filmKey: string };

const FORMAT_OPTIONS: Array<{ value: QrCardFormat; label: string }> = [
  { value: "vert", label: "Verticale" },
  { value: "horiz", label: "Orizzontale" },
];

/** Il primario del kit fuori da `.root`: i token che usa li diamo qui; da occupato resta nero. */
const PRIMARY_STYLE = {
  "--ink": "#222222",
  "--r": "var(--radius)",
  "--ease": "cubic-bezier(0.2, 0, 0, 1)",
  "--line-strong": "#222222",
  "--ink3": "#ffffff",
  height: 48,
  padding: "0 24px",
  fontSize: 16,
} as React.CSSProperties;

function useFlag(ms = 2000): [boolean, () => void] {
  const [on, setOn] = React.useState(false);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  React.useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  const fire = React.useCallback(() => {
    setOn(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setOn(false), ms);
  }, [ms]);
  return [on, fire];
}

export function CodiceTab({ instructorId }: { instructorId: string }) {
  const toast = useFeedbackToast();
  const [card, setCard] = React.useState<CardData | null>(null);
  const [keyCopied, fireKeyCopied] = useFlag();
  const [linkCopied, fireLinkCopied] = useFlag();
  const [downloading, setDownloading] = React.useState(false);
  const [layers, setLayers] = React.useState<Layer[]>([{ id: 0, format: "vert", filmKey: QR_CARD_FILMS[0].key }]);
  const nextId = React.useRef(1);
  const sheetRef = React.useRef<HTMLDivElement | null>(null);

  const current = layers[layers.length - 1];
  const film = QR_CARD_FILMS.find((f) => f.key === current.filmKey) ?? QR_CARD_FILMS[0];

  // La scheda esiste solo per gli istruttori in gestione autonoma: la chiave serve
  // subito, quindi la card si prepara all'apertura del tab.
  React.useEffect(() => {
    let active = true;
    setCard(null);
    fetch(`/api/autoscuole/instructors/${instructorId}/qr-card`, { cache: "no-store" })
      .then((r) => r.json() as Promise<{ success: boolean; message?: string; data?: CardData }>)
      .catch(() => ({ success: false as const, message: undefined, data: undefined }))
      .then((res) => {
      if (!active) return;
      if (res.success && res.data) setCard(res.data);
      else toast.error({ description: res.message ?? "Impossibile recuperare il codice." });
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [instructorId]);

  // Cambio di formato o sfondo: la card nuova sfuma sopra la vecchia, poi la vecchia se ne va.
  React.useEffect(() => {
    if (layers.length < 2) return;
    const t = setTimeout(() => setLayers((ls) => ls.slice(-1)), FADE_MS);
    return () => clearTimeout(t);
  }, [layers]);

  const choose = (next: Partial<Omit<Layer, "id">>) => {
    setLayers((ls) => {
      const top = ls[ls.length - 1];
      const merged = { format: next.format ?? top.format, filmKey: next.filmKey ?? top.filmKey };
      if (merged.format === top.format && merged.filmKey === top.filmKey) return ls;
      return [top, { id: nextId.current++, ...merged }];
    });
  };

  const linkUrl = card ? instructorLinkUrl(window.location.origin, card.code) : "";
  const linkLabel = linkUrl.replace(/^https?:\/\//, "");
  const firstName = card?.instructorName.trim().split(/\s+/)[0] || "questo istruttore";

  const copyCode = () => {
    if (!card) return;
    void navigator.clipboard.writeText(card.code);
    fireKeyCopied();
  };
  const copyLink = () => {
    if (!card) return;
    void navigator.clipboard.writeText(linkUrl);
    fireLinkCopied();
  };

  const downloadPng = async () => {
    if (!card || downloading) return;
    setDownloading(true);
    try {
      await downloadQrSheetPng(sheetRef.current, card.instructorName);
    } catch {
      toast.error({ description: "Non sono riuscito a preparare il PNG. Riprova." });
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div id="istr-tab-codice" data-testid="instructor-codice-tab" className="flex min-w-0 flex-col">
      <style>{PRINT_CSS + FADE_CSS}</style>

      <section className="mt-8">
        <SectionHead
          title="Chiave istruttore"
          sub={`Chi si registra con questa chiave entra nell'autoscuola già assegnato a ${firstName}.`}
        />
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4 border-b border-[#ebebeb] py-6">
          {card ? (
            <span
              data-testid="instructor-key-value"
              className="text-[40px] font-semibold leading-[48px] tracking-[6px] text-[#222222] [font-variant-numeric:tabular-nums]"
            >
              {card.code}
            </span>
          ) : (
            <span aria-hidden className="block h-12 w-[200px] animate-pulse rounded-[var(--radius)] bg-[#f7f7f7]" />
          )}
          <SecondaryButton onClick={copyCode}>
            <IcoCopy />
            {keyCopied ? "Copiata" : "Copia chiave"}
          </SecondaryButton>
        </div>
        <div className="flex items-start justify-between gap-6 border-b border-[#ebebeb] py-6">
          <div className="min-w-0 flex-1">
            <div className="text-[16px] leading-5 text-[#222222]">Link per gli allievi</div>
            <div className="mt-1 break-words text-[14px] leading-[18px] text-[#6a6a6a]">
              {card ? `${linkLabel} · ` : ""}apre la registrazione con la chiave già inserita
            </div>
          </div>
          <RowLink onClick={copyLink} disabled={!card}>
            {linkCopied ? "Copiato" : "Copia link"}
          </RowLink>
        </div>
      </section>

      <section className="mt-12">
        <SectionHead
          title="Card QR da stampare"
          sub={`L'allievo la inquadra dall'app e viene associato a ${firstName}.`}
        />
        <div className="mt-6 grid grid-cols-1 items-start gap-8 md:grid-cols-[240px_minmax(0,1fr)] md:gap-12">
          <div className="relative mx-auto md:mx-0" style={{ width: PREVIEW_W, height: PREVIEW_H }}>
            {card ? (
              layers.map((layer, i) => {
                const isCurrent = i === layers.length - 1;
                const layerFilm = QR_CARD_FILMS.find((f) => f.key === layer.filmKey) ?? QR_CARD_FILMS[0];
                return (
                  <ScaledCard
                    key={layer.id}
                    format={layer.format}
                    current={isCurrent}
                    animate={layers.length > 1}
                    sheetRef={isCurrent ? sheetRef : undefined}
                  >
                    <InstructorQrCard
                      format={layer.format}
                      film={layerFilm}
                      instructorName={card.instructorName}
                      companyName={card.companyName}
                      code={card.code}
                      qrValue={linkUrl}
                    />
                  </ScaledCard>
                );
              })
            ) : (
              <div aria-hidden className="h-full w-full animate-pulse rounded-[14px] bg-[#f7f7f7]" />
            )}
          </div>

          <div className="min-w-0">
            <div className="mb-3 text-[16px] leading-5 text-[#222222]">Formato</div>
            <SegmentedControl
              fluid
              value={current.format}
              onChange={(format) => choose({ format })}
              options={FORMAT_OPTIONS}
            />

            <div className="mt-7 text-[16px] leading-5 text-[#222222]">Sfondo</div>
            <div className="mt-3 grid grid-cols-6 gap-2">
              {QR_CARD_FILMS.map((f) => {
                const on = f.key === film.key;
                return (
                  <button
                    key={f.key}
                    type="button"
                    aria-label={`${f.title} · ${f.year}`}
                    aria-pressed={on}
                    onClick={() => choose({ filmKey: f.key })}
                    className={cn(
                      "block aspect-[3/2] w-full cursor-pointer rounded-[8px] bg-cover bg-center outline-offset-2 transition-[outline-color] duration-150",
                      on ? "outline-2 outline-[#222222] [outline-style:solid]" : "outline-0",
                    )}
                    style={{ backgroundImage: `url(${f.src})` }}
                  />
                );
              })}
            </div>
            <div className="mt-2 text-[14px] leading-5 text-[#6a6a6a]">
              {film.title} · {film.year}
            </div>

            <div className="mt-7 flex flex-wrap gap-3">
              <Btn variant="primary" loading={downloading} disabled={!card} onClick={() => void downloadPng()} style={PRIMARY_STYLE}>
                Scarica PNG
              </Btn>
              <SecondaryButton onClick={() => card && printQrSheet(sheetRef.current)}>Stampa</SecondaryButton>
            </div>

            <p className="mt-6 max-w-[420px] text-[14px] leading-5 text-[#6a6a6a]">
              Lo scotch non è incluso: una tasca adesiva trasparente per cruscotto la tiene ferma.{" "}
              <a
                href={AMAZON_POCKET_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-[#222222] underline underline-offset-2 hover:text-[#222222]"
              >
                Cerca su Amazon
              </a>
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}

/** Card in scala a 240 px con raggio e ombra delle card; il nodo `qr-card-sheet` è quello
 *  che PNG e stampa clonano (con le linee di taglio, nascoste a schermo). L'altezza vera
 *  della card si misura, così la cornice non taglia niente. */
function ScaledCard({
  format,
  current,
  animate,
  sheetRef,
  children,
}: {
  format: QrCardFormat;
  current: boolean;
  animate: boolean;
  sheetRef?: { current: HTMLDivElement | null };
  children: React.ReactNode;
}) {
  const nat = NATURAL[format];
  const scale = PREVIEW_W / nat.w;
  const [h, setH] = React.useState(nat.h);
  const own = React.useRef<HTMLDivElement | null>(null);
  React.useLayoutEffect(() => {
    const el = own.current;
    if (!el) return;
    const measure = () => setH(el.offsetHeight || nat.h);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [nat.h]);
  const setRefs = (el: HTMLDivElement | null) => {
    own.current = el;
    if (sheetRef) sheetRef.current = el;
  };

  return (
    <div
      aria-hidden={current ? undefined : true}
      className={cn(
        "absolute left-0 top-0 overflow-hidden rounded-[14px] shadow-[var(--shadow-v2-card)]",
        !current && "pointer-events-none",
      )}
      style={{
        width: PREVIEW_W,
        height: Math.round(h * scale),
        zIndex: current ? 1 : 0,
        animation: animate
          ? `${current ? "qr-card-in" : "qr-card-out"} ${FADE_MS}ms cubic-bezier(0.2, 0, 0, 1) forwards`
          : undefined,
      }}
    >
      <div
        ref={setRefs}
        data-testid={current ? "qr-card-sheet" : undefined}
        className="flex items-center justify-center bg-white p-0"
        style={{ width: nat.w, transform: `scale(${scale})`, transformOrigin: "top left" }}
      >
        <div className="relative p-0">
          <div data-print-only="1" className="absolute inset-0 hidden rounded-[26px] border-2 border-dashed border-[#b9b9c6]" />
          <div data-print-only="1" className={cn(CUT_LABEL, "-top-3 left-10 hidden")}>
            <span className="inline-block text-[16px] leading-none" style={{ transform: "scaleX(-1)" }}>
              ✂️
            </span>
            taglia qui
          </div>
          <div data-print-only="1" className={cn(CUT_LABEL, "-bottom-3 right-10 hidden")}>
            <span className="text-[16px] leading-none">✂️</span>
            taglia qui
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}

const CUT_LABEL =
  "absolute items-center gap-1.5 bg-white px-2.5 text-[12px] font-semibold uppercase tracking-[0.4px] text-[#6f6f7c]";
