"use client";

/**
 * Agenda v3, fase 5 — i dati che la griglia non ha e il pannello sì.
 *
 * La bootstrap dell'agenda non porta lo stato del pagamento (`manualPaymentStatus`),
 * il suo storico né chi ha segnato la presenza: servirebbero a una guida su
 * cento e costerebbero una lettura in più a ogni settimana. Si leggono quando
 * si apre una guida, con la stessa azione della lista guide di un allievo
 * (`/api/autoscuole/appointments` con `studentId`, che allo staff dà
 * `paymentHistory` e `outcomeBy`), e si precaricano al passaggio del mouse.
 * Il pannello si apre subito coi dati della griglia; questi arrivano dopo, in
 * dissolvenza.
 */

import * as React from "react";
import { getPaymentMode } from "@/lib/actions/autoscuole.actions";
import type { PaymentHistoryEvent } from "@/lib/autoscuole/payment-history";

export type AppointmentExtras = {
  manualPaymentStatus: "paid" | "unpaid" | null;
  paymentHistory: PaymentHistoryEvent[];
  outcomeBy: { name: string | null } | null;
  outcomeAt: string | null;
  phone: string | null;
};

export type PaymentMode = { auto: boolean; credits: boolean; creditsRequired: boolean };
export type Location = {
  id: string;
  name: string;
  isDefault: boolean;
  /** Patenti e cambi del luogo (REG-409/725): servono a precompilare la partenza di una guida nuova. */
  licenseCategories?: string[] | null;
  licenseTransmissions?: unknown;
};

const extras = new Map<string, AppointmentExtras>();
const pending = new Map<string, Promise<AppointmentExtras | null>>();

/** Legge la guida per intero (una sola riga: allievo + minuto d'inizio). */
export function loadExtras(a: { id: string; startsAt: string | Date; student: { id: string; phone?: string | null } }) {
  const hit = extras.get(a.id);
  if (hit) return Promise.resolve(hit);
  const run = pending.get(a.id);
  if (run) return run;
  const start = new Date(a.startsAt);
  // la rotta API (non l'azione): serializza i Decimal di Prisma in JSON
  const qs = new URLSearchParams({
    studentId: a.student.id,
    from: new Date(start.getTime() - 60_000).toISOString(),
    to: new Date(start.getTime() + 60_000).toISOString(),
    limit: "10",
  });
  const p = fetch(`/api/autoscuole/appointments?${qs.toString()}`, { cache: "no-store" })
    .then((res) => res.json().catch(() => null))
    .then((r: { success?: boolean; data?: unknown } | null) => {
      const rows = (r?.success && Array.isArray(r.data) ? r.data : []) as Array<Record<string, unknown>>;
      const row = rows.find((x) => x.id === a.id);
      if (!row) return null;
      const student = row.student as { phone?: string | null } | undefined;
      const value: AppointmentExtras = {
        manualPaymentStatus: (row.manualPaymentStatus as AppointmentExtras["manualPaymentStatus"]) ?? null,
        paymentHistory: (row.paymentHistory as PaymentHistoryEvent[] | undefined) ?? [],
        outcomeBy: (row.outcomeBy as AppointmentExtras["outcomeBy"]) ?? null,
        outcomeAt: row.outcomeAt ? new Date(row.outcomeAt as string).toISOString() : null,
        phone: student?.phone ?? a.student.phone ?? null,
      };
      extras.set(a.id, value);
      return value;
    })
    .catch(() => null)
    .finally(() => pending.delete(a.id));
  pending.set(a.id, p);
  return p;
}

/** Dopo un salvataggio la riga va riletta. */
export function patchExtras(id: string, patch: Partial<AppointmentExtras>) {
  const cur = extras.get(id);
  if (cur) extras.set(id, { ...cur, ...patch });
}
export const forgetExtras = (id: string) => extras.delete(id);

export function useExtras(a: Parameters<typeof loadExtras>[0] | null) {
  const id = a?.id ?? null;
  const [value, setValue] = React.useState<AppointmentExtras | null>(() => (id ? extras.get(id) ?? null : null));
  const [version, bump] = React.useReducer((x: number) => x + 1, 0);
  React.useEffect(() => {
    if (!a) {
      setValue(null);
      return;
    }
    setValue(extras.get(a.id) ?? null);
    let live = true;
    void loadExtras(a).then((v) => live && setValue(v));
    return () => {
      live = false;
    };
  }, [id, version]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = React.useCallback(
    (patch: Partial<AppointmentExtras>) => {
      if (!id) return;
      patchExtras(id, patch);
      setValue((v) => (v ? { ...v, ...patch } : v));
    },
    [id],
  );
  const reload = React.useCallback(() => {
    if (id) extras.delete(id);
    bump();
  }, [id]);
  return { extras: value, setExtras: set, reloadExtras: reload };
}

/* ── una volta per sessione ───────────────────────────────────────────── */

let modeP: Promise<PaymentMode | null> | null = null;
export const loadPaymentMode = () =>
  (modeP ??= getPaymentMode()
    .then((r) =>
      r.success && r.data
        ? {
            auto: Boolean(r.data.autoPaymentsEnabled),
            credits: Boolean(r.data.lessonCreditFlowEnabled),
            creditsRequired: r.data.lessonCreditsRequired ?? true,
          }
        : null,
    )
    .catch(() => null));

let locP: Promise<Location[]> | null = null;
/** Dalla rotta API: l'azione restituisce latitudine e longitudine come Decimal, che non passano al browser. */
export const loadLocations = () =>
  (locP ??= fetch("/api/autoscuole/locations", { cache: "no-store" })
    .then((res) => res.json().catch(() => null))
    .then((r: { success?: boolean; data?: Location[] } | null) =>
      r?.success && Array.isArray(r.data)
        ? r.data.map((l) => ({ id: l.id, name: l.name, isDefault: l.isDefault, licenseCategories: l.licenseCategories ?? null, licenseTransmissions: l.licenseTransmissions ?? null }))
        : [],
    )
    .catch(() => []));

export function useOnce<T>(load: () => Promise<T>, initial: T) {
  const [v, setV] = React.useState(initial);
  React.useEffect(() => {
    let live = true;
    void load().then((x) => live && setV(x));
    return () => {
      live = false;
    };
  }, [load]);
  return v;
}

/**
 * «Da pagare» come nella scheda dell'allievo (AutoscuoleStudentsPage, REG-824):
 * nero solo quando c'è qualcosa da incassare. In modalità manuale (pagamenti
 * automatici spenti e crediti non obbligatori) una guida fatta e non pagata è
 * da pagare; una penale addebitata e non saldata pure.
 */
export function paymentState(
  a: { status: string; creditApplied?: boolean | null; lateCancellationAction?: string | null; type: string; groupLessonId?: string | null },
  ex: AppointmentExtras | null,
  mode: PaymentMode | null,
): { label: string; due: boolean; canToggle: boolean } | null {
  if (!ex || !mode) return null;
  const manualMode = (!mode.auto && !mode.credits) || (mode.credits && !mode.creditsRequired);
  const st = a.status.toLowerCase();
  const done = st === "completed" || st === "checked_in";
  const lost = st === "cancelled" || st === "no_show";
  const penaltyCharged = lost && a.lateCancellationAction === "charged" && ex.manualPaymentStatus === "unpaid";
  const penaltyPaid = lost && a.lateCancellationAction === "charged" && ex.manualPaymentStatus === "paid";
  const creditsNotRequired = mode.credits && !mode.creditsRequired;
  const creditsRequired = mode.credits && mode.creditsRequired;
  const showToggle =
    manualMode &&
    !creditsRequired &&
    (creditsNotRequired ? done : done || ex.manualPaymentStatus === "unpaid");
  const canToggle = (showToggle || penaltyCharged || penaltyPaid) && !a.creditApplied;
  if (penaltyCharged && !a.creditApplied) return { label: "Da pagare", due: true, canToggle };
  if (penaltyPaid) return { label: "Pagata", due: false, canToggle };
  if (a.creditApplied) return { label: "Coperta da credito", due: false, canToggle: false };
  if (manualMode && ex.manualPaymentStatus === "paid") return { label: "Pagata", due: false, canToggle };
  if (manualMode && done) return { label: "Da pagare", due: true, canToggle };
  return null;
}
