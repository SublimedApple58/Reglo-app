"use client";

import React from "react";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import {
  CONSORTIUM_LICENSE_CATEGORIES,
  CONSORTIUM_LICENSE_INFO,
  licenseCategoryShort,
  type ConsortiumLicenseCategory,
} from "@/lib/autoscuole/license";
import {
  getConsorzioPricing,
  getConsorzioPricingChangeImpact,
  updateConsorzioPricing,
} from "@/lib/actions/consorzio.actions";
import {
  PricingApplyDialog,
  type PricingImpact,
} from "@/components/pages/Consorzio/PricingApplyDialog";
import type {
  ConsorzioBillingMode,
  ConsorzioPricing,
  LateCancellationMode,
} from "@/lib/consorzio/pricing";
import { cn } from "@/lib/utils";

/**
 * Sub-tab "Prezzi" di Prenotazioni e allievi (solo consorzio) — misure 1:1 dal
 * prototipo Consorzi.html (computed styles): titoli sezione 15/600, descrizioni
 * 14/500 #929292, label campo 14/500 #444, select 49px radius 12 bordo #E6E6E6,
 * badge categoria 30px #F0F0F0 bordo #DEDEDE, input tariffa 230×46 con suffisso
 * "€ / ora" interno. Prezzo guida = durata/60 × tariffa oraria.
 * REG-462: per ogni patente il criterio è "A ore" o "Percorso" (prezzo unico
 * per il percorso completo dell'allievo, guide incluse). Le due cifre sono
 * salvate entrambe, il segmented sceglie quale vale.
 * REG-459: sezione "Esami" con la tariffa fissa per esame (voce "Esame" in
 * Fatturazione e nel riepilogo dell'allievo, distinta dalle guide).
 * Vedi docs/features/consorzio.md.
 */

const CUTOFF_OPTIONS = [12, 24, 48, 72] as const;
const PENALTY_OPTIONS = [25, 50, 75, 100] as const;
const MIN_LEAD_OPTIONS = [0, 2, 4, 6, 8, 12, 24, 48] as const;

type AmountField = "hourlyByCategory" | "courseByCategory";

const MODE_OPTIONS: Array<{ value: ConsorzioBillingMode; label: string }> = [
  { value: "hourly", label: "A ore" },
  { value: "course", label: "Percorso" },
];

// REG-507: il costo dell'assenza può essere una quota del prezzo della guida
// (quindi diverso per categoria) oppure una cifra unica.
const ABSENCE_MODE_OPTIONS: Array<{ value: LateCancellationMode; label: string }> = [
  { value: "percent", label: "Percentuale" },
  { value: "fixed", label: "Importo fisso" },
];

const draftKey = (field: AmountField, category: string) => `${field}:${category}`;

const minLeadLabel = (hours: number): string =>
  hours === 0 ? "Nessun preavviso" : `${hours} ${hours === 1 ? "ora" : "ore"} prima della guida`;

export function ConsorzioPrezziPane() {
  const toast = useFeedbackToast();
  const [loading, setLoading] = React.useState(true);
  const [pricing, setPricing] = React.useState<ConsorzioPricing | null>(null);
  // Draft testuale degli input tariffa (consente campo vuoto durante l'editing).
  const [drafts, setDrafts] = React.useState<Record<string, string>>({});

  /**
   * Le caselle di testo ricostruite dal listino. Gli importi hanno uno stato
   * testuale proprio (si può scrivere "12," mentre si digita), quindi
   * rimettere a posto il listino non basta: vanno riscritte anche queste.
   */
  const draftsFrom = React.useCallback((value: ConsorzioPricing) => {
    const next: Record<string, string> = {};
    for (const category of CONSORTIUM_LICENSE_CATEGORIES) {
      for (const field of ["hourlyByCategory", "courseByCategory"] as const) {
        const amount = value[field][category];
        next[draftKey(field, category)] = amount !== undefined ? String(amount) : "";
      }
    }
    next.examFee = value.examFee !== null ? String(value.examFee) : "";
    next.examFeeTheory = value.examFeeTheory !== null ? String(value.examFeeTheory) : "";
    next.lateCancellationFixedAmount = String(value.lateCancellationFixedAmount);
    return next;
  }, []);

  React.useEffect(() => {
    getConsorzioPricing().then((res) => {
      if (res.success) {
        setPricing(res.data);
        latestRef.current = res.data;
        // Il listino appena letto È quello salvato: senza questo, annullare il
        // primo dialogo non avrebbe niente a cui tornare.
        savedRef.current = res.data;
        setDrafts(draftsFrom(res.data));
      }
      setLoading(false);
    });
  }, [draftsFrom]);

  // Ultimo listino voluto + coda dei salvataggi: ogni invio manda lo stato più
  // recente e parte solo quando il precedente è finito, così due tocchi rapidi
  // (es. A ore → Percorso) non arrivano al server in ordine invertito.
  const latestRef = React.useRef<ConsorzioPricing | null>(null);
  const queueRef = React.useRef<Promise<void>>(Promise.resolve());

  /**
   * "Da quando vale il nuovo prezzo?" — si chiede a **ogni** cambio di tariffa
   * che toccherebbe voci già passate, non una volta sola per visita.
   *
   * Il primo giro teneva la risposta per tutta la sessione: dopo la prima
   * scelta, cambiare una seconda tariffa salvava in silenzio. Bocciato in QA, e
   * a ragione — due ritocchi diversi sono due decisioni diverse.
   *
   * Non serve tenere traccia di cosa è già stato chiesto: la sonda confronta il
   * listino nuovo con quello **già salvato**, quindi riporta sempre e solo la
   * differenza non ancora decisa.
   */
  /** Ultimo listino davvero salvato: serve a rimettere a posto se si annulla. */
  const savedRef = React.useRef<ConsorzioPricing | null>(null);
  const answerRef = React.useRef<((choice: "future" | "past" | null) => void) | null>(null);
  const [impact, setImpact] = React.useState<PricingImpact | null>(null);
  const [applyOpen, setApplyOpen] = React.useState(false);
  const [applySaving, setApplySaving] = React.useState(false);

  const send = React.useCallback(async () => {
    const next = latestRef.current;
    if (!next) return;
    const amounts = (field: AmountField) =>
      Object.fromEntries(
        CONSORTIUM_LICENSE_CATEGORIES.map((category) => [category, next[field][category] ?? null]),
      ) as Record<ConsortiumLicenseCategory, number | null>;
    const payload = {
      hourlyByCategory: amounts("hourlyByCategory"),
      courseByCategory: amounts("courseByCategory"),
      billingModeByCategory: Object.fromEntries(
        CONSORTIUM_LICENSE_CATEGORIES.map((category) => [
          category,
          next.billingModeByCategory[category] ?? "hourly",
        ]),
      ) as Record<ConsortiumLicenseCategory, ConsorzioBillingMode>,
      examFee: next.examFee,
      examFeeTheory: next.examFeeTheory,
      lateCancellationCutoffHours: next.lateCancellationCutoffHours,
      lateCancellationPenaltyPct: next.lateCancellationPenaltyPct,
      lateCancellationMode: next.lateCancellationMode,
      lateCancellationFixedAmount: next.lateCancellationFixedAmount,
      guideRequestMinLeadHours: next.guideRequestMinLeadHours,
    };

    // Si guarda se QUESTO cambio riscriverebbe qualcosa di già passato. La
    // sonda parte dal listino salvato, quindi vede solo ciò che è nuovo.
    let applyTo: "future" | "past" = "past";
    const probe = await getConsorzioPricingChangeImpact(payload);
    if (
      probe.success &&
      probe.data.total > 0 &&
      (probe.data.changes.length > 0 || probe.data.modeChanged)
    ) {
      setImpact(probe.data);
      setApplyOpen(true);
      const choice = await new Promise<"future" | "past" | null>((resolve) => {
        answerRef.current = resolve;
      });
      answerRef.current = null;
      setApplyOpen(false);
      setApplySaving(false);
      if (choice === null) {
        // Annullato: il campo torna al valore salvato, altrimenti resterebbe a
        // schermo una cifra che il database non ha.
        const restored = savedRef.current;
        if (restored) {
          latestRef.current = restored;
          setPricing(restored);
          setDrafts(draftsFrom(restored));
        }
        return;
      }
      applyTo = choice;
    }

    const res = await updateConsorzioPricing({ ...payload, applyTo });
    if (!res.success) {
      toast.error({ description: res.message });
      return;
    }
    savedRef.current = next;
  }, [toast, draftsFrom]);

  /** Applica una modifica al listino più recente e la mette in coda di salvataggio. */
  const persist = React.useCallback(
    (update: (current: ConsorzioPricing) => ConsorzioPricing) => {
      const current = latestRef.current;
      if (!current) return;
      const next = update(current);
      latestRef.current = next;
      setPricing(next);
      queueRef.current = queueRef.current.then(send, send);
    },
    [send],
  );

  const commitAmount = (field: AmountField, category: ConsortiumLicenseCategory) => {
    if (!pricing) return;
    const key = draftKey(field, category);
    const raw = (drafts[key] ?? "").trim().replace(",", ".");
    const parsed = raw === "" ? undefined : Number(raw);
    const value =
      parsed !== undefined && Number.isFinite(parsed) && parsed >= 0
        ? Math.round(parsed * 100) / 100
        : undefined;
    setDrafts((prev) => ({ ...prev, [key]: value !== undefined ? String(value) : "" }));
    if (value === pricing[field][category]) return;
    persist((current) => {
      const nextMap = { ...current[field] };
      if (value === undefined) delete nextMap[category];
      else nextMap[category] = value;
      return { ...current, [field]: nextMap };
    });
  };

  const commitAbsenceAmount = () => {
    if (!pricing) return;
    const raw = (drafts.lateCancellationFixedAmount ?? "").trim().replace(",", ".");
    const parsed = Number(raw);
    // Un campo svuotato o scritto male torna al valore salvato: meglio non
    // cambiare niente che azzerare per sbaglio il costo di un'assenza.
    const value =
      raw !== "" && Number.isFinite(parsed) && parsed >= 0
        ? Math.round(parsed * 100) / 100
        : pricing.lateCancellationFixedAmount;
    setDrafts((prev) => ({ ...prev, lateCancellationFixedAmount: String(value) }));
    if (value === pricing.lateCancellationFixedAmount) return;
    persist((current) => ({ ...current, lateCancellationFixedAmount: value }));
  };

  /** REG-1005: due tariffe, esame di guida (`examFee`) ed esame di teoria (vuota = come la guida). */
  const commitExamFee = (field: "examFee" | "examFeeTheory" = "examFee") => {
    if (!pricing) return;
    const raw = (drafts[field] ?? "").trim().replace(",", ".");
    const parsed = raw === "" ? null : Number(raw);
    const value =
      parsed !== null && Number.isFinite(parsed) && parsed >= 0
        ? Math.round(parsed * 100) / 100
        : null;
    setDrafts((prev) => ({ ...prev, [field]: value !== null ? String(value) : "" }));
    if (value === pricing[field]) return;
    persist((current) => ({ ...current, [field]: value }));
  };

  const setMode = (category: ConsortiumLicenseCategory, mode: ConsorzioBillingMode) => {
    if (!pricing) return;
    if ((pricing.billingModeByCategory[category] ?? "hourly") === mode) return;
    persist((current) => ({
      ...current,
      billingModeByCategory: { ...current.billingModeByCategory, [category]: mode },
    }));
  };

  if (loading || !pricing) {
    return <div className="h-40 w-full animate-pulse rounded-2xl bg-muted/40" />;
  }

  return (
    <div className="divide-y divide-[#ebebeb]">
      <PricingApplyDialog
        open={applyOpen}
        impact={impact}
        saving={applySaving}
        onCancel={() => answerRef.current?.(null)}
        onConfirm={(choice) => {
          setApplySaving(true);
          answerRef.current?.(choice);
        }}
      />
      {/* Richieste di guida */}
      <div className="pb-6 pt-1">
        <div className="text-[15px] font-semibold text-[#222222]">Richieste di guida</div>
        <p className="mt-[3px] max-w-2xl text-sm font-medium leading-[1.45] text-[#929292]">
          Quanto anticipo deve avere una richiesta di guida che arriva da un&apos;autoscuola
          consorziata. Vale anche sull&apos;orario che proponi tu quando sposti una richiesta.
        </p>
        <div className="mt-4 grid gap-8 sm:grid-cols-2">
          <div>
            <div className="mb-2 text-sm font-medium text-[#444444]">Preavviso minimo</div>
            <Select
              value={String(pricing.guideRequestMinLeadHours)}
              onValueChange={(value) =>
                persist((current) => ({ ...current, guideRequestMinLeadHours: Number(value) }))
              }
            >
              <SelectTrigger className="h-[49px] w-full cursor-pointer rounded-[14px] border-0 bg-white px-[18px] text-[15px] font-medium text-[#222222] shadow-clay-sink data-[state=open]:shadow-clay-focus">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MIN_LEAD_OPTIONS.map((hours) => (
                  <SelectItem key={hours} value={String(hours)} className="cursor-pointer">
                    {minLeadLabel(hours)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>

      {/* Cancellazioni tardive */}
      <div className="py-6">
        <div className="text-[15px] font-semibold text-[#222222]">Cancellazioni tardive</div>
        <p className="mt-[3px] max-w-2xl text-sm font-medium leading-[1.45] text-[#929292]">
          Quanto costa all&apos;autoscuola una guida che l&apos;allievo non ha fatto: se non si
          presenta, o se annulla oltre il cutoff. Gli annullamenti decisi dal consorzio
          (istruttore malato, mezzo fermo) non vengono mai addebitati.
        </p>
        <div className="mt-4 grid gap-8 sm:grid-cols-2">
          <div>
            <div className="mb-2 text-sm font-medium text-[#444444]">Cutoff annullamento</div>
            <Select
              value={String(pricing.lateCancellationCutoffHours)}
              onValueChange={(value) =>
                persist((current) => ({ ...current, lateCancellationCutoffHours: Number(value) }))
              }
            >
              <SelectTrigger className="h-[49px] w-full cursor-pointer rounded-[14px] border-0 bg-white px-[18px] text-[15px] font-medium text-[#222222] shadow-clay-sink data-[state=open]:shadow-clay-focus">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CUTOFF_OPTIONS.map((hours) => (
                  <SelectItem key={hours} value={String(hours)} className="cursor-pointer">
                    {hours} ore prima della guida
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <div className="mb-2 flex items-center gap-2.5">
              <span className="text-sm font-medium text-[#444444]">Costo dell&apos;assenza</span>
              <div
                role="radiogroup"
                aria-label="Criterio del costo assenza"
                className="ml-auto flex h-[34px] items-center gap-1 rounded-full bg-white p-[3px] shadow-clay-sink"
              >
                {ABSENCE_MODE_OPTIONS.map((option) => {
                  const selected = option.value === pricing.lateCancellationMode;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      data-testid={`absence-mode-${option.value}`}
                      onClick={() =>
                        persist((current) => ({
                          ...current,
                          lateCancellationMode: option.value,
                        }))
                      }
                      className={cn(
                        "h-full cursor-pointer select-none rounded-full px-2.5 text-[12.5px] leading-none transition-colors duration-200",
                        selected
                          ? "bg-[#1e1e1e] font-semibold text-white shadow-clay-ink-sm"
                          : "font-medium text-[#6a6a6a] hover:text-[#222222]",
                      )}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </div>
            {pricing.lateCancellationMode === "fixed" ? (
              <div className="relative">
                <input
                  inputMode="decimal"
                  aria-label="Costo dell'assenza"
                  data-testid="absence-fixed-amount-input"
                  value={drafts.lateCancellationFixedAmount ?? ""}
                  onChange={(e) =>
                    setDrafts((prev) => ({
                      ...prev,
                      lateCancellationFixedAmount: e.target.value,
                    }))
                  }
                  onBlur={commitAbsenceAmount}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                  }}
                  className="h-[49px] w-full rounded-[14px] border-0 bg-white shadow-clay-sink pl-[18px] pr-[112px] text-[15px] font-semibold text-[#222222] outline-none transition-shadow duration-200 focus:shadow-clay-focus"
                />
                <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-sm font-medium text-[#a0a0a0]">
                  € / assenza
                </span>
              </div>
            ) : (
              <Select
                value={String(pricing.lateCancellationPenaltyPct)}
                onValueChange={(value) =>
                  persist((current) => ({ ...current, lateCancellationPenaltyPct: Number(value) }))
                }
              >
                <SelectTrigger className="h-[49px] w-full cursor-pointer rounded-[14px] border-0 bg-white px-[18px] text-[15px] font-medium text-[#222222] shadow-clay-sink data-[state=open]:shadow-clay-focus">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PENALTY_OPTIONS.map((pct) => (
                    <SelectItem key={pct} value={String(pct)} className="cursor-pointer">
                      {pct}% del prezzo della guida
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            <p className="mt-2 text-[12.5px] font-medium leading-snug text-[#929292]">
              {pricing.lateCancellationMode === "fixed"
                ? "La stessa cifra per tutte le patenti."
                : "Una quota del prezzo della guida, quindi diversa per ogni patente."}
            </p>
          </div>
        </div>
      </div>

      {/* Esami: tariffa fissa per esame */}
      <div className="py-6" data-testid="exam-fee-section">
        <div className="text-[15px] font-semibold text-[#222222]">Esami</div>
        <p className="mt-[3px] max-w-2xl text-sm font-medium leading-[1.45] text-[#929292]">
          Quanto costa all&apos;autoscuola ogni esame prenotato per un suo allievo. In
          Fatturazione e nel riepilogo dell&apos;allievo è una voce a sé, separata dalle
          guide, anche per le patenti a percorso.
        </p>
        {(
          [
            { field: "examFee", label: "Esame di guida", sub: "Prezzo fisso, uguale per tutte le patenti.", placeholder: "—", testId: "exam-fee-input" },
            { field: "examFeeTheory", label: "Esame di teoria", sub: "Vuota vale come l'esame di guida.", placeholder: "Come la guida", testId: "exam-fee-theory-input" },
          ] as const
        ).map((row) => (
          <div key={row.field} className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2.5 py-3">
            <div className="min-w-[180px] flex-1">
              <div className="text-[15px] font-semibold text-[#222222]">{row.label}</div>
              <div className="text-sm font-medium text-[#929292]">{row.sub}</div>
            </div>
            <div className="relative ml-auto w-[190px] shrink-0">
              <input
                inputMode="decimal"
                aria-label={`Tariffa ${row.label.toLowerCase()}`}
                data-testid={row.testId}
                value={drafts[row.field] ?? ""}
                onChange={(e) => setDrafts((prev) => ({ ...prev, [row.field]: e.target.value }))}
                onBlur={() => commitExamFee(row.field)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                }}
                placeholder={row.placeholder}
                className="h-[46px] w-full rounded-[14px] border-0 bg-white shadow-clay-sink pl-4 pr-[92px] text-[15px] font-semibold text-[#222222] outline-none transition-shadow duration-200 focus:shadow-clay-focus"
              />
              <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-sm font-medium text-[#a0a0a0]">
                € / esame
              </span>
            </div>
          </div>
        ))}
      </div>

      {/* Tariffe per patente: criterio (a ore / percorso) + importo */}
      <div className="pt-6">
        <div className="text-[15px] font-semibold text-[#222222]">Tariffe per patente</div>
        <p className="mt-[3px] max-w-2xl text-sm font-medium leading-[1.45] text-[#929292]">
          Per ogni patente scegli come fatturarla alle autoscuole consorziate:{" "}
          <span className="text-[#6a6a6a]">a ore</span>, dove uno slot da 90 minuti costa una
          volta e mezza la tariffa, oppure con un{" "}
          <span className="text-[#6a6a6a]">prezzo unico per il percorso</span> completo
          dell&apos;allievo, con le guide già incluse.
        </p>
        <div className="mt-3 divide-y divide-[#f0f0f0]">
          {CONSORTIUM_LICENSE_CATEGORIES.map((category) => {
            const info = CONSORTIUM_LICENSE_INFO[category];
            const mode = pricing.billingModeByCategory[category] ?? "hourly";
            const field: AmountField = mode === "course" ? "courseByCategory" : "hourlyByCategory";
            const key = draftKey(field, category);
            return (
              <div
                key={category}
                data-testid={`tariff-row-${category}`}
                className="flex flex-wrap items-center gap-x-4 gap-y-2.5 py-3"
              >
                {/* Sigla in testo, senza riquadro (REG-768). Le due CQC hanno
                    la stessa sigla: le distingue il titolo accanto. */}
                <span className="w-[46px] shrink-0 text-[15px] font-semibold tabular-nums text-[#222222]">
                  {category === "CQCP" ? "CQC" : category}
                </span>
                <div className="min-w-[180px] flex-1">
                  <div className="text-[15px] font-semibold text-[#222222]">{info.title}</div>
                  <div className="text-sm font-medium text-[#929292]">
                    {mode === "course"
                      ? "Prezzo unico per l'intero percorso, guide incluse."
                      : info.description}
                  </div>
                </div>
                <div className="ml-auto flex shrink-0 items-center gap-2.5">
                  <div
                    role="radiogroup"
                    aria-label={`Criterio di fatturazione ${licenseCategoryShort(category)}`}
                    className="flex h-[46px] items-center gap-1 rounded-full bg-white p-[3px] shadow-clay-sink"
                  >
                    {MODE_OPTIONS.map((option) => {
                      const selected = option.value === mode;
                      return (
                        <button
                          key={option.value}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          data-testid={`tariff-mode-${category}-${option.value}`}
                          onClick={() => setMode(category, option.value)}
                          className={cn(
                            "h-full cursor-pointer select-none rounded-full px-3 text-[13px] leading-none transition-colors duration-200",
                            selected
                              ? "bg-[#1e1e1e] font-semibold text-white shadow-clay-ink-sm"
                              : "font-medium text-[#6a6a6a] hover:text-[#222222]",
                          )}
                        >
                          {option.label}
                        </button>
                      );
                    })}
                  </div>
                  <div className="relative w-[190px]">
                    <input
                      inputMode="decimal"
                      aria-label={
                        mode === "course"
                          ? `Prezzo percorso ${licenseCategoryShort(category)}`
                          : `Tariffa oraria ${licenseCategoryShort(category)}`
                      }
                      data-testid={`tariff-amount-${category}`}
                      value={drafts[key] ?? ""}
                      onChange={(e) => setDrafts((prev) => ({ ...prev, [key]: e.target.value }))}
                      onBlur={() => commitAmount(field, category)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                      }}
                      placeholder="—"
                      className="h-[46px] w-full rounded-[14px] border-0 bg-white shadow-clay-sink pl-4 pr-[84px] text-[15px] font-semibold text-[#222222] outline-none transition-shadow duration-200 focus:shadow-clay-focus"
                    />
                    <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-sm font-medium text-[#a0a0a0]">
                      {mode === "course" ? "€ totali" : "€ / ora"}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
