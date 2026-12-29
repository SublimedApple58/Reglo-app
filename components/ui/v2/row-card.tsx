import * as React from "react";
import { IconChevronRight, IconX } from "@tabler/icons-react";

import { cn } from "@/lib/utils";
import { Icon3D, type Icon3DName } from "./icon-3d";
import { Pressable, isPressable, type PressableProps } from "./pressable";

/**
 * Riga-card v2 = `RowCard` del mobile (misure Airbnb «Check-in»): card bianca
 * con ombra card, raggio 20, padding 8, miniatura 64 (raggio 12) a sinistra,
 * 12 fra miniatura e testo, titolo 14/600 + UNA riga grigia 13, chevron se si
 * tocca. Si impilano con 12 di spazio (`RowCardStack`).
 * - `icon`: icona 3D 40 nel quadratino #F7F7F7 (fondo del PNG trasparente);
 * - `thumb`: foto/mappa vera 64 al posto dell'icona;
 * - `tone="suggestion"`: card grigia piatta (#F2F2F2, filo bianco), icona 48
 *   sul fondo, X per chiuderla (`onDismiss`);
 * - `lead`: riga NERA sotto il titolo (ciò che conta), sostituisce `subtitle`.
 * Al massimo due righe. Mai una riga-card senza contenuto.
 */
export function RowCard({
  icon,
  thumb,
  title,
  lead,
  subtitle,
  tone = "plain",
  trailing,
  selected,
  off,
  onDismiss,
  className,
  ...press
}: Omit<PressableProps, "children" | "className"> & {
  icon?: Icon3DName;
  thumb?: React.ReactNode;
  title: React.ReactNode;
  lead?: React.ReactNode;
  subtitle?: React.ReactNode;
  tone?: "plain" | "suggestion";
  trailing?: React.ReactNode;
  selected?: boolean;
  off?: boolean;
  onDismiss?: () => void;
  className?: string;
}) {
  const suggestion = tone === "suggestion";
  const pressable = isPressable({ ...press, disabled: press.disabled || off });
  return (
    <div
      className={cn(
        "group/rowcard relative rounded-card text-left transition-[box-shadow,transform,opacity] duration-200 ease-v2",
        suggestion ? "bg-fill shadow-[inset_0_0_0_1px_#ffffff]" : "bg-white shadow-[var(--shadow-v2-card)]",
        pressable && !suggestion && "hover:shadow-[var(--shadow-v2-card-hover)]",
        pressable && "active:scale-[0.98]",
        off && "pointer-events-none opacity-45 shadow-[inset_0_0_0_1px_#ebebeb]",
        className,
      )}
    >
      <Pressable
        {...press}
        disabled={press.disabled || off}
        className={cn(
          "flex min-h-[80px] w-full items-center gap-3 rounded-card p-2 pr-9 text-left outline-none focus-visible:ring-2 focus-visible:ring-ink",
          (trailing || onDismiss) && "pr-2",
          pressable && "cursor-pointer",
        )}
      >
        <span className="flex size-16 flex-none items-center justify-center">
          {thumb ? (
            <span className="size-16 overflow-hidden rounded-[var(--radius)] bg-fill">{thumb}</span>
          ) : icon ? (
            suggestion ? (
              <Icon3D name={icon} size={48} />
            ) : (
              <span className="flex size-16 items-center justify-center rounded-[var(--radius)] bg-tile">
                <Icon3D name={icon} size={40} />
              </span>
            )
          ) : null}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-t-strong text-ink">{title}</span>
          {lead ? (
            <span className="mt-0.5 block truncate text-t-foot text-ink">{lead}</span>
          ) : subtitle ? (
            <span className="mt-0.5 block truncate text-t-foot text-ink-2">{subtitle}</span>
          ) : null}
        </span>
        {trailing ? <span className="flex-none pr-2">{trailing}</span> : null}
      </Pressable>
      {pressable && !trailing && !onDismiss ? (
        <IconChevronRight
          aria-hidden
          size={18}
          stroke={1.6}
          className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink"
        />
      ) : null}
      {onDismiss ? (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Chiudi"
          className="absolute right-2 top-2 flex size-8 items-center justify-center rounded-full text-ink hover:bg-fill-pressed"
        >
          <IconX size={16} stroke={1.6} />
        </button>
      ) : null}
      <span
        aria-hidden
        className={cn(
          "pointer-events-none absolute inset-0 rounded-card shadow-[inset_0_0_0_2px_#222222] transition-opacity duration-200 ease-v2",
          selected ? "opacity-100" : "opacity-0",
        )}
      />
    </div>
  );
}

export function RowCardStack({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("flex flex-col gap-3", className)}>{children}</div>;
}
