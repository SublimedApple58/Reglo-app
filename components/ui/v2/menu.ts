/**
 * Menu a tendina v2 = `RegloMenu` del mobile (piano 018 mobile, misure del
 * codice): card bianca raggio 16, UNA ombra morbida 0/8/28 α.16, 8 sopra e
 * sotto; righe alte 48, 18 ai lati, 12 fra icona e voce, voce 16/400 nera,
 * al passaggio #F7F7F7 a tutta larghezza; niente fili, i gruppi si
 * staccano con 12 di spazio (Tiziano, 23/12/2026);
 * Classi da passare a `DropdownMenuContent`/`Item`/
 * `Separator` (Radix), così tutti i menu della testata sono uguali.
 */
// L'ombra (= `--shadow-menu`) è scritta per esteso: con la variabile `cn` non toglie lo `shadow-md` di base.
export const MENU_CARD =
  "rounded-[16px] border-0 bg-white px-0 py-2 text-left shadow-[0_8px_28px_rgba(0,0,0,0.16)]";
export const MENU_ITEM =
  "h-12 cursor-pointer gap-3 rounded-none px-[18px] py-0 text-[16px] font-normal leading-5 text-ink focus:bg-tile data-[highlighted]:bg-tile [&_svg]:size-auto";
export const MENU_SEPARATOR = "my-0 h-3 bg-transparent";
/** Filo fra i gruppi: solo nel menu del profilo, come Airbnb (Tiziano, 24/12/2026). */
export const MENU_LINE = "mx-[18px] my-2 h-px bg-[#ebebeb]";
/** Transizione di framer per `DropdownMenuContent` (210 ms, curva v2). */
export const MENU_TRANSITION = { duration: 0.21, ease: [0.2, 0, 0, 1] as const };
/** Titolino 13 grigio in cima al cambio autoscuola. */
export const MENU_TITLE = "px-[18px] pb-1 pt-2 text-[13px] leading-4 text-ink-2";
