"use client";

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

type BtnVariant = "primary" | "brand" | "outline" | "secondary";
const variantClass: Record<BtnVariant, string> = {
  primary: s.primary,
  brand: s.brandBtn,
  outline: s.outline,
  secondary: s.secondary,
};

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
    <button
      type={type}
      data-testid={testId}
      className={cx(
        s.btn,
        variantClass[variant],
        size === "pill" && s.pill,
        size === "small" && s.small,
        block && s.block,
        busy && s.busy,
        className,
      )}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      onClick={onClick}
    >
      <span className={busy ? s.busyLabel : undefined}>{children}</span>
      {busy ? (
        <span className={s.busyDots}>
          <LoadingDots />
        </span>
      ) : null}
    </button>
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

// ── Codice a 6 cifre ──────────────────────────────────────────────────────────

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
}: {
  value: string;
  onChange: (v: string) => void;
  onComplete?: (v: string) => void;
  error?: boolean;
  compact?: boolean;
  autoFocus?: boolean;
  label: string;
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
        inputMode="numeric"
        autoComplete="one-time-code"
        aria-label={label}
        value={value}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onChange={(e) => {
          const next = e.target.value.replace(/\D/g, "").slice(0, 6);
          onChange(next);
          if (next.length === 6) onComplete?.(next);
        }}
      />
    </div>
  );
}

// ── Tastierino ────────────────────────────────────────────────────────────────

export function Keypad({
  onDigit,
  onDelete,
}: {
  onDigit: (d: string) => void;
  onDelete: () => void;
}) {
  return (
    <div className={s.keys}>
      {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
        <button
          key={d}
          type="button"
          className={s.key}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onDigit(d)}
        >
          {d}
        </button>
      ))}
      <button
        type="button"
        className={cx(s.key, s.key0)}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onDigit("0")}
      >
        0
      </button>
      <button
        type="button"
        className={s.key}
        aria-label="Cancella"
        onMouseDown={(e) => e.preventDefault()}
        onClick={onDelete}
      >
        <IconDelete />
      </button>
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
}: {
  open: boolean;
  onClose?: () => void;
  onBack?: () => void;
  children: ReactNode;
  label: string;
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
          className={cx(s.sheet, closing && s.closing)}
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

// ── Segmentato trascinabile (uno solo in tutta la sala) ───────────────────────

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [itemWidth, setItemWidth] = useState(0);
  const [dragX, setDragX] = useState<number | null>(null);
  const drag = useRef<{ startX: number; startOffset: number; moved: boolean } | null>(null);
  const index = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );

  useLayoutEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    const measure = () => setItemWidth((el.clientWidth - 8) / options.length);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [options.length]);

  const max = itemWidth * (options.length - 1);
  const offset = dragX ?? index * itemWidth;

  const indexAt = useCallback(
    (clientX: number) => {
      const rect = trackRef.current!.getBoundingClientRect();
      const i = Math.floor((clientX - rect.left - 4) / itemWidth);
      return Math.min(options.length - 1, Math.max(0, i));
    },
    [itemWidth, options.length],
  );

  return (
    <div
      ref={trackRef}
      className={s.seg}
      role="tablist"
      aria-label={label}
      onPointerDown={(e) => {
        if (!itemWidth) return;
        trackRef.current?.setPointerCapture(e.pointerId);
        drag.current = { startX: e.clientX, startOffset: index * itemWidth, moved: false };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        const dx = e.clientX - d.startX;
        if (!d.moved && Math.abs(dx) < 4) return;
        d.moved = true;
        setDragX(Math.min(max, Math.max(0, d.startOffset + dx)));
      }}
      onPointerUp={(e) => {
        const d = drag.current;
        drag.current = null;
        if (!d) return;
        const next = d.moved
          ? Math.round(Math.min(max, Math.max(0, d.startOffset + e.clientX - d.startX)) / itemWidth)
          : indexAt(e.clientX);
        setDragX(null);
        if (options[next] && options[next].value !== value) onChange(options[next].value);
      }}
      onPointerCancel={() => {
        drag.current = null;
        setDragX(null);
      }}
    >
      <span
        className={cx(s.segThumb, dragX !== null && s.dragging)}
        style={{ width: itemWidth || undefined, transform: `translateX(${offset}px)` }}
      />
      {options.map((o, i) => {
        const on = dragX !== null ? Math.round(dragX / (itemWidth || 1)) === i : i === index;
        return (
          <button
            key={o.value}
            type="button"
            role="tab"
            aria-selected={o.value === value}
            className={cx(s.segItem, on && s.on)}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight" && options[i + 1]) onChange(options[i + 1].value);
              if (e.key === "ArrowLeft" && options[i - 1]) onChange(options[i - 1].value);
            }}
            onClick={(e) => {
              // Il clic col mouse/dito lo gestisce il tracciato; qui solo tastiera.
              if (e.detail === 0) onChange(o.value);
            }}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

// ── Card e righe ──────────────────────────────────────────────────────────────

export function RowCard({
  icon,
  title,
  sub,
  onClick,
  i = 0,
  testId,
}: {
  icon: string;
  title: string;
  sub: string;
  onClick: () => void;
  i?: number;
  testId?: string;
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      className={cx(s.rowcard, s.enter)}
      style={cascade(i)}
      onClick={onClick}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={icon} alt="" />
      <div>
        <div className={s.rcTitle}>{title}</div>
        <div className={s.rcSub}>{sub}</div>
      </div>
      <span className={s.chev}>
        <IconChevron />
      </span>
    </button>
  );
}

export function Row({
  n,
  text,
  value,
  valueInk,
  onClick,
}: {
  n?: number | string;
  text: string;
  value?: string;
  valueInk?: boolean;
  onClick: () => void;
}) {
  return (
    <button type="button" className={s.row} onClick={onClick}>
      {n !== undefined ? <span className={cx(s.rowN, s.num)}>{n}</span> : null}
      <span className={s.rowD}>{text}</span>
      {value ? <span className={cx(s.rowV, valueInk && s.rowVInk, s.num)}>{value}</span> : null}
      <span className={s.chev}>
        <IconChevron />
      </span>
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
