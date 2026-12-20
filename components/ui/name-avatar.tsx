/* eslint-disable @next/next/no-img-element */
import * as React from "react";
import { avatarTone, nameInitials } from "@/lib/ui/avatar-tone";
import { cn } from "@/lib/utils";

/**
 * Avatar unico della web app: foto se c'è, altrimenti iniziali su una tinta tenue
 * ricavata dal nome (`avatarTone`). Usarlo ovunque compaia una persona o un'autoscuola.
 */
export function NameAvatar({
  name,
  src,
  size = 40,
  className,
  style,
}: {
  name: string | null | undefined;
  src?: string | null;
  size?: number;
  className?: string;
  style?: React.CSSProperties;
}) {
  const t = avatarTone(name);
  return (
    <span
      aria-hidden
      className={cn("inline-flex shrink-0 select-none items-center justify-center overflow-hidden rounded-full font-medium leading-none", className)}
      style={{ width: size, height: size, fontSize: Math.max(10, Math.round(size * 0.375)), background: src ? undefined : t.bg, color: t.fg, ...style }}
    >
      {src ? <img src={src} alt="" className="h-full w-full object-cover" /> : nameInitials(name)}
    </span>
  );
}
