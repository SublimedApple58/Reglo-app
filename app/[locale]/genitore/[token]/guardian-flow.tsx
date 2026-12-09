"use client";

import * as React from "react";
import { IconCamera, IconChevronRight, IconX } from "@tabler/icons-react";

import {
  GUARDIAN_DOCUMENT_LABELS,
  GUARDIAN_DOCUMENT_TYPES,
  GUARDIAN_PHOTO_MAX_SIDE,
  guardianConsentText,
  introText,
  longDate,
  needsBackPhoto,
  stepBar,
  type GuardianDocumentType,
  type GuardianPageStep,
} from "@/lib/autoscuole/enrollment/guardian-page";
import type { GuardianContractView, GuardianPageState } from "@/lib/autoscuole/enrollment/guardian-page-service";

import { DatePickerInput } from "@/components/ui/date-picker";

import { Block, Button, DragSegmented, Field, inputClass, Main, Row, Rows, Shell, Title } from "./parts";
import { DoneState, EndState } from "./end-state";

/**
 * REG-861 — il percorso del genitore: g01 arrivo → «I tuoi dati» → «Il tuo
 * documento» → g02 «Sono giusti?» → firma. Ogni passo salva sul server prima di
 * andare avanti, quindi chi chiude e riapre il link riparte da dove era.
 * Niente AI e niente lettura automatica: il documento si scrive a mano con le
 * foto accanto (scelta 7.7).
 */

type Ended = "invalid" | "adult" | "completed";

type Photo = { key: string | null; url: string | null; busy: boolean };
const NO_PHOTO: Photo = { key: null, url: null, busy: false };

async function call(path: string, init: RequestInit) {
  const res = await fetch(path, { ...init, cache: "no-store" });
  const json = (await res.json().catch(() => null)) as
    | { error?: string; field?: string; state?: Ended; key?: string; url?: string; complete?: boolean }
    | null;
  return { ok: res.ok, json };
}

/** Riduce la foto nel browser (lato lungo 2000 px, JPEG): sta nei limiti di Vercel e arriva prima. */
async function shrink(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, GUARDIAN_PHOTO_MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob"))), "image/jpeg", 0.85),
  );
}

export function GuardianFlow({
  token,
  parent,
  initial,
}: {
  token: string;
  parent: string | null;
  initial: GuardianPageState;
}) {
  const api = `/api/genitore/${encodeURIComponent(token)}`;
  const [step, setStepRaw] = React.useState<GuardianPageStep>(initial.step);
  const [ended, setEnded] = React.useState<Ended | null>(null);
  const [busy, setBusy] = React.useState<"next" | "confirm" | "sign" | null>(null);
  const [accepted, setAccepted] = React.useState(false);
  const [reading, setReading] = React.useState(false);
  const [signed, setSigned] = React.useState<{ complete: boolean } | null>(null);
  const [error, setError] = React.useState<{ field: string | null; text: string } | null>(null);

  const [data, setData] = React.useState(initial.data);
  const doc = initial.document;
  const [docType, setDocType] = React.useState<GuardianDocumentType>(doc?.documentType ?? "identity_card");
  const [front, setFront] = React.useState<Photo>({ key: doc?.frontKey ?? null, url: doc?.frontUrl ?? null, busy: false });
  const [back, setBack] = React.useState<Photo>({ key: doc?.backKey ?? null, url: doc?.backUrl ?? null, busy: false });
  const [number, setNumber] = React.useState(doc?.number ?? "");
  const [expiresAt, setExpiresAt] = React.useState(doc?.expiresAt ?? "");

  const setStep = (s: GuardianPageStep) => {
    setError(null);
    setStepRaw(s);
    window.scrollTo({ top: 0 });
  };

  /** Risposta del server: avanti, errore sul campo, oppure il link non vale più. */
  const handle = (r: Awaited<ReturnType<typeof call>>, next: () => void) => {
    if (r.ok) return next();
    if (r.json?.state) return setEnded(r.json.state);
    setError({ field: r.json?.field ?? null, text: r.json?.error ?? "Qualcosa non è andato. Riprova." });
  };

  const saveData = async () => {
    setBusy("next");
    setError(null);
    const r = await call(`${api}/dati`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    }).catch(() => ({ ok: false, json: null }));
    setBusy(null);
    handle(r, () => setStep("document"));
  };

  const saveDocument = async () => {
    setBusy("next");
    setError(null);
    const r = await call(`${api}/documento`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        document: {
          documentType: docType,
          frontKey: front.key,
          backKey: needsBackPhoto(docType) ? back.key : null,
          number,
          expiresAt,
        },
      }),
    }).catch(() => ({ ok: false, json: null }));
    setBusy(null);
    handle(r, () => setStep("review"));
  };

  const confirmDocument = async () => {
    setBusy("confirm");
    setError(null);
    const r = await call(`${api}/documento`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ confirm: true }),
    }).catch(() => ({ ok: false, json: null }));
    setBusy(null);
    handle(r, () => setStep("sign"));
  };

  const sign = async () => {
    setBusy("sign");
    setError(null);
    const r = await call(`${api}/firma`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accept: true }),
    }).catch(() => ({ ok: false, json: null }));
    setBusy(null);
    handle(r, () => {
      setSigned({ complete: Boolean(r.json?.complete) });
      window.scrollTo({ top: 0 });
    });
  };

  const pick = async (side: "front" | "back", file: File | undefined) => {
    if (!file) return;
    const set = side === "front" ? setFront : setBack;
    set((p) => ({ ...p, busy: true }));
    setError(null);
    try {
      const blob = await shrink(file);
      const r = await call(`${api}/documento/foto`, {
        method: "POST",
        headers: { "Content-Type": "image/jpeg" },
        body: blob,
      });
      if (r.ok && r.json?.key) {
        set({ key: r.json.key, url: r.json.url ?? null, busy: false });
        return;
      }
      if (r.json?.state) return setEnded(r.json.state);
      set((p) => ({ ...p, busy: false }));
      setError({ field: side, text: r.json?.error ?? "Non siamo riusciti a caricare la foto. Riprova." });
    } catch {
      set((p) => ({ ...p, busy: false }));
      setError({ field: side, text: "Non riusciamo a leggere questa foto. Riprova con un'altra." });
    }
  };

  if (signed) {
    return <DoneState school={initial.school} student={initial.student} parent={data.firstName.trim() || parent} complete={signed.complete} />;
  }
  if (ended) {
    return <EndState state={ended} school={initial.school} student={initial.student} parent={data.firstName.trim() || parent} />;
  }

  const fieldError = (f: string) => (error?.field === f ? error.text : null);
  const generalError = error && !error.field ? error.text : null;
  const bar = stepBar(step);

  // ── g01 · arrivo ──────────────────────────────────────────────────────────
  if (step === "intro") {
    return (
      <Shell school={initial.school} foot={<Button onClick={() => setStep("data")} testId="guardian-start">Inizia</Button>}>
        <Main key="intro">
          <Title title={data.firstName ? `Ciao ${data.firstName}` : "Ciao"} sub={introText(initial.student, initial.licenseCategory)} />
          <Block>
            <div className="rounded-[18px] bg-white px-5 py-1.5 shadow-clay-raise">
              <Rows>
                {["I tuoi dati", "Una foto del tuo documento", "La firma del contratto"].map((label, i) => (
                  <Row
                    key={label}
                    label={label}
                    lead={
                      <span className="grid size-7 flex-none place-items-center rounded-full text-[13px] font-semibold text-[#6a6a6a] shadow-clay-sink">
                        {i + 1}
                      </span>
                    }
                  />
                ))}
              </Rows>
            </div>
          </Block>
        </Main>
      </Shell>
    );
  }

  // ── 1 · i tuoi dati (senza anteprima: composto accanto a g01/g02) ─────────
  if (step === "data") {
    const ready = data.firstName.trim() && data.lastName.trim() && data.taxCode.replace(/\s/g, "").length === 16;
    return (
      <Shell
        school={initial.school}
        bar={bar}
        foot={
          <Button onClick={saveData} disabled={!ready} loading={busy === "next"} testId="guardian-data-next">
            Continua
          </Button>
        }
      >
        <Main key="data">
          <Title title="I tuoi dati" sub="Come sul tuo documento." />
          <Block>
            <Field label="Nome" error={fieldError("firstName")}>
              <input
                className={inputClass(!!fieldError("firstName"))}
                value={data.firstName}
                onChange={(e) => setData({ ...data, firstName: e.target.value })}
                autoComplete="given-name"
                autoCapitalize="words"
                maxLength={80}
                data-testid="guardian-first-name"
              />
            </Field>
            <Field label="Cognome" error={fieldError("lastName")}>
              <input
                className={inputClass(!!fieldError("lastName"))}
                value={data.lastName}
                onChange={(e) => setData({ ...data, lastName: e.target.value })}
                autoComplete="family-name"
                autoCapitalize="words"
                maxLength={80}
                data-testid="guardian-last-name"
              />
            </Field>
            <Field label="Codice fiscale" error={fieldError("taxCode")}>
              <input
                className={`${inputClass(!!fieldError("taxCode"))} uppercase tracking-[0.5px]`}
                value={data.taxCode}
                onChange={(e) => setData({ ...data, taxCode: e.target.value.toUpperCase().replace(/\s/g, "") })}
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                maxLength={16}
                data-testid="guardian-tax-code"
              />
            </Field>
            {generalError ? <ErrorLine text={generalError} /> : null}
          </Block>
        </Main>
      </Shell>
    );
  }

  // ── 2 · il tuo documento (senza anteprima: composto accanto a g02) ────────
  if (step === "document") {
    const twoSided = needsBackPhoto(docType);
    const ready =
      front.key && (!twoSided || back.key) && number.trim().length >= 5 && /^\d{4}-\d{2}-\d{2}$/.test(expiresAt) && !front.busy && !back.busy;
    return (
      <Shell
        school={initial.school}
        bar={bar}
        foot={
          <Button onClick={saveDocument} disabled={!ready} loading={busy === "next"} testId="guardian-document-next">
            Continua
          </Button>
        }
      >
        <Main key="document">
          <Title title="Il tuo documento" sub="Fotografalo e scrivi numero e scadenza." />
          <Block>
            <DragSegmented
              value={docType}
              options={GUARDIAN_DOCUMENT_TYPES.map((t) => ({ value: t, label: GUARDIAN_DOCUMENT_LABELS[t] }))}
              onChange={(t) => {
                setDocType(t);
                setError(null);
              }}
            />
            <div className={twoSided ? "grid grid-cols-2 gap-3" : "grid grid-cols-1"}>
              <PhotoTile
                label={docType === "passport" ? "Pagina con la foto" : "Fronte"}
                photo={front}
                onPick={(f) => pick("front", f)}
                tall={!twoSided}
                testId="guardian-photo-front"
              />
              {twoSided ? (
                <PhotoTile label="Retro" photo={back} onPick={(f) => pick("back", f)} testId="guardian-photo-back" />
              ) : null}
            </div>
            {fieldError("front") || fieldError("back") ? (
              <ErrorLine text={(fieldError("front") || fieldError("back"))!} />
            ) : null}
            <Field label="Numero del documento" error={fieldError("number")}>
              <input
                className={`${inputClass(!!fieldError("number"))} uppercase`}
                value={number}
                onChange={(e) => setNumber(e.target.value.toUpperCase())}
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                maxLength={40}
                data-testid="guardian-doc-number"
              />
            </Field>
            <Field label="Scade il" error={fieldError("expiresAt")}>
              <div data-testid="guardian-doc-expiry">
                <DatePickerInput
                  value={expiresAt}
                  onChange={(v) => {
                    setExpiresAt(v);
                    setError(null);
                  }}
                  placeholder="Scegli la data"
                  minDate={new Date()}
                  className={`rounded-[18px] text-[16px] ${fieldError("expiresAt") ? "shadow-[inset_0_0_0_1.5px_#d92d20]" : ""}`}
                />
              </div>
            </Field>
            {generalError ? <ErrorLine text={generalError} /> : null}
          </Block>
        </Main>
      </Shell>
    );
  }

  // ── g02 · sono giusti? ───────────────────────────────────────────────────
  if (step === "review") {
    return (
      <Shell
        school={initial.school}
        bar={bar}
        foot={
          <>
            <Button onClick={confirmDocument} loading={busy === "confirm"} testId="guardian-confirm">
              Sono giusti
            </Button>
            <Button variant="outline" onClick={() => setStep("data")} disabled={busy !== null} testId="guardian-fix">
              Correggi
            </Button>
          </>
        }
      >
        <Main key="review">
          <Title title="Sono giusti?" sub="Controllali prima di firmare." />
          <Block>
            <div className="relative h-[150px] overflow-hidden rounded-[18px] bg-[linear-gradient(160deg,#F3F1EC,#E6E2DA)] shadow-clay-raise-sm">
              {front.url ? <FadeImage src={front.url} /> : null}
            </div>
            <Rows>
              <Row label="Nome e cognome" value={`${data.firstName.trim()} ${data.lastName.trim()}`} />
              <Row label="Codice fiscale" value={data.taxCode} />
              <Row label="Documento" value={number.trim().toUpperCase()} />
              <Row label="Scade il" value={longDate(expiresAt)} />
            </Rows>
            {generalError ? <ErrorLine text={generalError} /> : null}
          </Block>
        </Main>
      </Shell>
    );
  }

  // ── g03 · firma (variante approvata il 9/12: casella di conferma, niente codice) ──
  const contract = initial.contract;
  return (
    <Shell
      school={initial.school}
      bar={bar}
      foot={
        contract ? (
          <Button onClick={sign} disabled={!accepted} loading={busy === "sign"} testId="guardian-sign">
            Firma
          </Button>
        ) : undefined
      }
    >
      <Main key="sign">
        <Title
          title={`Firma per ${initial.student}`}
          sub={
            contract
              ? "Leggi il contratto e conferma."
              : "L'autoscuola sta preparando il contratto. Riapri questo link quando te lo dicono."
          }
        />
        {contract ? (
          <Block>
            <button
              type="button"
              onClick={() => setReading(true)}
              className="w-full rounded-[18px] bg-white px-5 py-1 text-left shadow-clay-raise active:scale-[.99]"
              style={{ transition: "transform 200ms cubic-bezier(.33,1,.68,1)" }}
              data-testid="guardian-contract"
            >
              <div className="flex min-h-[60px] items-center gap-3.5 py-3">
                <MiniDoc />
                <div className="min-w-0 flex-1">
                  <div className="text-[15px] font-medium leading-[1.3] text-[#222222]">Contratto e privacy</div>
                  <div className="mt-0.5 text-[13px] font-medium text-[#6a6a6a]">{contract.pages}</div>
                </div>
                <IconChevronRight size={16} stroke={2} className="flex-none text-[#b8b8b8]" />
              </div>
            </button>
            <button
              type="button"
              role="checkbox"
              aria-checked={accepted}
              onClick={() => setAccepted((v) => !v)}
              className="flex min-h-11 items-start gap-3 text-left text-[14.5px] font-medium leading-5 text-[#222222]"
              data-testid="guardian-accept"
            >
              <span
                className={`mt-px grid size-[18px] flex-none place-items-center rounded-[6px] ${accepted ? "bg-[#111111] shadow-clay-ink-sm" : "bg-white shadow-clay-sink"}`}
                style={{ transition: "background-color 200ms cubic-bezier(.33,1,.68,1)" }}
              >
                <svg viewBox="0 0 24 24" className="size-[11px]" style={{ opacity: accepted ? 1 : 0, transition: "opacity 200ms" }}>
                  <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="#fff" strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </span>
              {guardianConsentText(initial.student)}
            </button>
            {generalError ? <ErrorLine text={generalError} /> : null}
          </Block>
        ) : null}
      </Main>
      {contract ? <ContractSheet open={reading} onClose={() => setReading(false)} contract={contract} /> : null}
    </Shell>
  );
}

/** Miniatura del documento (`.mini` dell'anteprima). */
function MiniDoc() {
  return (
    <span className="relative h-9 w-[54px] flex-none overflow-hidden rounded-[8px] bg-[linear-gradient(160deg,#F3F1EC,#E6E2DA)] shadow-[0_0_0_1px_rgba(0,0,0,.06)]">
      <span className="absolute left-1.5 top-[7px] h-5 w-[13px] rounded-[3px] bg-[#D3CDC2]" />
      <span className="absolute left-6 top-2.5 h-[3px] w-[22px] rounded-[2px] bg-[rgba(17,17,17,.14)] shadow-[0_6px_0_rgba(17,17,17,.14),0_12px_0_rgba(17,17,17,.10)]" />
    </span>
  );
}

/** Testo «Markdown semplice» del contratto, riga per riga: titoli (#), elenchi (-), paragrafi. */
type TextBlock = { kind: "h" | "p"; text: string } | { kind: "ul"; items: string[] };

function parseContract(body: string): TextBlock[] {
  const out: TextBlock[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) out.push({ kind: "p", text: para.join(" ") });
    para = [];
  };
  for (const raw of body.replace(/\r/g, "").split("\n")) {
    const line = raw.trim();
    if (!line) {
      flush();
    } else if (line.startsWith("#")) {
      flush();
      out.push({ kind: "h", text: line.replace(/^#+\s*/, "") });
    } else if (/^[-*]\s/.test(line)) {
      flush();
      const last = out[out.length - 1];
      const item = line.replace(/^[-*]\s/, "");
      if (last?.kind === "ul") last.items.push(item);
      else out.push({ kind: "ul", items: [item] });
    } else {
      para.push(line);
    }
  }
  flush();
  return out;
}

function ContractText({ body }: { body: string }) {
  return (
    <>
      {parseContract(body).map((b, i) =>
        b.kind === "h" ? (
          <h3 key={i} className="mt-5 text-[15.5px] font-semibold text-[#111111]">
            {b.text}
          </h3>
        ) : b.kind === "ul" ? (
          <ul key={i} className="mt-2 list-disc space-y-1 pl-5">
            {b.items.map((it, j) => (
              <li key={j}>{it}</li>
            ))}
          </ul>
        ) : (
          <p key={i} className="mt-1.5">
            {b.text}
          </p>
        ),
      )}
    </>
  );
}

/** Foglio dal basso con contratto e informativa: X in alto a destra, scorre da sé. */
function ContractSheet({ open, onClose, contract }: { open: boolean; onClose: () => void; contract: GuardianContractView }) {
  const [mounted, setMounted] = React.useState(open);
  const [shown, setShown] = React.useState(false);
  React.useEffect(() => {
    if (open) {
      setMounted(true);
      const id = requestAnimationFrame(() => requestAnimationFrame(() => setShown(true)));
      document.body.style.overflow = "hidden";
      return () => cancelAnimationFrame(id);
    }
    setShown(false);
    document.body.style.overflow = "";
    const t = setTimeout(() => setMounted(false), 260);
    return () => clearTimeout(t);
  }, [open]);
  if (!mounted) return null;
  const ease = "cubic-bezier(.33,1,.68,1)";
  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal aria-label="Contratto e privacy">
      <div
        className="absolute inset-0 bg-black/30"
        onClick={onClose}
        style={{ opacity: shown ? 1 : 0, transition: `opacity 260ms ${ease}` }}
      />
      <div
        className="absolute inset-x-0 bottom-0 mx-auto flex max-h-[88svh] w-full max-w-[480px] flex-col rounded-t-[18px] bg-white shadow-clay-overlay"
        style={{ transform: shown ? "translateY(0)" : "translateY(100%)", transition: `transform 260ms ${ease}` }}
        data-testid="guardian-contract-sheet"
      >
        <div className="flex flex-none items-center justify-between px-5 pb-2 pt-4">
          <div className="text-[17px] font-semibold text-[#111111]">Contratto e privacy</div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi"
            className="grid size-9 place-items-center rounded-full bg-white shadow-clay-raise-sm"
          >
            <IconX size={16} stroke={2.2} className="text-[#111111]" />
          </button>
        </div>
        <div className="overflow-y-auto px-5 pb-[max(28px,env(safe-area-inset-bottom))] text-[15px] font-medium leading-[22px] text-[#222222]">
          {contract.docs.map((d) => (
            <section key={d.kind} className="pt-4 first:pt-2">
              <h2 className="text-[20px] font-semibold leading-[26px] tracking-[-0.3px] text-[#111111]">{d.title}</h2>
              <ContractText body={d.body} />
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}

function ErrorLine({ text }: { text: string }) {
  return <p className="guardian-fade ml-[2px] text-[13px] font-medium text-[#d92d20]">{text}</p>;
}

/**
 * Foto del documento che entra con la dissolvenza; skeleton finché non c'è.
 * Intera e centrata sul fondo sfumato della card (`.docbig` dell'anteprima):
 * mai tagliata né attaccata ai bordi, qualunque sia la sua forma.
 */
function FadeImage({ src }: { src: string }) {
  const [loaded, setLoaded] = React.useState(false);
  return (
    <>
      {!loaded ? <span className="guardian-sk absolute inset-0" /> : null}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt=""
        onLoad={() => setLoaded(true)}
        className="absolute inset-0 size-full object-contain"
        style={{ opacity: loaded ? 1 : 0, transition: "opacity 240ms cubic-bezier(.33,1,.68,1)" }}
      />
    </>
  );
}

function PhotoTile({
  label,
  photo,
  onPick,
  tall,
  testId,
}: {
  label: string;
  photo: Photo;
  onPick: (f: File | undefined) => void;
  tall?: boolean;
  testId?: string;
}) {
  const input = React.useRef<HTMLInputElement>(null);
  return (
    <button
      type="button"
      onClick={() => input.current?.click()}
      disabled={photo.busy}
      data-testid={testId}
      className={`relative w-full overflow-hidden rounded-[18px] bg-[linear-gradient(160deg,#F3F1EC,#E6E2DA)] shadow-clay-raise-sm active:scale-[.98] ${tall ? "h-[150px]" : "h-[118px]"}`}
      style={{ transition: "transform 200ms cubic-bezier(.33,1,.68,1)" }}
    >
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          onPick(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {photo.busy ? <span className="guardian-sk absolute inset-0" /> : null}
      {!photo.busy && photo.url ? <FadeImage key={photo.url} src={photo.url} /> : null}
      {!photo.busy && !photo.url ? (
        <span className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 text-[14px] font-medium text-[#6a6a6a]">
          <IconCamera size={22} stroke={1.8} className="text-[#6a6a6a]" />
          {label}
        </span>
      ) : null}
    </button>
  );
}
