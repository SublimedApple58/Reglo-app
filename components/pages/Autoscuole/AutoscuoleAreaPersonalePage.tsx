"use client";

import React from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useAtomValue, useSetAtom } from "jotai";
import { useSession } from "next-auth/react";
import {
  Camera,
  CreditCard,
  Download,
  FileText,
  Receipt,
} from "lucide-react";

import { userAvatarUrlAtom, userRefreshAtom, userSessionAtom } from "@/atoms/user.store";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { FadeIn } from "@/components/ui/fade-in";
import { LoadingDots } from "@/components/ui/loading-dots";
import { Skeleton } from "@/components/ui/skeleton";
import {
  getCompanyDocumentDownloadUrl,
  getCompanyDocuments,
} from "@/lib/actions/company-documents.actions";
import { formatDocumentSize, type CompanyDocumentDto } from "@/lib/company-documents";
import {
  getCompanyPlan,
  type CompanyPlanDto,
  type LicensePurchaseDto,
} from "@/lib/actions/company-plan.actions";
import { BILLING_PERIOD_SUFFIX, formatEuroCents } from "@/lib/company-plan";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

const RESET_INPUT_CLASS =
  "h-12 w-full rounded-[12px] border border-[#b0b0b0] bg-white px-3.5 text-[16px] text-[#222222] outline-none transition-[border-color,box-shadow] duration-200 placeholder:text-[#b0b0b0] focus:border-[#222222] focus:shadow-[inset_0_0_0_1px_#222222]";

/** Pane unica "Il tuo profilo": foto personale (cerchio 132px con badge
 * Modifica, stesso pattern della foto autoscuola) + sezione Credenziali:
 * email dell'account e reimpostazione password con codice OTP via email
 * (stessi endpoint del flusso mobile `/api/mobile/auth/password-reset`). */
export function ProfiloPane() {
  const toast = useFeedbackToast();
  const { data: sessionData, update: updateSession } = useSession();
  const session = useAtomValue(userSessionAtom);
  const avatarUrl = useAtomValue(userAvatarUrlAtom);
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
  const initials =
    name
      .trim()
      .split(/\s+/)
      .map((w) => w[0])
      .slice(0, 2)
      .join("")
      .toUpperCase() || "R";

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
      <div className="flex flex-col items-center">
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="relative size-32 cursor-pointer"
          title="Modifica foto"
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={handleAvatarChange}
          />
          {avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={avatarUrl}
              alt="Foto profilo"
              className="size-32 rounded-full object-cover"
            />
          ) : (
            <span className="flex size-32 items-center justify-center rounded-full bg-[#222222] text-[44px] font-medium text-white">
              {initials}
            </span>
          )}
          {/* Pill dal proto (photoBtnStyle): niente bordo, all'hover si aggiunge
              un ring 1px #d9d9d9 dentro la box-shadow */}
          <span className="absolute -bottom-3.5 left-1/2 flex h-8 -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded-full bg-white px-3 shadow-[0_2px_8px_rgba(0,0,0,0.15)] transition-shadow duration-150 hover:shadow-[0_3px_10px_rgba(0,0,0,0.14),0_0_0_1px_#d9d9d9]">
            {uploading ? (
              <LoadingDots className="min-h-5 text-foreground" />
            ) : (
              <>
                <Camera className="size-4 text-foreground" strokeWidth={1.7} />
                <span className="text-sm font-semibold text-foreground">Modifica</span>
              </>
            )}
          </span>
        </button>
        <div className="mt-7 text-center">
          {name && <div className="text-[18px] font-semibold text-[#222222]">{name}</div>}
        </div>
      </div>

      {/* ── Credenziali: email account + reimposta password (OTP email) ── */}
      <div className="mt-12">
        <h3 className="mb-2 text-[22px] font-semibold tracking-[-0.4px] text-foreground">
          Credenziali
        </h3>
        <div>
          <div>
            <div className="border-b border-[#ebebeb] py-6">
              <div className="text-[16px] leading-5 text-[#222222]">Email</div>
              <div className="mt-1 truncate text-[14px] text-[#6a6a6a]">
                {email || "—"}
              </div>
            </div>
            {!resetOpen ? (
              <div className="flex items-start justify-between gap-6 border-b border-[#ebebeb] py-6">
                <div className="min-w-0">
                  <div className="text-[16px] leading-5 text-[#222222]">Password</div>
                  <div className="mt-1 font-mono text-[14px] tracking-[0.5px] text-[#6a6a6a]">
                    ••••••••••••
                  </div>
                </div>
                <button
                  type="button"
                  onClick={requestResetCode}
                  disabled={resetRequesting}
                  aria-label="Reimposta password"
                  className="shrink-0 cursor-pointer whitespace-nowrap text-base font-semibold leading-5 text-[#222222] underline underline-offset-2 hover:decoration-2 disabled:pointer-events-none"
                >
                  {resetRequesting ? <LoadingDots className="min-h-5 text-foreground" /> : "Reimposta"}
                </button>
              </div>
            ) : (
              <div className="pt-[11px]">
                <div className="mb-1 text-[16px] text-[#222222]">Password</div>
                <p className="mb-4 text-[14px] leading-relaxed text-[#6a6a6a]">
                  Ti abbiamo inviato un codice di 6 cifre a{" "}
                  <span className="font-semibold text-foreground">{email}</span>. Inseriscilo
                  qui sotto insieme alla nuova password: la userai anche per accedere
                  all&apos;app.
                </p>
                <div className="mb-3">
                  <div className="mb-2 text-[14px] text-[#222222]">Codice</div>
                  <input
                    value={resetCode}
                    onChange={(e) =>
                      setResetCode(e.target.value.replace(/\D/g, "").slice(0, 6))
                    }
                    inputMode="numeric"
                    placeholder="000000"
                    className={cn(
                      RESET_INPUT_CLASS,
                      "w-[160px] font-mono text-base tracking-[4px]",
                    )}
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <div className="mb-2 text-[14px] text-[#222222]">
                      Nuova password
                    </div>
                    <input
                      type="password"
                      value={resetPassword}
                      onChange={(e) => setResetPassword(e.target.value)}
                      placeholder="Minimo 6 caratteri"
                      className={RESET_INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <div className="mb-2 text-[14px] text-[#222222]">
                      Conferma password
                    </div>
                    <input
                      type="password"
                      value={resetPasswordConfirm}
                      onChange={(e) => setResetPasswordConfirm(e.target.value)}
                      placeholder="Ripeti la password"
                      className={RESET_INPUT_CLASS}
                    />
                  </div>
                </div>
                <div className="mt-4 flex items-center gap-2.5">
                  <Button
                    type="button"
                    variant="ghost"
                    size="bare"
                    onClick={cancelReset}
                    className="select-none px-4 py-2.5 text-[13.5px]"
                  >
                    Annulla
                  </Button>
                  <Button
                    type="button"
                    size="bare"
                    onClick={confirmReset}
                    loading={resetSubmitting}
                    className="flex select-none gap-2 px-5 py-2.5 text-[13.5px]"
                  >
                    Conferma nuova password
                  </Button>
                  <button
                    type="button"
                    onClick={requestResetCode}
                    disabled={resetRequesting}
                    className="ml-auto cursor-pointer select-none text-[13px] font-semibold text-[#6a6a6a] underline underline-offset-2 transition-colors hover:text-foreground disabled:pointer-events-none disabled:opacity-60"
                  >
                    Invia di nuovo il codice
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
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
    getCompanyDocuments().then((res) => {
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
      aria-label="Scarica"
      className="flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#222222] transition-colors duration-200 hover:bg-[#f7f7f7] disabled:pointer-events-none disabled:opacity-50"
    >
      {downloadingId === doc.id ? (
        <LoadingDots className="scale-[0.6]" />
      ) : (
        <Download className="size-5" strokeWidth={1.6} />
      )}
    </button>
  );

  const DocRow = ({ doc, icon }: { doc: CompanyDocumentDto; icon: React.ReactNode }) => (
    <div className="flex items-center gap-4 border-b border-[#ebebeb] py-5">
      <div className="flex size-6 shrink-0 items-center justify-center text-[#222222]">{icon}</div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[16px] text-[#222222]">{doc.title}</div>
        <div className="mt-1 truncate text-[14px] text-[#6a6a6a]">
          {dateLabel(doc.createdAt)} · {formatDocumentSize(doc.sizeBytes)}
        </div>
      </div>
      <DownloadButton doc={doc} />
    </div>
  );

  if (!loaded) {
    return (
      <div>
        <div className="space-y-3">
          <Skeleton className="h-[66px] rounded-[12px]" />
          <Skeleton className="h-[66px] rounded-[12px]" />
          <Skeleton className="h-[66px] rounded-[12px]" />
        </div>
      </div>
    );
  }

  return (
    <div>
      <FadeIn>
        {restricted ? (
          <div className="flex flex-col items-center rounded-[12px] border border-dashed border-[#dddddd] px-6 py-10 text-center">
            <FileText className="mb-3 size-7 text-[#c1c1c1]" strokeWidth={1.5} />
            <div className="mb-1 text-sm font-semibold text-foreground">
              Sezione riservata al titolare
            </div>
            <div className="text-[14px] text-[#6a6a6a]">
              Contratto e fatture sono visibili solo all&apos;account del titolare.
            </div>
          </div>
        ) : (
          <>
            {/* ── Contratto ── */}
            <div className="flex items-center gap-4 border-b border-[#ebebeb] py-5">
              <div className="flex size-6 shrink-0 items-center justify-center text-[#222222]">
                <FileText className="size-6" strokeWidth={1.6} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[16px] text-[#222222]">
                  {contract?.title ?? "Contratto di servizio Reglo"}
                </div>
                <div className="mt-1 truncate text-[14px] text-[#6a6a6a]">
                  {contract
                    ? `${dateLabel(contract.createdAt)} · ${formatDocumentSize(contract.sizeBytes)}`
                    : "Sarà disponibile qui non appena caricato dal team Reglo."}
                </div>
              </div>
              {contract && <DownloadButton doc={contract} />}
            </div>

            {/* ── Fatture ── */}
            <h4 className="mb-1 mt-10 text-[18px] font-semibold tracking-[-0.3px] text-foreground">Fatture</h4>
            {invoices.length > 0 ? (
              <div>
                {invoices.map((doc) => (
                  <DocRow
                    key={doc.id}
                    doc={doc}
                    icon={<Receipt className="size-6" strokeWidth={1.6} />}
                  />
                ))}
              </div>
            ) : (
              <div className="border-b border-[#ebebeb] py-5">
                <div className="text-[16px] leading-5 text-[#222222]">Nessuna fattura disponibile</div>
                <div className="mt-1 text-[14px] leading-[18px] text-[#6a6a6a]">
                  Le fatture del tuo abbonamento compariranno qui.
                </div>
              </div>
            )}

            {/* ── Altri documenti (solo se presenti) ── */}
            {others.length > 0 && (
              <>
                <h4 className="mb-1 mt-10 text-[18px] font-semibold tracking-[-0.3px] text-foreground">
                  Altri documenti
                </h4>
                <div>
                  {others.map((doc) => (
                    <DocRow
                      key={doc.id}
                      doc={doc}
                      icon={<FileText className="size-6" strokeWidth={1.6} />}
                    />
                  ))}
                </div>
              </>
            )}
          </>
        )}
      </FadeIn>
    </div>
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
    getCompanyPlan().then((res) => {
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
  // formazione (una tantum) vive in un blocco separato sotto, fuori dal
  // totale — così non sembra parte del costo annuale/mensile.
  const rows = plan
    ? [
        plan.instructorSeats > 0
          ? {
              key: "seats",
              icon: (
                <Image
                  src="/images/settings/istruttore-nuovo.png"
                  alt=""
                  width={34}
                  height={34}
                  className="block size-8 object-contain"
                />
              ),
              label: "Posti istruttore",
              detail: `${plan.instructorSeats} × ${formatEuroCents(plan.instructorSeatPriceCents)}`,
              amount: formatEuroCents(plan.instructorSeats * plan.instructorSeatPriceCents),
            }
          : null,
        plan.voiceEnabled
          ? {
              key: "voice",
              icon: (
                <Image
                  src="/images/plan/icon-segretaria.png"
                  alt=""
                  width={34}
                  height={34}
                  className="block size-8 object-contain"
                />
              ),
              label: "Segretaria AI",
              detail: "Assistente automatica",
              amount: formatEuroCents(plan.voicePriceCents),
            }
          : null,
      ].filter((row): row is NonNullable<typeof row> => row !== null)
    : [];

  if (!loaded) {
    return (
      <div>
        <Skeleton className="h-[280px] rounded-[12px]" />
      </div>
    );
  }

  return (
    <div>
      <FadeIn>
        {restricted ? (
          <div className="flex flex-col items-center rounded-[12px] border border-dashed border-[#dddddd] px-6 py-10 text-center">
            <CreditCard className="mb-3 size-7 text-[#c1c1c1]" strokeWidth={1.5} />
            <div className="mb-1 text-sm font-semibold text-foreground">
              Sezione riservata al titolare
            </div>
            <div className="text-[14px] text-[#6a6a6a]">
              Il piano dell&apos;autoscuola è visibile solo all&apos;account del titolare.
            </div>
          </div>
        ) : (
          <>
            {!plan ? (
              <div className="rounded-[var(--radius)] border border-[rgba(0,0,0,0.04)] p-6 shadow-[0_6px_16px_rgba(0,0,0,0.12)]">
                <div className="text-[18px] font-semibold leading-6 tracking-[-0.3px] text-foreground">Il tuo piano</div>
                <div className="mt-1 text-[14px] leading-[18px] text-[#6a6a6a]">
                  Il dettaglio del piano, con il riepilogo delle voci e il totale, sarà
                  disponibile qui non appena attivato dal team Reglo.
                </div>
              </div>
            ) : (
              <div className="rounded-[var(--radius)] border border-[rgba(0,0,0,0.04)] p-6 shadow-[0_6px_16px_rgba(0,0,0,0.12)]">
                <div className="flex items-start justify-between gap-4 border-b border-[#ebebeb] pb-5">
                  <div className="min-w-0">
                    <div className="text-[18px] font-semibold leading-6 tracking-[-0.3px] text-foreground">Il tuo piano</div>
                    <div className="mt-1 text-[14px] leading-[18px] text-[#6a6a6a]">
                      {renewLabel}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => router.push("/user/autoscuole/assistenza")}
                    className="shrink-0 cursor-pointer text-base font-semibold text-foreground underline decoration-1 underline-offset-2 transition-all hover:text-black hover:decoration-2"
                  >
                    Gestisci
                  </button>
                </div>
                <div className="flex flex-col py-1">
                  {rows.map((row) => (
                    <div key={row.key} className="flex items-center justify-between gap-4 py-4">
                      <div className="flex min-w-0 items-center gap-4">
                        <div className="flex size-10 shrink-0 items-center justify-center rounded-[10px] bg-[#f7f7f7] p-1">
                          {row.icon}
                        </div>
                        <div className="min-w-0">
                          <div className="text-[16px] leading-5 text-[#222222]">
                            {row.label}
                          </div>
                          <div className="mt-0.5 text-[14px] leading-[18px] text-[#6a6a6a]">
                            {row.detail}
                          </div>
                        </div>
                      </div>
                      <div className="shrink-0 whitespace-nowrap text-[16px] tabular-nums text-[#222222]">
                        {row.amount}
                      </div>
                    </div>
                  ))}
                </div>
                <div className="flex items-baseline justify-between gap-4 border-t border-[#ebebeb] pt-5">
                  <div className="text-[16px] font-semibold text-foreground">Totale</div>
                  <div className="shrink-0 whitespace-nowrap text-[18px] font-semibold tabular-nums text-[#222222]">
                    {formatEuroCents(plan.totalCents)}
                    {BILLING_PERIOD_SUFFIX[plan.billingPeriod]}
                  </div>
                </div>
              </div>
            )}

            {/* ── Acquisti una tantum: registro degli acquisti licenze ── */}
            {purchases.length > 0 && (
              <div className="mt-6 rounded-[var(--radius)] border border-[rgba(0,0,0,0.04)] p-6 shadow-[0_6px_16px_rgba(0,0,0,0.12)]">
                <div className="border-b border-[#ebebeb] pb-5">
                  <div className="text-[18px] font-semibold leading-6 tracking-[-0.3px] text-foreground">Acquisti una tantum</div>
                  <div className="mt-1 text-[14px] leading-[18px] text-[#6a6a6a]">
                    Fuori dal totale ricorrente: quando le licenze si esauriscono, se ne
                    acquistano altre.
                  </div>
                </div>
                <div className="flex flex-col pt-1">
                  {purchases.map((purchase) => (
                    <div key={purchase.id} className="flex items-center justify-between gap-4 py-4 last:pb-0">
                      <div className="flex min-w-0 items-center gap-4">
                        <div className="flex size-10 shrink-0 items-center justify-center rounded-[10px] bg-[#f7f7f7] p-1">
                          <Image
                            src="/images/plan/icon-licenza.png"
                            alt=""
                            width={34}
                            height={34}
                            className="block size-8 object-contain"
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="text-[16px] leading-5 text-[#222222]">
                            Licenza formazione
                          </div>
                          <div className="mt-0.5 text-[14px] leading-[18px] text-[#6a6a6a]">
                            {purchase.seats} × {formatEuroCents(purchase.seatPriceCents)} ·{" "}
                            {new Date(purchase.purchasedAt).toLocaleDateString("it-IT", {
                              day: "numeric",
                              month: "long",
                              year: "numeric",
                            })}
                          </div>
                        </div>
                      </div>
                      <div className="shrink-0 whitespace-nowrap text-[16px] tabular-nums text-[#222222]">
                        {formatEuroCents(purchase.totalCents)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <p className="mt-6 max-w-[560px] text-[14px] leading-5 text-[#6a6a6a]">
              Per modifiche al piano, posti istruttore, nuove licenze formazione o disdette
              contatta il team Reglo: ti rispondiamo in giornata.
            </p>
          </>
        )}
      </FadeIn>
    </div>
  );
}
