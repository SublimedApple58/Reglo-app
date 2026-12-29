"use client";

import React from "react";
import { PencilLine, Plus, Save, Trash2 } from "lucide-react";

import { PageWrapper } from "@/components/Layout/PageWrapper";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerContent, DrawerFooter, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Checkbox } from "@/components/animate-ui/radix/checkbox";
import { TokenInput } from "@/components/shared/token-input/token-input";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import {
  createAutoscuolaRule,
  deleteAutoscuolaRule,
  getAutoscuolaCommunications,
  updateAutoscuolaRule,
} from "@/lib/actions/autoscuola-communications.actions";
import { autoscuolaTemplateVariables } from "@/lib/autoscuole/variables";
import { useIsMobile } from "@/hooks/use-mobile";

type Rule = {
  id: string;
  type: string;
  appointmentType: string | null;
  deadlineType?: string | null;
  offsetDays: number;
  channel: string;
  target: string;
  active: boolean;
  template: {
    id: string;
    name: string;
    channel: string;
    subject: string | null;
    body: string;
  };
};

const emptyDraft = () => ({
  type: "APPOINTMENT_BEFORE",
  active: true,
  offsetDays: 7,
  channel: "email",
  target: "student",
  appointmentType: "esame",
  deadlineType: "PINK_SHEET_EXPIRES",
  subject: "",
  body: "",
});

export function AutoscuoleCommunicationsPage({
  tabs,
}: {
  tabs?: React.ReactNode;
} = {}) {
  const toast = useFeedbackToast();
  const isMobile = useIsMobile();
  const [rules, setRules] = React.useState<Rule[]>([]);
  const [loading, setLoading] = React.useState(true);

  const [activeRule, setActiveRule] = React.useState<Rule | null>(null);
  const [isCreating, setIsCreating] = React.useState(false);
  const [ruleDraft, setRuleDraft] = React.useState(emptyDraft);

  const load = React.useCallback(async () => {
    setLoading(true);
    const res = await getAutoscuolaCommunications();
    if (!res.success || !res.data) {
      toast.error({
        description: res.message ?? "Impossibile caricare le comunicazioni.",
      });
      setLoading(false);
      return;
    }
    setRules(res.data.rules as Rule[]);
    setLoading(false);
  }, [toast]);

  React.useEffect(() => {
    load();
  }, [load]);

  return (
    <PageWrapper
      title="Autoscuole"
      subTitle="Comunicazioni automatiche con allievi e staff."
    >
      <div className="relative w-full space-y-5">
        {tabs}

        <section className="glass-panel glass-strong p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-muted-foreground">
                Regole automatiche
              </p>
              <p className="text-sm text-muted-foreground">
                Crea regole personalizzate per esami, guide, scadenze e aggiornamenti pratica.
              </p>
            </div>
            <Button
              className="h-9"
              onClick={() => {
                setIsCreating(true);
                setActiveRule(null);
                setRuleDraft(emptyDraft());
              }}
            >
              <Plus className="mr-2 h-4 w-4" />
              Nuova regola
            </Button>
          </div>

          <div className="mt-4 grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(340px,1fr))]">
            {rules.map((rule) => (
              <div key={rule.id} className="glass-card glass-strong flex flex-col gap-3 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-foreground">
                      {rule.type === "CASE_STATUS_CHANGED"
                        ? "Aggiornamento pratica"
                        : rule.type === "CASE_DEADLINE_BEFORE"
                          ? `Scadenza ${
                              rule.deadlineType === "MEDICAL_EXPIRES"
                                ? "visita medica"
                                : "foglio rosa"
                            }`
                          : `Promemoria ${rule.appointmentType ?? "appuntamento"}`}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {rule.type === "CASE_STATUS_CHANGED"
                        ? "Invio immediato quando cambia lo stato pratica."
                        : `${rule.offsetDays} giorni prima`}
                    </p>
                  </div>
                  <Badge variant={rule.active ? "secondary" : "outline"}>
                    {rule.active ? "Attivo" : "Disattivo"}
                  </Badge>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <span className="glass-chip">
                    Canale: {rule.channel === "whatsapp" ? "WHATSAPP" : rule.channel.toUpperCase()}
                  </span>
                  {rule.channel !== "email" ? (
                    // REG-500: testo libero su WhatsApp non parte mai (Meta
                    // accetta solo template approvati fuori dalle 24 ore).
                    <span className="rounded-full bg-[#222222] px-2 py-[3px] text-[11px] font-semibold text-white">
                      Non viene inviato: modifica e passa a Email
                    </span>
                  ) : null}
                  <span className="glass-chip">Target: {rule.target}</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setIsCreating(false);
                      setActiveRule(rule);
                      setRuleDraft({
                        type: rule.type,
                        active: rule.active,
                        offsetDays: rule.offsetDays,
                        // REG-500: una regola WhatsApp si apre già su Email, il
                        // solo canale su cui un testo libero arriva davvero.
                        channel: "email",
                        target: rule.target,
                        appointmentType: rule.appointmentType ?? "",
                        deadlineType: rule.deadlineType ?? "PINK_SHEET_EXPIRES",
                        subject: rule.template.subject ?? "",
                        body: rule.template.body,
                      });
                    }}
                  >
                    <PencilLine className="mr-2 h-4 w-4" />
                    Modifica regola
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={async () => {
                      const res = await deleteAutoscuolaRule(rule.id);
                      if (!res.success) {
                        toast.error({
                          description: res.message ?? "Impossibile eliminare la regola.",
                        });
                        return;
                      }
                      await load();
                    }}
                  >
                    <Trash2 className="mr-2 h-4 w-4" />
                    Elimina
                  </Button>
                </div>
              </div>
            ))}
            {!rules.length && !loading ? (
              <div className="text-sm text-muted-foreground">
                Nessuna regola configurata.
              </div>
            ) : null}
          </div>
        </section>
      </div>

      <Drawer
        open={isCreating || !!activeRule}
        direction={isMobile ? "bottom" : "right"}
        onOpenChange={() => {
          setActiveRule(null);
          setIsCreating(false);
        }}
      >
        <DrawerContent className="data-[vaul-drawer-direction=right]:sm:max-w-lg">
          <DrawerHeader>
            <DrawerTitle>{isCreating ? "Nuova regola" : "Modifica regola"}</DrawerTitle>
          </DrawerHeader>
          <div className="space-y-4 px-4 pb-4 text-sm">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                Tipo regola
              </p>
              <Select
                value={ruleDraft.type}
                onValueChange={(value) =>
                  setRuleDraft((prev) => ({
                    ...prev,
                    type: value,
                    appointmentType: value === "APPOINTMENT_BEFORE" ? "esame" : "",
                    deadlineType:
                      value === "CASE_DEADLINE_BEFORE" ? "PINK_SHEET_EXPIRES" : prev.deadlineType,
                  }))
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="Seleziona il tipo regola" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="APPOINTMENT_BEFORE">Promemoria appuntamento</SelectItem>
                  <SelectItem value="CASE_STATUS_CHANGED">Cambio stato pratica</SelectItem>
                  <SelectItem value="CASE_DEADLINE_BEFORE">Scadenza pratica</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="flex items-center justify-between rounded-2xl border border-white/60 bg-white/70 px-4 py-3">
              <span>Attiva regola</span>
              <Checkbox
                checked={ruleDraft.active}
                onCheckedChange={(checked) =>
                  setRuleDraft((prev) => ({ ...prev, active: Boolean(checked) }))
                }
              />
            </div>

            {ruleDraft.type !== "CASE_STATUS_CHANGED" ? (
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                  Giorni di anticipo
                </p>
                <Input
                  type="number"
                  value={ruleDraft.offsetDays}
                  onChange={(event) =>
                    setRuleDraft((prev) => ({
                      ...prev,
                      offsetDays: Number(event.target.value),
                    }))
                  }
                />
              </div>
            ) : null}

            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                Canale
              </p>
              <Select
                value={ruleDraft.channel}
                onValueChange={(value) => setRuleDraft((prev) => ({ ...prev, channel: value }))}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Seleziona un canale" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="email">Email</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                Target
              </p>
              <Select
                value={ruleDraft.target}
                onValueChange={(value) => setRuleDraft((prev) => ({ ...prev, target: value }))}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Seleziona un target" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="student">Allievo</SelectItem>
                  <SelectItem value="staff">Staff</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {ruleDraft.type === "CASE_DEADLINE_BEFORE" ? (
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                  Tipo scadenza
                </p>
                <Select
                  value={ruleDraft.deadlineType}
                  onValueChange={(value) => setRuleDraft((prev) => ({ ...prev, deadlineType: value }))}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Seleziona tipo scadenza" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="PINK_SHEET_EXPIRES">Foglio rosa</SelectItem>
                    <SelectItem value="MEDICAL_EXPIRES">Visita medica</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            ) : null}

            {ruleDraft.type === "APPOINTMENT_BEFORE" ? (
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                  Tipo appuntamento
                </p>
                <Select
                  value={ruleDraft.appointmentType}
                  onValueChange={(value) => setRuleDraft((prev) => ({ ...prev, appointmentType: value }))}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Seleziona tipo appuntamento" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="guida">Guida</SelectItem>
                    <SelectItem value="esame">Esame</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            ) : null}

            {ruleDraft.channel === "email" ? (
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                  Oggetto
                </p>
                <TokenInput
                  value={ruleDraft.subject}
                  onChange={(value) =>
                    setRuleDraft((prev) => ({ ...prev, subject: value }))
                  }
                  variables={autoscuolaTemplateVariables}
                  placeholder="Oggetto email"
                />
              </div>
            ) : null}

            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                Messaggio
              </p>
              <TokenInput
                value={ruleDraft.body}
                onChange={(value) =>
                  setRuleDraft((prev) => ({ ...prev, body: value }))
                }
                variables={autoscuolaTemplateVariables}
                placeholder="Scrivi il testo del messaggio"
                multiline
              />
            </div>
          </div>
          <DrawerFooter className="border-t border-white/40">
            <Button
              className="w-full"
              onClick={async () => {
                const payload = {
                  active: ruleDraft.active,
                  offsetDays: ruleDraft.offsetDays,
                  channel: ruleDraft.channel as "email" | "whatsapp" | "sms",
                  target: ruleDraft.target as "student" | "staff",
                  appointmentType:
                    ruleDraft.type === "APPOINTMENT_BEFORE" ? ruleDraft.appointmentType || null : null,
                  deadlineType:
                    ruleDraft.type === "CASE_DEADLINE_BEFORE" ? ruleDraft.deadlineType : null,
                  subject: ruleDraft.channel === "email" ? ruleDraft.subject : null,
                  body: ruleDraft.body,
                };

                const res = isCreating
                  ? await createAutoscuolaRule({
                      type: ruleDraft.type as
                        | "APPOINTMENT_BEFORE"
                        | "CASE_STATUS_CHANGED"
                        | "CASE_DEADLINE_BEFORE",
                      ...payload,
                      channel: "email",
                    })
                  : activeRule
                    ? await updateAutoscuolaRule({
                        id: activeRule.id,
                        ...payload,
                      })
                    : null;

                if (!res?.success) {
                  toast.error({
                    description: res?.message ?? "Impossibile salvare la regola.",
                  });
                  return;
                }
                await load();
                setActiveRule(null);
                setIsCreating(false);
              }}
            >
              <Save className="mr-2 h-4 w-4" />
              {isCreating ? "Crea regola" : "Salva regola"}
            </Button>
          </DrawerFooter>
        </DrawerContent>
      </Drawer>
    </PageWrapper>
  );
}
