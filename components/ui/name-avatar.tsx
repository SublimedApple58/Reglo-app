"use client";

/* eslint-disable @next/next/no-img-element */
import * as React from "react";
import { avatarTone, instructorTone, nameInitials, type AvatarTone } from "@/lib/ui/avatar-tone";
import { useInstructorPhotoUrl, useUserPhotoUrl } from "@/components/ui/user-photo";
import { useInstructorColor } from "@/components/ui/instructor-colors-store";
import { cn } from "@/lib/utils";

/**
 * IL volto della web app (persone e autoscuole), come `Face` del mobile v2: le
 * iniziali ci sono dal primo fotogramma, sulla tinta della persona (per un
 * istruttore, il colore scelto in «Aspetto agenda», quello dei suoi blocchi; per
 * gli altri, dal nome); la foto, se
 * c'è, entra sopra in dissolvenza. La foto arriva da `src`, oppure da sola con
 * `userId` / `instructorId`. Mai altri tondi con le iniziali fatti a mano.
 */
export function NameAvatar({
  name,
  src,
  userId,
  instructorId,
  size = 40,
  tone,
  className,
  style,
}: {
  name: string | null | undefined;
  src?: string | null;
  userId?: string | null;
  instructorId?: string | null;
  /** `css`: la misura la dà la classe. */
  size?: number | "css";
  /** Tinta già decisa da chi lo usa. */
  tone?: AvatarTone;
  className?: string;
  style?: React.CSSProperties;
}) {
  const userPhoto = useUserPhotoUrl(src ? null : userId);
  const instructorPhoto = useInstructorPhotoUrl(src ? null : instructorId);
  const [failed, setFailed] = React.useState<string | null>(null);
  const url = src || userPhoto || instructorPhoto;
  const photo = url && url !== failed ? url : null;
  const color = useInstructorColor(instructorId, userId);
  const t = tone ?? (color ? instructorTone(color) : avatarTone(name));
  return (
    <span
      aria-hidden
      className={cn("relative inline-flex shrink-0 select-none items-center justify-center overflow-hidden rounded-full font-semibold leading-none", className)}
      style={{
        ...(size === "css" ? null : { width: size, height: size, fontSize: Math.max(8, Math.round(size * 0.375)) }),
        background: t.bg,
        color: t.fg,
        ...style,
      }}
    >
      {nameInitials(name) || "·"}
      {photo ? <img src={photo} alt="" onError={() => setFailed(photo)} className="v2-fade absolute inset-0 h-full w-full bg-[#f2f2f2] object-cover" /> : null}
    </span>
  );
}
