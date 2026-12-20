'use client';

import Link from 'next/link';
import { useActionState, useState } from 'react';
import { signInWithCredentials } from '@/lib/actions/user.actions';
import { useSearchParams } from 'next/navigation';

import {
  FormError,
  INPUT_CLASS,
  LABEL_CLASS,
  LINK_CLASS,
  PasswordField,
  SubmitButton,
} from '../auth-form-ui';

const CredentialsSignInForm = ({ locale }: { locale: string }) => {
  const [data, action] = useActionState(signInWithCredentials, {
    success: false,
    message: '',
  });

  const searchParams = useSearchParams();
  const callbackUrl = searchParams.get('callbackUrl') || '/';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  // Campi vuoti: errore nostro in riga, mai il fumetto nativo del browser.
  const [localError, setLocalError] = useState('');

  return (
    <form
      action={action}
      noValidate
      onSubmit={(event) => {
        if (!email.trim() || !password) {
          event.preventDefault();
          setLocalError('Scrivi email e password per entrare.');
          return;
        }
        setLocalError('');
      }}
      className="w-full"
    >
      <input type="hidden" name="callbackUrl" value={callbackUrl} />

      <label htmlFor="email" className={LABEL_CLASS}>
        Email
      </label>
      <div className="mb-4">
        <input
          id="email"
          name="email"
          type="email"
          required
          autoComplete="email"
          placeholder="info@scuolaguidamontreal.it"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          className={INPUT_CLASS}
        />
      </div>

      <div className="mb-2.5">
        <PasswordField
          id="password"
          label="Password"
          value={password}
          onChange={setPassword}
          autoComplete="current-password"
        />
      </div>

      <div className="mb-6">
        {/* Il recupero è una pagina vera della web app dal REG-485: prima
            questo link portava all'assistenza del sito marketing. */}
        <Link
          href={`/${locale}/reset-password${
            email ? `?email=${encodeURIComponent(email)}` : ''
          }`}
          className={LINK_CLASS}
        >
          Recupera la password
        </Link>
      </div>

      {localError ? (
        <FormError>{localError}</FormError>
      ) : (
        data && !data.success && data.message && <FormError>{data.message}</FormError>
      )}

      <SubmitButton>Accedi</SubmitButton>

      <p className="mt-5 text-center text-[14px] font-normal text-[#6a6a6a]">
        Non hai ancora un account?{' '}
        <Link
          href={`/${locale}/sign-up?callbackUrl=${encodeURIComponent(callbackUrl)}`}
          className={LINK_CLASS}
        >
          Registrati
        </Link>
      </p>
    </form>
  );
};

export default CredentialsSignInForm;
