"use client";

/**
 * La scheda come GRANDE DIALOG sopra la lista (Tiziano, 23/12/2026; riferimento:
 * «dettagli stanza» di Airbnb). Lo usano la scheda allievo, la vista ridotta
 * delle consorziate e gli ex allievi.
 *
 * - `ProfileDialog`: scrim, zoom dalla riga cliccata e ritorno verso la riga
 *   (solo transform e opacity), X nuda, colonna sinistra ferma e colonna destra
 *   con i livelli. Uno skeleton totale e una sola dissolvenza (`Reveal`).
 * - `Layer`: un livello della colonna destra. Quello di base è la scheda; gli
 *   altri entrano da destra (push) con la freccia indietro. Il livello coperto
 *   resta montato: tornando, lo scorrimento è dov'era.
 * - `DialogPanel`: un pannello di modifica nato altrove (Istruttori, Veicoli) che
 *   dentro il dialog diventa un livello, fuori resta il pannello laterale.
 * - `useStack`: la pila delle sotto-viste. Mai un pannello sopra il dialog.
 */

import * as React from "react";
import { createPortal } from "react-dom";

import { IconBtn, IcoClose, SidePanel } from "@/components/agenda-v3/kit";
import { Reveal } from "@/components/ui/skeleton-v2";
import { UnderlineTabs } from "@/components/ui/underline-tabs";
import { BackGlyph } from "@/components/ui/v2/close-glyph";
import { useIsDesktop } from "@/lib/ui/use-is-desktop";
import { cn } from "@/lib/utils";
import d from "./dialog.module.css";

const EXIT_MS = 240;
const PUSH_MS = 300;

/** Fogli, menu e calendari aperti sopra il dialog: Esc e Tab sono loro. */
const ABOVE =
  '[data-radix-popper-content-wrapper],[role=menu][aria-hidden="false"],[role=dialog][data-state="open"],[role=alertdialog][data-state="open"],section[role=dialog][aria-hidden="false"]';

const AsideCtx = React.createContext<React.ReactNode>(null);
/** La colonna destra, per i livelli aperti da dentro una vista; `n` = quanti sono aperti. */
const LayersCtx = React.createContext<{ host: HTMLElement | null; n: number; cover: (by: 1 | -1) => void } | null>(null);

export function ProfileDialog({
  open,
  label,
  origin,
  onClose,
  onExited,
  aside,
  ready = true,
  skeleton = null,
  children,
  testId,
}: {
  open: boolean;
  label: string;
  /** La riga da cui si apre e verso cui si richiude. Senza (link diretto) si apre dal centro. */
  origin?: HTMLElement | null;
  onClose: () => void;
  onExited: () => void;
  aside?: React.ReactNode;
  ready?: boolean;
  skeleton?: React.ReactNode;
  children: React.ReactNode;
  testId?: string;
}) {
  const [host, setHost] = React.useState<HTMLElement | null>(null);
  React.useEffect(() => setHost(document.body), []);
  const box = React.useRef<HTMLElement>(null);
  const desktop = useIsDesktop();
  const [main, setMain] = React.useState<HTMLElement | null>(null);
  const [n, setN] = React.useState(0);
  const cover = React.useCallback((by: 1 | -1) => setN((x) => x + by), []);
  const layers = React.useMemo(() => ({ host: main, n, cover }), [main, n, cover]);

  // il punto da cui cresce: il centro della riga, in coordinate del dialog
  React.useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const r = origin?.isConnected ? origin.getBoundingClientRect() : null;
    if (r && r.width) {
      const left = (window.innerWidth - el.offsetWidth) / 2;
      const top = (window.innerHeight - el.offsetHeight) / 2;
      el.style.transformOrigin = `${r.left + r.width / 2 - left}px ${r.top + r.height / 2 - top}px`;
    } else el.style.transformOrigin = "50% 50%";
  }, [open, origin, host]);

  const exited = React.useRef(onExited);
  exited.current = onExited;
  React.useEffect(() => {
    if (open) return;
    const t = window.setTimeout(() => exited.current(), EXIT_MS + 60);
    return () => window.clearTimeout(t);
  }, [open]);

  // sotto non scorre niente; la larghezza resta la stessa anche con la barra di scorrimento fissa
  React.useEffect(() => {
    if (!open) return;
    const root = document.documentElement;
    const bar = window.innerWidth - root.clientWidth;
    const prev = [root.style.overflow, document.body.style.paddingRight];
    root.style.overflow = "hidden";
    if (bar > 0) document.body.style.paddingRight = `${bar}px`;
    return () => {
      [root.style.overflow, document.body.style.paddingRight] = prev;
    };
  }, [open]);

  const close = React.useRef(onClose);
  close.current = onClose;
  React.useEffect(() => {
    if (!open || !host) return;
    box.current?.focus({ preventScroll: true });
    const h = (e: KeyboardEvent) => {
      if ((e.key !== "Escape" && e.key !== "Tab") || e.defaultPrevented || document.querySelector(ABOVE)) return;
      if (e.key === "Escape") {
        // con una sotto-vista aperta Esc torna indietro di un livello, sennò chiude
        const back = box.current?.querySelector<HTMLElement>('[data-state="in"] [data-back]');
        return back ? back.click() : close.current();
      }
      const list = [...(box.current?.querySelectorAll<HTMLElement>('button,a[href],input,textarea,select,[tabindex="0"]') ?? [])].filter(
        (x) => !x.closest("[inert]") && !(x as HTMLButtonElement).disabled && x.offsetParent !== null,
      );
      const edge = e.shiftKey ? list[0] : list.at(-1);
      const inside = box.current?.contains(document.activeElement);
      if (list.length && (!inside || document.activeElement === edge || document.activeElement === box.current)) {
        if (document.activeElement === box.current && !e.shiftKey) return;
        e.preventDefault();
        (e.shiftKey ? list.at(-1) : list[0])?.focus();
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open, host]);

  if (!host) return null;
  return createPortal(
    <div className={d.scope} data-state={open ? "open" : "closed"}>
      <div className={d.scrim} onClick={onClose} />
      <section ref={box} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} className={d.dialog} data-testid={testId}>
        <span className={d.x}>
          <IconBtn label="Chiudi" onClick={onClose}>
            <IcoClose />
          </IconBtn>
        </span>
        <Reveal ready={ready} skeleton={skeleton} className={d.fill}>
          <div className={cn(d.cols, !aside && d.single)}>
            {aside && desktop ? <aside className={d.side}>{aside}</aside> : null}
            <div ref={setMain} className={d.main}>
              <LayersCtx.Provider value={layers}>
                <AsideCtx.Provider value={desktop ? null : aside}>{children}</AsideCtx.Provider>
              </LayersCtx.Provider>
            </div>
          </div>
        </Reveal>
      </section>
    </div>,
    host,
  );
}

/** L'impalcatura del dialog per lo skeleton: stesse colonne, stesse misure. */
export function DialogFrame({ aside, lead, tabs, children, style }: { aside: React.ReactNode; lead?: React.ReactNode; tabs?: React.ReactNode; children: React.ReactNode; style?: React.CSSProperties }) {
  const desktop = useIsDesktop();
  return (
    <div className={d.cols} style={style} aria-busy="true">
      {desktop ? <aside className={d.side}>{aside}</aside> : null}
      <div className={d.main}>
        <div className={d.layer}>
          {desktop && tabs ? (
            <div className={d.lead} data-bare={lead ? undefined : ""}>
              {lead}
              {tabs}
            </div>
          ) : (
            <div className={d.bar} />
          )}
          <div className={d.scroll} style={{ overflow: "hidden" }}>
            {!desktop ? <div className={d.asideIn}>{aside}</div> : null}
            {!desktop ? lead : null}
            {!desktop && tabs ? <div className={d.sticky}>{tabs}</div> : null}
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}

export type LayerState = { open: boolean; covered: boolean; initial?: boolean };

export function Layer({
  open = true,
  covered = false,
  initial = false,
  onBack,
  right,
  footer,
  children,
}: Partial<LayerState> & {
  /** Senza `onBack` è il livello di base: la scheda. */
  onBack?: () => void;
  right?: React.ReactNode;
  footer?: React.ReactNode;
  children?: React.ReactNode;
}) {
  const asideIn = React.useContext(AsideCtx);
  const [gone, setGone] = React.useState(!open);
  React.useEffect(() => {
    if (open) return setGone(false);
    const t = window.setTimeout(() => setGone(true), PUSH_MS);
    return () => window.clearTimeout(t);
  }, [open]);
  // aperto insieme al dialog (link diretto): niente push
  const [still, setStill] = React.useState(initial);
  React.useEffect(() => setStill(false), []);
  // mentre esce tiene l'ultimo contenuto
  const last = React.useRef({ right, footer, children });
  if (open) last.current = { right, footer, children };
  if (!open && gone) return null;
  const c = last.current;
  return (
    <div className={cn(d.layer, onBack && d.over, still && d.still)} data-state={!open ? "out" : covered ? "under" : "in"} inert={!open || covered || undefined}>
      <div className={d.bar}>
        {onBack ? (
          <button type="button" data-back="" className={d.back} aria-label="Indietro" onClick={onBack}>
            <BackGlyph />
          </button>
        ) : null}
        <span className={d.right}>{c.right}</span>
      </div>
      <div className={d.scroll}>
        {!onBack && asideIn ? <div className={d.asideIn}>{asideIn}</div> : null}
        {c.children}
      </div>
      {c.footer ? <div className={d.foot}>{c.footer}</div> : null}
    </div>
  );
}

/**
 * Stesse proprietà di `SidePanel`. Dentro il dialog entra da destra come livello
 * con la freccia indietro; fuori, o con `z` (sopra un'altra vista a tutto
 * schermo), resta il pannello laterale.
 */
export function DialogPanel(props: React.ComponentProps<typeof SidePanel>) {
  const ctx = React.useContext(LayersCtx);
  const inside = ctx !== null && props.z == null;
  const cover = ctx?.cover;
  const on = inside && props.open;
  React.useEffect(() => {
    if (!on || !cover) return;
    cover(1);
    return () => cover(-1);
  }, [on, cover]);
  if (!inside) return <SidePanel {...props} />;
  if (!ctx.host) return null;
  return createPortal(
    <AsideCtx.Provider value={null}>
      <Layer open={props.open} onBack={props.onClose} right={props.right} footer={props.footer}>
        <div key={props.contentKey} className="v2-fade">
          {props.children}
        </div>
      </Layer>
    </AsideCtx.Provider>,
    ctx.host,
  );
}

/**
 * Il livello di base: in cima `lead` (la protagonista, vale per tutte le viste),
 * sotto le pill (Panoramica, Guide, …), ferme tutte e due. Le viste sono
 * tutte montate, una sopra l'altra: al tocco si scambiano in dissolvenza (180 ms)
 * e ognuna tiene il suo scorrimento. Il dialog non cambia mai altezza.
 * Sotto 1024 l'identità scorre con la pagina e le pill restano in cima.
 */
export function TabsLayer<T extends string>({
  lead,
  tabs,
  value,
  onChange,
  covered: coveredBy = false,
  label,
}: {
  lead?: React.ReactNode;
  tabs: Array<{ key: T; label: string; content: React.ReactNode }>;
  value: T;
  onChange: (key: T) => void;
  covered?: boolean;
  label: string;
}) {
  const inner = React.useContext(LayersCtx)?.n ?? 0;
  const covered = coveredBy || inner > 0;
  const asideIn = React.useContext(AsideCtx);
  const pills = <UnderlineTabs ariaLabel={label} value={value} onChange={onChange} items={tabs} className="min-w-0" />;
  const panes = tabs.map((x) => (
    <div key={x.key} role="tabpanel" aria-label={x.label} className={asideIn ? d.paneIn : cn(d.scroll, d.pane)} data-on={x.key === value} inert={x.key !== value || undefined}>
      {x.content}
    </div>
  ));
  return (
    <div className={d.layer} data-state={covered ? "under" : "in"} inert={covered || undefined}>
      {asideIn ? (
        <div className={d.bar} />
      ) : (
        <div className={d.lead} data-bare={lead ? undefined : ""}>
          {lead}
          {pills}
        </div>
      )}
      {asideIn ? (
        <div className={d.scroll}>
          <div className={d.asideIn}>{asideIn}</div>
          {lead}
          <div className={d.sticky}>{pills}</div>
          {panes}
        </div>
      ) : (
        <div className={d.panes}>{panes}</div>
      )}
    </div>
  );
}

/** Una sezione della scheda: titolo normale, un filo sopra (tranne la prima). */
export function Section({ title, n, children, testId }: { title: string; n?: number; children: React.ReactNode; testId?: string }) {
  return (
    <section className={d.section} data-testid={testId}>
      <h2 className={d.title}>
        {title}
        {n != null ? <span className={d.n}> {n}</span> : null}
      </h2>
      {children}
    </section>
  );
}

type Item<R> = { id: number; route: R; open: boolean; initial: boolean };

/** La pila delle sotto-viste. Chi esce resta montato il tempo della transizione. */
export function useStack<R>(start: () => R[]) {
  const [items, setItems] = React.useState<Array<Item<R>>>(() => start().map((route, i) => ({ id: -1 - i, route, open: true, initial: true })));
  const seq = React.useRef(0);
  const push = React.useCallback((route: R) => {
    const id = ++seq.current;
    setItems((xs) => [...xs.filter((x) => x.open), { id, route, open: true, initial: false }]);
  }, []);
  const pop = React.useCallback(
    () =>
      setItems((xs) => {
        const top = xs.findLast((x) => x.open);
        return xs.map((x) => (x === top ? { ...x, open: false } : x));
      }),
    [],
  );
  const leaving = items.some((x) => !x.open);
  React.useEffect(() => {
    if (!leaving) return;
    const t = window.setTimeout(() => setItems((xs) => xs.filter((x) => x.open)), PUSH_MS + 40);
    return () => window.clearTimeout(t);
  }, [leaving, items]);
  const live = items.filter((x) => x.open);
  return {
    items: items.map((x) => ({ ...x, covered: x.open && x !== live.at(-1) })),
    routes: live.map((x) => x.route),
    top: live.at(-1)?.route ?? null,
    depth: live.length,
    push,
    pop,
  };
}

/** Falso mentre il dialog si apre: le viste non in vista si montano a zoom finito, così non lo rallentano. */
export function useAfterZoom() {
  const [done, setDone] = React.useState(false);
  React.useEffect(() => {
    const t = window.setTimeout(() => setDone(true), 340);
    return () => window.clearTimeout(t);
  }, []);
  return done;
}

/** Per i dialog senza indirizzo proprio: Indietro e Avanti del browser li chiudono. */
export function useCloseOnHistory(close: () => void) {
  React.useEffect(() => {
    window.addEventListener("popstate", close);
    return () => window.removeEventListener("popstate", close);
  }, [close]);
}
