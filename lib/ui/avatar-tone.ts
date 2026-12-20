/**
 * Colore dell'avatar a iniziali quando manca la foto (riscontro di Tiziano, 20/12/2026:
 * «niente più tondi grigi»). Stesso hash di `reglo-mobile/src/utils/avatarColors.ts`
 * e le sue tinte colorate (verde, arancio, verde acqua, rosso, viola) più l'ambra;
 * i grigi della palette mobile sono esclusi. Si ricava dal nome, così la stessa
 * persona ha lo stesso colore in ogni schermata.
 */
const TONES = [
  { bg: "#DCFCE7", fg: "#15803D" },
  { bg: "#FFEDD5", fg: "#C2410C" },
  { bg: "#CCFBF1", fg: "#0F766E" },
  { bg: "#FEE2E2", fg: "#B91C1C" },
  { bg: "#EDE9FE", fg: "#6D28D9" },
  { bg: "#FEF3C7", fg: "#B45309" },
] as const;

const hashStr = (s: string) => {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
};

export type AvatarTone = { bg: string; fg: string };

export const avatarTone = (name: string | null | undefined): AvatarTone =>
  TONES[hashStr((name ?? "").trim().toLowerCase()) % TONES.length];

export const nameInitials = (name: string | null | undefined) =>
  (name ?? "")
    .replace(/^Autoscuola\s+/i, "")
    .split(/\s+/)
    .filter(Boolean)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
