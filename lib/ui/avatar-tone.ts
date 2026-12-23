import { vividColor } from "@/lib/autoscuole/instructor-colors";

/**
 * Colore del volto senza foto, uno per tutta la web app (Tiziano, 23/12/2026:
 * «troppo spenti, rendili più vivi»). Stesso schema di `faceTints.ts` del mobile
 * v2 (tinta stabile dalla persona, iniziali nella stessa tinta scura, hash
 * FNV-1a), con fondi più pieni: corallo, ambra, verde foglia, terracotta, menta,
 * lime. MAI blu, viola o grigi. Contrasto delle iniziali ≥ 4.5:1.
 *
 * Si ricava dal nome senza guardare l'ordine delle parole: «Rossi Marco» e
 * «Marco Rossi» sono la stessa persona e hanno lo stesso colore.
 */
export const AVATAR_TONES = [
  { bg: "#FFC2B0", fg: "#84290F" }, // corallo
  { bg: "#FFD68A", fg: "#6B4300" }, // ambra
  { bg: "#B9E3A4", fg: "#264F17" }, // verde foglia
  { bg: "#EFB998", fg: "#6B2E15" }, // terracotta
  { bg: "#ADE6CE", fg: "#0F4D3B" }, // menta
  { bg: "#DBF59A", fg: "#3D5A0B" }, // lime del marchio
] as const;

const fnv1a = (s: string) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
};

export type AvatarTone = { bg: string; fg: string };

export const avatarTone = (name: string | null | undefined): AvatarTone =>
  AVATAR_TONES[fnv1a((name ?? "").trim().toLowerCase().split(/\s+/).sort().join(" ")) % AVATAR_TONES.length];

/**
 * Volto di un istruttore: il colore impostato in Impostazioni → Aspetto, reso con
 * la stessa formula dei suoi blocchi in Agenda (`vividColor`); iniziali nella
 * stessa tinta, scura.
 */
export const instructorTone = (hex: string): AvatarTone => ({ bg: vividColor(hex), fg: `oklch(from ${hex} 0.35 min(c, 0.09) h)` });

export const nameInitials = (name: string | null | undefined) =>
  (name ?? "")
    .replace(/^Autoscuola\s+/i, "")
    .split(/\s+/)
    .filter(Boolean)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
