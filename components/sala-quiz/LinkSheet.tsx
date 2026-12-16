"use client";

import { useEffect, useRef, useState } from "react";
import { salaApi, SalaApiError, type SalaStudent } from "./api";
import { clock, formatPhone } from "./format";
import { Button, CodeBoxes, Keypad, Segmented, Sheet, cx } from "./ui";
import s from "./sala.module.css";

type Step =
  | { name: "who" }
  | {
      name: "code";
      identifier: string;
      destination: string | null;
      toApp: boolean;
      toEmail: boolean;
      expiresAt: number;
      sentAt: number;
    }
  | { name: "noQuiz"; message: string };

const RESEND_AFTER_MS = 30_000;

/**
 * «Collega il tuo profilo»: telefono (o email) → codice a 6 cifre che arriva
 * nell'app Reglo (e per email) → dentro. Tastierino a schermo per i PC touch,
 * tastiera fisica sempre attiva.
 */
export function LinkSheet({
  open,
  onClose,
  onLinked,
}: {
  open: boolean;
  onClose: () => void;
  onLinked: (student: SalaStudent) => void;
}) {
  const [step, setStep] = useState<Step>({ name: "who" });
  const [kind, setKind] = useState<"phone" | "email">("phone");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const emailRef = useRef<HTMLInputElement>(null);

  // Ogni apertura riparte da zero: alla postazione passa un'altra persona.
  useEffect(() => {
    if (!open) return;
    setStep({ name: "who" });
    setKind("phone");
    setPhone("");
    setEmail("");
    setCode("");
    setError(null);
    setBusy(false);
  }, [open]);

  useEffect(() => {
    if (step.name !== "code") return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [step.name]);

  useEffect(() => {
    if (kind === "email" && step.name === "who") emailRef.current?.focus();
  }, [kind, step.name]);

  // Tastiera fisica per il numero (il codice ha il suo input).
  useEffect(() => {
    if (!open || step.name !== "who" || kind !== "phone") return;
    const onKey = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) setPhone((p) => (p.length < 11 ? p + e.key : p));
      else if (e.key === "Backspace") setPhone((p) => p.slice(0, -1));
      else if (e.key === "Enter") void send();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const identifier = kind === "phone" ? phone : email.trim();
  const canSend = kind === "phone" ? phone.length >= 9 : /\S+@\S+\.\S+/.test(email);

  async function send(resendFor?: string) {
    const id = resendFor ?? identifier;
    if (busy || (!resendFor && !canSend)) return;
    setBusy(true);
    setError(null);
    try {
      const r = await salaApi.requestCode(id);
      const t = Date.now();
      setNow(t);
      setCode("");
      setStep({
        name: "code",
        identifier: id,
        destination: r.destination,
        toApp: r.toApp,
        toEmail: r.toEmail,
        expiresAt: t + r.expiresInSec * 1000,
        sentAt: t,
      });
    } catch (e) {
      if (e instanceof SalaApiError && e.code === "NO_QUIZ") {
        setStep({ name: "noQuiz", message: e.message });
      } else {
        setError(e instanceof Error ? e.message : "Qualcosa non ha funzionato. Riprova.");
      }
    } finally {
      setBusy(false);
    }
  }

  async function verify(value: string) {
    if (step.name !== "code" || busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await salaApi.verifyCode(step.identifier, value);
      onLinked(r.student);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Codice non valido o scaduto.");
      setCode("");
    } finally {
      setBusy(false);
    }
  }

  const typeDigit = (d: string) => {
    if (step.name === "code") {
      if (busy) return;
      const next = (code + d).slice(0, 6);
      setCode(next);
      setError(null);
      if (next.length === 6) void verify(next);
    } else setPhone((p) => (p.length < 11 ? p + d : p));
  };
  const deleteDigit = () => {
    if (step.name === "code") setCode((c) => c.slice(0, -1));
    else setPhone((p) => p.slice(0, -1));
  };

  return (
    <Sheet
      open={open}
      label="Collega il tuo profilo"
      onClose={onClose}
      onBack={step.name === "code" ? () => setStep({ name: "who" }) : undefined}
    >
      {step.name === "who" ? (
        <div className={s.fade} key="who">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/3d/chiave-3d.png" alt="" width={96} height={96} />
          <h2 className={s.title} style={{ marginTop: 16 }}>
            Collega il tuo profilo
          </h2>
          <p className={s.callout} style={{ marginTop: 8 }}>
            I quiz che fai qui li ritrovi nell&apos;app Reglo.
          </p>
          <div style={{ marginTop: 28 }}>
            <Segmented
              label="Come ti trovi"
              value={kind}
              onChange={(v) => {
                setKind(v);
                setError(null);
              }}
              options={[
                { value: "phone", label: "Telefono" },
                { value: "email", label: "Email" },
              ]}
            />
          </div>
          {kind === "phone" ? (
            <>
              <div className={cx(s.phoneDisplay, s.num)} style={{ marginTop: 24 }} aria-live="polite">
                <span className={s.phonePrefix}>+39</span>
                {phone ? formatPhone(phone) : <span className={s.ph}>Il tuo numero</span>}
                {phone ? <span className={s.phoneCaret} /> : null}
              </div>
              <div style={{ marginTop: 16 }}>
                <Keypad onDigit={typeDigit} onDelete={deleteDigit} />
              </div>
            </>
          ) : (
            <div className={s.field} style={{ marginTop: 24 }}>
              <input
                ref={emailRef}
                type="email"
                inputMode="email"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="La tua email"
                aria-label="La tua email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void send();
                }}
              />
            </div>
          )}
          <div className={s.errorText} role="alert">
            {error ?? ""}
          </div>
          <div style={{ marginTop: 8 }}>
            <Button block busy={busy} disabled={!canSend} onClick={() => void send()} testId="sala-send-code">
              Mandami il codice
            </Button>
          </div>
        </div>
      ) : null}

      {step.name === "code" ? (
        <div className={s.fade} key="code">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/sala-quiz/telefono.png" alt="" width={96} height={96} />
          <h2 className={s.title} style={{ marginTop: 16 }}>
            Controlla il telefono
          </h2>
          <p className={s.callout} style={{ marginTop: 8 }}>
            {step.toApp
              ? `Abbiamo mandato un codice all'app Reglo${
                  /^\d/.test(step.destination ?? "") ? ` del numero ${step.destination}` : ""
                }${step.toEmail ? " e alla tua email" : ""}.`
              : `Abbiamo mandato un codice a ${step.destination ?? "la tua email"}.`}
          </p>
          <div style={{ marginTop: 28 }}>
            <CodeBoxes
              compact
              autoFocus
              label="Codice ricevuto"
              value={code}
              error={Boolean(error)}
              onChange={(v) => {
                setCode(v);
                setError(null);
              }}
              onComplete={(v) => void verify(v)}
            />
          </div>
          <div className={s.errorText} role="alert">
            {error ?? ""}
          </div>
          <div style={{ marginTop: 4 }}>
            <Keypad onDigit={typeDigit} onDelete={deleteDigit} />
          </div>
          <div
            style={{
              marginTop: 20,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 16,
            }}
          >
            <Button
              variant="secondary"
              size="small"
              disabled={busy || now - step.sentAt < RESEND_AFTER_MS}
              onClick={() => void send(step.identifier)}
            >
              Mandalo di nuovo
            </Button>
            <span className={cx(s.meta, s.num)}>
              {step.expiresAt > now ? `Scade tra ${clock((step.expiresAt - now) / 1000)}` : "Codice scaduto"}
            </span>
          </div>
        </div>
      ) : null}

      {step.name === "noQuiz" ? (
        <div className={s.fade} key="noquiz">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/3d/barriera-3d.png" alt="" width={96} height={96} />
          <h2 className={s.title} style={{ marginTop: 16 }}>
            Non hai ancora i quiz attivi
          </h2>
          <p className={s.callout} style={{ marginTop: 8 }}>
            Chiedi in segreteria di attivarli. Intanto puoi allenarti qui senza collegarti: le risposte non vengono salvate.
          </p>
          <div style={{ marginTop: 32 }}>
            <Button block onClick={onClose}>
              Allenati senza profilo
            </Button>
          </div>
        </div>
      ) : null}
    </Sheet>
  );
}
