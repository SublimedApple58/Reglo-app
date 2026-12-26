"use client";

/* eslint-disable @next/next/no-img-element */

import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { FileText, Plus } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DialogOverlay, DialogPortal } from "@/components/ui/dialog";
import { DragSegmented } from "@/components/ui/drag-segmented";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { Skeleton } from "@/components/ui/skeleton";
import type {
  FascicoloEntry,
  FascicoloField,
  FascicoloMedia,
  FascicoloUpload,
  FascicoloUploadSlot,
} from "@/lib/autoscuole/fascicolo/staff-view";
import { fileKindOfUrl } from "@/lib/files/file-kind";
import { cn } from "@/lib/utils";

import { requestFascicoloRedo, saveFascicoloEntry, withdrawFascicoloRedo } from "./fascicolo-save";
import { FASCICOLO_EASE, fascicoloButtonClass, fascicoloRowButtonClass } from "./fascicolo-ui";
import { UPLOAD_ACCEPT, isHeicFile, uploadProblem, type FascicoloFiles } from "./fascicolo-upload";

/**
 * REG-865 — la finestra del documento (anteprima w03): a sinistra l'immagine
 * (o il testo firmato), a destra i dati accanto, in basso «Conferma». È
 * generica: una voce nuova da verificare (es. la foto profilo) è solo un'altra
 * `FascicoloEntry`, senza toccare questo file.
 *
 * Niente scrive finché non si preme il bottone. I campi che il server non
 * lascerebbe cambiare da qui non sono campi: si leggono e basta.
 *
 * «Chiedi di rifare» cambia solo la colonna di destra: l'immagine resta lì
 * accanto mentre si sceglie cosa non va (motivi rapidi adatti alla voce e una
 * nota). L'allievo riceve la notifica con il motivo.
 *
 * REG-965 — la segreteria carica o sostituisce le immagini da qui (fronte e
 * retro, foto, firma): «Carica» dove manca, «Sostituisci» dove c'è. L'immagine
 * scelta si vede subito ma parte solo con «Salva», insieme ai dati.
 */
export function FascicoloEntryDialog({
  studentId,
  studentName,
  entry,
  open,
  onOpenChange,
  onSaved,
}: {
  studentId: string;
  studentName: string;
  entry: FascicoloEntry | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  // La voce resta disegnata mentre la finestra si chiude.
  const [shown, setShown] = React.useState(entry);
  React.useEffect(() => {
    if (entry) setShown(entry);
  }, [entry]);

  // Voce di soli dati (anagrafica, residenza): una colonna, finestra stretta.
  const compact = Boolean(shown && isDataOnly(shown));

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPortal>
        <DialogOverlay className="z-[250] bg-black/[0.32] duration-[220ms]" />
        <DialogPrimitive.Content
          data-testid="fascicolo-entry-dialog"
          aria-describedby={undefined}
          className={cn(
            "reglo-dialog fixed left-[50%] top-[50%] z-[250] max-h-[calc(100dvh-24px)] translate-x-[-50%] translate-y-[-50%] overflow-y-auto rounded-[18px] bg-white p-5 shadow-clay-overlay outline-none sm:max-h-[calc(100dvh-48px)] sm:p-7",
            compact ? "w-[min(520px,calc(100vw-24px))] sm:w-[min(520px,calc(100vw-48px))]" : "sm:w-[min(900px,calc(100vw-48px))]",
            "duration-[240ms] data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-98 data-[state=open]:zoom-in-98 data-[state=closed]:slide-out-to-left-1/2 data-[state=closed]:slide-out-to-top-[48%] data-[state=open]:slide-in-from-left-1/2 data-[state=open]:slide-in-from-top-[48%]",
            FASCICOLO_EASE,
          )}
        >
          {shown ? (
            <EntryBody
              key={shown.key}
              studentId={studentId}
              studentName={studentName}
              entry={shown}
              onClose={() => onOpenChange(false)}
              onSaved={onSaved}
            />
          ) : null}
        </DialogPrimitive.Content>
      </DialogPortal>
    </DialogPrimitive.Root>
  );
}

/* ------------------------------------------------------------------ corpo */

type Draft = { text: string; value: string | null };

/** Voce senza immagini: solo campi da compilare. */
const isDataOnly = (entry: FascicoloEntry) => entry.uploads.length === 0 && entry.media.kind === "none";

/**
 * Il piede con i bottoni. Sul telefono resta fisso in fondo alla finestra,
 * sempre visibile mentre si scorre; da computer sta in fondo alla colonna.
 */
const footerClass =
  "sticky bottom-[-20px] z-[2] -mx-5 -mb-5 mt-auto flex flex-wrap items-center justify-end gap-x-2.5 gap-y-2.5 bg-white px-5 pb-5 pt-3.5 before:pointer-events-none before:absolute before:inset-x-0 before:-top-5 before:h-5 before:bg-gradient-to-t before:from-white before:to-transparent sm:static sm:mx-0 sm:mb-0 sm:px-0 sm:pb-0 sm:pt-[22px] sm:before:hidden";

const isEditable = (field: FascicoloField) => field.kind !== "static";

/** «12/04/2010» → `2010-04-12`; `undefined` se non è una data. */
function parseItalianDate(text: string): string | null | undefined {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const match = /^(\d{1,2})[/.\-\s](\d{1,2})[/.\-\s](\d{4})$/.exec(trimmed);
  if (!match) return undefined;
  const [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return undefined;
  return `${match[3]}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/**
 * Il corpo della voce. Allievi v2 (piano plans/ui/003-allievi-v2.md, fase 5):
 * con `inPanel` sta nel pannello laterale della scheda nuova (anteprima
 * `f-voce`): una colonna, titolo semplice, la X è quella del pannello.
 */
export function EntryBody({
  studentId,
  studentName,
  entry,
  onClose,
  onSaved,
  inPanel = false,
}: {
  studentId: string;
  studentName: string;
  entry: FascicoloEntry;
  onClose: () => void;
  onSaved: () => void;
  inPanel?: boolean;
}) {
  const toast = useFeedbackToast();
  const [drafts, setDrafts] = React.useState<Record<string, Draft>>(() =>
    Object.fromEntries(entry.fields.filter(isEditable).map((f) => [f.key, { text: f.text, value: f.value }])),
  );
  const [invalid, setInvalid] = React.useState<Record<string, string>>({});
  const [saving, setSaving] = React.useState(false);
  // Le immagini scelte: restano qui finché non si preme «Salva».
  const [files, setFiles] = React.useState<FascicoloFiles>({});
  const hasFiles = Object.keys(files).length > 0;
  const [mode, setMode] = React.useState<"data" | "redo" | "ask">("data");
  const [withdrawing, setWithdrawing] = React.useState(false);
  const waitingRedo = entry.redo.length > 0;

  const handleWithdraw = async () => {
    if (withdrawing) return;
    setWithdrawing(true);
    try {
      await withdrawFascicoloRedo(studentId, entry.redo.map((r) => r.target));
      onSaved();
      onClose();
    } catch (error) {
      toast.error({ description: error instanceof Error ? error.message : "Non siamo riusciti a salvare. Riprova." });
    } finally {
      setWithdrawing(false);
    }
  };

  const editable = entry.fields.filter(isEditable);
  const statics = entry.fields.filter((f) => !isEditable(f));

  /** I valori cambiati, pronti da scrivere; `null` se un campo non è valido. */
  const collect = (): Record<string, string | null> | null => {
    const changes: Record<string, string | null> = {};
    const errors: Record<string, string> = {};
    for (const field of editable) {
      const draft = drafts[field.key];
      let next: string | null;
      if (field.kind === "date") {
        const parsed = parseItalianDate(draft.text);
        if (parsed === undefined) {
          errors[field.key] = "Scrivi la data così: 12/04/2010.";
          continue;
        }
        next = parsed;
      } else if (field.kind === "place" || field.kind === "country") {
        if (draft.text.trim() && !draft.value) {
          errors[field.key] = field.kind === "country" ? "Scegli lo stato dall'elenco." : "Scegli il comune dall'elenco.";
          continue;
        }
        next = draft.text.trim() ? draft.value : null;
      } else if (field.kind === "choice") {
        next = draft.value;
      } else {
        next = draft.text.trim() || null;
      }
      if (next !== (field.value ?? null)) changes[field.key] = next;
    }
    setInvalid(errors);
    return Object.keys(errors).length ? null : changes;
  };

  const dirty = hasFiles || editable.some((field) => drafts[field.key].text.trim() !== field.text.trim());
  const canConfirm = hasFiles || (entry.action !== null && (entry.review === "todo" || dirty));

  const handleConfirm = async () => {
    if (!canConfirm || saving) return;
    const changes = collect();
    if (!changes) return;
    setSaving(true);
    try {
      await saveFascicoloEntry(studentId, entry, changes, files);
      onSaved();
      onClose();
    } catch (error) {
      toast.error({ description: error instanceof Error ? error.message : "Non siamo riusciti a salvare. Riprova." });
    } finally {
      setSaving(false);
    }
  };

  const birthDate = (() => {
    const parsed = drafts.birthDate ? parseItalianDate(drafts.birthDate.text) : null;
    return typeof parsed === "string" ? parsed : null;
  })();

  return (
    <div
      className={cn("grid gap-7", !isDataOnly(entry) && !inPanel && "md:grid-cols-[1.15fr_1fr]", inPanel && "gap-6")}
      // Nel pannello della scheda l'immagine resta bassa: «Conferma» e «Chiedi di rifare» stanno sopra la piega a 1440×900.
      style={inPanel ? ({ "--fasc-media-max": "220px" } as React.CSSProperties) : undefined}
    >
      {inPanel ? (
        <div className="min-w-0">
          <h2 className="text-[28px] font-semibold leading-[34px] tracking-[-0.6px] text-[#222222]">
            {mode === "redo" ? "Cosa non va?" : mode === "ask" ? "Chiedi di caricarla" : entry.title}
          </h2>
          <p className="mt-1.5 text-[17px] leading-6 text-[#6a6a6a]">
            {mode !== "data" ? `${entry.title} · ${studentName}` : studentName}
          </p>
        </div>
      ) : null}
      {isDataOnly(entry) || mode === "ask" ? null : entry.uploads.length ? (
        <UploadMedia
          shape={entry.key === "photo" ? "portrait" : "card"}
          slots={entry.uploads}
          files={files}
          disabled={saving || mode !== "data"}
          onPick={(slot, file) => setFiles((prev) => ({ ...prev, [slot]: file }))}
        />
      ) : (
        <EntryMedia media={entry.media} />
      )}

      <div className="flex min-w-0 flex-col">
{inPanel ? null : (
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <DialogPrimitive.Title className="text-[22px] font-semibold leading-[1.2] tracking-[-0.4px] text-[#222222]">
              {mode === "redo" ? "Cosa non va?" : mode === "ask" ? "Chiedi di caricarla" : entry.title}
            </DialogPrimitive.Title>
            <p className="mt-[3px] text-[14px] font-medium text-[#6a6a6a]">
              {mode !== "data" ? `${entry.title} · ${studentName}` : studentName}
            </p>
          </div>
          <DialogPrimitive.Close
            aria-label="Chiudi"
            className={cn(
              "reglo-focus-ring flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#f2f2f2] transition-transform duration-200 active:scale-[0.94]",
              FASCICOLO_EASE,
            )}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
              <path d="M6 6l12 12M18 6L6 18" stroke="#222222" strokeWidth="2.2" strokeLinecap="round" />
            </svg>
          </DialogPrimitive.Close>
        </div>
        )}

        <AnimatePresence mode="wait" initial={false}>
          {mode !== "data" ? (
            <motion.div
              key={mode}
              className="flex min-h-0 flex-1 flex-col"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2, ease: [0.33, 1, 0.68, 1] }}
            >
              <RedoPanel
                studentId={studentId}
                ask={mode === "ask"}
                options={mode === "ask" ? entry.askOptions.map((o) => ({ ...o, reasons: [] })) : entry.redoOptions}
                onBack={() => setMode("data")}
                onDone={() => {
                  onSaved();
                  onClose();
                }}
              />
            </motion.div>
          ) : (
            <motion.div
              key="data"
              className="flex min-h-0 flex-1 flex-col"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2, ease: [0.33, 1, 0.68, 1] }}
            >
        {editable.length ? (
          <div className="mt-[22px] grid grid-cols-6 gap-x-3 gap-y-3.5">
            {editable.map((field) => (
              <EntryField
                key={field.key}
                field={field}
                draft={drafts[field.key]}
                error={invalid[field.key]}
                birthDate={birthDate}
                disabled={saving || entry.action === null}
                onChange={(draft) => {
                  setDrafts((prev) => ({ ...prev, [field.key]: draft }));
                  if (invalid[field.key]) setInvalid(({ [field.key]: _gone, ...rest }) => rest);
                }}
              />
            ))}
          </div>
        ) : null}

        {statics.length ? (
          <dl className={cn("divide-y divide-[#efefef]", editable.length ? "mt-4" : "mt-[14px]")}>
            {statics.map((field) => (
              <div key={field.key} className="flex min-h-[48px] items-center justify-between gap-4 py-2.5">
                <dt className="shrink-0 text-[14px] font-medium text-[#6a6a6a]">{field.label}</dt>
                <dd className="min-w-0 text-right text-[15px] font-medium text-[#222222] [overflow-wrap:anywhere]">
                  {field.text || "—"}
                </dd>
              </div>
            ))}
          </dl>
        ) : null}

        {entry.note ? (
          <p className="mt-3.5 text-[13px] font-medium leading-[1.45] text-[#6a6a6a]">{entry.note}</p>
        ) : null}

        {waitingRedo ? (
          <div data-testid="fascicolo-entry-redo" className="mt-[18px] rounded-[18px] p-4 shadow-clay-sink">
            <p className="text-[14px] font-semibold text-[#222222]">
              Chiesto di {entry.redo[0].kind === "missing" ? "caricare" : "rifare"} il {entry.redo[0].requestedOn}
              {entry.redo[0].requestedBy ? ` da ${entry.redo[0].requestedBy}` : ""}
            </p>
            {entry.redo.map((redo) => (
              <p key={redo.target} className="mt-1 text-[13px] font-medium leading-[1.45] text-[#6a6a6a]">
                {redo.message}
              </p>
            ))}
            <p className="mt-2 text-[13px] font-medium leading-[1.45] text-[#6a6a6a]">
              {studentName.split(" ")[0]} ha ricevuto la notifica. Quando la {entry.redo[0].kind === "missing" ? "carica" : "rifà"} dall&apos;app torna qui da confermare.
            </p>
          </div>
        ) : null}

        {/* Il piede c'è solo se ha qualcosa da dire o da fare. */}
        {(entry.doneLine && !dirty) || waitingRedo || entry.redoOptions.length > 0 || entry.askOptions.length > 0 || canConfirm ? (
        <div className={footerClass}>
          {entry.doneLine && !dirty ? (
            <p data-testid="fascicolo-entry-done" className="mr-auto text-[13px] font-medium text-[#6a6a6a]">
              {entry.doneLine}
            </p>
          ) : null}
          {waitingRedo ? (
            <Button
              type="button"
              variant="secondary"
              size="bare"
              className={fascicoloButtonClass}
              data-testid="fascicolo-entry-withdraw"
              loading={withdrawing}
              onClick={() => void handleWithdraw()}
            >
              Annulla la richiesta
            </Button>
          ) : entry.redoOptions.length ? (
            <Button
              type="button"
              variant="secondary"
              size="bare"
              className={fascicoloButtonClass}
              data-testid="fascicolo-entry-redo-open"
              disabled={saving}
              onClick={() => setMode("redo")}
            >
              Chiedi di rifare
            </Button>
          ) : entry.askOptions.length ? (
            <Button
              type="button"
              variant="secondary"
              size="bare"
              className={fascicoloButtonClass}
              data-testid="fascicolo-entry-ask-open"
              disabled={saving}
              onClick={() => setMode("ask")}
            >
              Chiedi di caricarla
            </Button>
          ) : null}
          {/* «Conferma» quando tocca alla segreteria; «Salva» compare solo se cambi qualcosa. */}
          {canConfirm ? (
            <Button
              type="button"
              size="bare"
              className={fascicoloButtonClass}
              data-testid="fascicolo-entry-confirm"
              loading={saving}
              onClick={() => void handleConfirm()}
            >
              {entry.review === "todo" && !hasFiles ? "Conferma" : "Salva"}
            </Button>
          ) : null}
        </div>
        ) : null}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ da rifare */

/**
 * Motivi rapidi adatti alla voce, nota libera, e via la richiesta all'allievo.
 * `ask` (piano 012): la voce manca e si chiede di caricarla, solo con la nota.
 */
function RedoPanel({
  studentId,
  ask = false,
  options,
  onBack,
  onDone,
}: {
  studentId: string;
  ask?: boolean;
  options: FascicoloEntry["redoOptions"];
  onBack: () => void;
  onDone: () => void;
}) {
  const toast = useFeedbackToast();
  const [target, setTarget] = React.useState(options[0]?.target ?? "");
  const [reasons, setReasons] = React.useState<string[]>([]);
  const [note, setNote] = React.useState("");
  const [sending, setSending] = React.useState(false);
  const option = options.find((o) => o.target === target) ?? options[0];
  const noteId = React.useId();
  if (!option) return null;

  const toggle = (code: string) =>
    setReasons((prev) => (prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]));
  const canSend = ask || reasons.length > 0 || note.trim().length > 0;

  const handleSend = async () => {
    if (!canSend || sending) return;
    setSending(true);
    try {
      await requestFascicoloRedo(studentId, option.target, { reasons, note: note.trim() || null });
      onDone();
    } catch (error) {
      toast.error({ description: error instanceof Error ? error.message : "Non siamo riusciti a salvare. Riprova." });
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      {options.length > 1 ? (
        <div className="mt-[22px]">
          <DragSegmented
            value={option.target}
            onChange={(next) => {
              setTarget(next);
              setReasons([]);
            }}
            options={options.map((o) => ({ value: o.target, label: o.name }))}
          />
        </div>
      ) : null}

      {ask ? null : (
      <div className={cn("divide-y divide-[#efefef]", options.length > 1 ? "mt-3" : "mt-[14px]")} data-testid="fascicolo-redo-reasons">
        {option.reasons.map((reason) => (
          <label
            key={reason.code}
            className="flex min-h-[48px] cursor-pointer items-center gap-3 py-2.5 text-[15px] font-medium text-[#222222]"
          >
            <Checkbox checked={reasons.includes(reason.code)} onCheckedChange={() => toggle(reason.code)} disabled={sending} />
            {reason.label}
          </label>
        ))}
      </div>
      )}

      <label htmlFor={noteId} className="mb-[7px] ml-0.5 mt-4 block text-[14px] font-medium text-[#222222]">
        Nota
      </label>
      <textarea
        id={noteId}
        value={note}
        maxLength={300}
        rows={3}
        disabled={sending}
        placeholder="Facoltativa: la legge l'allievo"
        onChange={(event) => setNote(event.target.value)}
        className="w-full resize-none rounded-[18px] border-0 bg-white px-3.5 py-3 text-[15px] font-medium leading-[1.4] text-[#222222] shadow-clay-sink outline-none placeholder:text-[#b0b0b0] focus:shadow-clay-focus disabled:opacity-60"
      />

      <div className={footerClass}>
        <Button type="button" variant="ghost" size="bare" className={fascicoloButtonClass} disabled={sending} onClick={onBack}>
          Indietro
        </Button>
        <Button
          type="button"
          size="bare"
          className={fascicoloButtonClass}
          data-testid="fascicolo-redo-send"
          disabled={!canSend}
          loading={sending}
          onClick={() => void handleSend()}
        >
          {ask ? "Chiedi di caricarla" : "Chiedi di rifare"}
        </Button>
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ campi */

const fieldInputClass =
  "h-11 w-full min-w-0 rounded-[18px] border-0 bg-white px-3.5 text-[15px] font-medium text-[#222222] shadow-clay-sink outline-none placeholder:text-[#b0b0b0] focus:shadow-clay-focus disabled:opacity-60";

function EntryField({
  field,
  draft,
  error,
  birthDate,
  disabled,
  onChange,
}: {
  field: FascicoloField;
  draft: Draft;
  error?: string;
  birthDate: string | null;
  disabled: boolean;
  onChange: (draft: Draft) => void;
}) {
  const id = React.useId();
  const hint = error ?? field.hint;
  const span = { 2: "col-span-2", 3: "col-span-3", 4: "col-span-4", 6: "col-span-6" }[field.cols ?? 6];
  return (
    <div className={cn("min-w-0", span)}>
      <label htmlFor={id} className="mb-[7px] ml-0.5 block truncate text-[14px] font-medium text-[#222222]">
        {field.label}
      </label>
      {field.kind === "choice" ? (
        <div className={cn(disabled && "pointer-events-none opacity-60")}>
          <DragSegmented
            value={draft.value}
            onChange={(next) => onChange({ text: next, value: next })}
            options={field.options ?? []}
          />
        </div>
      ) : field.kind === "place" || field.kind === "country" ? (
        <SuggestInput
          id={id}
          source={field.kind === "country" ? "country" : (field.placeUse ?? "nascita")}
          draft={draft}
          birthDate={birthDate}
          disabled={disabled}
          autoFocus={field.attention}
          invalid={Boolean(error)}
          onChange={onChange}
        />
      ) : (
        <input
          id={id}
          value={draft.text}
          disabled={disabled}
          autoFocus={field.attention}
          inputMode={field.kind === "date" ? "numeric" : undefined}
          placeholder={field.kind === "date" ? "gg/mm/aaaa" : field.placeholder}
          autoComplete="off"
          spellCheck={false}
          aria-invalid={error ? true : undefined}
          onChange={(event) => onChange({ text: event.target.value, value: draft.value })}
          className={cn(fieldInputClass, error && "shadow-[inset_0_0_0_1.5px_#c13515] focus:shadow-[inset_0_0_0_1.5px_#c13515]")}
        />
      )}
      {hint ? (
        <p className={cn("ml-0.5 mt-[7px] text-[13px] font-medium", error ? "text-[#c13515]" : "text-[#6a6a6a]")}>{hint}</p>
      ) : null}
    </div>
  );
}

type SuggestOption = { value: string; label: string };
type SuggestSource = "nascita" | "residenza" | "country";

/** Le proposte dall'elenco ufficiale: comuni (di nascita o di residenza) oppure stati. */
async function fetchSuggestions(
  source: SuggestSource,
  query: string,
  birthDate: string | null,
  signal: AbortSignal,
): Promise<SuggestOption[]> {
  if (source === "country") {
    const params = new URLSearchParams({ q: query, uso: "residenza", limit: "6" });
    const response = await fetch(`/api/geo/stati-esteri?${params}`, { signal });
    const payload = response.ok ? ((await response.json()) as { stati?: Array<{ nome: string; iso3: string | null }> }) : {};
    const states = (payload.stati ?? [])
      .filter((stato): stato is { nome: string; iso3: string } => Boolean(stato.iso3))
      .map((stato) => ({ value: stato.iso3, label: stato.nome }));
    // L'Italia non è tra gli stati esteri: si aggiunge qui.
    const italy = "italia".startsWith(query.toLowerCase()) ? [{ value: "ITA", label: "Italia" }] : [];
    return [...italy, ...states].slice(0, 6);
  }
  const params = new URLSearchParams({ q: query, uso: source, limit: "6" });
  if (source === "nascita" && birthDate) params.set("data", birthDate);
  const response = await fetch(`/api/geo/comuni?${params}`, { signal });
  if (!response.ok) return [];
  const payload = (await response.json()) as {
    comuni?: Array<{ catastale: string; nome: string; provincia: { sigla: string | null } }>;
  };
  return (payload.comuni ?? []).map((comune) => ({
    value: comune.catastale,
    label: `${comune.nome}${comune.provincia.sigla ? ` (${comune.provincia.sigla})` : ""}`,
  }));
}

/**
 * Campo «si scrive e si sceglie» dall'elenco ufficiale (REG-879): comune di
 * nascita, comune di residenza, stato della cittadinanza (REG-965).
 */
function SuggestInput({
  id,
  source,
  draft,
  birthDate,
  disabled,
  autoFocus,
  invalid,
  onChange,
}: {
  id: string;
  source: SuggestSource;
  draft: Draft;
  birthDate: string | null;
  disabled: boolean;
  autoFocus?: boolean;
  invalid: boolean;
  onChange: (draft: Draft) => void;
}) {
  const [options, setOptions] = React.useState<SuggestOption[]>([]);
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (query === null || query.trim().length < 2) {
      setOptions([]);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        setOptions(await fetchSuggestions(source, query.trim(), birthDate, controller.signal));
      } catch {
        // Richiesta superata da una più nuova: niente da mostrare.
      }
    }, 180);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [query, birthDate, source]);

  const visible = open && options.length > 0;

  return (
    <div className="relative">
      <input
        id={id}
        value={draft.text}
        disabled={disabled}
        autoFocus={autoFocus}
        autoComplete="off"
        spellCheck={false}
        role="combobox"
        aria-expanded={visible}
        aria-controls={`${id}-list`}
        aria-invalid={invalid ? true : undefined}
        onFocus={() => setOpen(true)}
        onBlur={() => window.setTimeout(() => setOpen(false), 120)}
        onChange={(event) => {
          // Scritto a mano non è ancora una scelta: lo diventa quando si prende dall'elenco.
          onChange({ text: event.target.value, value: null });
          setQuery(event.target.value);
          setOpen(true);
        }}
        className={cn(fieldInputClass, invalid && "shadow-[inset_0_0_0_1.5px_#c13515] focus:shadow-[inset_0_0_0_1.5px_#c13515]")}
      />
      <div
        id={`${id}-list`}
        role="listbox"
        className={cn(
          "absolute inset-x-0 top-[calc(100%+6px)] z-10 origin-top overflow-hidden rounded-[18px] bg-white p-1.5 shadow-clay-overlay transition-[opacity,transform] duration-200",
          FASCICOLO_EASE,
          visible ? "scale-100 opacity-100" : "pointer-events-none scale-[0.98] opacity-0",
        )}
      >
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            role="option"
            aria-selected={draft.value === option.value}
            // mousedown: prima che il campo perda il fuoco e chiuda l'elenco.
            onMouseDown={(event) => {
              event.preventDefault();
              onChange({ text: option.label, value: option.value });
              setQuery(null);
              setOpen(false);
            }}
            className="flex min-h-[44px] w-full cursor-pointer items-center rounded-[12px] px-3 text-left text-[15px] font-medium text-[#222222] transition-colors duration-200 hover:bg-[#f5f5f5]"
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------ carica e sostituisci */

// UI v2: niente crema. Il riquadro vuoto è bianco col bordo tratteggiato tenue, quello con l'immagine grigio neutro.
const FRAME_SURFACE = "rounded-[18px] border border-dashed border-[#D6D6D6] bg-white transition-colors duration-200 hover:bg-[#F7F7F7]";

/**
 * REG-965 — le immagini della voce con «Carica» dove mancano e «Sostituisci»
 * dove ci sono. Si sceglie dal bottone o trascinando l'immagine sul riquadro.
 * `card`: un riquadro e, sotto, fronte e retro; `portrait`: la foto e, sotto,
 * la striscia della firma.
 */
function UploadMedia({
  shape,
  slots,
  files,
  disabled,
  onPick,
}: {
  shape: "card" | "portrait";
  slots: FascicoloUpload[];
  files: FascicoloFiles;
  disabled: boolean;
  onPick: (slot: FascicoloUploadSlot, file: File) => void;
}) {
  const toast = useFeedbackToast();
  const inputRef = React.useRef<HTMLInputElement>(null);
  const pendingSlot = React.useRef<FascicoloUploadSlot | null>(null);
  const [index, setIndex] = React.useState(0);

  // L'immagine appena scelta si vede subito, dal file che è ancora nel browser.
  const previews = React.useMemo(() => {
    const out: Partial<Record<FascicoloUploadSlot, string>> = {};
    for (const [slot, file] of Object.entries(files)) out[slot as FascicoloUploadSlot] = URL.createObjectURL(file);
    return out;
  }, [files]);
  React.useEffect(() => () => Object.values(previews).forEach((url) => URL.revokeObjectURL(url)), [previews]);
  const urlOf = (slot: FascicoloUpload) => previews[slot.slot] ?? slot.url;
  // Un HEIC scelto dal Mac Chrome non lo mostra: lo converte il server al salvataggio.
  const noteOf = (slot: FascicoloUpload) => {
    const file = files[slot.slot];
    return file && isHeicFile(file) ? "Foto HEIC scelta: si vede dopo «Salva»." : undefined;
  };

  const accept = (slot: FascicoloUploadSlot, file: File | null | undefined) => {
    if (!file || disabled) return;
    const problem = uploadProblem(file);
    if (problem) {
      toast.error({ description: problem });
      return;
    }
    onPick(slot, file);
  };
  const choose = (slot: FascicoloUploadSlot) => {
    if (disabled) return;
    pendingSlot.current = slot;
    inputRef.current?.click();
  };

  const input = (
    <input
      ref={inputRef}
      type="file"
      accept={UPLOAD_ACCEPT}
      className="hidden"
      tabIndex={-1}
      aria-hidden
      onChange={(event) => {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (pendingSlot.current) accept(pendingSlot.current, file);
      }}
    />
  );
  const replaceButton = (slot: FascicoloUpload, className?: string) => (
    <Button
      type="button"
      variant="secondary"
      size="bare"
      className={cn(fascicoloRowButtonClass, className)}
      data-testid={`fascicolo-upload-replace-${slot.slot}`}
      disabled={disabled}
      onClick={() => choose(slot.slot)}
    >
      Sostituisci
    </Button>
  );

  if (shape === "portrait") {
    const photo = slots.find((s) => s.slot === "photo");
    const signature = slots.find((s) => s.slot === "signature");
    const photoUrl = photo ? urlOf(photo) : null;
    const signatureUrl = signature ? urlOf(signature) : null;
    return (
      <div className="flex flex-col gap-3.5">
        {input}
        {photo ? (
          photoUrl ? (
            <DropZone className="relative" disabled={disabled} onFile={(file) => accept("photo", file)}>
              <MediaFrame key={photoUrl} url={photoUrl} note={noteOf(photo)} alt={photo.label} className="aspect-[1.586] w-full max-h-[var(--fasc-media-max,none)]" fit="contain" />
              {/* La foto è in piedi dentro un riquadro largo: l'angolo è libero. */}
              {replaceButton(photo, "absolute bottom-3 right-3")}
            </DropZone>
          ) : (
            <EmptyFrame slot={photo} disabled={disabled} onChoose={() => choose("photo")} onFile={(file) => accept("photo", file)} />
          )
        ) : null}
        {signature ? (
          <DropZone
            className="flex h-[92px] items-center gap-4 rounded-[18px] bg-white px-5 shadow-clay-sink"
            disabled={disabled}
            onFile={(file) => accept("signature", file)}
          >
            {signatureUrl ? (
              <>
                <div className="flex min-w-0 flex-1 items-center justify-center">
                  <SmallPreview key={signatureUrl} url={signatureUrl} note={noteOf(signature)} alt={signature.label} />
                </div>
                {replaceButton(signature, "shrink-0")}
              </>
            ) : (
              <Button
                type="button"
                variant="secondary"
                size="bare"
                className={cn(fascicoloRowButtonClass, "mx-auto")}
                data-testid="fascicolo-upload-add-signature"
                disabled={disabled}
                onClick={() => choose("signature")}
              >
                {signature.cta}
              </Button>
            )}
          </DropZone>
        ) : null}
      </div>
    );
  }

  const current = slots[Math.min(index, slots.length - 1)];
  const currentUrl = urlOf(current);
  return (
    <div>
      {input}
      {currentUrl ? (
        <DropZone disabled={disabled} onFile={(file) => accept(current.slot, file)}>
          <MediaFrame key={currentUrl} url={currentUrl} note={noteOf(current)} alt={current.label} className="aspect-[1.586] w-full max-h-[var(--fasc-media-max,none)]" fit="contain" />
        </DropZone>
      ) : (
        <EmptyFrame
          key={current.slot}
          slot={current}
          disabled={disabled}
          onChoose={() => choose(current.slot)}
          onFile={(file) => accept(current.slot, file)}
        />
      )}
      {/* Finché non c'è nessuna immagine basta il riquadro con «Carica». */}
      {slots.some((slot) => urlOf(slot)) ? (
        <div className="mt-3.5 flex min-h-[44px] items-center gap-2.5">
          {slots.length > 1
            ? slots.map((slot, i) => {
                const url = urlOf(slot);
                return (
                  <button
                    key={slot.slot}
                    type="button"
                    aria-label={url ? slot.label : slot.cta}
                    aria-pressed={i === index}
                    data-testid={`fascicolo-upload-slot-${slot.slot}`}
                    onClick={() => {
                      setIndex(i);
                      // Il lato che manca: si sceglie subito l'immagine.
                      if (!url) choose(slot.slot);
                    }}
                    className={cn(
                      "flex h-11 w-[66px] shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-[10px] transition-[box-shadow,opacity] duration-200",
                      FASCICOLO_EASE,
                      url ? "bg-[linear-gradient(160deg,#f7f7f7,#ebebeb)]" : "bg-white",
                      i === index
                        ? "shadow-[0_0_0_2px_#222222]"
                        : url
                          ? "opacity-70 shadow-[0_0_0_1px_rgba(0,0,0,0.06)] hover:opacity-100"
                          : "shadow-clay-sink hover:opacity-80",
                    )}
                  >
                    {url ? (
                      <MiniThumb url={url} pending={Boolean(noteOf(slot))} />
                    ) : (
                      <Plus aria-hidden className="size-4 text-[#6a6a6a]" strokeWidth={2} />
                    )}
                  </button>
                );
              })
            : null}
          {currentUrl ? replaceButton(current, "ml-auto") : null}
        </div>
      ) : null}
    </div>
  );
}

/** Riquadro su cui si può lasciare cadere un'immagine: il bordo nero dice «qui». */
function DropZone({
  children,
  className,
  disabled,
  onFile,
}: {
  children: React.ReactNode;
  className?: string;
  disabled: boolean;
  onFile: (file: File | undefined) => void;
}) {
  const [over, setOver] = React.useState(false);
  return (
    <div
      className={cn("relative", className)}
      onDragOver={(event) => {
        if (disabled) return;
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        setOver(false);
        onFile(event.dataTransfer.files?.[0]);
      }}
    >
      {children}
      <span
        aria-hidden
        className={cn(
          "pointer-events-none absolute inset-0 rounded-[18px] shadow-[inset_0_0_0_2px_#222222] transition-opacity duration-200",
          FASCICOLO_EASE,
          over ? "opacity-100" : "opacity-0",
        )}
      />
    </div>
  );
}

/** Il riquadro vuoto: un solo gesto, «Carica». */
function EmptyFrame({
  slot,
  disabled,
  onChoose,
  onFile,
}: {
  slot: FascicoloUpload;
  disabled: boolean;
  onChoose: () => void;
  onFile: (file: File | undefined) => void;
}) {
  return (
    <DropZone disabled={disabled} onFile={onFile}>
      <div className={cn("flex aspect-[1.586] w-full max-h-[var(--fasc-media-max,none)] flex-col items-center justify-center gap-3 px-6", FRAME_SURFACE)}>
        <Button
          type="button"
          size="bare"
          className={fascicoloButtonClass}
          data-testid={`fascicolo-upload-add-${slot.slot}`}
          disabled={disabled}
          onClick={onChoose}
        >
          {slot.cta}
        </Button>
        {/* Trascinare è da computer: sul telefono la riga non serve. */}
        <p className="hidden text-[13px] font-medium text-[#6a6a6a] md:block">oppure trascina qui l&apos;immagine</p>
      </div>
    </DropZone>
  );
}

/* -------------------------------------------------------------- immagine */

function EntryMedia({ media }: { media: FascicoloMedia }) {
  const [index, setIndex] = React.useState(0);

  if (media.kind === "text") {
    return (
      <div className="max-h-[min(520px,60dvh)] overflow-y-auto rounded-[18px] p-5 shadow-clay-sink">
        {media.docs.map((doc, i) => (
          <div key={doc.title} className={cn(i > 0 && "mt-6")}>
            <p className="text-[15px] font-semibold text-[#222222]">{doc.title}</p>
            <p className="mt-2 whitespace-pre-wrap text-[13.5px] font-medium leading-[1.55] text-[#6a6a6a]">{doc.body}</p>
          </div>
        ))}
      </div>
    );
  }

  if (media.kind === "none" || media.items.length === 0) {
    return (
      <div className="flex aspect-[1.586] w-full max-h-[var(--fasc-media-max,none)] items-center justify-center rounded-[18px] bg-[#F7F7F7]">
        <p className="text-[14px] font-medium text-[#6a6a6a]">Nessuna immagine caricata</p>
      </div>
    );
  }

  if (media.shape === "portrait") {
    const [photo, ...others] = media.items;
    return (
      <div className="flex flex-col gap-3.5">
        <MediaFrame url={photo.url} alt={photo.label} className="aspect-[1.586] w-full max-h-[var(--fasc-media-max,none)]" fit="contain" />
        {others.map((item) => (
          <div key={item.label} className="flex h-[92px] items-center justify-center rounded-[18px] bg-white px-6 shadow-clay-sink">
            <SmallPreview url={item.url} alt={item.label} />
          </div>
        ))}
      </div>
    );
  }

  const current = media.items[Math.min(index, media.items.length - 1)];
  return (
    <div>
      <MediaFrame key={current.url} url={current.url} alt={current.label} className="aspect-[1.586] w-full max-h-[var(--fasc-media-max,none)]" fit="contain" />
      {media.items.length > 1 ? (
        <div className="mt-3.5 flex gap-2.5">
          {media.items.map((item, i) => (
            <button
              key={item.label}
              type="button"
              aria-label={item.label}
              aria-pressed={i === index}
              onClick={() => setIndex(i)}
              className={cn(
                "h-11 w-[66px] cursor-pointer overflow-hidden rounded-[10px] bg-[linear-gradient(160deg,#f7f7f7,#ebebeb)] transition-[box-shadow,opacity] duration-200",
                FASCICOLO_EASE,
                i === index ? "shadow-[0_0_0_2px_#222222]" : "opacity-70 shadow-[0_0_0_1px_rgba(0,0,0,0.06)] hover:opacity-100",
              )}
            >
              <MiniThumb url={item.url} />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/**
 * Il file intero sul fondo sfumato, con lo skeleton finché carica. Immagine:
 * centrata. PDF: l'anteprima del browser e «Apri il file». Altro (es. un HEIC
 * rimasto) o immagine che non si apre: «Apri il file», mai un vicolo cieco.
 */
function MediaFrame({
  url,
  alt,
  className,
  fit,
  note,
}: {
  url: string;
  alt: string;
  className?: string;
  fit: "contain" | "cover";
  /** Al posto dell'anteprima (es. un HEIC appena scelto, non ancora salvato). */
  note?: string;
}) {
  const kind = fileKindOfUrl(url);
  const [loaded, setLoaded] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  const frame = cn("relative overflow-hidden rounded-[18px] bg-[#F7F7F7]", className);

  if (note) {
    return (
      <div className={frame}>
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-6 text-center">
          <FileText aria-hidden className="size-6 text-[#6a6a6a]" strokeWidth={1.6} />
          <p className="text-[14px] font-medium text-[#6a6a6a]">{note}</p>
        </div>
      </div>
    );
  }

  if (kind === "pdf") {
    return (
      <div className={frame}>
        {!loaded ? <Skeleton className="absolute inset-0 rounded-none bg-black/[0.04]" /> : null}
        <iframe
          src={`${url}#toolbar=0&navpanes=0&view=FitH`}
          title={alt}
          onLoad={() => setLoaded(true)}
          className={cn(
            "absolute inset-0 size-full bg-white transition-opacity duration-[240ms]",
            FASCICOLO_EASE,
            loaded ? "opacity-100" : "opacity-0",
          )}
        />
        <OpenFileButton url={url} className="absolute bottom-3 left-3" />
      </div>
    );
  }

  if (kind === "file" || failed) {
    return (
      <div className={frame}>
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center">
          <FileText aria-hidden className="size-6 text-[#6a6a6a]" strokeWidth={1.6} />
          <p className="text-[14px] font-medium text-[#6a6a6a]">Anteprima non disponibile</p>
          <OpenFileButton url={url} />
        </div>
      </div>
    );
  }

  return (
    <div className={frame}>
      {!loaded ? <Skeleton className="absolute inset-0 rounded-none bg-black/[0.04]" /> : null}
      <img
        src={url}
        alt={alt}
        onLoad={() => setLoaded(true)}
        onError={() => setFailed(true)}
        className={cn(
          "absolute inset-0 size-full transition-opacity duration-[240ms]",
          FASCICOLO_EASE,
          fit === "contain" ? "object-contain" : "object-cover",
          loaded ? "opacity-100" : "opacity-0",
        )}
      />
    </div>
  );
}

/** «Apri il file» in una scheda nuova: bottone secondario vero, non un testo grigio. */
function OpenFileButton({ url, className }: { url: string; className?: string }) {
  return (
    <Button asChild variant="secondary" size="bare" className={cn(fascicoloRowButtonClass, "inline-flex items-center", className)}>
      <a href={url} target="_blank" rel="noopener noreferrer" data-testid="fascicolo-open-file">
        Apri il file
      </a>
    </Button>
  );
}

/** Miniatura nella fila sotto il riquadro: l'immagine, o l'icona del file. */
function MiniThumb({ url, pending }: { url: string; pending?: boolean }) {
  const [failed, setFailed] = React.useState(false);
  if (pending || failed || fileKindOfUrl(url) !== "image") {
    return <FileText aria-hidden className="size-4 text-[#6a6a6a]" strokeWidth={1.6} />;
  }
  return <img src={url} alt="" onError={() => setFailed(true)} className="size-full object-cover" />;
}

/** Firma (o altra immagine piccola) nella striscia bianca; un file non immagine si apre a parte. */
function SmallPreview({ url, alt, note }: { url: string; alt: string; note?: string }) {
  const [failed, setFailed] = React.useState(false);
  if (note) return <p className="text-[14px] font-medium text-[#6a6a6a]">{note}</p>;
  if (failed || fileKindOfUrl(url) !== "image") return <OpenFileButton url={url} />;
  return <img src={url} alt={alt} onError={() => setFailed(true)} className="max-h-[64px] max-w-full object-contain" />;
}
