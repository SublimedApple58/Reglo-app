import * as React from "react";

import { cn } from "@/lib/utils";

/**
 * Icone 3D v2 — gli STESSI file del mobile (`reglo-mobile/assets/icons3d-ai`
 * e `assets/quiz3d`), copiati in `public/images/v2/3d` a @2x e @3x (piano
 * ui/006). Un concetto = una sola icona su web e app: niente icone nuove.
 * Solo in due modi (DS mobile §1.6): piccola come miniatura di una riga-card
 * (`RowCard`, quadratino #F7F7F7) o grande al centro di uno stato vuoto o di
 * un momento a tutta pagina (`EmptyState`, `Moment`). L'auto rossa con la «L»
 * (`auto`) solo per i veicoli.
 */
export const ICON_3D_NAMES = [
  "agenda",
  "argomenti",
  "auto",
  "auto-arancio",
  "auto-argento",
  "auto-azzurro",
  "auto-bianco",
  "auto-blu",
  "auto-giallo",
  "auto-grigio",
  "auto-nero",
  "auto-verde",
  "barriera",
  "barriera-grande",
  "biglietto",
  "busta",
  "calendario",
  "cartellino",
  "certificato",
  "chiavi",
  "clessidra",
  "festa",
  "fotocamera",
  "leva",
  "libri",
  "moto",
  "penna",
  "persone",
  "pin",
  "polaroid",
  "ripasso",
  "scambio",
  "telefono",
  "timbro",
  "timbro-grigio",
  "torta",
] as const;

export type Icon3DName = (typeof ICON_3D_NAMES)[number];

export function icon3dSrc(name: Icon3DName, scale: 2 | 3 = 2) {
  return `/images/v2/3d/${name}@${scale}x.png`;
}

export function Icon3D({
  name,
  size = 40,
  className,
  alt = "",
}: {
  name: Icon3DName;
  size?: number;
  className?: string;
  alt?: string;
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- PNG statici piccoli, già alla misura giusta
    <img
      src={icon3dSrc(name, size > 64 ? 3 : 2)}
      srcSet={`${icon3dSrc(name, 2)} 2x, ${icon3dSrc(name, 3)} 3x`}
      width={size}
      height={size}
      alt={alt}
      aria-hidden={alt ? undefined : true}
      draggable={false}
      decoding="async"
      className={cn("flex-none select-none object-contain", className)}
      style={{ width: size, height: size }}
    />
  );
}
