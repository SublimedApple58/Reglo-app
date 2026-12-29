"use client";

import React from "react";
import * as PopoverPrimitive from "@radix-ui/react-popover";
import { AnimatePresence, motion } from "motion/react";
import { Clock } from "lucide-react";

import { cn } from "@/lib/utils";
import { formatTypedTime, parseTypedTime } from "@/lib/time-input";

/**
 * TimePickerInput — selettore orario ispirato al TimePicker di Ant Design,
 * con la skin del redesign (neutri, selezione near-black). Trigger compatto
 * con icona orologio; pannello a due colonne scrollabili (ore | minuti) con
 * auto-scroll sul valore selezionato e footer OK.
 *
 * Il valore cambia live nel trigger mentre si scelgono ore/minuti, ma
 * `onChange` scatta UNA volta sola alla chiusura (OK o click fuori): così le
 * pane con auto-save fanno un solo salvataggio per interazione.
 *
 * Popover NON-modale + `pointer-events-auto` sul content: dentro le Dialog
 * modali il body ha pointer-events:none (che il content sovrascrive), mentre
 * il popover `modal` innescava una race di cleanup con la Dialog che lasciava
 * il body congelato dopo la chiusura (Escape chiudeva entrambi in un colpo).
 *
 * `freeInput` (orari spezzati, es. 14:50): in cima al pannello un campo dove
 * scrivere l'orario («1450», «14:50»), a fuoco all'apertura; Invio conferma.
 * I minuti restano scelte rapide a quarti, e un minuto libero compare nella
 * colonna al suo posto. Solo dove lo staff crea o sposta eventi: fasce e
 * impostazioni restano a quarti (il backend le vuole a multipli di 30').
 */

function pad(value: number) {
  return value.toString().padStart(2, "0");
}

function parseTime(value: string): { hour: number; minute: number } {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return { hour: 0, minute: 0 };
  // 24 è ammesso come confine di fine giornata (24:00 = mezzanotte): l'unico
  // minuto valido nell'ora 24 è :00. Va abilitato dal chiamante con maxTime="24:00".
  const hour = Math.min(24, Number(match[1]));
  return {
    hour,
    minute: hour === 24 ? 0 : Math.min(59, Number(match[2])),
  };
}

function TimeColumn({
  values,
  selected,
  disabledValues,
  onSelect,
  format,
  layoutKey,
  large = false,
}: {
  values: number[];
  selected: number;
  disabledValues?: Set<number>;
  onSelect: (value: number) => void;
  format: (value: number) => string;
  /** Id univoco per colonna: la pill near-black SCIVOLA tra i valori (layoutId). */
  layoutKey: string;
  /** Colonna larga del campo `until` (anteprima 12 di Aula): voci alte 40, testo 16. */
  large?: boolean;
}) {
  const listRef = React.useRef<HTMLDivElement>(null);
  const selectedRef = React.useRef<HTMLButtonElement>(null);

  // Centra verticalmente il valore selezionato nella colonna (quando lo
  // scroll lo consente): istantaneo al mount (apertura), animato dopo.
  const mountedRef = React.useRef(false);
  React.useEffect(() => {
    const list = listRef.current;
    const item = selectedRef.current;
    if (!list || !item) return;
    list.scrollTo({
      top: item.offsetTop - list.clientHeight / 2 + item.clientHeight / 2,
      behavior: mountedRef.current ? "smooth" : "auto",
    });
    mountedRef.current = true;
  }, [selected]);

  // Se tutti i valori ci stanno nel pannello (item h-8 = 32px + py-1 = 8px)
  // la colonna si stringe sul contenuto; altezza fissa solo quando scrolla.
  const needsScroll = large ? values.length * 42 + 16 > 224 : values.length * 32 + 8 > 224;

  return (
    <div
      ref={listRef}
      className={cn(
        "relative overflow-y-auto [-ms-overflow-style:none]",
        large ? "flex flex-1 flex-col gap-0.5 p-2" : "px-1 py-1",
        " [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
        needsScroll ? "h-[224px]" : "max-h-[224px]",
      )}
    >
      {values.map((value) => {
        const isSelected = value === selected;
        const isDisabled = disabledValues?.has(value) ?? false;
        return (
          <button
            key={value}
            ref={isSelected ? selectedRef : undefined}
            type="button"
            disabled={isDisabled}
            onClick={() => onSelect(value)}
            className={cn(
              "relative flex cursor-pointer select-none items-center justify-center rounded-[8px] font-normal tabular-nums",
              large ? "h-10 w-full shrink-0 text-[16px]" : "h-9 w-[52px] text-[14px]",
              !isSelected && !isDisabled && "hover:bg-[#f5f5f5]",
              isDisabled && "cursor-not-allowed",
            )}
          >
            {isSelected && (
              <motion.span
                layoutId={layoutKey}
                className="absolute inset-0 rounded-[8px] bg-[#222222]"
                transition={{ type: "spring", stiffness: 550, damping: 38 }}
              />
            )}
            <span
              className={cn(
                "relative z-10 transition-colors duration-150",
                isSelected ? cn("text-white", large && "font-semibold") : isDisabled ? (large ? "text-[#c4c4c4]" : "text-[#cccccc]") : "text-[#222222]",
              )}
            >
              {format(value)}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function TimePickerInput({
  value,
  onChange,
  minTime,
  maxTime,
  minuteStep = 15,
  placeholder,
  onClear,
  clearLabel = "Azzera",
  freeInput = false,
  variant = "field",
  prefix = "Fino alle",
  hideIcon = true,
  className,
  trigger,
  side,
  onOpen,
}: {
  /** Orario corrente "HH:MM" (null/undefined = non impostato, mostra placeholder). */
  value?: string | null;
  /** Chiamato UNA volta alla chiusura del pannello, se l'orario è cambiato. */
  onChange: (value: string) => void;
  /** Limiti inclusivi "HH:MM" (es. "06:00"–"10:00"). */
  minTime?: string;
  maxTime?: string;
  /** Passo dei minuti (default 15: quarti d'ora). */
  minuteStep?: number;
  /** Testo mostrato nel trigger quando value è null (es. "Non impostato"). */
  placeholder?: string;
  /** Se presente, il footer mostra un link che azzera il valore e chiude. */
  onClear?: () => void;
  clearLabel?: string;
  /** Orario libero: campo per scriverlo (es. 14:50) oltre alle scelte rapide. */
  freeInput?: boolean;
  /**
   * `text` (REG-772): l'orario è solo testo, senza bordo né orologio; si
   * sottolinea al passaggio e quando il pannello è aperto. Per gli elenchi di
   * orari dentro le impostazioni («Posti liberi per domani»).
   */
  variant?: "field" | "text" | "until";
  /**
   * `until` (Lezioni v2, Aula): «🕒 Fino alle 19:30 ⌄», campo alto 48 col filo grigio, nero quando è aperto.
   * Il prefisso è `prefix`.
   */
  prefix?: string;
  /** Campo compatto senza l'orologio (es. «Dalle … alle …» nei popover). */
  hideIcon?: boolean;
  className?: string;
  /** Trigger proprio (il countdown della lezione in Aula): al posto del campo. */
  trigger?: React.ReactElement;
  /** Lato del pannello; di default sotto (`until`: sopra). */
  side?: "top" | "bottom";
  /** All'apertura (es. rileggere i limiti dal server). */
  onOpen?: () => void;
}) {
  const [open, setOpen] = React.useState(false);
  // `until`: colonne larghe sopra il campo, minuti «:30», niente «OK» (si chiude scegliendo i minuti).
  const until = variant === "until";
  const [draft, setDraft] = React.useState(() => parseTime(value ?? minTime ?? "09:00"));
  const columnId = React.useId();
  // Con value null il pannello apre su un orario di comodo: senza interazione
  // la chiusura NON deve committare quel default.
  const touchedRef = React.useRef(false);

  const min = parseTime(minTime ?? "00:00");
  const max = parseTime(maxTime ?? "23:59");

  const hours: number[] = [];
  for (let h = min.hour; h <= max.hour; h += 1) hours.push(h);
  const minutes: number[] = [];
  for (let m = 0; m < 60; m += minuteStep) minutes.push(m);
  // Minuto fuori passo (scritto a mano o già salvato): compare al suo posto.
  if (freeInput && !minutes.includes(draft.minute)) {
    minutes.push(draft.minute);
    minutes.sort((a, b) => a - b);
  }

  // Campo «Scrivi un orario»: segue le colonne, e le colonne seguono lui
  // appena quello che c'è scritto è un orario valido.
  const [typed, setTyped] = React.useState("");
  const [typedError, setTypedError] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const bounds = { min, max };

  // Minuti fuori range sulle ore di bordo (es. max 10:00 → alle 10 solo :00)
  const disabledMinutes = new Set<number>();
  for (const m of minutes) {
    if (
      (draft.hour === min.hour && m < min.minute) ||
      (draft.hour === max.hour && m > max.minute)
    ) {
      disabledMinutes.add(m);
    }
  }

  const clampMinute = (hour: number, minute: number) => {
    let next = minute;
    if (hour === min.hour && next < min.minute) next = min.minute;
    if (hour === max.hour && next > max.minute) {
      next = minutes.filter((m) => m <= max.minute).pop() ?? 0;
    }
    return next;
  };

  const label = `${pad(draft.hour)}:${pad(draft.minute)}`;

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) {
      onOpen?.();
      touchedRef.current = false;
      const start = parseTime(value ?? minTime ?? "09:00");
      setDraft(start);
      setTyped(value != null ? `${pad(start.hour)}:${pad(start.minute)}` : "");
      setTypedError(false);
    } else {
      const next = `${pad(draft.hour)}:${pad(draft.minute)}`;
      if ((value != null || touchedRef.current) && next !== value) onChange(next);
    }
    setOpen(nextOpen);
  };

  return (
    <PopoverPrimitive.Root open={open} onOpenChange={handleOpenChange}>
      <PopoverPrimitive.Trigger asChild>
        {trigger ? (
          trigger
        ) : variant === "until" ? (
          <button
            type="button"
            className={cn(
              "inline-flex h-12 cursor-pointer select-none items-center gap-2.5 rounded-[12px] border-0 bg-white pl-[18px] pr-3.5 text-[17px] font-semibold tabular-nums text-[#222222] outline-none transition-shadow duration-200",
              open ? "shadow-[inset_0_0_0_2px_#222222]" : "shadow-[inset_0_0_0_1px_#dddddd] hover:shadow-[inset_0_0_0_1px_#222222]",
              className,
            )}
          >
            <Clock className="size-[18px] shrink-0 text-[#6a6a6a]" strokeWidth={2} />
            <span className="font-normal text-[#6a6a6a]">{prefix}</span>
            {open ? label : (value ?? placeholder ?? "—")}
            <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden className={cn("transition-transform duration-200", open && "rotate-180")}>
              <path d="M6 9l6 6 6-6" />
            </svg>
          </button>
        ) : variant === "text" ? (
          <button
            type="button"
            className={cn(
              "inline-flex h-8 cursor-pointer select-none items-center text-sm font-semibold tabular-nums text-[#222222] decoration-[1.5px] underline-offset-[4px] transition-colors duration-200 hover:underline",
              open && "underline",
              className,
            )}
          >
            {open ? label : (value ?? placeholder ?? "—")}
          </button>
        ) : (
          <button
            type="button"
            className={cn(
              // REG-776: lo stesso campo incavato di Input/SelectTrigger.
              "flex h-12 cursor-pointer select-none items-center gap-2 rounded-[var(--radius)] border-0 bg-white px-4 text-[16px] font-normal text-[#222222] shadow-clay-sink outline-none transition-colors duration-200",
              open ? "shadow-clay-focus" : "hover:shadow-[inset_0_0_0_1px_#222222]",
              className,
            )}
          >
            {open ? (
              label
            ) : value != null ? (
              value
            ) : (
              <span className="text-[#929292]">{placeholder ?? "—"}</span>
            )}
            {!hideIcon && <Clock
              className={cn(
                "size-[15px] shrink-0 transition-all duration-300 ease-out",
                open ? "-rotate-[30deg] scale-110 text-[#222222]" : "text-[#929292]",
              )}
              strokeWidth={1.8}
            />}
          </button>
        )}
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          side={side ?? (until ? "top" : "bottom")}
          align="end"
          sideOffset={until ? 8 : 4}
          collisionPadding={8}
          onOpenAutoFocus={(e) => {
            if (!freeInput) return;
            e.preventDefault();
            inputRef.current?.focus();
          }}
          className={cn(
            "pointer-events-auto z-[200] rounded-xl border border-[#ebebeb] bg-white outline-none",
            until ? "w-[232px] shadow-[0_1px_3px_rgba(0,0,0,0.05),0_8px_24px_rgba(0,0,0,0.12)]" : "shadow-dropdown",
            "data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[side=bottom]:slide-in-from-top-1 data-[side=top]:slide-in-from-bottom-1",
          )}
        >
          {freeInput && (
            <div className="border-b border-[#ebebeb] px-2 pb-2 pt-2">
              <input
                ref={inputRef}
                value={typed}
                inputMode="numeric"
                autoComplete="off"
                placeholder="Scrivi un orario"
                aria-label="Scrivi un orario"
                aria-invalid={typedError}
                data-testid="time-picker-free-input"
                className={cn(
                  "h-10 w-full rounded-[var(--radius)] border-0 bg-white px-2.5 text-center text-[15px] font-normal tabular-nums text-[#222222] outline-none transition-colors duration-200 placeholder:font-medium placeholder:text-[#a3a3a3]",
                  typedError ? "shadow-[inset_0_0_0_1.5px_#C13515]" : "shadow-clay-sink focus:shadow-clay-focus",
                )}
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => {
                  const next = formatTypedTime(e.target.value);
                  setTyped(next);
                  setTypedError(false);
                  // Le colonne seguono solo un orario completo: «145» mentre si
                  // scrive 14:50 non deve saltare a 1:45 (Invio accetta anche «950»).
                  const parsed = /^\d{1,2}:\d{2}$/.test(next) ? parseTypedTime(next, bounds) : null;
                  if (parsed) {
                    touchedRef.current = true;
                    setDraft(parsed);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key !== "Enter") return;
                  e.preventDefault();
                  const parsed = parseTypedTime(typed, bounds);
                  if (!parsed) {
                    setTypedError(true);
                    return;
                  }
                  const next = `${pad(parsed.hour)}:${pad(parsed.minute)}`;
                  touchedRef.current = false;
                  setDraft(parsed);
                  setOpen(false);
                  if (next !== value) onChange(next);
                }}
              />
              <AnimatePresence initial={false}>
                {typedError && (
                  <motion.p
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                    className="overflow-hidden pt-1 text-center text-[11.5px] font-medium text-[#C13515]"
                  >
                    {minTime || maxTime
                      ? `Tra ${pad(min.hour)}:${pad(min.minute)} e ${pad(max.hour)}:${pad(max.minute)}`
                      : "Orario non valido"}
                  </motion.p>
                )}
              </AnimatePresence>
            </div>
          )}
          <div className="flex divide-x divide-[#ebebeb]">
            <TimeColumn
              values={hours}
              selected={draft.hour}
              onSelect={(hour) => {
                touchedRef.current = true;
                const minute = clampMinute(hour, draft.minute);
                setDraft({ hour, minute });
                setTyped(`${pad(hour)}:${pad(minute)}`);
                setTypedError(false);
              }}
              format={pad}
              layoutKey={`${columnId}-h`}
              large={until}
            />
            <TimeColumn
              values={minutes}
              selected={draft.minute}
              disabledValues={disabledMinutes}
              onSelect={(minute) => {
                touchedRef.current = true;
                setDraft((prev) => ({ ...prev, minute }));
                setTyped(`${pad(draft.hour)}:${pad(minute)}`);
                setTypedError(false);
                if (until) {
                  const next = `${pad(draft.hour)}:${pad(minute)}`;
                  touchedRef.current = false;
                  setOpen(false);
                  if (next !== value) onChange(next);
                }
              }}
              format={until ? (m) => `:${pad(m)}` : pad}
              layoutKey={`${columnId}-m`}
              large={until}
            />
          </div>
          {until ? null : <div
            className={cn(
              "flex items-center border-t border-[#ebebeb] px-2 py-1.5",
              onClear ? "justify-between" : "justify-end",
            )}
          >
            {onClear && (
              <button
                type="button"
                onClick={() => {
                  touchedRef.current = false;
                  setOpen(false);
                  onClear();
                }}
                className="cursor-pointer px-1.5 text-xs font-medium text-[#6a6a6a] transition-colors hover:text-[#222222]"
              >
                {clearLabel}
              </button>
            )}
            <button
              type="button"
              onClick={() => handleOpenChange(false)}
              className="cursor-pointer rounded-[8px] bg-cta px-3.5 py-1.5 text-[13px] font-semibold text-cta-on transition-colors hover:bg-cta-hover"
            >
              OK
            </button>
          </div>}
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
