/**
 * Colore del volto senza foto, uno per tutta la web app. Moderato: né spento né
 * saturo (Tiziano, 24/12/2026: le tinte vive del 23/12 erano troppo forti).
 * Fondo chiaro (OKLCH L 0.87–0.935, C 0.05–0.075), iniziali nella stessa tinta
 * scura (L 0.40, C 0.07). Stesso schema di `faceTints.ts` del mobile
 * v2 (tinta stabile dalla persona, iniziali nella stessa tinta scura, hash
 * FNV-1a): corallo, ambra, verde foglia, terracotta, menta,
 * lime. MAI blu, viola o grigi. Contrasto delle iniziali ≥ 4.5:1.
 *
 * Si ricava dal nome senza guardare l'ordine delle parole: «Rossi Marco» e
 * «Marco Rossi» sono la stessa persona e hanno lo stesso colore.
 */
export const AVATAR_TONES = [
  { bg: "#FED3C6", fg: "#68392C" }, // corallo
  { bg: "#FBE1B3", fg: "#5A4414" }, // ambra
  { bg: "#CFE9C1", fg: "#375028" }, // verde foglia
  { bg: "#F1CCB5", fg: "#653C21" }, // terracotta
  { bg: "#C3EDDA", fg: "#185440" }, // menta
  { bg: "#E1F2BB", fg: "#414E20" }, // lime del marchio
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
 * Volto di un istruttore: il colore impostato in Impostazioni → Aspetto, con la
 * stessa misura delle tinte qui sopra (i blocchi dell'Agenda restano pieni,
 * `vividColor`); iniziali nella stessa tinta, scura.
 */
export const instructorTone = (hex: string): AvatarTone => ({
  bg: `oklch(from ${hex} 0.905 min(calc(c * 2), 0.056) h)`,
  fg: `oklch(from ${hex} 0.4 min(c, 0.07) h)`,
});

export const nameInitials = (name: string | null | undefined) =>
  (name ?? "")
    .replace(/^Autoscuola\s+/i, "")
    .split(/\s+/)
    .filter(Boolean)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
