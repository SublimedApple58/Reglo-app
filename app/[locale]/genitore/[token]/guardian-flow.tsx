"use client";

import * as React from "react";
import { IconCamera } from "@tabler/icons-react";

import {
  GUARDIAN_DOCUMENT_LABELS,
  GUARDIAN_DOCUMENT_TYPES,
  GUARDIAN_PHOTO_MAX_SIDE,
  introText,
  longDate,
  needsBackPhoto,
  stepBar,
  type GuardianDocumentType,
  type GuardianPageStep,
} from "@/lib/autoscuole/enrollment/guardian-page";
import type { GuardianPageState } from "@/lib/autoscuole/enrollment/guardian-page-service";

import { Block, Button, DragSegmented, Field, inputClass, Main, Row, Rows, Shell, Title } from "./parts";
import { EndState } from "./end-state";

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
    | { error?: string; field?: string; state?: Ended; key?: string; url?: string }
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

export function GuardianFlow({ token, initial }: { token: string; initial: GuardianPageState }) {
  const api = `/api/genitore/${encodeURIComponent(token)}`;
  const [step, setStepRaw] = React.useState<GuardianPageStep>(initial.step);
  const [ended, setEnded] = React.useState<Ended | null>(null);
  const [busy, setBusy] = React.useState<"next" | "confirm" | null>(null);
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

  if (ended) return <EndState state={ended} school={initial.school} student={initial.student} />;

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
                {["I tuoi dati", "Una foto del tuo documento", "La firma, con un codice via SMS"].map((label, i) => (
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
              <input
                type="date"
                className={`${inputClass(!!fieldError("expiresAt"))} appearance-none`}
                value={expiresAt}
                onChange={(e) => setExpiresAt(e.target.value)}
                data-testid="guardian-doc-expiry"
              />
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

  // ── 3 · firma: in arrivo (aspetta le decisioni di Tiziano sul contratto e sul canale del codice) ──
  return (
    <Shell school={initial.school} bar={bar}>
      <Main key="sign">
        <Title title={`Firma per ${initial.student}`} sub="Questo passo arriva a breve: riapri il link tra qualche giorno." />
      </Main>
    </Shell>
  );
}

function ErrorLine({ text }: { text: string }) {
  return <p className="guardian-fade ml-[2px] text-[13px] font-medium text-[#d92d20]">{text}</p>;
}

/** Foto che entra con la dissolvenza appena caricata; skeleton finché non c'è. */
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
        className="absolute inset-0 size-full object-cover"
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
