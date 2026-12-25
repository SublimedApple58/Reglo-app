"use client";

/**
 * Road: i pezzi della cornice unica (piano road/012), come la ricerca di
 * Airbnb: elenco a sinistra, mappa a destra, sempre la stessa.
 *
 * - `RoadCtx`: la navigazione dentro Road (immediata, senza passare dal
 *   server), il palco della mappa e i due posti da riempire: i comandi in
 *   testata e ciò che galleggia sulla mappa.
 * - `RoadPane`: un elenco della colonna. Restano tutti montati uno sull'altro e
 *   si scambiano in dissolvenza; da 1024 px in su scorre solo lui.
 * - `RoadFadeStack`: le pagine figlie (dettaglio, editor), una per indirizzo:
 *   quella vecchia resta finché non è sfumata.
 */

import * as React from "react";
import Link from "next/link";
import { createPortal } from "react-dom";

import { SidePanel } from "@/components/agenda-v3/kit";
import { SkBlock, SkGhost, SkList, useSkSync } from "@/components/ui/skeleton-v2";
import { FilterChip } from "@/components/ui/v2/filter-chip";
import { cn } from "@/lib/utils";
import { ROAD_VIEWS, type RoadView } from "./road-nav";
import type { RoadStage } from "./road-stage";

export const PANE_FADE_MS = 200;

export type RoadReadyKey = RoadView | "child";

type Ctx = {
  locale: string;
  /** Va a un indirizzo: dentro Road subito, fuori con il router. */
  go: (href: string, opts?: { replace?: boolean }) => void;
  /** Torna a `href`: con la cronologia se la pagina prima è quella. */
  goBack: (href: string) => void;
  openSession: (id: string, from: RoadView, list?: string[]) => void;
  stage: RoadStage | null;
  actions: HTMLElement | null;
  /** Il piede della colonna: la CTA principale della vista. */
  foot: HTMLElement | null;
  overlay: HTMLElement | null;
  setReady: (k: RoadReadyKey) => void;
};

export const RoadCtx = React.createContext<Ctx | null>(null);
export function useRoad() {
  const ctx = React.useContext(RoadCtx);
  if (!ctx) throw new Error("useRoad va usato dentro RoadShell");
  return ctx;
}

/** Da chiamare nella vista: `ready` = ha tutto quello che si vede. */
export function useRoadReady(key: RoadReadyKey, ready: boolean) {
  const { setReady } = useRoad();
  React.useEffect(() => {
    if (ready) setReady(key);
  }, [ready, setReady, key]);
}

/** Link dentro Road: è un link vero (nuova scheda compresa), ma il clic normale è immediato. */
export function RoadLink({ href, onClick, ...rest }: React.ComponentProps<typeof Link> & { href: string }) {
  const { go } = useRoad();
  return (
    <Link
      {...rest}
      href={href}
      onClick={(e) => {
        onClick?.(e);
        if (e.defaultPrevented || !plainClick(e)) return;
        e.preventDefault();
        go(href);
      }}
    />
  );
}

export const plainClick = (e: React.MouseEvent) => !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0);

/** I comandi della vista stanno in testata, sempre nello stesso posto: cambiano in dissolvenza. */
export function RoadActions({ active, children }: { active: boolean; children: React.ReactNode }) {
  const { actions } = useRoad();
  if (!actions) return null;
  return createPortal(
    <div inert={!active} className={cn("justify-self-end transition-[opacity,visibility] duration-200 ease-v2 [grid-area:1/1]", active ? "visible opacity-100" : "invisible opacity-0")}>
      {children}
    </div>,
    actions,
  );
}

/**
 * La CTA principale della vista: un piede fisso in fondo alla colonna, sempre
 * in vista, mai attaccata alle pill (Tiziano, 25/12/2026). Sul telefono è la
 * barra in fondo allo schermo. La vista che lo usa sta in un `RoadPane foot`.
 */
export function RoadFoot({ active, children }: { active: boolean; children: React.ReactNode }) {
  const { foot } = useRoad();
  if (!foot) return null;
  return createPortal(
    <div
      inert={!active}
      className={cn(
        "grid bg-white transition-[opacity,visibility] duration-200 ease-v2 lg:absolute lg:inset-x-0 lg:bottom-0",
        "max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-20 max-lg:border-t max-lg:border-[#ebebeb] max-lg:px-4 max-lg:py-3 max-md:bottom-[calc(64px+env(safe-area-inset-bottom))]",
        active ? "visible opacity-100" : "invisible opacity-0",
      )}
    >
      {children}
    </div>,
    foot,
  );
}

/**
 * Il pannello laterale del kit, fuori dalla cornice: la colonna ha una maschera
 * (la riga in fondo sfuma) che taglierebbe anche lui.
 */
export function RoadPanel(props: React.ComponentProps<typeof SidePanel>) {
  const [host, setHost] = React.useState<HTMLElement | null>(null);
  React.useEffect(() => setHost(document.body), []);
  return host ? createPortal(<SidePanel {...props} />, host) : null;
}

/** Ciò che galleggia sulla mappa (mirino, tratto, suggerimento). */
export function RoadOverlay({ children }: { children: React.ReactNode }) {
  const { overlay } = useRoad();
  return overlay ? createPortal(children, overlay) : null;
}

/* ── colonna ─────────────────────────────────────────────────────────────── */

export function RoadPane({ on, enter, foot, children, testId }: { on: boolean; /** Lascia il posto al piede (`RoadFoot`). */ foot?: boolean; /** Arriva adesso: entra in dissolvenza. */ enter?: boolean; children: React.ReactNode; testId?: string }) {
  const ref = React.useRef<HTMLElement>(null);
  return (
    <section
      ref={ref}
      data-testid={testId}
      data-pane={on ? "on" : "off"}
      inert={!on}
      className={cn(
        "-mx-4 px-4 transition-[opacity,visibility] duration-200 ease-v2",
        on ? "visible relative opacity-100" : "invisible absolute inset-0 opacity-0 max-lg:overflow-hidden",
        enter && "animate-[v2-reveal_200ms_cubic-bezier(0.2,0,0,1)_backwards]",
        // la riga in fondo sfuma: si capisce che l'elenco continua
        "lg:absolute lg:inset-0 lg:overflow-y-auto lg:overscroll-contain lg:pb-9 lg:[mask-image:linear-gradient(#000_calc(100%-36px),transparent)] lg:[scrollbar-width:none] lg:[&::-webkit-scrollbar]:hidden",
        foot && "max-lg:pb-24 lg:bottom-[60px]",
      )}
    >
      {children}
    </section>
  );
}

/**
 * Una pagina figlia per chiave: la vecchia resta montata il tempo di sfumare.
 * `held`: il contenitore entra ed esce già in dissolvenza, quindi la prima
 * pagina non ne aggiunge una sua.
 */
export function RoadFadeStack({ id, foot, held, render }: { id: string | null; /** Le pagine con il piede. */ foot?: (id: string) => boolean; held?: boolean; render: (id: string, on: boolean) => React.ReactNode }) {
  const [ids, setIds] = React.useState<string[]>(() => (id ? [id] : []));
  const still = React.useRef<string | null>(id);
  const list = id && !ids.includes(id) ? [...ids, id] : ids;
  if (held && id && !ids.length) still.current = id;
  if (list !== ids) setIds(list);
  React.useEffect(() => {
    const t = window.setTimeout(() => setIds((cur) => (cur.some((x) => x !== id) ? cur.filter((x) => x === id) : cur)), PANE_FADE_MS + 60);
    return () => window.clearTimeout(t);
  }, [id]);
  return list.map((x) => (
    <RoadPane key={x} on={x === id} foot={foot?.(x)} enter={x !== still.current}>
      {render(x, x === id)}
    </RoadPane>
  ));
}

/**
 * Una parte di un dettaglio (guida, punto critico): un filo sopra, il titolo e,
 * se serve, un'azione leggera alla sua destra. Le righe dentro non hanno fili.
 */
export function RoadSection({ title, action, children, testId }: { title: React.ReactNode; action?: React.ReactNode; children?: React.ReactNode; testId?: string }) {
  return (
    <section data-testid={testId} className="mt-6 border-t border-[#ebebeb] pt-5 [&_.v2-item]:!border-transparent">
      <div className="flex min-h-7 items-center gap-3">
        <h3 className="min-w-0 flex-1 truncate text-[18px] font-semibold leading-6 tracking-[-0.2px] text-ink">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

/** L'azione leggera di una sezione: testo sottolineato, come nei dettagli di Airbnb. */
export function RoadTextAction({ className, ...rest }: React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      {...rest}
      className={cn(
        "-my-2 -mr-2 h-11 shrink-0 cursor-pointer rounded-[var(--radius)] px-2 text-[14px] font-medium leading-[18px] text-ink underline decoration-[#b0b0b0] underline-offset-[3px] transition-[text-decoration-color,opacity] duration-200 hover:decoration-[#222222] disabled:cursor-default disabled:opacity-40",
        className,
      )}
    />
  );
}

/** La testata di un dettaglio: il nome da solo in primo piano, sotto due righe calme. */
export function RoadHead({ title, sub, facts }: { title: React.ReactNode; sub?: React.ReactNode; facts?: React.ReactNode }) {
  return (
    <header className="pt-2">
      <h2 className="text-[28px] font-semibold leading-[34px] tracking-[-0.6px] text-ink">{title}</h2>
      {sub ? <p className="mt-1.5 text-[16px] leading-[22px] tabular-nums text-ink-2">{sub}</p> : null}
      {facts ? <p className="mt-0.5 text-[16px] leading-[22px] tabular-nums text-ink">{facts}</p> : null}
    </header>
  );
}

/** Le note di servizio (mezzo, chiusura automatica…): in fondo, piccole. */
export function RoadFineprint({ items }: { items: Array<React.ReactNode | null | false | undefined> }) {
  const shown = items.filter(Boolean);
  if (!shown.length) return null;
  return (
    <p className="mt-6 border-t border-[#ebebeb] pt-4 text-[14px] leading-5 text-ink-2">
      {shown.map((x, i) => (
        <React.Fragment key={i}>
          {i ? " · " : null}
          {x}
        </React.Fragment>
      ))}
    </p>
  );
}

/** Titolo di un gruppo e le sue righe sotto. */
export function RoadGroup({
  title,
  note,
  lead,
  children,
  testId,
}: {
  title: React.ReactNode;
  note?: React.ReactNode;
  lead?: React.ReactNode;
  children: React.ReactNode;
  testId?: string;
}) {
  return (
    <section data-testid={testId} className="pt-3.5 first:pt-2">
      <div className="flex min-h-6 items-center gap-3">
        {lead}
        <h2 className="min-w-0 flex-1 truncate text-[18px] font-semibold leading-6 tracking-[-0.2px] text-ink">{title}</h2>
        {note ? <span className="shrink-0 text-[14px] leading-[18px] text-ink-2">{note}</span> : null}
      </div>
      <div>{children}</div>
    </section>
  );
}

export type RoadChip = { key: string; label: string; onRemove: () => void };

/** I filtri diversi dal solito, in cima all'elenco che filtrano. */
export function RoadChips({ items }: { items: RoadChip[] }) {
  if (!items.length) return null;
  return (
    <div className="flex flex-wrap gap-2 pb-2 pt-1">
      {items.map((c) => (
        <FilterChip key={c.key} label={c.label} onRemove={c.onRemove} className="v2-fade" />
      ))}
    </div>
  );
}

/* ── skeleton: la forma vera ─────────────────────────────────────────────── */

const GHOST: Record<RoadView, Array<[string | null, number]>> = {
  today: [["In giro adesso", 2], ["Più tardi", 3], ["Finite", 2]],
  history: [["Giovedì 10 dicembre", 2], ["Mercoledì 9 dicembre", 3], ["Venerdì 4 dicembre", 2]],
  hotspots: [[null, 7]],
  routes: [["Nome Cognome", 2], ["Senza esaminatore", 3]],
};

export function RoadViewSkeleton({ view }: { view: RoadView }) {
  return (
    <div>
      {GHOST[view].map(([title, n], i) =>
        title ? (
          <RoadGroup key={i} title={<SkGhost className="align-top">{title}</SkGhost>}>
            <SkList n={n} face="tile" value={view !== "routes"} className="!my-0" />
          </RoadGroup>
        ) : (
          <SkList key={i} n={n} face="tile" value className="!my-0" />
        ),
      )}
    </div>
  );
}

/** `late`: compare solo se l'attesa si sente, così un dato veloce non lampeggia. `nav`: con la riga di ritorno. */
export function RoadChildSkeleton({ late, nav = true }: { late?: boolean; nav?: boolean }) {
  return (
    <div className={late ? "animate-[v2-reveal_200ms_cubic-bezier(0.2,0,0,1)_160ms_backwards]" : undefined}>
      {nav ? (
        <div className="flex h-11 items-center text-[16px] leading-5">
          <SkGhost>Punti critici</SkGhost>
        </div>
      ) : null}
      <RoadHead title={<SkGhost className="align-top">Nome Cognome</SkGhost>} sub={<SkGhost className="align-top">Giovedì 10 dicembre, 17:02 · Nome</SkGhost>} facts={<SkGhost className="align-top">12,4 km · 58 min</SkGhost>} />
      <RoadSection title={<SkGhost className="align-top">Segnalazioni</SkGhost>}>
        <SkList n={3} face="tile" value className="!my-0" />
      </RoadSection>
    </div>
  );
}

/** Le misure della cornice, uguali per lo skeleton e per la pagina vera. */
export const FRAME = {
  // annulla i margini della shell: testata 84 + cornice = una finestra esatta, la pagina non scorre
  root: "lg:-mb-12 lg:-mt-8 lg:h-[calc(100dvh-84px)] lg:grid-rows-[minmax(0,1fr)]",
  grid: "flex flex-col lg:grid lg:h-full lg:grid-cols-[380px_minmax(0,1fr)] lg:gap-8 lg:py-6 xl:grid-cols-[420px_minmax(0,1fr)]",
  aside: "max-lg:contents lg:flex lg:min-h-0 lg:flex-col",
  head: "max-lg:order-1",
  title: "mr-auto whitespace-nowrap text-[26px] font-semibold leading-8 tracking-[-0.6px] text-ink md:text-[32px] md:leading-[38px]",
  // telefono: la mappa resta in vista sotto la testata mentre l'elenco scorre
  map: "max-lg:sticky max-lg:top-16 max-lg:z-10 max-lg:order-2 max-lg:-mx-4 max-lg:bg-white max-lg:px-4 max-lg:pb-2 max-lg:pt-2 lg:min-h-0",
  mapBox: "relative h-[240px] overflow-hidden rounded-card sm:h-[320px] lg:h-full",
  list: "relative max-lg:order-3 max-lg:pt-1 lg:min-h-0 lg:flex-1",
};

/** Lo skeleton totale: testata, schede, elenco e mappa. */
export function RoadFrameSkeleton({ view, child, foot }: { view: RoadView; child: boolean; foot?: boolean }) {
  const sync = useSkSync();
  return (
    <div style={sync} className={FRAME.grid}>
      <div className={FRAME.aside}>
        <div className={FRAME.head}>
          <div className="flex h-12 items-center gap-2">
            <span className={FRAME.title}>
              <SkGhost className="align-top">Road</SkGhost>
            </span>
            {child || view === "today" || view === "routes" ? null : <SkBlock className="size-11 !rounded-full" />}
          </div>
          <div className="flex items-center gap-2 overflow-hidden pb-3 pt-3.5">
            {ROAD_VIEWS.map((v) => (
              <span
                key={v.value}
                className="my-0.5 flex h-10 shrink-0 animate-[v2-pulse_1.4s_ease-in-out_infinite] items-center whitespace-nowrap rounded-full bg-[#f2f2f2] px-[15px] text-[13px] font-medium text-transparent [animation-delay:var(--sk-sync,0ms)]"
              >
                {v.label}
              </span>
            ))}
          </div>
        </div>
        <div className={cn(FRAME.list, "lg:overflow-hidden")}>{child ? <RoadChildSkeleton /> : <RoadViewSkeleton view={view} />}
          {foot ? <div className="absolute inset-x-0 bottom-0 bg-white pt-3 max-lg:hidden"><SkBlock className="h-12 w-full" /></div> : null}
        </div>
      </div>
      <div className={FRAME.map}>
        <SkBlock className={cn(FRAME.mapBox, "!rounded-card")} />
      </div>
    </div>
  );
}
