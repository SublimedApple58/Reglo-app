"use client";

/**
 * Kit dell'Agenda v3 — gli stessi pezzi di Aula e della sala quiz, riprodotti
 * 1:1 dalle anteprime approvate (piano plans/ui/002-agenda-v3.md). Niente
 * componenti nativi del browser: caselle, scelte e interruttori sono bottoni.
 * Pannello, foglio e menu restano sempre montati e si aprono con transform e
 * opacity, così aprire non costa un montaggio e il contenuto non sparisce di
 * botto alla chiusura.
 */

import { instructorTone } from "@/lib/ui/avatar-tone";
import * as React from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { NameAvatar } from "@/components/ui/name-avatar";
import { LoadingDots } from "@/components/ui/loading-dots";
import { ToggleGlyph } from "@/components/ui/v2/toggle";
import { CloseGlyph } from "@/components/ui/v2/close-glyph";
import s from "./agenda.module.css";
import { isToastTarget, TOAST_SELECTOR } from "@/lib/ui/toast-guard";

export { s as styles };

/* ── Icone (tratto 2, come nelle anteprime) ────────────────────────────── */

type IconProps = { size?: number; className?: string };
const stroke = (size: number, className: string | undefined, d: React.ReactNode, sw = 2) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={sw}
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden
  >
    {d}
  </svg>
);
/** La X nuda dei pannelli e dei fogli = `CloseX` del mobile (12 × 12, tratto 1,5). `size` resta per compatibilità. */
export const IcoClose = ({ className }: IconProps) => <CloseGlyph className={className} />;
export const IcoPrev = ({ size = 20, className }: IconProps) => stroke(size, className, <path d="m15 18-6-6 6-6" />);
export const IcoNext = ({ size = 20, className }: IconProps) => stroke(size, className, <path d="m9 18 6-6-6-6" />);
export const IcoChev = ({ size = 18, className }: IconProps) => stroke(size, cn(s.chev, className), <path d="m9 18 6-6-6-6" />);
export const IcoDown = ({ size = 18, className }: IconProps) => stroke(size, cn(s.chev, className), <path d="m6 9 6 6 6-6" />);
export const IcoSearch = ({ size = 20, className }: IconProps) =>
  stroke(size, className, <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>);
export const IcoPlus = ({ size = 18, className }: IconProps) => stroke(size, className, <path d="M12 5v14M5 12h14" />, 2.2);
export const IcoClock = ({ size = 18, className }: IconProps) =>
  stroke(size, className, <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>, 1.8);
export const IcoFilters = ({ size = 18, className }: IconProps) =>
  stroke(size, className, <><path d="M4 7h10M18 7h2M4 17h4M12 17h8" /><circle cx="16" cy="7" r="2" /><circle cx="10" cy="17" r="2" /></>, 1.8);
export const IcoCone = ({ size = 12, className }: IconProps) =>
  stroke(size, className, <><path d="M16.05 10.966a5 2.5 0 0 1-8.1 0" /><path d="m16.923 14.049 4.48 2.04a1 1 0 0 1 .001 1.831l-8.574 3.9a2 2 0 0 1-1.66 0l-8.574-3.91a1 1 0 0 1 0-1.83l4.484-2.04" /><path d="M16.949 14.14a5 2.5 0 1 1-9.9 0L10.063 3.5a2 2 0 0 1 3.874 0z" /><path d="M9.194 6.57a5 2.5 0 0 0 5.61 0" /></>, 1.8);
export const IcoRoute = ({ size = 12, className }: IconProps) =>
  stroke(size, className, <><circle cx="6" cy="19" r="3" /><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15" /><circle cx="18" cy="5" r="3" /></>, 1.8);
export const IcoDots = ({ size = 20, className }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
    <circle cx="5" cy="12" r="1.8" />
    <circle cx="12" cy="12" r="1.8" />
    <circle cx="19" cy="12" r="1.8" />
  </svg>
);
export const IcoCheck = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="m5 12 5 5 9-10" />
  </svg>
);

/* ── Bottoni ───────────────────────────────────────────────────────────── */

type BtnVariant = "primary" | "secondary";
/** Il `Button` unico della web app con le misure del kit: `md` 40, `lg` 48. */
export const Btn = React.forwardRef<
  HTMLButtonElement,
  React.ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: BtnVariant;
    size?: "md" | "lg";
    block?: boolean;
    /** Tre puntini al posto dell'etichetta, larghezza invariata. */
    loading?: boolean;
  }
>(function Btn({ variant = "secondary", size = "md", block, loading, className, children, ...rest }, ref) {
  return (
    <Button
      ref={ref}
      type="button"
      variant={variant === "primary" ? "default" : "secondary"}
      size={size === "lg" ? "default" : "sm"}
      loading={loading}
      className={cn("gap-2 [&_svg:not([class*='size-'])]:size-[18px]", block && "w-full", className)}
      {...rest}
    >
      <span className={s.btnLabel}>{children}</span>
    </Button>
  );
});

export const IconBtn = React.forwardRef<HTMLButtonElement, React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string }>(
  function IconBtn({ label, className, children, ...rest }, ref) {
    return (
      <button ref={ref} type="button" aria-label={label} className={cn(s.icon, className)} {...rest}>
        {children}
      </button>
    );
  },
);

/** Bottone solo icona col tooltip nostro (pillola scura): lente, filtri, chiave. */
export const TipIconBtn = React.forwardRef<HTMLButtonElement, React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string; tip?: string }>(
  function TipIconBtn({ label, tip, children, ...rest }, ref) {
    return (
      <span className={s.tipWrap}>
        <IconBtn ref={ref} label={label} {...rest}>
          {children}
        </IconBtn>
        <span aria-hidden className={s.tip}>
          {tip ?? label}
        </span>
      </span>
    );
  },
);

export function TextLink({ className, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className={cn(s.link, className)} {...rest} />;
}

/* ── Avatar ────────────────────────────────────────────────────────────── */

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

/* Colori degli istruttori scelti in Aspetto, per id: li registra la pagina Agenda quando arrivano i dati. */
const INSTRUCTOR_COLORS = new Map<string, string>();
export function registerInstructorColors(list: { id: string; color?: string | null }[]) {
  INSTRUCTOR_COLORS.clear();
  for (const i of list) if (i.color) INSTRUCTOR_COLORS.set(i.id, i.color);
}
export const instructorColor = (id: string | null | undefined) => (id ? INSTRUCTOR_COLORS.get(id) ?? null : null);

/** `color`: colore scelto in Impostazioni → Aspetto (istruttori): la tinta dei suoi blocchi, iniziali scure. */
export function Face({
  name,
  src,
  userId,
  size,
  className,
  color,
}: {
  name: string;
  src?: string | null;
  /** Chi è: con l'id la foto, se c'è, arriva da sola. */
  userId?: string | null;
  size?: number;
  className?: string;
  color?: string | null;
}) {
  return (
    <NameAvatar name={name} src={src} userId={userId} size={size ?? "css"} tone={color ? instructorTone(color) : undefined} className={cn(s.face, className)} />
  );
}

/* ── Righe e campi ─────────────────────────────────────────────────────── */

/** Riga «chiave · valore ›» che apre una sotto-vista nel pannello. Senza onClick è statica. */
export function Row({
  k,
  children,
  face,
  sub,
  onClick,
  wrap,
  right,
}: {
  /** Testo lungo: va a capo invece dei puntini. */
  wrap?: boolean;
  k: React.ReactNode;
  children: React.ReactNode;
  face?: { name: string; src?: string | null; color?: string | null };
  sub?: React.ReactNode;
  onClick?: () => void;
  /** Comando a destra (una riga che non si apre): sempre un bottone secondario. */
  right?: React.ReactNode;
}) {
  const inner = (
    <>
      <span className={s.k}>{k}</span>
      {face && <Face name={face.name} src={face.src} color={face.color} />}
      <span className={cn(s.v, wrap && s.vWrap)}>
        {children}
        {sub && <small className={s.small}>{sub}</small>}
      </span>
      {right ?? (onClick && <IcoChev />)}
    </>
  );
  return onClick ? (
    <button type="button" className={s.row} onClick={onClick}>
      {inner}
    </button>
  ) : (
    <div className={cn(s.row, s.rowStatic)}>{inner}</div>
  );
}

export function Rows({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn(s.rows, className)}>{children}</div>;
}

/** Campo alto 64 che apre una scelta (data, orario, allievo…). */
export function FieldButton({
  children,
  sub,
  focus,
  onClick,
  chevron = "right",
  compact,
}: {
  children: React.ReactNode;
  sub?: React.ReactNode;
  focus?: boolean;
  /** Alto 48 (orari nei Filtri). */
  compact?: boolean;
  onClick?: () => void;
  chevron?: "right" | "down" | null;
}) {
  return (
    <button type="button" className={cn(s.field, compact && s.fieldCompact, focus && s.fieldFocus)} onClick={onClick}>
      <span className={s.grow}>
        {children}
        {sub && <small className={s.small}>{sub}</small>}
      </span>
      {chevron === "right" && <IcoChev />}
      {chevron === "down" && <IcoDown />}
    </button>
  );
}

/** Campo di testo alto 64 (ricerca allievo, titolo…). */
export const FieldInput = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement> & { icon?: React.ReactNode }
>(function FieldInput({ icon, className, ...rest }, ref) {
  return (
    <label className={cn(s.field, className)}>
      {icon}
      <input ref={ref} {...rest} />
    </label>
  );
});

export const TextArea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  function TextArea({ className, ...rest }, ref) {
    return <textarea ref={ref} className={cn(s.area, className)} {...rest} />;
  },
);

/* ── Interruttore, casella, scelta singola ─────────────────────────────── */

export function Switch({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <button type="button" role="switch" aria-checked={checked} className={cn(s.ck, checked && s.on)} onClick={() => onChange(!checked)}>
      <span className={s.grow}>{children}</span>
      <ToggleGlyph checked={checked} />
    </button>
  );
}

export function Check({
  checked,
  onChange,
  children,
  face,
  leading = false,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  children: React.ReactNode;
  face?: { name: string; src?: string | null; color?: string | null };
  /** Casella a sinistra del testo (Impostazioni › canali dei promemoria). */
  leading?: boolean;
}) {
  const box = (
    <span className={s.box}>
      <IcoCheck />
    </span>
  );
  return (
    <button type="button" role="checkbox" aria-checked={checked} className={cn(s.ck, checked && s.on)} onClick={() => onChange(!checked)}>
      {face && <Face name={face.name} src={face.src} color={face.color} />}
      {leading && box}
      <span className={s.grow}>{children}</span>
      {!leading && box}
    </button>
  );
}

export function Choice<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T | null;
  onChange: (v: T) => void;
  options: { value: T; label: React.ReactNode; sub?: React.ReactNode }[];
}) {
  return (
    <div role="radiogroup">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          className={cn(s.opt, o.value === value && s.on)}
          onClick={() => onChange(o.value)}
        >
          <span className={s.grow}>
            {o.label}
            {o.sub && <small className={s.small}>{o.sub}</small>}
          </span>
          <span className={s.radio} />
        </button>
      ))}
    </div>
  );
}

/* ── Esc chiude l'ultimo strato aperto ─────────────────────────────────── */

function useEscape(open: boolean, onClose: () => void) {
  const cb = React.useRef(onClose);
  cb.current = onClose;
  React.useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => {
      if (e.key === "Escape") cb.current();
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open]);
}

function usePortal() {
  const [el, setEl] = React.useState<HTMLElement | null>(null);
  React.useEffect(() => setEl(document.body), []);
  return el;
}

/**
 * Menu e fogli stanno nella pagina solo da aperti (e finché dura l'uscita, `ms`):
 * uno chiuso ma presente fa credere agli altri strati che ci sia ancora qualcosa
 * sopra, e Esc non li chiude. L'entrata parte nello stesso fotogramma del tocco.
 */
function usePresence(open: boolean, ref: React.RefObject<HTMLElement | null>, ms: number) {
  const [linger, setLinger] = React.useState(open);
  const [shown, setShown] = React.useState(false);
  React.useLayoutEffect(() => {
    if (open) {
      ref.current?.getBoundingClientRect(); // fissa lo stato di partenza della transizione
      setLinger(true);
      setShown(true);
      return;
    }
    setShown(false);
    const t = window.setTimeout(() => setLinger(false), ms);
    return () => window.clearTimeout(t);
  }, [open, ref, ms]);
  return { present: open || linger, shown: open && shown };
}

/* ── Pannello laterale ancorato (440) ──────────────────────────────────── */


/** Dove un clic NON chiude il pannello: menu, tendine, calendari e fogli aperti sopra. */
const KEEP_OPEN =
  `[data-radix-popper-content-wrapper],[role=dialog],[role=alertdialog],[role=menu],[role=listbox],[data-keep-panel],[data-sonner-toaster],${TOAST_SELECTOR}`;

/**
 * Pannello laterale: si chiude anche con un clic in un punto qualsiasi fuori
 * (piano 005, richiesta di Tiziano 20/12/2026), oltre che con la X e con Esc.
 * Si guarda il clic intero (pointerdown fuori + click), non il solo pointerdown,
 * così un trascinamento o una selezione non chiudono niente. Se il clic apre un
 * altro contenuto nel pannello (`contentKey` cambia: un'altra guida, un altro
 * «Modifica») il pannello resta aperto e scambia il contenuto come prima.
 */
function useCloseOnOutsideClick(
  open: boolean,
  contentKey: string,
  ref: React.RefObject<HTMLElement | null>,
  onClose: () => void,
) {
  const latest = React.useRef({ open, contentKey, onClose });
  latest.current = { open, contentKey, onClose };
  React.useEffect(() => {
    if (!open) return;
    let armed: string | null = null;
    const outside = (t: EventTarget | null) => {
      const el = t instanceof Element ? t : null;
      if (!el || !el.isConnected) return false;
      if (ref.current?.contains(el)) return false;
      if (el.closest(KEEP_OPEN)) return false;
      return true;
    };
    const down = (e: PointerEvent) => {
      armed = e.button === 0 && outside(e.target) ? latest.current.contentKey : null;
    };
    const click = () => {
      const key = armed;
      armed = null;
      // React ha già gestito il clic: se ha aperto altro, il pannello resta.
      if (key !== null && latest.current.open && latest.current.contentKey === key) latest.current.onClose();
    };
    // il pannello si apre spesso proprio con un clic: si arma dal prossimo
    const t = window.setTimeout(() => {
      document.addEventListener("pointerdown", down, true);
      document.addEventListener("click", click);
    }, 0);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener("pointerdown", down, true);
      document.removeEventListener("click", click);
    };
  }, [open, ref]);
}

/**
 * Sempre montato. Quando cambia `contentKey` con il pannello già aperto, il
 * contenuto vecchio sfuma (160 ms), si scambia e quello nuovo rientra: il
 * pannello non si chiude e non si riapre.
 */
export function SidePanel({
  open,
  onClose,
  contentKey,
  right,
  footer,
  children,
  top,
  z,
}: {
  open: boolean;
  onClose: () => void;
  contentKey: string;
  right?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
  /**
   * Distanza dall'alto quando la testata non è quella da 84 px (Impostazioni: 72).
   * Con `top` il pannello arriva anche fino in fondo: nelle Impostazioni non c'è
   * la barra delle schede del telefono da scavalcare (a 390 px restava un buco).
   */
  top?: number;
  /** Livello sopra cui aprirsi (Parco Allievi: sopra l'overlay a tutto schermo). */
  z?: number;
}) {
  useEscape(open, onClose);
  const aside = React.useRef<HTMLElement>(null);
  useCloseOnOutsideClick(open, contentKey, aside, onClose);
  const [shown, setShown] = React.useState({ key: contentKey, body: children, footer, right });
  const [fading, setFading] = React.useState(false);
  const body = React.useRef<HTMLDivElement>(null);
  const wasOpen = React.useRef(open);

  React.useEffect(() => {
    if (!open) {
      wasOpen.current = false;
      return; // in chiusura il contenuto resta quello di prima fino a fine scorrimento
    }
    if (shown.key === contentKey || !wasOpen.current) {
      wasOpen.current = true;
      setShown({ key: contentKey, body: children, footer, right });
      if (shown.key !== contentKey && body.current) body.current.scrollTop = 0;
      return;
    }
    setFading(true);
    const t = window.setTimeout(() => {
      setShown({ key: contentKey, body: children, footer, right });
      if (body.current) body.current.scrollTop = 0;
      setFading(false);
    }, 160);
    return () => window.clearTimeout(t);
    // children/footer/right cambiano a ogni render: si seguono senza dissolvenza se la chiave è la stessa
  }, [open, contentKey, children, footer, right]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <aside ref={aside} data-side-panel={open ? "open" : "closed"} className={cn(s.layer, s.panel, open && s.panelOpen)} style={top != null || z != null ? { ...(top != null ? { top, bottom: 0 } : {}), ...(z != null ? { zIndex: z } : {}) } : undefined} aria-hidden={!open}>
      <div className={s.ph}>
        <IconBtn label="Chiudi" onClick={onClose}>
          <IcoClose />
        </IconBtn>
        <span>{shown.right}</span>
      </div>
      <div ref={body} className={cn(s.pb, fading && s.fade)}>
        {shown.body}
      </div>
      {shown.footer && <div data-panel-footer className={cn(s.pf, fading && s.fade)}>{shown.footer}</div>}
    </aside>
  );
}

/* ── Foglio centrato (come Aula) ───────────────────────────────────────── */

export function Sheet({
  open,
  onClose,
  title,
  wide,
  narrow,
  fit,
  footer,
  children,
}: {
  open: boolean;
  onClose: () => void;
  /** Titolo centrato nella testata (Filtri). Senza, la X sta da sola e il titolo è nel corpo. */
  title?: string;
  wide?: boolean;
  /** Dialog stretto dei filtri (440 px, altezza sul contenuto). */
  narrow?: boolean;
  /** Altezza sul contenuto (con il tetto di `wide`): il piede sta subito sotto, niente vuoto. */
  fit?: boolean;
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  useEscape(open, onClose);
  const host = usePortal();
  const box = React.useRef<HTMLElement>(null);
  const { present, shown } = usePresence(open, box, 280);
  if (!host || !present) return null;
  return createPortal(
    <div className={s.layer}>
      <div className={cn(s.scrim, shown && s.scrimOpen)} onClick={onClose} />
      <div className={s.sheetWrap}>
        <section ref={box} role="dialog" aria-modal="true" aria-hidden={!open} className={cn(s.sheet, wide && s.wide, narrow && s.narrow, fit && s.fit, shown && s.sheetOpen)}>
          <div className={cn(s.sh, title && s.lined)}>
            <IconBtn label="Chiudi" onClick={onClose}>
              <IcoClose />
            </IconBtn>
            {title && <h2>{title}</h2>}
          </div>
          <div className={s.sb}>{children}</div>
          {footer && <div data-panel-footer className={s.sf}>{footer}</div>}
        </section>
      </div>
    </div>,
    host,
  );
}

/* ── Menu «…» ancorato al bottone ──────────────────────────────────────── */

export function Menu({
  open,
  onClose,
  anchor,
  children,
}: {
  open: boolean;
  onClose: () => void;
  anchor: React.RefObject<HTMLElement | null>;
  children: React.ReactNode;
}) {
  useEscape(open, onClose);
  const host = usePortal();
  const ref = React.useRef<HTMLDivElement>(null);
  const [pos, setPos] = React.useState<{ top: number; right: number }>({ top: 0, right: 0 });
  const { present, shown } = usePresence(open, ref, 220);

  React.useLayoutEffect(() => {
    if (!open || !anchor.current) return;
    const r = anchor.current.getBoundingClientRect();
    // da telefono il bottone non è sul bordo: il menu si sposta quanto basta per restare intero nello schermo
    const max = window.innerWidth - (ref.current?.offsetWidth ?? 0) - 16;
    setPos({ top: r.bottom + 8, right: Math.max(0, Math.min(window.innerWidth - r.right, max)) });
  }, [open, anchor]);

  React.useEffect(() => {
    if (!open) return;
    const h = (e: PointerEvent) => {
      const t = e.target as Node;
      if (ref.current?.contains(t) || anchor.current?.contains(t) || isToastTarget(t)) return;
      onClose();
    };
    window.addEventListener("pointerdown", h, true);
    return () => window.removeEventListener("pointerdown", h, true);
  }, [open, onClose, anchor]);

  if (!host || !present) return null;
  return createPortal(
    <div className={s.layer}>
      <div ref={ref} role="menu" aria-hidden={!open} className={cn(s.menu, shown && s.menuOpen)} style={pos}>
        {children}
      </div>
    </div>,
    host,
  );
}

export function MenuItem({
  icon,
  children,
  sub,
  onClick,
  trailing,
}: {
  icon?: React.ReactNode;
  children: React.ReactNode;
  sub?: React.ReactNode;
  onClick?: () => void;
  trailing?: React.ReactNode;
}) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag type={onClick ? "button" : undefined} role="menuitem" className={s.mi} onClick={onClick} style={onClick ? undefined : { cursor: "default" }}>
      {icon}
      <span className={s.grow}>
        {children}
        {sub && <small className={s.small}>{sub}</small>}
      </span>
      {trailing}
    </Tag>
  );
}

export const MenuSep = () => <div className={s.msep} />;

/**
 * Cambio di tipo nel pannello «Nuova …» (riscontro di Tiziano, 20/12): il pannello resta fermo
 * e sfuma solo ciò che cambia. Niente rimontaggi: al cambio di `k` si animano i figli già
 * aggiornati (tutti tranne il selettore del tipo, `keep`), oppure solo l'etichetta del bottone.
 */
export function TypeFade({ k, keep = 1, label, children }: { k: string; keep?: number; label?: boolean; children: React.ReactNode }) {
  const ref = React.useRef<HTMLDivElement>(null);
  const prev = React.useRef(k);
  React.useLayoutEffect(() => {
    if (prev.current === k) return;
    prev.current = k;
    const el = ref.current;
    if (!el) return;
    const targets = label
      ? Array.from(el.querySelectorAll<HTMLElement>(`.${s.btnLabel}`))
      : Array.from(el.children as HTMLCollectionOf<HTMLElement>).filter((_, i) => i !== keep);
    for (const t of targets) t.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: "cubic-bezier(0.2, 0, 0, 1)" });
  }, [k, keep, label]);
  return (
    <div ref={ref} style={label ? undefined : { display: "contents" }}>
      {children}
    </div>
  );
}
