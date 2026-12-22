import { Metadata } from 'next';
import AuthShell from '../(signin)/auth-shell';
import { auth } from '@/auth';
import { getActiveCompanyContext } from '@/lib/company-context';
import { signOutUser } from '@/lib/actions/user.actions';
import { Icon3D } from '@/components/ui/v2/icon-3d';

export const metadata: Metadata = {
  title: 'Accesso riservato',
};

const ROLE_LABEL: Record<string, string> = {
  STUDENT: 'allievo',
  INSTRUCTOR: 'istruttore',
};

export default async function UnauthorizedPage(props: { params: Promise<{ locale: string }> }) {
  const { locale } = await props.params;
  // Personalizza (nome + ruolo) quando possibile, senza mai far fallire la pagina.
  let displayName: string | null = null;
  let roleLabel: string | null = null;

  const session = await auth().catch(() => null);
  displayName = session?.user?.name || session?.user?.email || null;

  try {
    const { membership } = await getActiveCompanyContext();
    roleLabel = ROLE_LABEL[membership.autoscuolaRole] ?? null;
  } catch {
    // multi-company / sessione anomala: restiamo sul copy generico
  }

  // UI v2: stessa pagina dell'accesso, senza pannello; niente icona tonda,
  // niente riquadro grigio per il rimando all'app, niente grassetti nel testo.
  return (
    <AuthShell locale={locale} withPanel={false}>
      <Icon3D name="telefono" size={72} className="mb-6" />
      <h1 className="text-[32px] font-semibold leading-[1.15] tracking-[-0.4px] text-[#222222]">
        Accesso riservato
      </h1>
      <p className="mt-2 text-[16px] font-normal leading-[1.45] text-[#6a6a6a]">
        La web app è per titolari e istruttori amministratori.{' '}
        {roleLabel
          ? `Il tuo account (${roleLabel}) non ha i permessi per entrare da qui.`
          : 'Il tuo account non ha i permessi per entrare da qui.'}
      </p>
      <p className="mt-4 text-[16px] font-normal leading-[1.45] text-[#222222]">
        Allievi e istruttori usano l&apos;app Reglo sul telefono.
      </p>

      <form action={signOutUser} className="mt-8 w-full">
        <button
          type="submit"
          className="flex h-12 w-full cursor-pointer items-center justify-center rounded-[var(--radius)] bg-[#222222] text-[16px] font-semibold text-white transition-colors hover:bg-black"
        >
          Esci
        </button>
      </form>

      {displayName && (
        <p className="mt-5 w-full text-center text-[14px] font-normal text-[#6a6a6a]">
          Sei entrato come {displayName}
        </p>
      )}
    </AuthShell>
  );
}
