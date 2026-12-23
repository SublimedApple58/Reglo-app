"use client";

import { readSettings } from "@/lib/autoscuole/settings-read";
import { PaneSkeleton } from "@/components/pages/Autoscuole/settings-v2/PaneSkeleton";
import { Reveal } from "@/components/ui/skeleton-v2";
import React from "react";
import { useRouter } from "next/navigation";
import { useAtomValue, useSetAtom } from "jotai";
import { useSession } from "next-auth/react";
import { IconCamera, IconDownload } from "@tabler/icons-react";

import { userAvatarUrlAtom, userRefreshAtom, userSessionAtom } from "@/atoms/user.store";
import { companyAtom } from "@/atoms/company.store";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { LoadingDots } from "@/components/ui/loading-dots";
import { LineIcon } from "@/components/ui/line-icon";
import { Icon3D } from "@/components/ui/v2/icon-3d";
import { NameAvatar } from "@/components/ui/name-avatar";
import { EmptyState, ListRow, ListSection } from "@/components/ui/v2";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  getCompanyDocumentDownloadUrl,
} from "@/lib/actions/company-documents.actions";
import { formatDocumentSize, type CompanyDocumentDto } from "@/lib/company-documents";
import {
  type CompanyPlanDto,
  type LicensePurchaseDto,
} from "@/lib/actions/company-plan.actions";
import { BILLING_PERIOD_SUFFIX, formatEuroCents } from "@/lib/company-plan";
import { Button } from "@/components/ui/button";

/**
 * «Il tuo profilo» = la tab «Tu» dell'app mobile (`MoreScreen`): in testa la
 * card protagonista del Profilo di Airbnb (`ProfileHeroCard`: volto con il
 * tondino lime che cambia la foto, nome 25/600, autoscuola in grigio), sotto
 * le righe dell'account (`ListSection`/`ListRow`). La password si reimposta in
 * un dialog con il codice di 6 cifre via email (stessi endpoint del mobile
 * `/api/mobile/auth/password-reset`).
 */
export function ProfiloPane() {
  const toast = useFeedbackToast();
  const { data: sessionData, update: updateSession } = useSession();
  const session = useAtomValue(userSessionAtom);
  const avatarUrl = useAtomValue(userAvatarUrlAtom);
  const company = useAtomValue(companyAtom);
  const setUserRefresh = useSetAtom(userRefreshAtom);
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = React.useState(false);
  const [resetOpen, setResetOpen] = React.useState(false);
  const [resetRequesting, setResetRequesting] = React.useState(false);
  const [resetSubmitting, setResetSubmitting] = React.useState(false);
  const [resetCode, setResetCode] = React.useState("");
  const [resetPassword, setResetPassword] = React.useState("");
  const [resetPasswordConfirm, setResetPasswordConfirm] = React.useState("");

  const name = session?.user?.name ?? "";
  const email = session?.user?.email ?? "";

  const requestResetCode = async () => {
    if (!email || resetRequesting) return;
    setResetRequesting(true);
    try {
      const res = await fetch("/api/mobile/auth/password-reset/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const json = (await res.json()) as { success: boolean; message?: string };
      if (!res.ok || !json.success) {
        toast.error({ description: json.message ?? "Invio del codice non riuscito." });
        return;
      }
      setResetOpen(true);
    } catch {
      toast.error({ description: "Invio del codice non riuscito." });
    } finally {
      setResetRequesting(false);
    }
  };

  const cancelReset = () => {
    setResetOpen(false);
    setResetCode("");
    setResetPassword("");
    setResetPasswordConfirm("");
  };

  const confirmReset = async () => {
    if (resetSubmitting) return;
    if (resetCode.trim().length !== 6) {
      toast.error({ description: "Il codice è di 6 cifre." });
      return;
    }
    if (resetPassword.length < 6) {
      toast.error({ description: "La nuova password deve avere almeno 6 caratteri." });
      return;
    }
    if (resetPassword !== resetPasswordConfirm) {
      toast.error({ description: "Le password non coincidono." });
      return;
    }
    setResetSubmitting(true);
    try {
      const res = await fetch("/api/mobile/auth/password-reset/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          code: resetCode.trim(),
          password: resetPassword,
          confirmPassword: resetPasswordConfirm,
        }),
      });
      const json = (await res.json()) as { success: boolean; message?: string };
      if (!res.ok || !json.success) {
        toast.error({ description: json.message ?? "Reimpostazione non riuscita." });
        return;
      }
      cancelReset();
      toast.success({
        title: "Password aggiornata",
        description: "Dalla prossima volta accedi con la nuova password (anche sull'app).",
      });
    } catch {
      toast.error({ description: "Reimpostazione non riuscita." });
    } finally {
      setResetSubmitting(false);
    }
  };

  const handleAvatarChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || uploading) return;
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/uploads/avatar", { method: "POST", body: formData });
      const json = (await res.json()) as { success: boolean; data?: { key: string }; message?: string };
      if (!res.ok || !json.success || !json.data) {
        toast.error({ description: json.message ?? "Caricamento non riuscito." });
        return;
      }
      if (sessionData) {
        await updateSession({
          ...sessionData,
          user: { ...sessionData.user, image: json.data.key },
        });
      }
      setUserRefresh(true);
      toast.success({ description: "Foto profilo aggiornata." });
    } catch {
      toast.error({ description: "Caricamento non riuscito." });
    } finally {
      setUploading(false);
    }
  };

  return (
    <div>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={handleAvatarChange}
      />
      {/* La card del profilo sta in testa alla colonna «Tu»: qui le sezioni del Profilo mobile. */}
      <ListSection title="Contatti" first className="v2-enter">
        <ListRow
          leading={
            <span className="relative block size-12 shrink-0">
              <NameAvatar name={name || "R"} src={avatarUrl} size={48} />
              <span className="absolute -bottom-0.5 -right-0.5 flex size-5 items-center justify-center rounded-full bg-brand text-brand-on shadow-[var(--shadow-thumb)]">
                {uploading ? <LoadingDots className="scale-[0.4] text-brand-on" /> : <IconCamera aria-hidden size={11} stroke={2} />}
              </span>
            </span>
          }
          label="Foto profilo"
          sub="La vedono allievi e istruttori nell'app"
          onClick={() => fileInputRef.current?.click()}
          disabled={uploading}
        />
        <ListRow icon="person" label="Nome" value={name || "—"} valueEmpty={!name} />
        <ListRow icon="mail" label="Email" value={email || "—"} valueEmpty={!email} />
        <ListRow
          icon="shield"
          label="Password"
          sub="Reimpostala con un codice via email"
          trailing={resetRequesting ? <LoadingDots className="min-h-5 text-ink" /> : undefined}
          chevron={!resetRequesting}
          onClick={requestResetCode}
          disabled={resetRequesting || !email}
        />
      </ListSection>
      {company?.name ? (
        <ListSection title="Autoscuola" className="v2-enter [--i:1]">
          <ListRow icon="home" label="Autoscuola" value={company.name} />
        </ListSection>
      ) : null}

      <Dialog open={resetOpen} onOpenChange={(next) => (next ? setResetOpen(true) : cancelReset())}>
        <DialogContent className="max-w-[520px]">
          <DialogHeader>
            <DialogTitle>Nuova password</DialogTitle>
          </DialogHeader>
          <p className="text-t-callout text-ink-2">
            Abbiamo inviato un codice di 6 cifre a <span className="text-ink">{email}</span>. Vale anche per
            l&apos;app.
          </p>
          <div className="space-y-4">
            <label className="block">
              <span className="mb-2 block text-t-meta text-ink">Codice</span>
              <Input
                value={resetCode}
                onChange={(e) => setResetCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="000000"
                className="w-[180px] font-mono tracking-[4px]"
              />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-2 block text-t-meta text-ink">Nuova password</span>
                <Input
                  type="password"
                  autoComplete="new-password"
                  value={resetPassword}
                  onChange={(e) => setResetPassword(e.target.value)}
                  placeholder="Minimo 6 caratteri"
                />
              </label>
              <label className="block">
                <span className="mb-2 block text-t-meta text-ink">Conferma password</span>
                <Input
                  type="password"
                  autoComplete="new-password"
                  value={resetPasswordConfirm}
                  onChange={(e) => setResetPasswordConfirm(e.target.value)}
                  placeholder="Ripeti la password"
                />
              </label>
            </div>
          </div>
          <DialogFooter className="sm:justify-between">
            <Button type="button" variant="link" onClick={requestResetCode} disabled={resetRequesting}>
              {resetRequesting ? <LoadingDots className="min-h-5 text-ink" /> : "Invia di nuovo il codice"}
            </Button>
            <Button
              type="button"
              onClick={confirmReset}
              loading={resetSubmitting}
              disabled={resetCode.length !== 6 || !resetPassword || !resetPasswordConfirm}
            >
              Salva password
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/**
 * Pane "Contratto e fattura": documenti caricati dal team Reglo via
 * backoffice (CompanyDocument) — contratto di servizio, fatture, altri
 * documenti — con download tramite URL firmato. Riservata al titolare
 * (OWNER/INSTRUCTOR_OWNER): agli altri ruoli l'action risponde con errore
 * e mostriamo la nota dedicata.
 */
export function DocumentiPane() {
  const toast = useFeedbackToast();
  const [docs, setDocs] = React.useState<CompanyDocumentDto[]>([]);
  const [loaded, setLoaded] = React.useState(false);
  const [restricted, setRestricted] = React.useState(false);
  const [downloadingId, setDownloadingId] = React.useState<string | null>(null);

  React.useEffect(() => {
    let active = true;
    readSettings("documents").then((res) => {
      if (!active) return;
      if (res.success && res.data) setDocs(res.data);
      else setRestricted(true);
      setLoaded(true);
    });
    return () => {
      active = false;
    };
  }, []);

  const download = async (doc: CompanyDocumentDto) => {
    setDownloadingId(doc.id);
    try {
      const res = await getCompanyDocumentDownloadUrl(doc.id);
      if (!res.success || !res.data) {
        toast.error({ description: res.message ?? "Download non riuscito." });
        return;
      }
      window.open(res.data.url, "_blank", "noopener");
    } finally {
      setDownloadingId(null);
    }
  };

  const contract = docs.find((d) => d.kind === "contract") ?? null;
  const invoices = docs.filter((d) => d.kind === "invoice");
  const others = docs.filter((d) => d.kind === "other");

  const dateLabel = (iso: string) =>
    new Date(iso).toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric" });

  const DownloadButton = ({ doc }: { doc: CompanyDocumentDto }) => (
    <button
      type="button"
      onClick={() => void download(doc)}
      disabled={downloadingId === doc.id}
      title="Scarica"
      aria-label={`Scarica ${doc.title}`}
      className="flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-ink transition-colors duration-200 ease-v2 hover:bg-tile disabled:pointer-events-none"
    >
      {downloadingId === doc.id ? <LoadingDots className="scale-[0.6]" /> : <IconDownload aria-hidden size={22} stroke={1.6} />}
    </button>
  );

  const docSub = (doc: CompanyDocumentDto) => `${dateLabel(doc.createdAt)} · ${formatDocumentSize(doc.sizeBytes)}`;

  // il corpo si disegna solo a dati pronti: uno stato di caricamento solo, una sola dissolvenza
  const body = () => {
  if (restricted) {
    return (
      <EmptyState
        icon="chiavi"
        title="Riservato al titolare"
        text="Contratto e fatture li vede solo l'account del titolare."
      />
    );
  }

  return (
    <div>
      <ListSection first>
        <ListRow
          icon="document"
          label={contract?.title ?? "Contratto di servizio Reglo"}
          sub={contract ? docSub(contract) : "Arriva qui appena lo carica il team Reglo"}
          trailing={contract ? <DownloadButton doc={contract} /> : undefined}
        />
      </ListSection>

      <ListSection title="Fatture">
        {invoices.length > 0 ? (
          invoices.map((doc) => (
            <ListRow key={doc.id} icon="card" label={doc.title} sub={docSub(doc)} trailing={<DownloadButton doc={doc} />} />
          ))
        ) : (
          <ListRow icon="card" label="Nessuna fattura" sub="Le fatture dell'abbonamento arrivano qui" />
        )}
      </ListSection>

      {others.length > 0 && (
        <ListSection title="Altri documenti">
          {others.map((doc) => (
            <ListRow key={doc.id} icon="document" label={doc.title} sub={docSub(doc)} trailing={<DownloadButton doc={doc} />} />
          ))}
        </ListSection>
      )}
    </div>
  );
  };

  return (
    <Reveal ready={loaded} skeleton={<PaneSkeleton pane="documenti" />}>
      {loaded ? body() : null}
    </Reveal>
  );
}

/**
 * Pane "Abbonamento" (proto #ap-tab-abbonamento): il piano assegnato dal team
 * Reglo via backoffice (CompanyPlan) — card "Il tuo piano" con rinnovo, righe
 * con icone 3D (posti istruttore, licenza formazione, Segretaria AI) e totale
 * per periodo. "Gestisci" porta alla chat del centro assistenza (le modifiche
 * al piano passano dal team). Riservata al titolare.
 */
export function AbbonamentoPane() {
  const router = useRouter();
  const [plan, setPlan] = React.useState<CompanyPlanDto | null>(null);
  const [purchases, setPurchases] = React.useState<LicensePurchaseDto[]>([]);
  const [loaded, setLoaded] = React.useState(false);
  const [restricted, setRestricted] = React.useState(false);

  React.useEffect(() => {
    let active = true;
    readSettings("plan").then((res) => {
      if (!active) return;
      if (res.success && res.data) {
        setPlan(res.data.plan);
        setPurchases(res.data.licensePurchases);
      } else setRestricted(true);
      setLoaded(true);
    });
    return () => {
      active = false;
    };
  }, []);

  const renewLabel = plan?.renewsAt
    ? `Si rinnova il ${new Date(plan.renewsAt).toLocaleDateString("it-IT", {
        day: "numeric",
        month: "long",
        year: "numeric",
      })}`
    : plan?.billingPeriod === "monthly"
      ? "Rinnovo mensile"
      : "Rinnovo annuale";

  // Nella card del piano stanno SOLO le voci ricorrenti: la licenza
  // formazione (una tantum) vive in una sezione a parte sotto, fuori dal
  // totale — così non sembra parte del costo annuale/mensile.
  const rows = plan
    ? [
        plan.instructorSeats > 0
          ? {
              key: "seats",
              icon: "people" as const,
              label: "Posti istruttore",
              detail: `${plan.instructorSeats} × ${formatEuroCents(plan.instructorSeatPriceCents)}`,
              amount: formatEuroCents(plan.instructorSeats * plan.instructorSeatPriceCents),
            }
          : null,
        plan.voiceEnabled
          ? {
              key: "voice",
              icon: "phone" as const,
              label: "Segretaria",
              detail: "Risponde al telefono per te",
              amount: formatEuroCents(plan.voicePriceCents),
            }
          : null,
      ].filter((row): row is NonNullable<typeof row> => row !== null)
    : [];

  // il corpo si disegna solo a dati pronti: uno stato di caricamento solo, una sola dissolvenza
  const body = () => {
  if (restricted) {
    return (
      <EmptyState
        icon="chiavi"
        title="Riservato al titolare"
        text="Il piano dell'autoscuola lo vede solo l'account del titolare."
      />
    );
  }

  return (
    <div>
      {/* Col piano: la card 24 con le voci e il totale. Senza piano: una riga, mai una card fine a sé stessa (piano ui/009). */}
      <div className={plan ? "max-w-[560px] rounded-hero bg-white p-6 shadow-[var(--shadow-v2-card)]" : "border-b border-line pb-4"}>
        {/* testata della `RowCard` del mobile: icona 3D, titolo e riga, comando secondario vero */}
        <div className={plan ? "flex items-center gap-4" : "flex min-h-[72px] items-center gap-[13px] pt-4"}>
          {/* senza piano è una riga come le altre delle Impostazioni: icona a linea, 16/14 */}
          {plan ? <Icon3D name="certificato" size={56} /> : <LineIcon name="wallet" size={24} />}
          <div className="min-w-0 flex-1">
            <div className={plan ? "text-t-title text-ink" : "text-[16px] leading-5 text-ink"}>Il tuo piano</div>
            <div className={plan ? "mt-0.5 text-t-meta text-ink-2" : "mt-0.5 text-[14px] leading-[18px] text-ink-2"}>{plan ? renewLabel : "Lo attiva il team Reglo"}</div>
          </div>
          <Button type="button" variant="secondary" size="sm" onClick={() => router.push("/user/autoscuole/assistenza")}>
            Gestisci
          </Button>
        </div>
        {plan ? (
          <>
            <div className="mt-4">
              {rows.map((row, i) => (
                <React.Fragment key={row.key}>
                  {i > 0 ? <div aria-hidden className="h-px bg-line" /> : null}
                  <div className="flex min-h-[72px] items-center gap-[13px] py-4">
                    <LineIcon name={row.icon} size={24} />
                    <div className="min-w-0 flex-1">
                      <div className="text-t-body text-ink">{row.label}</div>
                      <div className="mt-0.5 text-t-meta text-ink-2">{row.detail}</div>
                    </div>
                    <div className="shrink-0 whitespace-nowrap text-t-body tabular-nums text-ink">{row.amount}</div>
                  </div>
                </React.Fragment>
              ))}
            </div>
            <div className="mt-2 flex items-baseline justify-between gap-4 border-t border-line-strong pt-5">
              <div className="text-t-row text-ink">Totale</div>
              <div className="shrink-0 whitespace-nowrap text-t-stat tabular-nums text-ink">
                {formatEuroCents(plan.totalCents)}
                {BILLING_PERIOD_SUFFIX[plan.billingPeriod]}
              </div>
            </div>
          </>
        ) : null}
      </div>

      {/* Acquisti una tantum: fuori dal totale ricorrente */}
      {purchases.length > 0 && (
        <ListSection title="Acquisti una tantum">
          {purchases.map((purchase) => (
            <ListRow
              key={purchase.id}
              icon="license"
              label="Licenza formazione"
              sub={`${purchase.seats} × ${formatEuroCents(purchase.seatPriceCents)} · ${new Date(
                purchase.purchasedAt,
              ).toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric" })}`}
              value={formatEuroCents(purchase.totalCents)}
            />
          ))}
        </ListSection>
      )}
    </div>
  );
  };

  return (
    <Reveal ready={loaded} skeleton={<PaneSkeleton pane="abbonamento" />}>
      {loaded ? body() : null}
    </Reveal>
  );
}
