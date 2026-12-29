import * as React from "react";

import { cn } from "@/lib/utils";
import { Icon3D, type Icon3DName } from "./icon-3d";

/**
 * Stato vuoto v2 = `EmptyState` del mobile («Nessun messaggio» di Airbnb):
 * icona 3D (72, o più grande con `iconSize`), titolo 18/600, una riga grigia
 * 16/400, centrati; azione sotto. Niente riquadri, tondi, pillole. Entra con
 * la cascata v2.
 */
export function EmptyState({
  icon,
  image,
  iconSize = 72,
  title,
  text,
  action,
  className,
  "data-testid": testId,
}: {
  icon?: Icon3DName;
  /** Al posto di `icon`: un'icona 3D della barra di navigazione (es. il volante di Road). */
  image?: string;
  iconSize?: number;
  title: React.ReactNode;
  text?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
  "data-testid"?: string;
}) {
  return (
    <div data-testid={testId} className={cn("v2-enter flex flex-col items-center px-6 py-10 text-center", className)}>
      {icon ? <Icon3D name={icon} size={iconSize} className={iconSize > 72 ? "mb-[18px]" : "mb-4"} /> : null}
      {/* eslint-disable-next-line @next/next/no-img-element -- PNG statico piccolo */}
      {image ? <img src={image} alt="" width={iconSize} height={iconSize} draggable={false} className="mb-4 object-contain" /> : null}
      <h3 className="text-t-section text-ink">{title}</h3>
      {text ? <p className="mt-1.5 max-w-[420px] text-t-callout text-ink-2">{text}</p> : null}
      {action ? <div className="mt-5 flex justify-center">{action}</div> : null}
    </div>
  );
}

/**
 * Momento a tutta pagina v2 = `Moment` del mobile (§3.4): fondo bianco, icona
 * 3D 170 al centro, titolo 25/600, una riga grigia, CTA nera 48 e il
 * secondario sotto (16 fra i due). Niente aloni, capsule o icone attorno.
 */
export function Moment({
  icon,
  title,
  text,
  primary,
  secondary,
  top,
  className,
}: {
  icon?: Icon3DName;
  title: React.ReactNode;
  text?: React.ReactNode;
  primary?: React.ReactNode;
  secondary?: React.ReactNode;
  top?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("relative flex min-h-[520px] flex-col items-center justify-center px-6 py-16 text-center", className)}>
      {top ? <div className="absolute left-0 right-0 top-0 flex justify-between p-4">{top}</div> : null}
      {icon ? <Icon3D name={icon} size={170} className="v2-enter mb-6" /> : null}
      <h2 className="v2-enter text-t-title text-ink" style={{ "--i": 1 } as React.CSSProperties}>
        {title}
      </h2>
      {text ? (
        <p className="v2-enter mt-2 max-w-[440px] text-t-callout text-ink-2" style={{ "--i": 2 } as React.CSSProperties}>
          {text}
        </p>
      ) : null}
      {primary || secondary ? (
        <div className="v2-enter mt-8 flex w-full max-w-[360px] flex-col gap-4" style={{ "--i": 3 } as React.CSSProperties}>
          {primary}
          {secondary}
        </div>
      ) : null}
    </div>
  );
}
