'use client';

import { useState } from 'react';
import { useFormStatus } from 'react-dom';

import { LoadingDots } from '@/components/ui/loading-dots';

/**
 * Pezzi condivisi dai form delle pagine di accesso (login e recupero
 * password). Valori presi dal design del sito marketing, non dai token
 * `PROTO_*`: è un'eccezione voluta e circoscritta a queste pagine.
 */

export const LINK_CLASS =
  'text-[14px] font-semibold text-[#222222] underline decoration-1 underline-offset-2 transition-opacity hover:opacity-70';

// v2 (stile Airbnb): campo alto 48, filo #B0B0B0, al fuoco 2px #222, testo 16 regolare.
export const INPUT_CLASS =
  'h-12 w-full rounded-[var(--radius)] border border-[#b0b0b0] bg-white px-4 text-[16px] font-normal text-[#222222] outline-none transition-[border-color,box-shadow] duration-150 placeholder:font-normal placeholder:text-[#929292] hover:border-[#717171] focus:border-[#222222] focus:shadow-[inset_0_0_0_1px_#222222]';

export const LABEL_CLASS = 'mb-2 block text-[14px] font-normal text-[#222222]';

const BUTTON_CLASS =
  'flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-[var(--radius)] bg-brand text-[16px] font-semibold text-brand-on transition-[background-color,transform] duration-150 hover:bg-brand-hover active:scale-[0.99] disabled:cursor-default disabled:opacity-70';

const EyeIcon = ({ crossed }: { crossed: boolean }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path
      d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"
      stroke="currentColor"
      strokeWidth="1.6"
    />
    <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.6" />
    {crossed && (
      <path d="M4 4l16 16" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    )}
  </svg>
);

/**
 * Campo password con l'occhio mostra/nascondi.
 *
 * L'aria-label del toggle **non contiene la parola "password"** di proposito:
 * `getByLabel()` di Playwright fa match per sottostringa, e i test e2e di login
 * usano `getByLabel("Password")` — con "Mostra la password" il locator ne
 * troverebbe due e il test si romperebbe in strict mode.
 */
export const PasswordField = ({
  id,
  name,
  label,
  value,
  onChange,
  autoComplete,
  placeholder,
}: {
  id: string;
  name?: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete?: string;
  placeholder?: string;
}) => {
  const [visible, setVisible] = useState(false);

  return (
    <>
      <label htmlFor={id} className={LABEL_CLASS}>
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          name={name ?? id}
          type={visible ? 'text' : 'password'}
          required
          autoComplete={autoComplete}
          placeholder={placeholder}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className={`${INPUT_CLASS} pr-[52px]`}
        />
        <button
          type="button"
          onClick={() => setVisible((current) => !current)}
          aria-label={visible ? 'Nascondi i caratteri' : 'Mostra i caratteri'}
          className="absolute right-1 top-1/2 flex size-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-[#6a6a6a] transition-colors hover:bg-[#f7f7f7] hover:text-[#222222]"
        >
          <EyeIcon crossed={visible} />
        </button>
      </div>
    </>
  );
};

/** Bottone nero a tutta larghezza; in attesa mostra i tre puntini. */
export const SubmitButton = ({
  children,
  pending,
}: {
  children: React.ReactNode;
  pending?: boolean;
}) => {
  // Dentro un <form action={...}> lo stato arriva da React; fuori lo passa il
  // chiamante (useTransition).
  const status = useFormStatus();
  const busy = pending ?? status.pending;

  return (
    <button type="submit" disabled={busy} className={BUTTON_CLASS}>
      {busy ? <LoadingDots /> : children}
    </button>
  );
};

/** Errore in riga, come Airbnb: icona e testo rosso, niente riquadro. */
export const FormError = ({ children }: { children: React.ReactNode }) => (
  <div role="alert" className="mb-4 flex items-start gap-2 text-[14px] font-normal leading-[1.45] text-[#c13515]">
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" className="mt-[2px] shrink-0">
      <circle cx="8" cy="8" r="7.25" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="M8 4.5v4.25" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="8" cy="11.25" r="0.9" fill="currentColor" />
    </svg>
    <span>{children}</span>
  </div>
);

/** Conferma in riga (es. "codice inviato"): spunta e testo #222, niente riquadro. */
export const FormNotice = ({ children }: { children: React.ReactNode }) => (
  <div role="status" className="mb-5 flex items-start gap-2 text-[14px] font-normal leading-[1.45] text-[#222222]">
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" className="mt-[2px] shrink-0">
      <path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
    <span>{children}</span>
  </div>
);
