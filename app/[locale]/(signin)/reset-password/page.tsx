import { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';

import { auth } from '@/auth';

import Shell from '../auth-shell';
import ResetPasswordForm from './reset-password-form';
import { Icon3D } from '@/components/ui/v2/icon-3d';

export const metadata: Metadata = {
  title: 'Recupera la password',
};

/**
 * Recupero password della web app (REG-485).
 *
 * Prima esisteva solo su mobile e il link nel login rimandava all'assistenza
 * del sito: chi entrava dal browser non aveva modo di rientrare. Il flusso è
 * lo stesso del mobile — codice via email, poi nuova password — perché la
 * logica è condivisa in `lib/auth/password-reset.ts`.
 */

const ResetPasswordPage = async (props: {
  searchParams: Promise<{ callbackUrl?: string; email?: string }>;
  params: Promise<{ locale: string }>;
}) => {
  const { callbackUrl, email } = await props.searchParams;
  const { locale } = await props.params;

  // Chi è già dentro non ha niente da recuperare: cambia password dal profilo.
  const session = await auth();
  if (session?.user?.id) {
    return redirect(locale ? `/${locale}` : '/');
  }

  return (
    <Shell locale={locale}>
      {/* icona 3D del benvenuto del mobile, sopra il titolo */}
      <Icon3D name="busta" size={72} className="mb-6" />
      <h1 className="mb-2 text-[32px] font-semibold leading-[1.15] tracking-[-0.4px] text-[#222222]">
        Recupera la password
      </h1>
      <p className="mb-8 text-[16px] font-normal leading-[1.45] text-[#6a6a6a]">
        Ti mandiamo un codice via email, poi scegli una password nuova.
      </p>

      <ResetPasswordForm
        locale={locale}
        callbackUrl={callbackUrl}
        initialEmail={email ?? ''}
      />

      <div className="mt-10 w-full text-center text-[14px] font-normal text-[#6a6a6a]">
        Ti sei ricordato la password?{' '}
        <Link
          href={`/${locale}/sign-in`}
          className="text-[14px] font-semibold text-[#222222] underline decoration-1 underline-offset-2 transition-opacity hover:opacity-70"
        >
          Torna all&apos;accesso
        </Link>
      </div>
    </Shell>
  );
};

export default ResetPasswordPage;
