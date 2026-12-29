import * as React from "react";

import { cn } from "@/lib/utils";

/**
 * Icone a linea v2 — COPIA 1:1 del set del mobile
 * (`reglo-mobile/src/components/v2/LineIcon.tsx`, piano ui/006, 22/12/2026).
 * Riquadro 24, tratto 1,6 uniforme a ogni misura, terminazioni tonde, niente
 * riempimenti tranne puntini e icone piene. Monocromatiche (`currentColor`,
 * di default #222). Si usano per le righe di profilo/impostazioni (24) e per i
 * comandi che hanno un equivalente qui; per gli altri comandi Tabler con
 * `stroke={1.6}`. Se cambi un disegno, cambialo anche nel mobile.
 */
export type LineIconName =
  | 'phone'
  | 'phoneFill'
  | 'mail'
  | 'chat'
  | 'chatDots'
  | 'clock'
  | 'pin'
  | 'sliders'
  | 'chart'
  | 'license'
  | 'person'
  | 'people'
  | 'calendar'
  | 'car'
  | 'moto'
  | 'clipboard'
  | 'palette'
  | 'bell'
  | 'wrench'
  | 'logout'
  | 'trash'
  | 'pencil'
  | 'pencilFill'
  | 'gearbox'
  | 'flag'
  | 'camera'
  | 'wallet'
  | 'card'
  | 'personCheck'
  | 'info'
  | 'shield'
  | 'home'
  | 'medical'
  | 'document';

const STROKE = 1.6;

const P = (d: string) => <path d={d} />;

const PHONE = 'M5.2 4.2a1.7 1.7 0 0 1 2.3.2l1.9 2.3a1.6 1.6 0 0 1-.1 2.2l-1.5 1.5c1.2 2.4 3.1 4.3 5.5 5.5l1.5-1.5a1.6 1.6 0 0 1 2.2-.1l2.3 1.9a1.7 1.7 0 0 1 .2 2.3l-1 1.3c-.9 1.1-2.4 1.6-3.8 1.1C8.9 18.9 5.1 15.1 3.4 9.3 3 7.9 3.4 6.4 4.5 5.5z';

const ICONS: Record<LineIconName, React.ReactNode> = {
  // Sede dell'autoscuola (segnaposto della copertina di Road): casa col tetto e la porta.
  home: (
    <>
      {P('M4 10.6 12 4l8 6.6V19a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19z')}
      {P('M10 20.5v-5.25h4v5.25')}
    </>
  ),
  // Annullamento gratuito (riepilogo della prenotazione): scudo con la spunta.
  shield: (
    <>
      {P('M12 3.25 19 5.9v5.6c0 4.5-3 7.75-7 9.25-4-1.5-7-4.75-7-9.25V5.9z')}
      {P('M9 12.1l2.1 2.1 4-4.2')}
    </>
  ),
  // «Informazioni» della tab Tu (fase 5 del piano 002): cerchio, asta e puntino.
  info: (
    <>
      <circle cx={12} cy={12} r={8.75} />
      {P('M12 11v5.25')}
      <circle cx={12} cy={7.9} r={0.45} />
    </>
  ),
  // Cornetta morbida, dritta e simmetrica (variante «c», Tiziano 13/12/2026). A linea nelle righe
  // (Profilo, dettagli: lì le icone sono tutte a linea), piena nei tondi grigi (`phoneFill`, `IconButton`).
  phone: P(PHONE),
  phoneFill: P(PHONE),
  mail: (
    <>
      <rect x={2.75} y={5} width={18.5} height={14} rx={2.5} />
      {P('M3.5 6.75 12 12.75l8.5-6')}
    </>
  ),
  chat: P('M5.5 4h13A2.5 2.5 0 0 1 21 6.5v8.75a2.5 2.5 0 0 1-2.5 2.5H12.5L8 21.25v-3.5H5.5A2.5 2.5 0 0 1 3 15.25V6.5A2.5 2.5 0 0 1 5.5 4z'),
  chatDots: (
    <>
      {P('M5.5 4h13A2.5 2.5 0 0 1 21 6.5v8.75a2.5 2.5 0 0 1-2.5 2.5H12.5L8 21.25v-3.5H5.5A2.5 2.5 0 0 1 3 15.25V6.5A2.5 2.5 0 0 1 5.5 4z')}
      <circle cx={8} cy={10.9} r={0.6} />
      <circle cx={12} cy={10.9} r={0.6} />
      <circle cx={16} cy={10.9} r={0.6} />
    </>
  ),
  clock: (
    <>
      <circle cx={12} cy={12} r={9.25} />
      {P('M12 7v5.25l3.25 2')}
    </>
  ),
  pin: (
    <>
      {P('M12 22c-.4 0-7.25-6.75-7.25-12.5a7.25 7.25 0 0 1 14.5 0C19.25 15.25 12.4 22 12 22z')}
      <circle cx={12} cy={9.5} r={2.6} />
    </>
  ),
  sliders: (
    <>
      {P('M3.5 7.5h9.25M17.75 7.5h2.75M3.5 16.5h2.75M11.25 16.5h9.25')}
      <circle cx={15.25} cy={7.5} r={2.5} />
      <circle cx={8.75} cy={16.5} r={2.5} />
    </>
  ),
  chart: P('M5 20.25v-6.5M10 20.25V8.75M15 20.25v-9M20 20.25V4.5'),
  license: (
    <>
      <rect x={2.75} y={5} width={18.5} height={14} rx={2.5} />
      <circle cx={8.5} cy={10.75} r={2} />
      {P('M5.5 16c.6-1.5 1.7-2.25 3-2.25s2.4.75 3 2.25M14.5 10h4M14.5 13.5h2.75')}
    </>
  ),
  person: (
    <>
      <circle cx={12} cy={8} r={4} />
      {P('M4.5 20.5c1.2-3.6 4.1-5.5 7.5-5.5s6.3 1.9 7.5 5.5')}
    </>
  ),
  people: (
    <>
      <circle cx={9} cy={8.5} r={3.5} />
      {P('M2.75 19.5c.9-3.1 3.3-4.75 6.25-4.75s5.35 1.65 6.25 4.75')}
      <circle cx={16.75} cy={9.25} r={2.75} />
      {P('M17.25 14.75c2.15.2 3.55 1.6 4.1 3.75')}
    </>
  ),
  calendar: (
    <>
      <rect x={3} y={5} width={18} height={16} rx={2.5} />
      {P('M3 10h18M8 3v4M16 3v4')}
    </>
  ),
  car: (
    <>
      {P('M5 17.5H4.25a.75.75 0 0 1-.75-.75V13l2.05-5.5A2.25 2.25 0 0 1 7.65 6h8.7a2.25 2.25 0 0 1 2.1 1.5L20.5 13v3.75a.75.75 0 0 1-.75.75H19M9.25 17.5h5.5M3.75 12.75h16.5')}
      <circle cx={7.25} cy={17.5} r={1.9} />
      <circle cx={16.75} cy={17.5} r={1.9} />
    </>
  ),
  // Moto (piano 016 fase 4): due ruote come le gomme dell'auto, telaio, sella e manubrio; stessa linea 1,5.
  moto: (
    <>
      <circle cx={5} cy={16} r={3.5} />
      <circle cx={19} cy={16} r={3.5} />
      {P('M3.75 10.5h5.75c1.1-1.6 2.6-2.25 4.25-2.25h1.5M5 16l3-5.5M9.5 10.5l2 5.5h3l1.75-4.5M19 16l-3-8.25M14.75 7.25h3')}
    </>
  ),
  clipboard: (
    <>
      {P('M8.75 5H7a2 2 0 0 0-2 2v12.5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-1.75')}
      <rect x={8.75} y={3} width={6.5} height={4} rx={1.25} />
      {P('M9 12h6M9 16h4')}
    </>
  ),
  palette: (
    <>
      {P('M12 3.25a8.75 8.75 0 0 0 0 17.5c1.1 0 1.75-.8 1.75-1.7 0-.5-.2-.9-.5-1.2-.3-.3-.5-.75-.5-1.25 0-.95.8-1.75 1.75-1.75h2.1a4.15 4.15 0 0 0 4.15-4.15C20.75 6.6 16.85 3.25 12 3.25z')}
      <circle cx={7.5} cy={11.25} r={0.6} />
      <circle cx={9.75} cy={7.5} r={0.6} />
      <circle cx={14.25} cy={7.5} r={0.6} />
    </>
  ),
  bell: P('M6 16.75V11a6 6 0 0 1 12 0v5.75l1.5 1.75h-15zM10 20.75a2 2 0 0 0 4 0'),
  wrench: P('M14.6 6.1a4.25 4.25 0 0 0-5.35 5.35L4.1 16.6a1.9 1.9 0 0 0 2.7 2.7l5.15-5.15a4.25 4.25 0 0 0 5.35-5.35l-2.65 2.65-2.4-.45-.45-2.4z'),
  logout: P('M9.5 20.5H6a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2h3.5M15.5 16.5 20 12l-4.5-4.5M20 12H9.5'),
  trash: P('M4 6.5h16M9.5 6.5v-2a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v2M6 6.5l.95 12.6a1.75 1.75 0 0 0 1.75 1.65h6.6a1.75 1.75 0 0 0 1.75-1.65L18 6.5M10 10.75v6M14 10.75v6'),
  pencil: P('M14.25 5.75l4 4M4 20l1-4.75L15.6 4.65a1.5 1.5 0 0 1 2.1 0l1.65 1.65a1.5 1.5 0 0 1 0 2.1L8.75 19z'),
  // Come quella di Airbnb: corpo pieno con la punta corta, una fessura bianca
  // e la gomma tonda; lunga 3,5 volte la sua larghezza (misurata). Disegnata in orizzontale e girata di 45°.
  pencilFill: (
    <g transform="rotate(-45 12 12)">
      {P('M1.15 12 4.25 8.9H16.7V15.1H4.25z')}
      {P('M18 8.9h1.75a3.1 3.1 0 0 1 0 6.2H18z')}
    </g>
  ),
  gearbox: (
    <>
      {P('M6 6.25v11.5M12 6.25v11.5M18 6.25V12M6 12h12')}
      <circle cx={6} cy={4.75} r={1.5} />
      <circle cx={12} cy={4.75} r={1.5} />
      <circle cx={18} cy={4.75} r={1.5} />
      <circle cx={6} cy={19.25} r={1.5} />
      <circle cx={12} cy={19.25} r={1.5} />
    </>
  ),
  flag: P('M5 21V4.5M5 4.5c4.5-2 7.5 2 14 0v9c-6.5 2-9.5-2-14 0'),
  camera: (
    <>
      {P('M3 8.5A2 2 0 0 1 5 6.5h2.25l1.5-2.25h6.5l1.5 2.25H19a2 2 0 0 1 2 2v9.25a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z')}
      <circle cx={12} cy={12.75} r={3.75} />
    </>
  ),
  wallet: (
    <>
      {P('M19.25 8.5V6.75a2 2 0 0 0-2-2H5.75a2.5 2.5 0 0 0 0 5')}
      {P('M3.25 7.25v10.5a2.5 2.5 0 0 0 2.5 2.5h13.5a1.5 1.5 0 0 0 1.5-1.5v-8.5a1.5 1.5 0 0 0-1.5-1.5H5.75')}
      <circle cx={16.5} cy={14.5} r={0.6} />
    </>
  ),
  // Carta di pagamento (tavola 90, «Da pagare» / «Pagata» della guida).
  card: (
    <>
      <rect x={3} y={6} width={18} height={13} rx={2.5} />
      {P('M3 10h18M7 15h3')}
    </>
  ),
  personCheck: (
    <>
      <circle cx={10} cy={8} r={4} />
      {P('M3 20.25c1.1-3.4 3.8-5.25 7-5.25 1.2 0 2.3.25 3.3.75M15.5 18.25l2 2 4-4.25')}
    </>
  ),
  // Certificato medico (righe del fascicolo, piano 009): riquadro tondo con la croce.
  medical: (
    <>
      <rect x={3.5} y={3.5} width={17} height={17} rx={4} />
      {P('M12 8v8M8 12h8')}
    </>
  ),
  // Contratto e privacy, permesso (righe del fascicolo): foglio con l'angolo piegato e due righe.
  document: (
    <>
      {P('M14 3.25H7.5a2 2 0 0 0-2 2v13.5a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2V7.75z')}
      {P('M14 3.25v4.5h4.5M9 13h6M9 16.5h4')}
    </>
  ),
};

/** Le icone piene: riempite col colore, senza tratto. */
const FILLED: Partial<Record<LineIconName, true>> = { pencilFill: true, phoneFill: true };

export const LineIcon = React.memo(function LineIcon({
  name,
  size = 24,
  className,
  style,
}: {
  name: LineIconName;
  size?: number;
  className?: string;
  style?: React.CSSProperties;
}) {
  const fill = FILLED[name];
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden
      focusable="false"
      className={cn("flex-none text-ink", className)}
      style={style}
    >
      <g
        fill={fill ? "currentColor" : "none"}
        stroke={fill ? "none" : "currentColor"}
        strokeWidth={(STROKE * 24) / size}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {ICONS[name]}
      </g>
    </svg>
  );
});

export const LINE_ICON_NAMES = Object.keys(ICONS) as LineIconName[];
