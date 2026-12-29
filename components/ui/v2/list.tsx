import * as React from "react";
import { IconChevronRight } from "@tabler/icons-react";

import { cn } from "@/lib/utils";
import { LineIcon, type LineIconName } from "@/components/ui/line-icon";
import { Pressable, isPressable, type PressableProps } from "./pressable";

/**
 * Elenchi v2 = `ListSection`/`ListRow` del mobile (Profilo e impostazioni di
 * Airbnb): niente card, titolo di sezione 18/600, righe alte 72 (20 sopra e
 * sotto) separate da un filo #EBEBEB; a sinistra l'icona a linea 24 (16 al
 * testo), voce 16/400 nera, riga grigia 14 sotto, valore a destra (nero se
 * compilato, grigio se vuoto) e chevron grigio se la riga si apre. Tutta la
 * riga è il bersaglio. Sezioni distanziate di 40.
 *
 * `detail`: righe del dettaglio (Airbnb «Come arrivare»), senza fili, passo 16
 * sopra e sotto, voce 16 nera e descrizione 16 grigia, niente chevron.
 *
 * `nav`: voci di navigazione (colonna delle Impostazioni), senza fili; la voce
 * aperta ha il fondo grigio.
 */
const DetailCtx = React.createContext(false);

export function ListSection({
  title,
  action,
  detail,
  nav,
  first,
  className,
  children,
}: {
  title?: React.ReactNode;
  /** Link d'azione a destra del titolo («Mostra tutti»). */
  action?: React.ReactNode;
  detail?: boolean;
  /** Elenco di navigazione (voci di menu): niente fili, bastano spazio e gerarchia. */
  nav?: boolean;
  first?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  const rows = React.Children.toArray(children).filter(Boolean);
  return (
    <section className={cn(first ? "mt-0" : "mt-10", className)}>
      {title ? (
        <div className="mb-1 flex items-baseline justify-between gap-4">
          <h2 className="text-t-section text-ink">{title}</h2>
          {action}
        </div>
      ) : null}
      <DetailCtx.Provider value={!!detail}>
        {rows.map((row, i) => (
          <React.Fragment key={(React.isValidElement(row) && row.key) || i}>
            {i > 0 && !detail && !nav ? <div aria-hidden className="h-px bg-line" /> : null}
            {row}
          </React.Fragment>
        ))}
      </DetailCtx.Provider>
    </section>
  );
}

export function ListRow({
  icon,
  leading,
  label,
  sub,
  value,
  valueEmpty,
  trailing,
  danger,
  todo,
  chevron,
  className,
  ...press
}: Omit<PressableProps, "children" | "className"> & {
  icon?: LineIconName;
  /** Al posto dell'icona: avatar, miniatura. */
  leading?: React.ReactNode;
  label: React.ReactNode;
  sub?: React.ReactNode;
  value?: React.ReactNode;
  /** Il valore è vuoto o un segnaposto: grigio. */
  valueEmpty?: boolean;
  /** Interruttore, casella, bottone: sta a destra al posto del chevron. */
  trailing?: React.ReactNode;
  danger?: boolean;
  /** La riga grigia sotto è «da fare»: nera, sempre regolare. */
  todo?: boolean;
  /** Forza o nasconde il chevron (default: c'è se la riga si apre e non ha `trailing`). */
  chevron?: boolean;
  className?: string;
}) {
  const detail = React.useContext(DetailCtx);
  const pressable = isPressable(press);
  const showChevron = !detail && (chevron ?? (pressable && !trailing));
  return (
    <Pressable
      {...press}
      className={cn(
        "group/row relative -mx-3 flex w-[calc(100%+24px)] items-center rounded-[var(--radius)] px-3 text-left outline-none transition-colors duration-200 ease-v2 focus-visible:ring-2 focus-visible:ring-ink",
        detail ? "items-start gap-4 py-4" : "min-h-[72px] gap-[13px] py-5",
        pressable && "cursor-pointer hover:bg-tile active:bg-fill",
        press.disabled && "opacity-45",
        className,
      )}
    >
      {icon ? <LineIcon name={icon} size={24} className={cn(danger && "text-danger")} /> : leading}
      <span className={cn("min-w-0", value !== undefined ? "max-w-[55%] flex-none" : "flex-1")}>
        <span className={cn("block text-t-body text-ink", detail && "leading-5", danger && "text-danger")}>{label}</span>
        {sub ? (
          <span
            className={cn(
              "block",
              detail ? "mt-[3.5px] text-t-body leading-5 text-ink-2" : "mt-0.5 text-t-meta text-ink-2",
              todo && "text-ink",
            )}
          >
            {sub}
          </span>
        ) : null}
      </span>
      {value !== undefined ? (
        <span className={cn("min-w-0 flex-1 truncate text-right text-t-body tabular-nums", valueEmpty ? "text-ink-2" : "text-ink")}>
          {value}
        </span>
      ) : null}
      {trailing ? <span className="flex flex-none items-center self-center">{trailing}</span> : null}
      {showChevron ? (
        <IconChevronRight aria-hidden size={20} stroke={1.6} className="flex-none text-ink-3" />
      ) : null}
    </Pressable>
  );
}
