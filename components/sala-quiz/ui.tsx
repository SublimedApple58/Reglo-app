"use client";

import { Button as BaseButton } from "@/components/ui/button";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { LoadingDots } from "@/components/ui/loading-dots";
import { quizChapterIconSrc } from "@/lib/autoscuole/quiz-chapter-icons";
import s from "./sala.module.css";

// Kit UI della sala quiz (REG-975): DS v2 dell'app tradotto per il PC.
// Niente componenti nativi del browser (select, checkbox, confirm).

export const cx = (...names: Array<string | false | null | undefined>) =>
  names.filter(Boolean).join(" ");

/** Indice di cascata per l'entrata (50 ms ciascuno). */
export const cascade = (i: number) => ({ "--i": i }) as CSSProperties;

// ── Icone (tratto 2, monocromatiche) ──────────────────────────────────────────

const svg = (path: ReactNode, size = 20) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden
  >
    {path}
  </svg>
);
export const IconX = () => svg(<path d="M6 6l12 12M18 6L6 18" />);
export const IconBack = () => svg(<path d="M15 18l-6-6 6-6" />);
export const IconChevron = () => svg(<path d="M9 18l6-6-6-6" />, 22);
export const IconDelete = () =>
  svg(
    <>
      <path d="M21 5H9l-7 7 7 7h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1z" />
      <path d="M17 9l-6 6M11 9l6 6" />
    </>,
    26,
  );

// ── Bottoni ───────────────────────────────────────────────────────────────────

type BtnVariant = "primary" | "secondary";

/** Il `Button` unico della web app (colori, stati, puntini) con le misure grandi della sala e dell'Aula. */
export function Button({
  children,
  variant = "primary",
  size,
  block,
  busy,
  disabled,
  onClick,
  type = "button",
  className,
  testId,
}: {
  children: ReactNode;
  variant?: BtnVariant;
  size?: "pill" | "small";
  block?: boolean;
  busy?: boolean;
  disabled?: boolean;
  onClick?: () => void;
  type?: "button" | "submit";
  className?: string;
  testId?: string;
}) {
  return (
    <BaseButton
      type={type}
      data-testid={testId}
      variant={variant === "primary" ? "default" : "secondary"}
      size="bare"
      className={cx(s.btn, size === "pill" && s.pill, size === "small" && s.small, block && s.block, className)}
      loading={busy}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </BaseButton>
  );
}

export function IconButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button type="button" className={s.iconBtn} aria-label={label} onClick={onClick}>
      {children}
    </button>
  );
}

// ── Codice a 6 caratteri ──────────────────────────────────────────────────────────

/**
 * Sei caselle con il cursore che lampeggia. Sotto c'è un input vero, invisibile,
 * che prende tastiera fisica e incolla; il tastierino a schermo scrive con
 * `onChange`.
 */
export function CodeBoxes({
  value,
  onChange,
  onComplete,
  error,
  compact,
  autoFocus,
  label,
  alphabet,
}: {
  value: string;
  onChange: (v: string) => void;
  onComplete?: (v: string) => void;
  error?: boolean;
  compact?: boolean;
  autoFocus?: boolean;
  label: string;
  /** Caratteri ammessi oltre alle cifre (es. il codice quiz): si scrivono in maiuscolo. */
  alphabet?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (autoFocus) inputRef.current?.focus({ preventScroll: true });
  }, [autoFocus]);

  const digits = value.split("");
  const active = focused || !compact ? Math.min(value.length, 5) : -1;
  return (
    <div
      className={cx(s.code, compact && s.compact, error && s.error)}
      onClick={() => inputRef.current?.focus()}
    >
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <span key={i} style={{ display: "contents" }}>
          {i === 3 ? <span className={s.codeGap} /> : null}
          <span
            className={cx(
              s.codeBox,
              i === active && value.length < 6 && !digits[i] && s.on,
            )}
          >
            {digits[i] ?? ""}
          </span>
        </span>
      ))}
      <input
        ref={inputRef}
        className={s.hiddenInput}
        inputMode={alphabet ? "text" : "numeric"}
        autoComplete={alphabet ? "off" : "one-time-code"}
        autoCapitalize={alphabet ? "characters" : undefined}
        autoCorrect="off"
        spellCheck={false}
        aria-label={label}
        value={value}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onChange={(e) => {
          const raw = e.target.value;
          const next = (
            alphabet
              ? [...raw.toUpperCase()].filter((ch) => alphabet.includes(ch)).join("")
              : raw.replace(/\D/g, "")
          ).slice(0, 6);
          onChange(next);
          if (next.length === 6) onComplete?.(next);
        }}
      />
    </div>
  );
}

// ── Foglio modale ─────────────────────────────────────────────────────────────

export function Sheet({
  open,
  onClose,
  onBack,
  children,
  label,
  wide,
  plain,
  start,
}: {
  open: boolean;
  onClose?: () => void;
  onBack?: () => void;
  children: ReactNode;
  label: string;
  /** Foglio largo (la lezione sopra il quiz, REG-978). */
  wide?: boolean;
  /** X senza fondo, come i fogli delle lezioni (anteprime 05 e 12). */
  plain?: boolean;
  /** «Chi fa la lezione?» (anteprima 12): 600 px, testata da 60, 28 sotto. */
  start?: boolean;
}) {
  const [mounted, setMounted] = useState(open);
  const [closing, setClosing] = useState(false);
  useEffect(() => {
    if (open) {
      setMounted(true);
      setClosing(false);
      return;
    }
    if (!mounted) return;
    setClosing(true);
    const t = setTimeout(() => {
      setMounted(false);
      setClosing(false);
    }, 200);
    return () => clearTimeout(t);
  }, [open, mounted]);

  useEffect(() => {
    if (!open || !onClose) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!mounted) return null;
  return (
    <>
      <div className={cx(s.scrim, closing && s.closing)} onClick={onClose} />
      <div className={s.sheetWrap}>
        <div
          className={cx(s.sheet, wide && s.sheetWide, plain && s.sheetPlain, start && s.sheetStart, closing && s.closing)}
          role="dialog"
          aria-modal="true"
          aria-label={label}
        >
          <div className={s.sheetHead}>
            {onBack ? (
              <IconButton label="Indietro" onClick={onBack}>
                <IconBack />
              </IconButton>
            ) : onClose ? (
              <IconButton label="Chiudi" onClick={onClose}>
                <IconX />
              </IconButton>
            ) : null}
          </div>
          <div className={s.sheetBody}>{children}</div>
        </div>
      </div>
    </>
  );
}

// ── Card e righe ──────────────────────────────────────────────────────────────

/** La freccia in fondo alla riga; in attesa i tre puntini al suo posto, stessa misura. */
function RowEnd({ busy }: { busy?: boolean }) {
  if (!busy) {
    return (
      <span className={s.chev}>
        <IconChevron />
      </span>
    );
  }
  return (
    <span className={s.chev} style={{ position: "relative" }}>
      <span style={{ visibility: "hidden" }}>
        <IconChevron />
      </span>
      <span style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "flex-end" }}>
        <LoadingDots className="scale-[0.85]" />
      </span>
    </span>
  );
}

export function RowCard({
  icon,
  title,
  sub,
  onClick,
  i = 0,
  testId,
  busy,
}: {
  icon: string;
  title: string;
  sub: string;
  onClick: () => void;
  i?: number;
  testId?: string;
  /** In attesa (pagina che arriva): i puntini al posto della freccia, niente secondo clic. */
  busy?: boolean;
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      className={cx(s.rowcard, s.enter)}
      style={cascade(i)}
      aria-busy={busy || undefined}
      onClick={busy ? undefined : onClick}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={icon} alt="" />
      <div>
        <div className={s.rcTitle}>{title}</div>
        <div className={s.rcSub}>{sub}</div>
      </div>
      <RowEnd busy={busy} />
    </button>
  );
}

/**
 * Icona dell'argomento, la stessa dell'app (`quizChapterIconSrc`). Senza icona
 * (capitoli fuori dai 25 ministeriali) resta il numero.
 */
export function ChapterIcon({ n, size = 40 }: { n: number; size?: number }) {
  const src = quizChapterIconSrc(n);
  if (!src) {
    return (
      <span className={cx(s.rowN, s.num)} style={{ width: size }}>
        {n}
      </span>
    );
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img className={s.chapIcon} src={src} alt="" width={size} height={size} />;
}

export function Row({
  n,
  icon,
  text,
  value,
  valueInk,
  onClick,
  busy,
}: {
  n?: number | string;
  /** Icona dell'argomento al posto del numero. */
  icon?: string | null;
  text: string;
  value?: string;
  valueInk?: boolean;
  onClick: () => void;
  /** In attesa (pagina che arriva): i puntini al posto della freccia, niente secondo clic. */
  busy?: boolean;
}) {
  return (
    <button type="button" className={s.row} aria-busy={busy || undefined} onClick={busy ? undefined : onClick}>
      {icon ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img className={s.chapIcon} src={icon} alt="" width={40} height={40} />
      ) : n !== undefined ? (
        <span className={cx(s.rowN, s.num)}>{n}</span>
      ) : null}
      <span className={s.rowD}>{text}</span>
      {value ? <span className={cx(s.rowV, valueInk && s.rowVInk, s.num)}>{value}</span> : null}
      <RowEnd busy={busy} />
    </button>
  );
}

export function ProgressBar({ value }: { value: number }) {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div className={s.bar}>
      <i style={{ width: `${pct}%`, boxShadow: pct === 0 ? "none" : undefined }} />
    </div>
  );
}

export function Bone({
  w,
  h,
  r,
  style,
}: {
  w?: number | string;
  h: number;
  r?: number;
  style?: CSSProperties;
}) {
  return <div className={s.bone} style={{ width: w ?? "100%", height: h, borderRadius: r, ...style }} />;
}

// ── Selettore trascinabile ────────────────────────────────────────────────────

/**
 * Selettore a più opzioni (REG-978), come `ClaySegmented` dell'app e
 * `DragSegmented` della web app: si tocca o si trascina il cursore, che al
 * rilascio si ferma sull'opzione più vicina. Frecce da tastiera.
 */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string; testId?: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  const track = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const start = useRef<{ x: number; moved: boolean } | null>(null);
  const n = options.length;
  const index = Math.max(0, options.findIndex((o) => o.value === value));
  const pos = drag ?? index;

  const fraction = (clientX: number) => {
    const r = track.current!.getBoundingClientRect();
    const inner = r.width - 8;
    return Math.min(n - 1, Math.max(0, (clientX - r.left - 4) / (inner / n) - 0.5));
  };

  return (
    <div
      ref={track}
      role="tablist"
      aria-label={label}
      className={s.segTrack}
      onPointerDown={(e) => {
        start.current = { x: e.clientX, moved: false };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (!start.current) return;
        if (!start.current.moved && Math.abs(e.clientX - start.current.x) < 4) return;
        start.current.moved = true;
        setDrag(fraction(e.clientX));
      }}
      onPointerUp={(e) => {
        if (!start.current) return;
        const target = Math.round(fraction(e.clientX));
        start.current = null;
        setDrag(null);
        if (options[target] && options[target].value !== value) onChange(options[target].value);
      }}
      onPointerCancel={() => {
        start.current = null;
        setDrag(null);
      }}
      onKeyDown={(e) => {
        const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
        const next = options[index + step];
        if (step && next) {
          e.preventDefault();
          onChange(next.value);
        }
      }}
    >
      <span
        aria-hidden
        className={s.segThumb}
        style={{
          width: `calc((100% - 8px) / ${n})`,
          transform: `translateX(${pos * 100}%)`,
          transition: drag === null ? "transform 250ms var(--ease)" : "none",
        }}
      />
      {options.map((o, i) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          data-testid={o.testId}
          aria-selected={Math.round(pos) === i}
          tabIndex={i === index ? 0 : -1}
          className={s.segOpt}
          // Il tocco passa dal trascinamento; da tastiera (Invio, Spazio) il click.
          onClick={(e) => {
            if (e.detail === 0 && o.value !== value) onChange(o.value);
          }}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
