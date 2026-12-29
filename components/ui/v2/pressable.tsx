import * as React from "react";
import Link from "next/link";

/**
 * Contenitore che si tocca: link se c'è `href`, bottone se c'è `onClick`,
 * altrimenti un div fermo. Tutta la superficie è il bersaglio (come le righe
 * del mobile, toccabili per intero).
 */
export type PressableProps = {
  href?: string;
  onClick?: (event: React.MouseEvent<HTMLElement>) => void;
  /** Apre il link in prefetch (default di next/link). */
  prefetch?: boolean;
  disabled?: boolean;
  className?: string;
  children: React.ReactNode;
  "aria-label"?: string;
  "data-testid"?: string;
};

export function Pressable({ href, onClick, prefetch, disabled, className, children, ...aria }: PressableProps) {
  if (href && !disabled)
    return (
      <Link href={href} prefetch={prefetch} onClick={onClick} className={className} {...aria}>
        {children}
      </Link>
    );
  if (onClick)
    return (
      <button type="button" onClick={onClick} disabled={disabled} className={className} {...aria}>
        {children}
      </button>
    );
  return (
    <div className={className} {...aria}>
      {children}
    </div>
  );
}

export const isPressable = (p: { href?: string; onClick?: unknown; disabled?: boolean }) =>
  !p.disabled && Boolean(p.href || p.onClick);
