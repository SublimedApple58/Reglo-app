"use client";

import React from "react";
import { Button } from "@/components/ui/button";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { NameAvatar } from "@/components/ui/name-avatar";
import { SkList } from "@/components/ui/skeleton-v2";
import { DataList, DataRow } from "@/components/ui/v2/data";
import { FadeIn } from "@/components/ui/fade-in";
import {
  getLateCancellations,
  resolveLateCancellation,
} from "@/lib/actions/autoscuole.actions";
import { LATE_PAY, type LatePayment } from "@/lib/autoscuole/late-payment";
import { useStudentNameOrder } from "@/components/pages/Autoscuole/student-name-order-context";
import { formatStoredName } from "@/lib/autoscuole/student-name-order";

type LateCancellation = {
  id: string;
  kind: "late_cancellation" | "no_show";
  startsAt: string | Date;
  cancelledAt: string | Date | null;
  createdAt: string | Date;
  timeDeltaMinutes: number | null;
  penaltyCutoffHours: number;
  studentName: string | null;
  studentId: string;
  instructorName: string | null;
  lessonType: string;
  durationMinutes: number;
  studentLateCancellationsCount: number;
  /** La guida era coperta da un credito guida (scalato alla prenotazione). */
  creditApplied: boolean;
  payment: LatePayment;
};

const LESSON_TYPE_LABELS: Record<string, string> = {
  manovre: "Manovre",
  urbano: "Urbano",
  extraurbano: "Extraurbano",
  notturna: "Notturna",
  autostrada: "Autostrada",
  parcheggio: "Parcheggio",
  altro: "Altro",
  guida: "Guida",
  esame: "Esame di guida",
  esame_teoria: "Esame di teoria",
};

const formatLessonType = (value: string) =>
  LESSON_TYPE_LABELS[value] ??
  value
    .replace(/_/g, " ")
    .replace(/\b\w/g, (l) => l.toUpperCase());

const formatDateTime = (value: string | Date) => {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("it-IT", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const formatDateOnly = (value: string | Date) => {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("it-IT", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

const formatNoticeGiven = (timeDeltaMinutes: number, cutoffHours: number) => {
  const hours = Math.floor(Math.abs(timeDeltaMinutes) / 60);
  const mins = Math.abs(timeDeltaMinutes) % 60;
  const given = hours > 0 ? `${hours}h ${mins}min` : `${mins}min`;
  return `${given} di preavviso (minimo ${cutoffHours}h)`;
};

export function AutoscuoleLateCancellationsPanel({
  onCountChange,
}: {
  onCountChange?: (count: number) => void;
}) {
  const nameOrder = useStudentNameOrder();
  const toast = useFeedbackToast();
  const [items, setItems] = React.useState<LateCancellation[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [resolving, setResolving] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    setLoading(true);
    const res = await getLateCancellations();
    if (!res.success || !res.data) {
      toast.error({
        description:
          res.message ?? "Impossibile caricare le cancellazioni tardive.",
      });
      setLoading(false);
      return;
    }
    setItems(res.data as LateCancellation[]);
    setLoading(false);
  }, [toast]);

  React.useEffect(() => {
    load();
  }, [load]);

  React.useEffect(() => {
    onCountChange?.(items.length);
  }, [items.length, onCountChange]);

  const handleResolve = React.useCallback(
    async (appointmentId: string, action: "charge" | "dismiss") => {
      if (resolving) return;
      setResolving(appointmentId);
      const res = await resolveLateCancellation({ appointmentId, action });
      setResolving(null);
      if (!res.success) {
        toast.error({ description: res.message ?? "Operazione non riuscita." });
        return;
      }
      toast.success({ description: res.message ?? "Fatto." });
      // Optimistic: remove from list
      setItems((prev) => prev.filter((item) => item.id !== appointmentId));
    },
    [resolving, toast, onCountChange],
  );

  if (loading) return <SkList n={3} action />;

  if (!items.length) {
    return (
      <FadeIn className="flex min-h-[280px] flex-col items-center justify-center border-t border-[#ebebeb] text-center">
        <p className="text-[16px] font-semibold text-[#222222]">Tutto in ordine</p>
        <p className="mt-1 text-[14px] text-[#6a6a6a]">
          Nessuna cancellazione tardiva o no-show da gestire.
        </p>
      </FadeIn>
    );
  }

  return (
    <FadeIn>
      <DataList>
      {items.map((item) => {
        const outcome =
          item.kind === "no_show"
            ? "Non presentato"
            : item.timeDeltaMinutes != null
              ? `Annullata con ${formatNoticeGiven(item.timeDeltaMinutes, item.penaltyCutoffHours)}`
              : "Annullata in ritardo";
        const count = item.studentLateCancellationsCount;
        return (
          <DataRow
            key={item.id}
            face={<NameAvatar name={item.studentName ?? "?"} size={48} />}
            title={item.studentName ? formatStoredName(item.studentName, nameOrder) : "Allievo sconosciuto"}
            wrap
            sub={
              <>
                <span className="text-[#c13515]">{outcome}</span>
                {count > 0 ? ` · ${count} ${count === 1 ? "tardiva" : "tardive"} in 4 settimane` : ""}
                {item.creditApplied ? " · coperta da credito" : item.payment === "card_paid" ? " · penale già prelevata dalla carta" : item.payment === "card" ? " · la penale si preleva dalla carta" : ""}
                {" · "}
                {[
                  `guida del ${formatDateTime(item.startsAt)}`,
                  `${item.durationMinutes} min`,
                  item.instructorName,
                  formatLessonType(item.lessonType),
                  `prenotata il ${formatDateOnly(item.createdAt)}`,
                  item.kind === "late_cancellation" && item.cancelledAt ? `annullata il ${formatDateTime(item.cancelledAt)}` : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </>
            }
            action={
              <span className="flex items-center gap-2 max-sm:flex-col max-sm:items-stretch">
                {LATE_PAY[item.payment].no ? (
                  <Button variant="secondary" size="sm" disabled={resolving === item.id} onClick={() => void handleResolve(item.id, "dismiss")}>
                    {item.creditApplied ? "Restituisci il credito" : LATE_PAY[item.payment].no}
                  </Button>
                ) : null}
                <Button size="sm" loading={resolving === item.id} disabled={resolving === item.id} onClick={() => void handleResolve(item.id, "charge")}>
                  {item.creditApplied ? "Trattieni il credito" : LATE_PAY[item.payment].yes}
                </Button>
              </span>
            }
          />
        );
      })}
      </DataList>
    </FadeIn>
  );
}
