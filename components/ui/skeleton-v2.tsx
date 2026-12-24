"use client";

import * as React from "react";
import { useShape } from "@/lib/ui/shape-memory";
import { cn } from "@/lib/utils";

/**
 * Skeleton unico della web app v2 (Tiziano, 20/12/2026).
 *
 * Regole:
 * - lo skeleton ricalca l'impalcatura VERA della schermata (stesse classi e
 *   misure), così all'arrivo dei dati non si sposta niente;
 * - compare subito (nessun ritardo) e sfuma in 240 ms mentre il contenuto
 *   vero sfuma dentro nello stesso punto;
 * - se i dati ci sono già, niente skeleton: il contenuto si mostra e basta.
 *
 * Pezzi: `SkBar` (riga di testo), `SkCircle` (avatar), `SkBlock` (blocco
 * pieno) e `SkeletonSwap` (lo scambio skeleton → contenuto). Forme pronte che
 * ricalcano i componenti v2 (`components/ui/v2`): `SkSectionTitle`,
 * `SkList` (DataList), `SkTable` (DataTable, con le intestazioni vere), `SkCard` (Surface).
 * Con `shape` ricordano quante righe e quali colonne c'erano all'ultima visita.
 */

// Respiro come il mobile (`SkeletonPulse`): opacità 1 → 0,55 in 700 ms, niente luccichio.
// Il respiro è agganciato all'orologio della pagina (`--sk-sync`, vedi `useSkSync`): se uno skeleton
// ne sostituisce un altro identico (fallback del codice → pagina) il respiro continua, non riparte.
const SHIMMER = "block bg-[#f2f2f2] animate-[v2-pulse_1.4s_ease-in-out_infinite] [animation-delay:var(--sk-sync,0ms)]";

/** Stile da mettere sulla radice di uno skeleton: il respiro riprende dalla fase dell'orologio della pagina. */
export function useSkSync(): React.CSSProperties {
  // dopo l'idratazione e prima del disegno: il server non sa a che punto è l'orologio della pagina
  const [delay, setDelay] = React.useState(0);
  React.useLayoutEffect(() => setDelay(-Math.round(performance.now() % 1400)), []);
  return { ["--sk-sync" as string]: `${delay}ms` };
}

/**
 * Riga di testo fantasma. Con `text` la barra è larga esattamente quanto quel
 * testo (scritto trasparente): utile quando la larghezza vera dipende dal testo.
 */
export function SkBar({
  w = "100%",
  h = 12,
  text,
  className,
  style,
}: {
  w?: number | string;
  h?: number;
  text?: string;
  className?: string;
  style?: React.CSSProperties;
}) {
  if (text)
    return (
      <span aria-hidden className={cn(SHIMMER, "inline-block overflow-hidden whitespace-nowrap text-transparent", className)} style={{ height: h, borderRadius: Math.min(6, h / 2), lineHeight: `${h}px`, ...style }}>
        {text}
      </span>
    );
  return <span aria-hidden className={cn(SHIMMER, "block", className)} style={{ width: w, height: h, borderRadius: Math.min(6, h / 2), ...style }} />;
}

/**
 * L'osso che non sposta niente: un testo trasparente lungo quanto quello vero, da
 * mettere DENTRO la classe vera (titolo, riga, cella). Altezza, riga e margini
 * restano quelli del testo che arriverà: zero salti allo scambio.
 */
export function SkGhost({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span aria-hidden className={cn(SHIMMER, "!inline-block max-w-full select-none whitespace-nowrap !text-transparent [clip-path:inset(18%_0_18%_0_round_5px)]", className)}>
      {children}
    </span>
  );
}

export function SkCircle({ size = 40, className }: { size?: number; className?: string }) {
  return <span aria-hidden className={cn(SHIMMER, "block flex-none rounded-full", className)} style={{ width: size, height: size }} />;
}

export function SkBlock({ className, style }: { className?: string; style?: React.CSSProperties }) {
  return <span aria-hidden className={cn(SHIMMER, "block rounded-[var(--radius)]", className)} style={style} />;
}

export const SKELETON_FADE_MS = 240;

/**
 * Scambio skeleton → contenuto, fermo nello stesso riquadro.
 * Il contenuto resta sempre montato (opacità 0 finché non è pronto) e lo
 * skeleton gli sta sopra in assoluto: all'arrivo dei dati il primo sfuma via
 * e il secondo sfuma dentro, poi lo skeleton si smonta.
 */
export function SkeletonSwap({
  ready,
  skeleton,
  children,
  className,
}: {
  ready: boolean;
  skeleton: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  // pronto al primo disegno = niente skeleton e niente dissolvenza
  const [shown, setShown] = React.useState(!ready);
  const [fading, setFading] = React.useState(false);
  React.useEffect(() => {
    if (!ready) {
      setShown(true);
      setFading(false);
      return;
    }
    if (!shown) return;
    setFading(true);
    const t = window.setTimeout(() => setShown(false), SKELETON_FADE_MS + 40);
    return () => window.clearTimeout(t);
  }, [ready, shown]);

  return (
    <div className={cn("relative", className)}>
      <div
        className="absolute inset-0"
        // una sola dissolvenza: le animazioni interne risultano già finite (come in `Reveal`)
        data-reveal={shown ? "" : undefined}
        style={{
          opacity: ready ? 1 : 0,
          transition: shown ? `opacity ${SKELETON_FADE_MS}ms cubic-bezier(0.2,0,0,1)` : undefined,
        }}
        aria-busy={!ready}
      >
        {children}
      </div>
      {shown && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0"
          style={{
            opacity: fading ? 0 : 1,
            transition: `opacity ${SKELETON_FADE_MS}ms cubic-bezier(0.2,0,0,1)`,
          }}
        >
          {skeleton}
        </div>
      )}
    </div>
  );
}

/** Una riga di testo alta quanto la riga vera (`line`), l'osso al centro alto `h`. */
export function SkText({ w, line, h, className }: { w: number | string; line: number; h: number; className?: string }) {
  return (
    <span aria-hidden className={cn("flex items-center", className)} style={{ height: line }}>
      <SkBar w={w} h={h} />
    </span>
  );
}

/** Titolo di sezione 18/24 (`text-t-section`). */
export function SkSectionTitle({ w = 232, className }: { w?: number | string; className?: string }) {
  return <SkText w={w} line={24} h={16} className={className} />;
}

/** Una card intera (protagonista, mappa, copertina): un osso solo col raggio delle card. */
export function SkCard({ h, hero, className }: { h: number; hero?: boolean; className?: string }) {
  return <SkBlock className={cn(hero ? "rounded-hero" : "rounded-card", className)} style={{ height: h }} />;
}

/**
 * Lo scambio di PAGINA (review Tiziano 23/12/2026): lo skeleton TOTALE della
 * sezione (testata compresa) resta finché TUTTI i dati non ci sono; poi UN solo
 * passaggio: SOLO una dissolvenza di opacità di 240 ms (niente spostamento dal
 * basso, niente cascate) mentre lo skeleton sfuma via nello stesso punto.
 * Niente pezzi a scaglioni: un solo `ready` per tutta la sezione o la tab.
 *
 * Skeleton e contenuto stanno nella stessa cella di griglia (uno sopra
 * l'altro), quindi l'altezza non salta durante lo scambio. Se i dati ci sono
 * già al primo disegno, niente skeleton e niente dissolvenza.
 */
export function Reveal({
  ready,
  skeleton,
  children,
  className,
  keepMounted = false,
}: {
  ready: boolean;
  skeleton: React.ReactNode;
  /** Si disegna solo a dati pronti (con `keepMounted` anche prima, invisibile). */
  children: React.ReactNode;
  className?: string;
  /** Il contenuto carica da sé i suoi dati: resta montato e invisibile finché non è pronto (es. le viste con la mappa). */
  keepMounted?: boolean;
}) {
  const [skel, setSkel] = React.useState(!ready);
  // per i primi 700 ms il contenuto ha `data-reveal`: le animazioni interne risultano già finite
  // (una sola dissolvenza per la pagina) e, tolto l'attributo, non ripartono.
  const [settled, setSettled] = React.useState(ready);
  const instant = React.useRef(ready);
  React.useEffect(() => {
    if (!ready) {
      setSkel(true);
      setSettled(false);
      return;
    }
    const a = window.setTimeout(() => setSkel(false), REVEAL_MS + 40);
    const b = window.setTimeout(() => setSettled(true), 700);
    return () => {
      window.clearTimeout(a);
      window.clearTimeout(b);
    };
  }, [ready]);
  return (
    <div className={cn("grid grid-cols-[minmax(0,1fr)]", className)}>
      {ready || keepMounted ? (
        <div
          data-reveal={settled ? undefined : ""}
          aria-hidden={!ready || undefined}
          inert={!ready || undefined}
          style={{ gridArea: "1 / 1", opacity: ready ? undefined : 0, animation: !ready || instant.current ? undefined : `v2-reveal ${REVEAL_MS}ms cubic-bezier(0.25,0.1,0.25,1) both` }}
        >
          {children}
        </div>
      ) : null}
      {skel ? (
        <div
          aria-hidden
          aria-busy={!ready}
          className="pointer-events-none"
          style={{ gridArea: "1 / 1", opacity: ready ? 0 : 1, transition: `opacity ${REVEAL_MS}ms cubic-bezier(0.25,0.1,0.25,1)` }}
        >
          {skeleton}
        </div>
      ) : null}
    </div>
  );
}

/** Durata dello scambio skeleton → contenuto di una pagina intera. */
export const REVEAL_MS = 240;

/* ── i due skeleton delle liste, gli unici (Tiziano, 24/12/2026) ─────────── */

const SK_NAMES = ["Nome Cognome", "Nome e Cognome", "Nome Lungo Cognome", "Nome Cogn"] as const;
const SK_SUBS = ["Patente B · dettaglio", "Una riga grigia sotto", "Patente B", "Riga con due dati"] as const;
const skRows = (n: number) => Array.from({ length: Math.min(Math.max(n, 1), 12) }, (_, i) => i);

/**
 * LO skeleton della lista: le stesse classi di `DataList` e `DataRow`, quindi passo, fili e
 * margini sono quelli veri. `shape` è lo stesso della lista: ricorda quante righe aveva.
 */
export function SkList({
  n = 8,
  shape,
  face = "circle",
  sub = true,
  value,
  action,
  className,
}: {
  n?: number;
  shape?: string;
  /** Volto 48, quadratino 48 (guide, percorsi, postazioni), mezzo 64×48 o niente. */
  face?: "circle" | "tile" | "vehicle" | "none";
  sub?: boolean;
  /** Un valore a destra. */
  value?: boolean;
  /** Un bottone a destra. */
  action?: boolean;
  className?: string;
}) {
  const mem = useShape(shape ?? "-", { n });
  return (
    <div aria-hidden className={cn("v2-list", className)}>
      {skRows(mem.n).map((i) => (
        <div key={i} className="v2-item">
          {face === "circle" ? <SkCircle size={48} /> : face === "tile" ? <SkBlock className="size-12 flex-none" /> : face === "vehicle" ? <SkBlock className="h-12 w-16 flex-none !rounded-[10px]" /> : null}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[16px] leading-5">
              <SkGhost className="align-top">{SK_NAMES[i % 4]}</SkGhost>
            </span>
            {sub ? (
              <span className="mt-0.5 block truncate text-[14px] leading-[18px]">
                <SkGhost className="align-top">{SK_SUBS[i % 4]}</SkGhost>
              </span>
            ) : null}
          </span>
          {value ? (
            <span className="flex-none text-[16px] leading-5 max-sm:text-[14px]">
              <SkGhost className="align-top">{i % 2 ? "12 h" : "In pari"}</SkGhost>
            </span>
          ) : null}
          {action ? <SkBlock className="h-10 w-[104px] flex-none" /> : null}
        </div>
      ))}
    </div>
  );
}

export type SkCol = { label: string; width?: number | string; right?: boolean };

/**
 * LO skeleton della tabella: intestazioni VERE (le stesse parole, già al loro posto) e righe
 * fantasma al passo di `DataTable`. `cols` vale alla prima apertura; poi, con `shape`, le
 * colonne e le righe sono quelle dell'ultima volta.
 */
export function SkTable({
  cols: initial,
  rows = 8,
  avatar = true,
  shape,
  className,
}: {
  cols: SkCol[];
  rows?: number;
  avatar?: boolean;
  shape?: string;
  className?: string;
}) {
  const { cols, n } = useShape(shape ?? "-", { cols: initial, n: rows });
  const widths = ["62%", "48%", "56%", "40%", "52%"];
  return (
    <table aria-hidden className={cn("v2-table v2-data-table w-full table-fixed border-collapse text-left", className)}>
      <colgroup>
        {cols.map((c) => (
          <col key={c.label} style={{ width: c.width }} />
        ))}
      </colgroup>
      <thead>
        <tr className="border-b border-[#ebebeb] text-[14px] leading-[18px] text-ink-2">
          {cols.map((c, i) => (
            <th key={c.label} className={cn("py-3 font-normal", c.right ? "pl-4 text-right" : i < cols.length - 1 && "pr-4")}>
              {c.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {skRows(n).map((r) => (
          <tr key={r} className="h-[var(--row-table)] border-b border-[#ebebeb]">
            {cols.map((c, i) => (
              <td key={c.label} className={cn("py-2 align-middle", c.right ? "pl-4" : i < cols.length - 1 && "pr-4")}>
                {i === 0 && avatar ? (
                  <span className="flex items-center gap-3">
                    <SkCircle size={40} />
                    <span className="min-w-0 truncate text-[16px] leading-5">
                      <SkGhost className="align-top">{SK_NAMES[r % 4]}</SkGhost>
                    </span>
                  </span>
                ) : (
                  <SkBar w={c.right ? 40 : widths[(r + i) % widths.length]} h={12} className={c.right ? "ml-auto" : undefined} />
                )}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
