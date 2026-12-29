"use client";

import { resolveSignupStartPhase } from "@/lib/autoscuole/signup-start-phase";
import { useEffect, useMemo, useState, useTransition } from "react";
import {
  Car,
  CreditCard,
  LogIn,
  FileText,
  Loader2,
  Phone,
  Search,
  Smartphone,
  Trash2,
  GraduationCap,
  PhoneOff,
  CircleCheck,
  CircleX,
  Layers,
  Building2,
  ChevronRight,
  Navigation,
} from "lucide-react";

import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LoadingDots } from "@/components/ui/loading-dots";
import { Checkbox } from "@/components/animate-ui/radix/checkbox";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
  DrawerDescription,
} from "@/components/ui/drawer";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  assignAutoscuolaVoiceLine,
  deactivateTeoriaWithResolution,
  deleteCompany,
  impersonateCompany,
  getCompanyStudentPlatforms,
  getQuizSeatsUsage,
  getTeoriaAffectedStudents,
  getVoiceLineDisplayNumber,
  provisionAutoscuolaVoiceLine,
  checkVoiceLineStatus,
  unassignAutoscuolaVoiceLine,
  updateCompanyService,
  type TeoriaAffectedStudent,
} from "@/lib/actions/backoffice.actions";
import {
  BackofficeResolveTeoriaDeactivationDialog,
  type TeoriaResolution,
} from "@/components/pages/Backoffice/BackofficeResolveTeoriaDeactivationDialog";
import { BackofficeCompanyDocumentsDialog } from "@/components/pages/Backoffice/BackofficeCompanyDocumentsDialog";
import { BackofficeCompanyPlanDialog } from "@/components/pages/Backoffice/BackofficeCompanyPlanDialog";
import type { BackofficeCompanyLimits } from "@/lib/backoffice/company-limits-schema";
import { BackofficeGestionaleCard } from "@/components/pages/Backoffice/BackofficeGestionaleCard";
import { BackofficePortaleCoda } from "@/components/pages/Backoffice/BackofficePortaleCoda";
import { existingStudentsChoice } from "@/lib/autoscuole/fascicolo/existing-students";
import {
  DEFAULT_SERVICE_LIMITS,
  affiliateConsorzioId,
  isConsortium,
  type CompanyServiceInfo,
  type ServiceLimits,
} from "@/lib/services";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import type { MaintenanceScope } from "@/lib/maintenance";
import {
  BackofficeMaintenanceSection,
  type MaintenanceState,
} from "@/components/pages/Backoffice/BackofficeMaintenanceSection";

export type BackofficeCompanyRow = {
  id: string;
  name: string;
  createdAt: string;
  services: CompanyServiceInfo[];
  androidStudents: number;
  iosStudents: number;
  /** REG-773: null = account attivo. */
  maintenanceScope?: MaintenanceScope | null;
  maintenanceSince?: string | null;
};

/* ─────────────────────────────────────────────────────────────
   Drawer content: manages the single AUTOSCUOLE service
   ───────────────────────────────────────────────────────────── */

function AutoscuolaDrawerContent({
  companyId,
  companyName,
  service,
}: {
  companyId: string;
  companyName: string;
  service?: CompanyServiceInfo;
}) {
  const toast = useFeedbackToast();
  const [isPending, startTransition] = useTransition();
  const [isAssigning, startAssigning] = useTransition();
  const [isProvisioning, startProvisioning] = useTransition();
  const [isUnassigning, startUnassigning] = useTransition();
  const [status, setStatus] = useState(service?.status ?? "active");
  const [limits, setLimits] = useState<ServiceLimits>({
    ...DEFAULT_SERVICE_LIMITS.AUTOSCUOLE,
    ...(service?.limits ?? {}),
  });
  // Voice line form (manual fallback)
  const [showManualForm, setShowManualForm] = useState(false);
  const [assignRoutingMode, setAssignRoutingMode] = useState<"sip" | "twilio" | "telnyx">("sip");
  const [assignDisplayNumber, setAssignDisplayNumber] = useState("");
  const [assignTwilioNumber, setAssignTwilioNumber] = useState("");
  const [assignTwilioSid, setAssignTwilioSid] = useState("");

  // Students
  type StudentRow = { id: string; email: string; platform: string | null; status: string; createdAt: string };
  const [students, setStudents] = useState<StudentRow[] | null>(null);
  const [studentsLoading, setStudentsLoading] = useState(false);
  const [platformFilter, setPlatformFilter] = useState<"all" | "android" | "ios">("all");

  useEffect(() => {
    setStudentsLoading(true);
    getCompanyStudentPlatforms(companyId)
      .then((res) => {
        if (res.success) {
          setStudents(res.data.map((s) => ({ ...s, createdAt: s.createdAt.toISOString() })));
        }
      })
      .finally(() => setStudentsLoading(false));
  }, [companyId]);

  const filteredStudents = students?.filter((s) =>
    platformFilter === "all" ? true : s.platform === platformFilter
  ) ?? [];

  const voiceFeatureEnabled = Boolean(limits.voiceFeatureEnabled);
  const voiceProvisioningStatus =
    typeof limits.voiceProvisioningStatus === "string"
      ? limits.voiceProvisioningStatus
      : "not_started";
  const voiceLineRef =
    typeof limits.voiceLineRef === "string" ? limits.voiceLineRef : "";
  const [voiceDisplayNumber, setVoiceDisplayNumber] = useState(
    typeof limits.voiceDisplayNumber === "string" ? limits.voiceDisplayNumber : "",
  );

  useEffect(() => {
    if (!voiceDisplayNumber && voiceLineRef) {
      getVoiceLineDisplayNumber(voiceLineRef).then((res) => {
        if (res.success && res.displayNumber) setVoiceDisplayNumber(res.displayNumber);
      });
    }
  }, [voiceDisplayNumber, voiceLineRef]);

  // ── Student-phase: quiz seats usage + TEORIA deactivation flow ──────────
  const phasesEnabled: ("TEORIA" | "PRATICA")[] = Array.isArray(limits.phasesEnabled)
    ? (limits.phasesEnabled.filter(
        (p): p is "TEORIA" | "PRATICA" => p === "TEORIA" || p === "PRATICA",
      ))
    : ["PRATICA"];
  const teoriaEnabled = phasesEnabled.includes("TEORIA");
  const praticaEnabled = phasesEnabled.includes("PRATICA");
  const quizSeats =
    typeof limits.quizSeats === "number" && Number.isFinite(limits.quizSeats)
      ? Math.max(0, Math.floor(limits.quizSeats))
      : 0;
  const signupStartPhase = resolveSignupStartPhase(limits as Record<string, unknown>);
  const aulaEnabled = Boolean(limits.aulaEnabled);
  const roadEnabled = limits.roadEnabled === true;
  const gestionaleEnabled = limits.gestionaleEnabled === true;
  const gestionaleExistingStudents = existingStudentsChoice(limits as Record<string, unknown>);
  const secretaryOnly = Boolean(limits.secretaryOnly);
  const isConsortiumMode = limits.accountKind === "consorzio";

  const [quizSeatsUsed, setQuizSeatsUsed] = useState<number | null>(null);
  useEffect(() => {
    let cancelled = false;
    getQuizSeatsUsage(companyId).then((res) => {
      if (cancelled) return;
      if (res.success) setQuizSeatsUsed(res.data.used);
    });
    return () => {
      cancelled = true;
    };
  }, [companyId]);

  const [resolveOpen, setResolveOpen] = useState(false);
  const [resolveStudents, setResolveStudents] = useState<TeoriaAffectedStudent[]>([]);
  const [isResolving, setIsResolving] = useState(false);

  const togglePhase = (phase: "TEORIA" | "PRATICA", checked: boolean) => {
    setLimits((prev) => {
      const current = Array.isArray(prev.phasesEnabled)
        ? prev.phasesEnabled.filter((p) => p === "TEORIA" || p === "PRATICA")
        : ["PRATICA" as const];
      let next = checked
        ? Array.from(new Set([...current, phase]))
        : current.filter((p) => p !== phase);
      // Constraint: at least one phase must remain
      if (next.length === 0) next = [phase === "TEORIA" ? "PRATICA" : "TEORIA"];
      return {
        ...prev,
        phasesEnabled: next as ("TEORIA" | "PRATICA")[],
        // When TEORIA is removed, auto-assign loses meaning — reset it.
        autoAssignQuizOnSignup: next.includes("TEORIA") ? prev.autoAssignQuizOnSignup : false,
        // REG-815: senza Teoria anche la fase di partenza non conta più.
        signupStartPhase: next.includes("TEORIA") ? prev.signupStartPhase : undefined,
      };
    });
  };

  const [isCheckingStatus, startCheckingStatus] = useTransition();

  const handleProvision = () => {
    startProvisioning(async () => {
      const res = await provisionAutoscuolaVoiceLine({ companyId });
      if (!res.success) {
        toast.error({ description: ("message" in res ? res.message : null) ?? "Provisioning fallito." });
        return;
      }
      const data = res.data as { phoneNumber: string; displayNumber: string; status: "pending_approval" };
      toast.success({ description: `Numero ${data.displayNumber} ordinato — in attesa di approvazione Telnyx.` });
      setVoiceDisplayNumber(data.displayNumber);
      setLimits((prev) => ({
        ...prev,
        voiceProvisioningStatus: "pending_approval" as ServiceLimits["voiceProvisioningStatus"],
        voiceDisplayNumber: data.displayNumber,
      }));
    });
  };

  const handleCheckStatus = () => {
    startCheckingStatus(async () => {
      const res = await checkVoiceLineStatus({ companyId });
      if (!res.success) {
        toast.error({ description: ("message" in res ? res.message : null) ?? "Verifica fallita." });
        return;
      }
      const data = res.data as
        | { status: "still_pending"; telnyxStatus: string; phoneNumber: string; displayNumber: string }
        | { status: "activated"; lineId: string; phoneNumber: string; displayNumber: string };
      if (data.status === "still_pending") {
        toast.error({ description: `Numero ancora in attesa. Stato Telnyx: ${data.telnyxStatus}` });
      } else {
        toast.success({ description: `Numero ${data.displayNumber} attivato!` });
        setVoiceDisplayNumber(data.displayNumber);
        setLimits((prev) => ({
          ...prev,
          voiceFeatureEnabled: true,
          voiceProvisioningStatus: "ready" as ServiceLimits["voiceProvisioningStatus"],
          voiceLineRef: data.lineId,
          voiceDisplayNumber: data.displayNumber,
        }));
      }
    });
  };

  const handleAssign = () => {
    startAssigning(async () => {
      const res = await assignAutoscuolaVoiceLine({
        companyId,
        displayNumber: assignDisplayNumber.trim(),
        twilioNumber: assignTwilioNumber.trim(),
        twilioPhoneSid: (assignRoutingMode === "twilio" || assignRoutingMode === "telnyx") ? assignTwilioSid.trim() : undefined,
        routingMode: assignRoutingMode,
      });
      if (!res.success || !res.data) {
        toast.error({ description: (!res.success && res.message) ? res.message : "Assegnazione fallita." });
        return;
      }
      toast.success({ description: "Linea assegnata correttamente." });
      setLimits((prev) => ({
        ...prev,
        voiceFeatureEnabled: true,
        voiceProvisioningStatus: "ready" as ServiceLimits["voiceProvisioningStatus"],
        voiceLineRef: res.data!.lineId,
      }));
      setAssignDisplayNumber("");
      setAssignTwilioNumber("");
      setAssignTwilioSid("");
    });
  };

  const handleUnassign = () => {
    startUnassigning(async () => {
      const res = await unassignAutoscuolaVoiceLine({ companyId });
      if (!res.success) {
        toast.error({ description: res.message ?? "Scollegamento fallito." });
        return;
      }
      toast.success({ description: "Linea scollegata." });
      setLimits((prev) => ({
        ...prev,
        voiceFeatureEnabled: false,
        voiceProvisioningStatus: "not_started" as ServiceLimits["voiceProvisioningStatus"],
        voiceLineRef: null,
        voiceAssistantEnabled: false,
        voiceBookingEnabled: false,
      }));
    });
  };

  const persistLimits = async (limitsToPersist: ServiceLimits) => {
    const res = await updateCompanyService({
      companyId,
      serviceKey: "AUTOSCUOLE",
      status,
      // ServiceLimits è JSON: lo schema dell'action accetta qualsiasi valore
      // JSON e tipizza in modo stretto solo le chiavi governate dal backoffice.
      limits: limitsToPersist as BackofficeCompanyLimits,
    });
    if (!res.success) {
      toast.error({ description: res.message ?? "Impossibile aggiornare." });
      return false;
    }
    toast.success({ description: "Autoscuola aggiornata." });
    return true;
  };

  const handleSave = () => {
    startTransition(async () => {
      // Detect TEORIA deactivation: previously enabled (from service.limits)
      // and now disabled (in working `limits`).
      const prevTeoria = Array.isArray(service?.limits?.phasesEnabled)
        ? service.limits.phasesEnabled.includes("TEORIA")
        : false;
      const nextTeoria = teoriaEnabled;

      if (prevTeoria && !nextTeoria) {
        const affected = await getTeoriaAffectedStudents(companyId);
        if (!affected.success) {
          toast.error({
            description: affected.message ?? "Impossibile leggere gli allievi.",
          });
          return;
        }
        if (affected.data.length > 0) {
          // Open the dialog and stop here. The dialog's onConfirm will resume
          // the save flow with the resolutions applied.
          setResolveStudents(affected.data);
          setResolveOpen(true);
          return;
        }
      }

      await persistLimits(limits);
    });
  };

  const handleResolveConfirm = async (resolutions: TeoriaResolution[]) => {
    setIsResolving(true);
    try {
      const res = await deactivateTeoriaWithResolution({
        companyId,
        resolutions,
      });
      if (!res.success) {
        toast.error({
          description: res.message ?? "Impossibile applicare le decisioni.",
        });
        return;
      }
      const ok = await persistLimits(limits);
      if (!ok) return;
      setResolveOpen(false);
      // Refresh seat counter (count never decreases, but resolutions might
      // include AWAITING members so the visible numbers can change).
      getQuizSeatsUsage(companyId).then((u) => {
        if (u.success) setQuizSeatsUsed(u.data.used);
      });
    } finally {
      setIsResolving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* ── Stato servizio ── */}
      <section className="rounded-2xl border border-border bg-white p-5 shadow-[var(--shadow-card)]">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#f2f2f2]">
              <Car className="h-4 w-4 text-[#222222]" />
            </div>
            <div>
              <p className="text-sm font-semibold text-foreground">Servizio Autoscuole</p>
              <p className="text-xs text-muted-foreground">Stato del modulo per questa sede</p>
            </div>
          </div>
          <Select value={status} onValueChange={(value) => setStatus(value as typeof status)}>
            <SelectTrigger className="h-9 w-32">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="active">
                <span className="flex items-center gap-1.5">
                  <CircleCheck className="h-3.5 w-3.5 text-emerald-600" />
                  Attivo
                </span>
              </SelectItem>
              <SelectItem value="disabled">
                <span className="flex items-center gap-1.5">
                  <CircleX className="h-3.5 w-3.5 text-red-500" />
                  Disattivo
                </span>
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
      </section>

      {/* ── Modalità app ── */}
      <section className="rounded-2xl border border-border bg-white p-5 shadow-[var(--shadow-card)]">
        <div className="flex items-center gap-2.5 mb-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#f2f2f2]">
            <Phone className="h-4 w-4 text-[#222222]" />
          </div>
          <div>
            <p className="text-sm font-semibold text-foreground">Modalità app</p>
            <p className="text-xs text-muted-foreground">
              Definisce cosa vede l&apos;autoscuola nella web app.
            </p>
          </div>
        </div>
        <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-border bg-white px-3 py-2.5 hover:bg-gray-50/60">
          <div>
            <p className="text-sm font-medium text-foreground">Solo Segretaria</p>
            <p className="text-xs text-muted-foreground">
              La web app mostra solo l&apos;area Segretaria e le sue impostazioni
              (niente Agenda/Allievi/Rinnovi). Richiede la Segretaria attiva.
            </p>
          </div>
          <Checkbox
            checked={secretaryOnly}
            onCheckedChange={(checked) =>
              setLimits((prev) => ({ ...prev, secretaryOnly: Boolean(checked) }))
            }
          />
        </label>
        {secretaryOnly && !voiceFeatureEnabled && (
          <p className="mt-2 text-xs text-amber-600">
            Attenzione: la Segretaria non è ancora attiva su questa autoscuola —
            attivala qui sotto, altrimenti l&apos;utente vedrà la schermata
            &quot;Segretaria non attiva&quot;.
          </p>
        )}
        <label className="mt-2 flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-border bg-white px-3 py-2.5 hover:bg-gray-50/60">
          <div>
            <p className="text-sm font-medium text-foreground">Consorzio</p>
            <p className="text-xs text-muted-foreground">
              La company è un consorzio di autoscuole (mezzi pesanti condivisi):
              la web app mostra Agenda | Autoscuole | Fatturazione e i prezzi
              verso le consorziate. Incompatibile con &quot;Solo Segretaria&quot;.
            </p>
          </div>
          <Checkbox
            checked={isConsortiumMode}
            onCheckedChange={(checked) =>
              setLimits((prev) => ({
                ...prev,
                accountKind: checked ? "consorzio" : undefined,
                // Modalità mutuamente esclusive
                secretaryOnly: checked ? false : prev.secretaryOnly,
              }))
            }
          />
        </label>
        {isConsortiumMode && secretaryOnly && (
          <p className="mt-2 text-xs text-amber-600">
            &quot;Consorzio&quot; e &quot;Solo Segretaria&quot; non possono essere attivi insieme.
          </p>
        )}
      </section>

      {/* ── Segretaria vocale AI ── */}
      <section className="rounded-2xl border border-border bg-white p-5 shadow-[var(--shadow-card)]">
        <div className="flex items-center gap-2.5 mb-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#f2f2f2]">
            <Phone className="h-4 w-4 text-[#222222]" />
          </div>
          <div>
            <p className="text-sm font-semibold text-foreground">Segretaria Vocale AI</p>
            <p className="text-xs text-muted-foreground">Gestione linea telefonica e voice AI</p>
          </div>
        </div>

        <div className="space-y-4">
          {voiceProvisioningStatus === "ready" ? (
            /* ── Active line ── */
            <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/60 px-4 py-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-100">
                  <Phone className="h-3.5 w-3.5 text-emerald-700" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-emerald-700">Linea attiva</p>
                  {voiceDisplayNumber && (
                    <p className="font-mono text-xs text-emerald-700">{voiceDisplayNumber}</p>
                  )}
                  <p className="font-mono text-[10px] text-muted-foreground break-all">{voiceLineRef}</p>
                </div>
              </div>
              <Button
                size="sm"
                variant="secondary"
                className="shrink-0 gap-1.5 text-xs"
                onClick={handleUnassign}
                disabled={isUnassigning}
              >
                {isUnassigning ? (
                  <LoadingDots />
                ) : (
                  <>
                    <PhoneOff className="h-3 w-3" />
                    Scollega
                  </>
                )}
              </Button>
            </div>
          ) : voiceProvisioningStatus === "pending_approval" ? (
            /* ── Pending regulatory approval ── */
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/60 px-4 py-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-100">
                    <Phone className="h-3.5 w-3.5 text-amber-700" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-amber-700">In attesa di approvazione</p>
                    {voiceDisplayNumber && (
                      <p className="font-mono text-xs text-amber-700">{voiceDisplayNumber}</p>
                    )}
                    <p className="text-[11px] text-amber-600/80 mt-0.5">Il numero è stato ordinato su Telnyx e richiede approvazione regolatoria.</p>
                  </div>
                </div>
              </div>
              <Button
                className="w-full gap-2"
                variant="secondary"
                onClick={handleCheckStatus}
                disabled={isCheckingStatus}
              >
                {isCheckingStatus ? (
                  <LoadingDots />
                ) : (
                  <>
                    <CircleCheck className="h-4 w-4" />
                    Verifica stato numero
                  </>
                )}
              </Button>
            </div>
          ) : (
            /* ── No line: auto-provision + manual fallback ── */
            <div className="space-y-3">
              {/* Auto-provision button */}
              <Button
                className="w-full gap-2"
                onClick={handleProvision}
                disabled={isProvisioning}
              >
                {isProvisioning ? (
                  <LoadingDots />
                ) : (
                  <>
                    <Phone className="h-4 w-4" />
                    Acquista nuovo numero
                  </>
                )}
              </Button>
              {isProvisioning && (
                <p className="text-center text-[11px] text-muted-foreground">
                  Acquisto numero italiano su Telnyx...
                </p>
              )}

              {/* Manual fallback */}
              <button
                type="button"
                onClick={() => setShowManualForm((v) => !v)}
                className="w-full cursor-pointer text-center text-[11px] text-muted-foreground hover:text-foreground transition-colors"
              >
                {showManualForm ? "Nascondi form manuale" : "Oppure assegna un numero già acquistato..."}
              </button>
              {showManualForm && (
                <div className="space-y-3 rounded-xl border border-border bg-gray-50/50 p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.15em] text-muted-foreground">
                    Assegna linea manualmente
                  </p>
                  <div className="flex rounded-full bg-white p-[3px] text-xs shadow-clay-sink">
                    {(["sip", "telnyx", "twilio"] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setAssignRoutingMode(mode)}
                        className={cn(
                          "flex-1 cursor-pointer rounded-full px-3 py-1.5 font-medium transition-colors duration-200",
                          assignRoutingMode === mode
                            ? "bg-[#1e1e1e] text-white shadow-clay-ink-sm"
                            : "text-muted-foreground hover:text-foreground",
                        )}
                      >
                        {mode === "sip" ? "SIP / Messagenet" : mode === "telnyx" ? "Telnyx" : "Twilio diretto"}
                      </button>
                    ))}
                  </div>
                  <Input
                    value={assignDisplayNumber}
                    placeholder="Numero display (es. +39 02 1234567)"
                    onChange={(e) => setAssignDisplayNumber(e.target.value)}
                  />
                  <Input
                    value={assignTwilioNumber}
                    placeholder="Numero E.164 (es. +390212345678)"
                    onChange={(e) => setAssignTwilioNumber(e.target.value)}
                  />
                  {(assignRoutingMode === "twilio" || assignRoutingMode === "telnyx") && (
                    <Input
                      value={assignTwilioSid}
                      placeholder={assignRoutingMode === "telnyx" ? "Telnyx Phone ID" : "Twilio Phone SID (PNxxx...)"}
                      onChange={(e) => setAssignTwilioSid(e.target.value)}
                    />
                  )}
                  <Button
                    size="sm"
                    className="w-full"
                    onClick={handleAssign}
                    loading={isAssigning}
                    disabled={
                      !assignDisplayNumber.trim() ||
                      !assignTwilioNumber.trim() ||
                      ((assignRoutingMode === "twilio" || assignRoutingMode === "telnyx") && !assignTwilioSid.trim())
                    }
                  >
                    Assegna linea
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* ── Allievi invitati ── */}
      <section className="rounded-2xl border border-border bg-white p-5 shadow-[var(--shadow-card)]">
        <div className="flex items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#f2f2f2]">
              <Smartphone className="h-4 w-4 text-[#222222]" />
            </div>
            <div className="flex items-center gap-2">
              <p className="text-sm font-semibold text-foreground">Allievi invitati</p>
              {students && students.length > 0 && (
                <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
                  {students.length}
                </span>
              )}
            </div>
          </div>
          <div className="flex gap-1">
            {(["all", "android", "ios"] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setPlatformFilter(f)}
                className={cn(
                  "cursor-pointer rounded-full px-2.5 py-1 text-[10px] font-semibold transition-colors",
                  platformFilter === f
                    ? f === "android"
                      ? "bg-green-600 text-white"
                      : "bg-foreground text-background"
                    : "bg-gray-100 text-muted-foreground hover:bg-gray-200"
                )}
              >
                {f === "all" ? "Tutti" : f === "android" ? "Android" : "iOS"}
              </button>
            ))}
          </div>
        </div>

        {studentsLoading ? (
          <div className="flex items-center gap-2 py-4 text-xs text-muted-foreground">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Caricamento...
          </div>
        ) : !students || students.length === 0 ? (
          <p className="py-3 text-center text-xs text-muted-foreground">Nessun allievo invitato.</p>
        ) : filteredStudents.length === 0 ? (
          <p className="py-3 text-center text-xs text-muted-foreground">Nessun allievo con questa piattaforma.</p>
        ) : (
          <div className="max-h-56 overflow-y-auto rounded-xl border border-border">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-border bg-gray-50/80 text-left text-muted-foreground">
                  <th className="px-3 py-2 font-medium">Email</th>
                  <th className="px-3 py-2 font-medium">Piattaforma</th>
                  <th className="px-3 py-2 font-medium">Stato</th>
                </tr>
              </thead>
              <tbody>
                {filteredStudents.map((student) => (
                  <tr key={student.id} className="border-b border-border/50 last:border-0">
                    <td className="px-3 py-2 text-foreground">{student.email}</td>
                    <td className="px-3 py-2">
                      {student.platform === "ios" ? (
                        <span className="rounded-full bg-[#f2f2f2] px-2 py-0.5 text-[10px] font-semibold text-[#222222]">iOS</span>
                      ) : student.platform === "android" ? (
                        <span className="rounded-full bg-green-100 px-2 py-0.5 text-[10px] font-semibold text-green-700">Android</span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <span className={cn(
                        "text-xs font-medium",
                        student.status === "accepted"
                          ? "text-emerald-600"
                          : student.status === "pending"
                          ? "text-amber-600"
                          : "text-muted-foreground"
                      )}>
                        {student.status === "accepted" ? "Attivo" : student.status === "pending" ? "In attesa" : student.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* ── Fasi attive del percorso ── */}
      <section className="rounded-2xl border border-border bg-white p-5 shadow-[var(--shadow-card)]">
        <div className="flex items-center gap-2.5 mb-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#f2f2f2]">
            <Layers className="h-4 w-4 text-[#222222]" />
          </div>
          <div>
            <p className="text-sm font-semibold text-foreground">Fasi attive del percorso</p>
            <p className="text-xs text-muted-foreground">
              Scegli quali fasi del percorso allievo questa autoscuola offre. Almeno una deve essere attiva.
            </p>
          </div>
        </div>
        <div className="space-y-2">
          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-border bg-white px-3 py-2.5 hover:bg-gray-50/60">
            <div>
              <p className="text-sm font-medium text-foreground">Teoria</p>
              <p className="text-xs text-muted-foreground">
                Allievi possono fare quiz teoria. Abilita la gestione licenze qui sotto.
              </p>
            </div>
            <Checkbox
              checked={teoriaEnabled}
              onCheckedChange={(checked) => togglePhase("TEORIA", Boolean(checked))}
            />
          </label>
          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-border bg-white px-3 py-2.5 hover:bg-gray-50/60">
            <div>
              <p className="text-sm font-medium text-foreground">Pratica</p>
              <p className="text-xs text-muted-foreground">
                Allievi possono prenotare guide. Comportamento di default.
              </p>
            </div>
            <Checkbox
              checked={praticaEnabled}
              onCheckedChange={(checked) => togglePhase("PRATICA", Boolean(checked))}
            />
          </label>
        </div>
        <label className="mt-2 flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-border bg-white px-3 py-2.5 hover:bg-gray-50/60">
          <div>
            <p className="text-sm font-medium text-foreground">Reglo Aula</p>
            <p className="text-xs text-muted-foreground">
              Lezioni di teoria in aula: slide + quiz live (QR). Vedi docs/features/reglo-aula.md.
            </p>
          </div>
          <Checkbox
            checked={aulaEnabled}
            onCheckedChange={(checked) =>
              setLimits((prev) => ({ ...prev, aulaEnabled: Boolean(checked) }))
            }
          />
        </label>
      </section>

      {/* ── Reglo Road (REG-638): guida in diretta, nasce spento ── */}
      <section className="rounded-2xl border border-border bg-white p-5 shadow-[var(--shadow-card)]">
        <div className="flex items-center gap-2.5 mb-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gray-100">
            <Navigation className="h-4 w-4 text-gray-900" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-foreground">Reglo Road</p>
            <p className="text-xs text-muted-foreground">
              Guida in diretta: GPS e segnalazioni dal telefono dell&apos;istruttore, mappa dal vivo in web app.
            </p>
          </div>
        </div>
        <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-xl border border-border bg-white px-3 py-2.5 hover:bg-gray-50/60">
          <div className="min-w-0">
            <p className="text-sm font-medium text-foreground">Modulo attivo</p>
            <p className="text-xs text-muted-foreground">
              {roadEnabled
                ? "Istruttori e titolare vedono Road. Si applica con «Salva modifiche»."
                : "Spento: nessuno vede Road in app né in web."}
            </p>
          </div>
          <Checkbox
            checked={roadEnabled}
            onCheckedChange={(checked) =>
              setLimits((prev) => ({ ...prev, roadEnabled: Boolean(checked) }))
            }
          />
        </label>
      </section>

      {/* ── Reglo Gestionale (REG-961): fascicolo, cassa, Motorizzazione. Nasce spento ── */}
      <BackofficeGestionaleCard
        enabled={gestionaleEnabled}
        onChange={(next) => setLimits((prev) => ({ ...prev, gestionaleEnabled: next }))}
        existingStudents={gestionaleExistingStudents}
        onExistingStudentsChange={(next) => setLimits((prev) => ({ ...prev, gestionaleExistingStudents: next }))}
      />

      {/* ── Quiz Teoria — Gestione licenze (visibile solo se TEORIA è attiva) ── */}
      {teoriaEnabled && (
        <section className="rounded-2xl border border-border bg-white p-5 shadow-[var(--shadow-card)]">
          <div className="flex items-center justify-between gap-3 mb-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50">
                <GraduationCap className="h-4 w-4 text-emerald-600" />
              </div>
              <div>
                <p className="text-sm font-semibold text-foreground">Quiz Teoria — Gestione licenze</p>
                <p className="text-xs text-muted-foreground">
                  Numero di posti allievo acquistati. I posti sono nominali e si consumano a vita.
                </p>
              </div>
            </div>
          </div>
          <div className="flex items-end gap-3">
            <div className="flex-1">
              <label className="mb-1.5 block text-xs font-medium uppercase tracking-[0.12em] text-muted-foreground">
                Posti acquistati
              </label>
              <Input
                type="number"
                min={0}
                step={1}
                value={String(quizSeats)}
                onChange={(e) => {
                  const raw = e.target.value;
                  const n = raw === "" ? 0 : Math.max(0, Math.floor(Number(raw)));
                  setLimits((prev) => ({
                    ...prev,
                    quizSeats: Number.isFinite(n) ? n : 0,
                  }));
                }}
                className="h-9 w-32"
              />
            </div>
            <div className="mb-1 flex-1 text-right">
              <p className="text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
                Posti usati
              </p>
              <p
                className={cn(
                  "text-base font-semibold tabular-nums",
                  quizSeatsUsed !== null && quizSeatsUsed > quizSeats
                    ? "text-red-600"
                    : "text-foreground",
                )}
              >
                {quizSeatsUsed ?? "—"} <span className="text-muted-foreground">/ {quizSeats}</span>
              </p>
            </div>
          </div>
          {quizSeatsUsed !== null && quizSeatsUsed > quizSeats && (
            <p className="mt-2 text-xs text-red-600">
              Attenzione: i posti usati superano la soglia. Gli allievi già attivi mantengono la licenza, ma nuove assegnazioni saranno bloccate.
            </p>
          )}
          <p className="mt-3 text-[11px] text-muted-foreground">
            Chi si registra dall&apos;app parte da{" "}
            <strong>
              {signupStartPhase === "TEORIA" ? "Teoria" : signupStartPhase === "PRATICA" ? "Foglio rosa" : "In attesa"}
            </strong>
            : si sceglie dalla web app del titolare.
          </p>
        </section>
      )}

      {/* ── Save ── */}
      <Button onClick={handleSave} disabled={isPending} className="w-full">
        {isPending ? "Salvataggio..." : "Salva modifiche"}
      </Button>

      <BackofficeResolveTeoriaDeactivationDialog
        open={resolveOpen}
        onOpenChange={setResolveOpen}
        companyName={companyName}
        students={resolveStudents}
        isSubmitting={isResolving}
        onConfirm={handleResolveConfirm}
      />
    </div>
  );
}

/* ─────────────────────────────────────────────────────────────
   Main page: autoscuole list
   ───────────────────────────────────────────────────────────── */

export default function BackofficeCompaniesPage({
  companies,
}: {
  companies: BackofficeCompanyRow[];
}) {
  const toast = useFeedbackToast();
  const [query, setQuery] = useState("");
  const router = useRouter();
  const [selected, setSelected] = useState<BackofficeCompanyRow | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [docsCompany, setDocsCompany] = useState<{ id: string; name: string } | null>(null);
  const [planCompany, setPlanCompany] = useState<{ id: string; name: string } | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [impersonatingId, setImpersonatingId] = useState<string | null>(null);
  const [localCompanies, setLocalCompanies] = useState(companies);

  const handleImpersonate = async (company: BackofficeCompanyRow) => {
    setImpersonatingId(company.id);
    // In caso di successo l'action redirige (naviga via) e non ritorna qui.
    const res = await impersonateCompany(company.id);
    setImpersonatingId(null);
    if (res && !res.success) {
      toast.error({ description: res.message ?? "Impossibile accedere come titolare." });
    }
  };

  const handleDelete = async (company: BackofficeCompanyRow) => {
    if (!window.confirm(`Eliminare definitivamente "${company.name}"?\n\nTutti i dati associati (allievi, istruttori, appuntamenti, pagamenti) verranno cancellati irreversibilmente.`)) return;
    setDeletingId(company.id);
    const res = await deleteCompany(company.id);
    setDeletingId(null);
    if (!res.success) {
      toast.error({ description: res.message ?? "Errore durante l'eliminazione." });
      return;
    }
    toast.success({ description: `"${company.name}" eliminata.` });
    setLocalCompanies((prev) => prev.filter((c) => c.id !== company.id));
  };

  /**
   * Le autoscuole **consorziate** stanno fuori dalla lista per default.
   *
   * In produzione un solo consorzio ne porta decine: mescolate alle
   * autoscuole clienti inondano la lista e la rendono inservibile. La via
   * normale per vederle è entrare nel consorzio (drill-down), dove c'è la
   * loro tabella con lo stato di Reglo, l'accesso del titolare e gli inviti.
   *
   * Restano però raggiungibili con l'interruttore qui sotto, e non è un
   * vezzo: cinque cose si fanno **solo** da questa lista — linea vocale,
   * Piano, Documenti, "accedi come titolare" ed elimina. Nasconderle e basta
   * avrebbe tolto quelle cinque possibilità su una consorziata con Reglo.
   */
  const [showAffiliates, setShowAffiliates] = useState(false);

  /** Id consorzio → nome, per l'etichetta "Consorziata di …" sulle righe. */
  const consorzioNameById = useMemo(
    () =>
      new Map(
        localCompanies
          .filter((company) => isConsortium(company.services))
          .map((company) => [company.id, company.name] as const),
      ),
    [localCompanies],
  );

  const affiliatesCount = useMemo(
    () => localCompanies.filter((company) => affiliateConsorzioId(company.services)).length,
    [localCompanies],
  );

  /**
   * Le righe su cui vive la pagina: anche i contatori in cima guardano
   * queste, così i numeri e la tabella raccontano sempre la stessa cosa.
   */
  const visible = useMemo(
    () =>
      showAffiliates
        ? localCompanies
        : localCompanies.filter((company) => !affiliateConsorzioId(company.services)),
    [localCompanies, showAffiliates],
  );

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return visible;
    return visible.filter((company) =>
      company.name.toLowerCase().includes(term),
    );
  }, [visible, query]);

  const totalStudents = visible.reduce((sum, c) => sum + c.androidStudents + c.iosStudents, 0);

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 pb-10 pt-8 lg:px-6">
      {/* ── Header ── */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-semibold text-foreground">Autoscuole</h1>
            <span className="rounded-full bg-[#f2f2f2] px-2.5 py-0.5 text-xs font-semibold text-[#222222]">
              {visible.length}
            </span>
            {!showAffiliates && affiliatesCount > 0 && (
              <span className="text-xs font-medium text-muted-foreground">
                + {affiliatesCount} consorziate
              </span>
            )}
          </div>
          <p className="text-sm text-muted-foreground">
            Gestisci le autoscuole registrate su Reglo, i servizi attivi e le linee vocali.
          </p>
        </div>
      </div>

      {/* ── Coda del Portale (REG-882 piano 018): compare solo se ha qualcosa da dire ── */}
      <BackofficePortaleCoda />

      {/* ── Stats ── */}
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <div className="rounded-2xl border border-border bg-white p-3 shadow-[var(--shadow-card)] sm:p-5">
          <div className="flex items-center gap-3">
            <div className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl sm:flex bg-[#f2f2f2]">
              <GraduationCap className="h-5 w-5 text-[#222222]" />
            </div>
            <div>
              <p className="text-2xl font-semibold text-foreground">{visible.length}</p>
              <p className="text-[11px] leading-tight text-muted-foreground sm:text-xs">Autoscuole</p>
            </div>
          </div>
        </div>
        <div className="rounded-2xl border border-border bg-white p-3 shadow-[var(--shadow-card)] sm:p-5">
          <div className="flex items-center gap-3">
            <div className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl sm:flex bg-[#f2f2f2]">
              <Smartphone className="h-5 w-5 text-[#222222]" />
            </div>
            <div>
              <p className="text-2xl font-semibold text-foreground">{totalStudents}</p>
              <p className="text-[11px] leading-tight text-muted-foreground sm:text-xs">Allievi su app</p>
            </div>
          </div>
        </div>
        <div className="rounded-2xl border border-border bg-white p-3 shadow-[var(--shadow-card)] sm:p-5">
          <div className="flex items-center gap-3">
            <div className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl sm:flex bg-emerald-50">
              <Phone className="h-5 w-5 text-emerald-600" />
            </div>
            <div>
              <p className="text-2xl font-semibold text-foreground">
                {visible.filter((c) =>
                  c.services.some((s) => s.limits?.voiceProvisioningStatus === "ready")
                ).length}
              </p>
              <p className="text-[11px] leading-tight text-muted-foreground sm:text-xs">Linee vocali attive</p>
            </div>
          </div>
        </div>
      </div>

      {/* ── Search ── */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full sm:max-w-sm sm:flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Cerca autoscuola..."
            className="pl-9"
          />
        </div>
        {affiliatesCount > 0 && (
          <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-border bg-white px-3 py-2 hover:bg-gray-50/60">
            <Checkbox
              checked={showAffiliates}
              onCheckedChange={(checked) => setShowAffiliates(checked === true)}
            />
            <span className="text-sm font-medium text-foreground">
              Mostra anche le consorziate
            </span>
            <span className="rounded-full bg-[#f2f2f2] px-2 py-0.5 text-[11px] font-semibold text-[#222222]">
              {affiliatesCount}
            </span>
          </label>
        )}
      </div>

      {/* ── Table ── */}
      <div className="rounded-2xl border border-border bg-white shadow-[var(--shadow-card)]">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Autoscuola</TableHead>
              <TableHead className="hidden md:table-cell">Registrata il</TableHead>
              <TableHead>Stato</TableHead>
              <TableHead className="hidden md:table-cell">Allievi</TableHead>
              <TableHead className="hidden md:table-cell">Voce AI</TableHead>
              <TableHead className="hidden text-right md:table-cell">Azioni</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.length ? (
              filtered.map((company) => {
                const autoscuoleService = company.services.find((s) => s.key === "AUTOSCUOLE");
                const isActive = autoscuoleService?.status === "active";
                const hasVoice = autoscuoleService?.limits?.voiceProvisioningStatus === "ready";
                const studentCount = company.androidStudents + company.iosStudents;
                const consorzio = isConsortium(company.services);
                const consorzioDiId = affiliateConsorzioId(company.services);
                const consorzioDi = consorzioDiId ? consorzioNameById.get(consorzioDiId) : null;
                const openConsorzio = () => router.push(`/it/backoffice/consorzi/${company.id}`);

                return (
                  <TableRow
                    key={company.id}
                    // La riga di un consorzio porta altrove, quindi lo dice:
                    // sfondo appena diverso e freccia in fondo. Prima era
                    // identica alle altre e nessuno immaginava di cliccarla.
                    className={cn(
                      "group cursor-pointer",
                      consorzio ? "bg-[#fbfbfd] hover:bg-[#f4f4f8]" : "hover:bg-gray-50/50",
                    )}
                    onClick={() => {
                      // Un CONSORZIO ha una pagina sua: il drawer del servizio
                      // non basta più, servono le sue autoscuole consorziate
                      // (REG-454). Le altre company restano col drawer.
                      if (consorzio) {
                        openConsorzio();
                        return;
                      }
                      setSelected(company);
                      setDrawerOpen(true);
                    }}
                  >
                    <TableCell className="whitespace-normal md:whitespace-nowrap">
                      <div className="flex items-center gap-2.5">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#f2f2f2] text-xs font-bold text-[#222222]">
                          {company.name.charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span className="font-medium text-foreground [overflow-wrap:anywhere]">{company.name}</span>
                            {consorzio && (
                              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#f2f2f2] px-2 py-0.5 text-[10px] font-semibold text-[#222222]">
                                <Layers className="h-3 w-3" />
                                Consorzio
                              </span>
                            )}
                          </div>
                          {consorzioDiId && (
                            <span className="mt-px flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
                              <Building2 className="h-3 w-3 shrink-0" />
                              Consorziata di {consorzioDi ?? "un consorzio"}
                            </span>
                          )}
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="hidden text-muted-foreground md:table-cell">
                      {new Date(company.createdAt).toLocaleDateString("it-IT", {
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                      })}
                    </TableCell>
                    <TableCell>
                      {company.maintenanceScope ? (
                        // REG-773: in manutenzione vince su Attivo/Disattivo.
                        <div className="flex items-center gap-2">
                          <Image
                            src="/images/3d/barriera-riga-3d.png"
                            alt=""
                            width={26}
                            height={26}
                            className="size-[26px] shrink-0 select-none object-contain"
                          />
                          <div className="min-w-0 leading-tight">
                            <span className="block text-[13px] font-semibold text-foreground">In manutenzione</span>
                            <span className="block text-[12px] font-medium text-muted-foreground">
                              {company.maintenanceSince
                                ? `dal ${new Date(company.maintenanceSince).toLocaleDateString("it-IT", { day: "numeric", month: "short" })} · `
                                : ""}
                              {company.maintenanceScope === "EVERYONE" ? "tutti" : "solo titolare"}
                            </span>
                          </div>
                        </div>
                      ) : isActive ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                          Attivo
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
                          <span className="h-1.5 w-1.5 rounded-full bg-gray-400" />
                          Disattivo
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="hidden md:table-cell">
                      {studentCount > 0 ? (
                        <div className="flex items-center gap-1.5">
                          {company.androidStudents > 0 && (
                            <span className="rounded-full bg-green-100 px-2 py-0.5 text-[10px] font-semibold text-green-700">
                              {company.androidStudents} And
                            </span>
                          )}
                          {company.iosStudents > 0 && (
                            <span className="rounded-full bg-[#f2f2f2] px-2 py-0.5 text-[10px] font-semibold text-[#222222]">
                              {company.iosStudents} iOS
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell className="hidden md:table-cell">
                      {hasVoice ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#f0f0f0] px-2 py-0.5 text-[10px] font-semibold text-[#111111]">
                          <Phone className="h-3 w-3" />
                          Attiva
                        </span>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell className="hidden text-right md:table-cell">
                      <div className="flex items-center justify-end gap-2" onClick={(e) => e.stopPropagation()}>
                        {consorzio && (
                          <Button size="sm" variant="secondary" onClick={openConsorzio}>
                            Apri scheda
                            <ChevronRight className="ml-1 h-3.5 w-3.5" />
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setSelected(company);
                            setDrawerOpen(true);
                          }}
                        >
                          Gestisci
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          title="Accedi come titolare"
                          onClick={() => handleImpersonate(company)}
                          disabled={impersonatingId === company.id}
                        >
                          {impersonatingId === company.id ? (
                            <LoadingDots className="scale-[0.6]" />
                          ) : (
                            <LogIn className="h-3.5 w-3.5" />
                          )}
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          title="Documenti (contratto, fatture)"
                          onClick={() => setDocsCompany({ id: company.id, name: company.name })}
                        >
                          <FileText className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          title="Piano (abbonamento)"
                          onClick={() => setPlanCompany({ id: company.id, name: company.name })}
                        >
                          <CreditCard className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          className="text-red-500 hover:bg-red-50 hover:text-red-600"
                          onClick={() => handleDelete(company)}
                          disabled={deletingId === company.id}
                        >
                          {deletingId === company.id ? (
                            <LoadingDots className="scale-[0.6]" />
                          ) : (
                            <Trash2 className="h-3.5 w-3.5" />
                          )}
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })
            ) : (
              <TableRow>
                <TableCell colSpan={6} className="py-12 text-center text-sm text-muted-foreground">
                  Nessuna autoscuola trovata.
                  {!showAffiliates && affiliatesCount > 0 && (
                    <>
                      {" "}
                      Le {affiliatesCount} consorziate sono nascoste: accendi
                      &quot;Mostra anche le consorziate&quot; o aprile dal loro consorzio.
                    </>
                  )}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {/* ── Drawer ── */}
      <Drawer open={drawerOpen} onOpenChange={setDrawerOpen} direction="right">
        <DrawerContent className="data-[vaul-drawer-direction=right]:w-[min(100vw,600px)] data-[vaul-drawer-direction=right]:sm:max-w-xl h-full">
          <DrawerHeader className="border-b border-border bg-white">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#f2f2f2] text-sm font-bold text-[#222222]">
                {(selected?.name ?? "A").charAt(0).toUpperCase()}
              </div>
              <div>
                <DrawerTitle>{selected?.name ?? "Autoscuola"}</DrawerTitle>
                <DrawerDescription>Gestisci servizi e configurazione</DrawerDescription>
              </div>
            </div>
          </DrawerHeader>
          <div className="flex-1 overflow-y-auto bg-gray-50/50 p-6">
            {selected && (
              <div className="mb-6">
                <BackofficeMaintenanceSection
                  key={`maintenance-${selected.id}`}
                  companyId={selected.id}
                  companyName={selected.name}
                  initial={{
                    scope: selected.maintenanceScope ?? null,
                    since: selected.maintenanceSince ?? null,
                  }}
                  onChanged={(next: MaintenanceState) => {
                    const patch = { maintenanceScope: next.scope, maintenanceSince: next.since };
                    setLocalCompanies((rows) =>
                      rows.map((row) => (row.id === selected.id ? { ...row, ...patch } : row)),
                    );
                    setSelected((row) => (row ? { ...row, ...patch } : row));
                  }}
                />
              </div>
            )}
            {selected && (
              <AutoscuolaDrawerContent
                key={selected.id}
                companyId={selected.id}
                companyName={selected.name}
                service={selected.services.find((s) => s.key === "AUTOSCUOLE")}
              />
            )}
          </div>
          <DrawerFooter className="border-t border-border bg-white">
            <DrawerClose asChild>
              <Button variant="secondary">Chiudi</Button>
            </DrawerClose>
          </DrawerFooter>
        </DrawerContent>
      </Drawer>

      {/* ── Documenti (contratto, fatture, altro) ── */}
      <BackofficeCompanyDocumentsDialog
        company={docsCompany}
        onOpenChange={(open) => !open && setDocsCompany(null)}
      />

      {/* ── Piano (abbonamento) ── */}
      <BackofficeCompanyPlanDialog
        company={planCompany}
        onOpenChange={(open) => !open && setPlanCompany(null)}
      />
    </div>
  );
}
