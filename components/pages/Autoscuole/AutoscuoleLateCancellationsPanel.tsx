"use client";

import React from "react";
import { Button } from "@/components/ui/button";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { Skeleton } from "@/components/ui/skeleton";
import { FadeIn } from "@/components/ui/fade-in";
import {
  getLateCancellations,
  resolveLateCancellation,
} from "@/lib/actions/autoscuole.actions";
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
  esame: "Esame",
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

  // UI v2: righe Airbnb (niente muro di card né pillole); lo scheletro ha la
  // stessa impalcatura delle righe vere.
  const rowClass =
    "flex flex-col gap-3 border-t border-[#ebebeb] px-4 py-4 md:grid md:grid-cols-[2fr_2fr_auto] md:items-center md:gap-6 md:px-6";

  if (loading) {
    return (
      <div>
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className={rowClass}>
            <div className="space-y-2">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-3.5 w-28" />
            </div>
            <div className="space-y-2">
              <Skeleton className="h-4 w-52" />
              <Skeleton className="h-3.5 w-40" />
            </div>
            <div className="flex gap-2">
              <Skeleton className="h-9 w-32" />
              <Skeleton className="h-9 w-24" />
            </div>
          </div>
        ))}
      </div>
    );
  }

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
      {items.map((item) => {
        const outcome =
          item.kind === "no_show"
            ? "Non presentato"
            : item.timeDeltaMinutes != null
              ? `Annullata con ${formatNoticeGiven(item.timeDeltaMinutes, item.penaltyCutoffHours)}`
              : "Annullata in ritardo";
        const count = item.studentLateCancellationsCount;
        return (
          <div key={item.id} className={rowClass}>
            <div className="min-w-0">
              <p className="truncate text-[15px] font-medium text-[#222222]">
                {item.studentName ? formatStoredName(item.studentName, nameOrder) : "Allievo sconosciuto"}
              </p>
              <p className="mt-0.5 truncate text-[13px] text-[#6a6a6a]">
                <span className="text-[#c13515]">{outcome}</span>
                {count > 0 ? ` · ${count} ${count === 1 ? "tardiva" : "tardive"} in 4 settimane` : ""}
                {item.creditApplied ? " · coperta da credito" : ""}
              </p>
            </div>
            <div className="min-w-0">
              <p className="truncate text-[14px] text-[#222222]">
                {formatDateTime(item.startsAt)} · {item.durationMinutes} min
              </p>
              <p className="mt-0.5 truncate text-[13px] text-[#6a6a6a]">
                {[
                  item.instructorName,
                  formatLessonType(item.lessonType),
                  `prenotata il ${formatDateOnly(item.createdAt)}`,
                  item.kind === "late_cancellation" && item.cancelledAt
                    ? `annullata il ${formatDateTime(item.cancelledAt)}`
                    : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2 md:justify-end">
              <Button
                variant="secondary"
                size="sm"
                disabled={resolving === item.id}
                onClick={() => void handleResolve(item.id, "dismiss")}
              >
                {item.creditApplied ? "Restituisci il credito" : "Non addebitare"}
              </Button>
              <Button
                size="sm"
                loading={resolving === item.id}
                disabled={resolving === item.id}
                onClick={() => void handleResolve(item.id, "charge")}
              >
                {item.creditApplied ? "Trattieni il credito" : "Addebita"}
              </Button>
            </div>
          </div>
        );
      })}
    </FadeIn>
  );
}
