/**
 * Classi condivise del design system redesign (skin "proto"):
 * usale per select/input nelle pane Impostazioni e nei dialog.
 */

/** Trigger di Select. UI v2: stessa misura di `Input` (48, testo 16 regolare, raggio unico). */
export const PROTO_SELECT_TRIGGER =
  "h-12 w-full rounded-[var(--radius)] border-0 bg-white px-4 py-0 text-[16px] font-normal text-[#222222] shadow-clay-sink transition-colors focus-visible:shadow-clay-focus data-[state=open]:shadow-clay-focus";

/** Input testuale in stile proto, coerente col trigger sopra. */
export const PROTO_INPUT =
  "h-12 w-full rounded-[var(--radius)] border-0 bg-white px-4 py-3 text-[16px] font-normal text-[#222222] shadow-clay-sink outline-none transition-colors placeholder:text-[#929292] focus:shadow-clay-focus";

/**
 * REG-776 — card selezionabile (scelta fra 2–4 opzioni: Auto/Moto,
 * Birilli/Strada, piani, modalità…): stesso raggio dei campi (14), in rilievo
 * quando spenta, bordo interno nero quando scelta. Si compone con
 * {@link SELECTABLE_CARD_ON} / {@link SELECTABLE_CARD_OFF}.
 */
export const SELECTABLE_CARD =
  "cursor-pointer rounded-[var(--radius)] bg-white text-left transition-colors duration-200 ease-out disabled:cursor-default disabled:opacity-50";
export const SELECTABLE_CARD_ON = "bg-white shadow-clay-focus";
export const SELECTABLE_CARD_OFF = "shadow-clay-raise hover:shadow-[inset_0_0_0_1px_#b0b0b0]";
