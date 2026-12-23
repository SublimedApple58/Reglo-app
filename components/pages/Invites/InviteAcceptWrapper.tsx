"use client";

import { Icon3D } from "@/components/ui/v2/icon-3d";
import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";

import AuthShell from "@/app/[locale]/(signin)/auth-shell";
import {
  FormError,
  INPUT_CLASS,
  LABEL_CLASS,
  LINK_CLASS,
  PasswordField,
  SubmitButton,
} from "@/app/[locale]/(signin)/auth-form-ui";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import {
  acceptCompanyInvite,
  acceptCompanyInviteAndRegister,
  acceptCompanyInviteWithPassword,
  getCompanyInviteContext,
} from "@/lib/actions/invite.actions";
import { signOutUser } from "@/lib/actions/user.actions";
import { setActiveCompany } from "@/lib/actions/company.actions";

type InviteDetails = {
  companyId: string;
  companyName: string;
  email: string;
  role: string;
  expiresAt: Date | string;
  hasAccount: boolean;
  alreadyMember: boolean;
  isAuthenticated: boolean;
  sessionEmail: string | null;
};

/**
 * Invito a entrare in un'autoscuola. UI v2: stessa pagina dell'accesso
 * (`AuthShell` senza pannello), titolo, una riga d'aiuto e il form; niente
 * card, niente riquadri colorati. I messaggi del server sono in inglese:
 * a schermo mostriamo testi nostri in italiano.
 */

const TITLE_CLASS = "text-[32px] font-semibold leading-[1.15] tracking-[-0.4px] text-[#222222]";
const SUB_CLASS = "mt-2 text-[16px] font-normal leading-[1.45] text-[#6a6a6a]";

const acceptErrorText = (message?: string) =>
  message && /password/i.test(message)
    ? "Password non corretta."
    : "Non siamo riusciti ad accettare l'invito. Riprova.";

export default function InviteAcceptWrapper({
  token,
}: {
  token: string;
}): React.ReactElement {
  const [invite, setInvite] = useState<InviteDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [accepting, setAccepting] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [formError, setFormError] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const toast = useFeedbackToast();
  const router = useRouter();
  const params = useParams<{ locale?: string }>();
  const locale = typeof params?.locale === "string" ? params.locale : "it";
  const base = `/${locale}`;

  useEffect(() => {
    let isMounted = true;
    const loadInvite = async () => {
      const res = await getCompanyInviteContext({ token });
      if (!isMounted) return;
      if (!res.success || !res.data) {
        setUnavailable(true);
        setLoading(false);
        return;
      }
      setInvite(res.data);
      setLoading(false);
    };

    loadInvite();
    return () => {
      isMounted = false;
    };
  }, [token]);

  const finish = (res: { success: boolean; message?: string }, onOk?: () => void) => {
    if (!res.success) {
      setFormError(acceptErrorText(res.message));
      setAccepting(false);
      return;
    }
    toast.success({ description: invite ? `Sei entrato in ${invite.companyName}.` : "Invito accettato." });
    onOk?.();
  };

  const handleAccept = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError("");
    setAccepting(true);
    finish(await acceptCompanyInvite({ token }), () => router.push(`${base}/user/home`));
  };

  const handleAcceptWithPassword = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!password) {
      setFormError("Scrivi la password del tuo account.");
      return;
    }
    setFormError("");
    setAccepting(true);
    finish(await acceptCompanyInviteWithPassword({ token, password }));
  };

  const handleAcceptAndRegister = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim() || !password || !confirmPassword) {
      setFormError("Compila tutti i campi per creare l'account.");
      return;
    }
    setFormError("");
    setAccepting(true);
    finish(await acceptCompanyInviteAndRegister({ token, name, password, confirmPassword }));
  };

  const handleGoToCompany = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!invite) return;
    setFormError("");
    setAccepting(true);
    const res = await setActiveCompany({ companyId: invite.companyId });
    if (!res.success) {
      setFormError("Non siamo riusciti ad aprire l'autoscuola. Riprova.");
      setAccepting(false);
      return;
    }
    router.push(`${base}/user/home`);
  };

  const isWrongAccount = useMemo(() => {
    if (!invite?.isAuthenticated) return false;
    if (!invite.sessionEmail) return false;
    return invite.sessionEmail !== invite.email.toLowerCase();
  }, [invite]);

  // Caricamento: lo scheletro ha la forma del titolo e della riga d'aiuto.
  if (loading) {
    return (
      <AuthShell locale={locale} withPanel={false}>
        <div className="w-full" aria-busy="true" aria-label="Caricamento dell'invito">
          <div className="h-[37px] w-64 animate-pulse rounded-[8px] bg-[#f2f2f2]" />
          <div className="mt-3 h-5 w-80 max-w-full animate-pulse rounded-[6px] bg-[#f2f2f2]" />
          <div className="mt-8 h-12 w-full animate-pulse rounded-[var(--radius)] bg-[#f2f2f2]" />
        </div>
      </AuthShell>
    );
  }

  if (unavailable || !invite) {
    return (
      <AuthShell locale={locale} withPanel={false}>
        <div className="invite-fade w-full">
          <Icon3D name="busta" size={72} className="mb-6" />
          <h1 className={TITLE_CLASS}>Invito non disponibile</h1>
          <p className={SUB_CLASS}>
            Forse è scaduto o è già stato usato. Chiedi all&apos;autoscuola di mandartene uno nuovo.
          </p>
          <p className="mt-8 text-[14px] font-normal text-[#6a6a6a]">
            Hai già un account?{" "}
            <a href={`${base}/sign-in`} className={LINK_CLASS}>
              Accedi
            </a>
          </p>
        </div>
      </AuthShell>
    );
  }

  const roleText = invite.role === "admin" ? "amministratore" : "membro del team";

  return (
    <AuthShell locale={locale} withPanel={false}>
      <div className="invite-fade w-full">
        <h1 className={TITLE_CLASS}>Unisciti a {invite.companyName}</h1>
        <p className={SUB_CLASS}>
          Invito per <span className="text-[#222222]">{invite.email}</span> come {roleText}.
        </p>

        <div className="mt-8">
          {isWrongAccount ? (
            <form action={signOutUser} className="w-full">
              <p className="mb-6 text-[16px] font-normal leading-[1.45] text-[#222222]">
                Sei entrato con un&apos;altra email. Esci e accedi con {invite.email}.
              </p>
              <SubmitButton>Esci</SubmitButton>
            </form>
          ) : invite.alreadyMember ? (
            invite.isAuthenticated ? (
              <form onSubmit={handleGoToCompany} noValidate className="w-full">
                <p className="mb-6 text-[16px] font-normal leading-[1.45] text-[#222222]">
                  Fai già parte di questa autoscuola.
                </p>
                {formError ? <FormError>{formError}</FormError> : null}
                <SubmitButton pending={accepting}>Apri l&apos;autoscuola</SubmitButton>
              </form>
            ) : (
              <div className="w-full">
                <p className="mb-6 text-[16px] font-normal leading-[1.45] text-[#222222]">
                  Fai già parte di questa autoscuola: accedi per entrare.
                </p>
                <a
                  href={`${base}/sign-in?callbackUrl=${encodeURIComponent(`${base}/invite/${token}`)}`}
                  className="flex h-12 w-full items-center justify-center rounded-[var(--radius)] bg-brand text-[16px] font-semibold text-brand-on transition-colors hover:bg-brand-hover"
                >
                  Accedi
                </a>
              </div>
            )
          ) : invite.isAuthenticated ? (
            <form onSubmit={handleAccept} noValidate className="w-full">
              {formError ? <FormError>{formError}</FormError> : null}
              <SubmitButton pending={accepting}>Accetta l&apos;invito</SubmitButton>
              <p className="mt-5 text-center">
                <button type="button" onClick={() => router.back()} className={`${LINK_CLASS} cursor-pointer`}>
                  Non ora
                </button>
              </p>
            </form>
          ) : invite.hasAccount ? (
            <form onSubmit={handleAcceptWithPassword} noValidate className="w-full">
              <div className="mb-6">
                <PasswordField
                  id="invite-password"
                  label="Password"
                  value={password}
                  onChange={setPassword}
                  autoComplete="current-password"
                />
              </div>
              {formError ? <FormError>{formError}</FormError> : null}
              <SubmitButton pending={accepting}>Accetta l&apos;invito</SubmitButton>
            </form>
          ) : (
            <form onSubmit={handleAcceptAndRegister} noValidate className="w-full">
              <label htmlFor="invite-name" className={LABEL_CLASS}>
                Nome completo
              </label>
              <div className="mb-4">
                <input
                  id="invite-name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Nome e cognome"
                  autoComplete="name"
                  className={INPUT_CLASS}
                />
              </div>
              <div className="mb-4">
                <PasswordField
                  id="invite-password-new"
                  label="Password"
                  value={password}
                  onChange={setPassword}
                  autoComplete="new-password"
                />
              </div>
              <div className="mb-6">
                <PasswordField
                  id="invite-password-confirm"
                  label="Conferma password"
                  value={confirmPassword}
                  onChange={setConfirmPassword}
                  autoComplete="new-password"
                />
              </div>
              {formError ? <FormError>{formError}</FormError> : null}
              <SubmitButton pending={accepting}>Crea l&apos;account ed entra</SubmitButton>
            </form>
          )}
        </div>
      </div>
      <style>{`@keyframes invite-fade{from{opacity:0}}.invite-fade{animation:invite-fade 180ms cubic-bezier(.33,1,.68,1) both}`}</style>
    </AuthShell>
  );
}
