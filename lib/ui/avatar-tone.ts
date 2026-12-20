/**
 * Colore dell'avatar a iniziali quando manca la foto (riscontro di Tiziano, 20/12/2026:
 * «niente più tondi grigi»). Stesso hash di `reglo-mobile/src/utils/avatarColors.ts`
 * e le sue tinte colorate (verde, arancio, verde acqua, rosso, viola) più l'ambra;
 * i grigi della palette mobile sono esclusi. Si ricava dal nome, così la stessa
 * persona ha lo stesso colore in ogni schermata.
 * Tinte tenui e desaturate in stile Airbnb (Tiziano, 20/12/2026: «troppo vivaci»):
 * fondo appena colorato, iniziali in un tono medio; contrasto ≥ 4.5:1.
 */
const TONES = [
  { bg: "#EEF2EC", fg: "#5E735A" },
  { bg: "#F5EEE8", fg: "#876149" },
  { bg: "#EAF1F0", fg: "#52716D" },
  { bg: "#F4ECEB", fg: "#8E5E5B" },
  { bg: "#EFEDF3", fg: "#685F84" },
  { bg: "#F3EFE5", fg: "#786843" },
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
