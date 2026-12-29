import { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { auth } from '@/auth';

import Shell from '../auth-shell';
import { MARKETING_HOME_URL } from '../marketing-links';
import SignUpForm from './sign-up-form';
import { Icon3D } from '@/components/ui/v2/icon-3d';

export const metadata: Metadata = {
  title: 'Crea il tuo account',
};

/**
 * Registrazione (REG-487): stessa pagina del login, cambiato il form.
 *
 * Prima viveva nel route group `(auth)` con un pannello nero e il carosello
 * 3D: due pagine di accesso che sembravano due prodotti diversi. Ora usa il
 * guscio condiviso `auth-shell` — foto del team e recensioni, come nel login e
 * come sul sito marketing, da cui arriva chi si registra.
 */

const SignUpPage = async (props: {
  searchParams: Promise<{ callbackUrl?: string }>;
  params: Promise<{ locale: string }>;
}) => {
  const { callbackUrl } = await props.searchParams;
  const { locale } = await props.params;

  const session = await auth();
  if (session) {
    return redirect(callbackUrl || (locale ? `/${locale}` : '/'));
  }

  return (
    <Shell locale={locale}>
      {/* icona 3D del benvenuto del mobile, sopra il titolo */}
      <Icon3D name="penna" size={72} className="mb-6" />
      <h1 className="mb-2 text-[32px] font-semibold leading-[1.15] tracking-[-0.4px] text-[#222222]">
        Crea il tuo account
      </h1>
      <p className="mb-8 text-[16px] font-normal text-[#6a6a6a]">
        Digitalizza la tua autoscuola con Reglo.
      </p>

      <SignUpForm locale={locale} />

      <div className="mt-10 w-full text-center text-[14px] font-normal text-[#6a6a6a]">
        Vuoi prima dare un&apos;occhiata?{' '}
        <a
          href={MARKETING_HOME_URL}
          className="text-[14px] font-semibold text-[#222222] underline decoration-1 underline-offset-2 transition-opacity hover:opacity-70"
        >
          Scopri Reglo
        </a>
      </div>
    </Shell>
  );
};

export default SignUpPage;
