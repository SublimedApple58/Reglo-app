"use client";

import * as React from "react";

import { getGroupLesson, setGroupLessonSeatOutcome } from "@/lib/actions/autoscuole.actions";
import { motoLessonTypeLabel } from "@/lib/autoscuole/moto-lesson-type";
import { cn } from "@/lib/utils";

import {
  LessonField,
  LessonInfoRow,
  LessonPresence,
  LessonSeat,
  type LessonPresenceValue,
} from "./student-lessons-ui";

/**
 * REG-833 — dentro una guida di gruppo aperta, nella scheda allievo: chi c'era
 * («Nel gruppo»), istruttori e veicolo per intero, e la presenza di QUESTO
 * allievo. I compagni sono in sola lettura (la loro presenza si cambia da
 * «Gestisci il gruppo») e toccandoli si apre la loro scheda.
 *
 * Il dettaglio si carica quando la riga si apre; intanto le righe hanno già la
 * loro altezza (dai posti che l'elenco conosce), così niente salta.
 */

type Attendance = "present" | "absent" | "pending";

type GroupDetail = {
  canEditAttendance?: boolean;
  startsAt: string;
  endsAt: string | null;
  capacity: number;
  kind?: string;
  motoLessonType?: string | null;
  instructorName: string | null;
  coInstructors?: Array<{ id: string; name: string | null }>;
  vehicleName: string | null;
  followVehicleName?: string | null;
  filledSeats: number;
  openSeats: number;
  participants: Array<{
    appointmentId: string;
    studentId: string;
    studentName: string | null;
    attendance: Attendance;
    vehicleName?: string | null;
  }>;
};

const ATTENDANCE_LABEL: Record<Attendance, string> = {
  present: "Presente",
  absent: "Assente",
  pending: "Da segnare",
};

/** «Paolo Rossi con Luca Ferrari» / «… con Luca Ferrari e Sara Greco». */
const instructorsLine = (main: string | null, others: Array<string | null>) => {
  const names = others.filter((n): n is string => Boolean(n));
  if (!main) return names.join(", ") || null;
  if (!names.length) return main;
  const tail = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} e ${names[names.length - 1]}`;
  return `${main} con ${tail}`;
};

export function StudentGroupLesson({
  groupLessonId,
  appointmentId,
  studentId,
  filled,
  capacity,
  first,
  refreshKey,
  onOpenStudent,
  onOutcomeSaved,
  onError,
}: {
  groupLessonId: string;
  /** Il posto di questo allievo. */
  appointmentId: string;
  studentId: string;
  /** Posti presi e capienza già noti all'elenco: tengono l'altezza mentre si carica. */
  filled: number;
  capacity: number;
  /** Niente sopra (percorso, pagellino): il blocco è il primo della guida aperta. */
  first?: boolean;
  /** Cambia quando «Gestisci il gruppo» ha modificato qualcosa: si ricarica. */
  refreshKey?: number;
  onOpenStudent: (studentId: string) => void;
  /** La presenza di questo allievo è stata salvata: lo stato nuovo del posto. */
  onOutcomeSaved: (status: "checked_in" | "completed" | "no_show") => void;
  onError: (message: string) => void;
}) {
  const [detail, setDetail] = React.useState<GroupDetail | null>(null);
  const [failed, setFailed] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const onErrorRef = React.useRef(onError);
  onErrorRef.current = onError;

  React.useEffect(() => {
    let alive = true;
    getGroupLesson(groupLessonId).then((res) => {
      if (!alive) return;
      if (res.success && res.data) {
        setDetail(res.data as GroupDetail);
        setFailed(false);
      } else {
        setFailed(true);
        onErrorRef.current(res.message ?? "Impossibile caricare il gruppo.");
      }
    });
    return () => {
      alive = false;
    };
  }, [groupLessonId, refreshKey]);

  const started = detail ? new Date(detail.startsAt).getTime() - 10 * 60 * 1000 <= Date.now() : false;
  const ended = detail
    ? new Date(detail.endsAt ?? detail.startsAt).getTime() <= Date.now()
    : false;
  const isMoto = detail?.kind === "moto";
  // Questo allievo per primo, gli altri nell'ordine d'iscrizione.
  const seats = detail
    ? [...detail.participants].sort(
        (a, b) => Number(b.studentId === studentId) - Number(a.studentId === studentId),
      )
    : [];
  const mine = seats.find((p) => p.studentId === studentId) ?? null;
  const presence: LessonPresenceValue =
    mine?.attendance === "present" ? "checked_in" : mine?.attendance === "absent" ? "no_show" : null;

  const saveOutcome = async (value: "checked_in" | "no_show") => {
    if (saving || !detail || value === presence) return;
    setSaving(true);
    const outcome = value === "checked_in" ? "present" : "absent";
    const res = await setGroupLessonSeatOutcome({ appointmentId, outcome });
    setSaving(false);
    if (!res.success) {
      onError(res.message ?? "Impossibile aggiornare la presenza.");
      return;
    }
    // Si aggiorna alla risposta del server, mai prima.
    setDetail((prev) =>
      prev
        ? {
            ...prev,
            participants: prev.participants.map((p) =>
              p.appointmentId === appointmentId ? { ...p, attendance: outcome } : p,
            ),
          }
        : prev,
    );
    onOutcomeSaved(value === "no_show" ? "no_show" : ended ? "completed" : "checked_in");
  };

  const filledNow = detail?.filledSeats ?? filled;
  const capacityNow = detail?.capacity ?? capacity;
  const free = Math.max(0, capacityNow - filledNow);
  const instructors = detail
    ? instructorsLine(detail.instructorName, (detail.coInstructors ?? []).map((c) => c.name))
    : null;
  const motoType = isMoto ? motoLessonTypeLabel(detail?.motoLessonType) : null;
  const info: Array<[string, string]> = detail
    ? ([
        instructors ? [(detail.coInstructors?.length ?? 0) > 0 ? "Istruttori" : "Istruttore", instructors] : null,
        !isMoto && detail.vehicleName ? ["Veicolo", detail.vehicleName] : null,
        isMoto && detail.followVehicleName ? ["Auto al seguito", detail.followVehicleName] : null,
        motoType ? ["Tipo", motoType] : null,
      ].filter(Boolean) as Array<[string, string]>)
    : [];

  return (
    <div className={cn(first ? "pt-3.5" : "mt-4 border-t border-[#f2f2f2] pt-4")} data-testid="lesson-group">
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <b className="text-[14px] font-semibold text-[#111111]">Nel gruppo</b>
        <span className="text-[13px] tabular-nums text-[#6a6a6a]">
          {filledNow} su {capacityNow}
        </span>
      </div>

      {detail ? (
        <div key="seats" className="duration-[260ms] ease-out animate-in fade-in-0">
          {seats.map((p) => {
            const isMe = p.studentId === studentId;
            return (
              <LessonSeat
                key={p.appointmentId}
                testId="lesson-group-seat"
                me={isMe}
                name={p.studentName ?? "Allievo"}
                detail={isMoto ? p.vehicleName ?? "Moto a rotazione" : null}
                right={started || p.attendance !== "pending" ? ATTENDANCE_LABEL[p.attendance] : null}
                rightStrong={p.attendance === "pending"}
                onClick={isMe ? undefined : () => onOpenStudent(p.studentId)}
              />
            );
          })}
          {free > 0 ? (
            <LessonSeat free name={free === 1 ? "1 posto libero" : `${free} posti liberi`} testId="lesson-group-free" />
          ) : null}
        </div>
      ) : (
        // Stesse altezze delle righe vere: quando arrivano i nomi niente si sposta.
        <div aria-hidden>
          {Array.from({ length: Math.max(1, filled) + (capacity - filled > 0 ? 1 : 0) }, (_, i) => (
            <div
              key={i}
              className="grid grid-cols-[30px_minmax(0,1fr)] items-center gap-3 border-t border-[#f2f2f2] py-[9px] first:border-t-0"
            >
              <span className={cn("size-[30px] rounded-full bg-[#f3f3f3]", !failed && "animate-pulse")} />
              <span className={cn("h-3 w-[38%] rounded-full bg-[#f3f3f3]", !failed && "animate-pulse")} />
            </div>
          ))}
        </div>
      )}

      {info.length ? (
        <div className="mt-3.5 border-t border-[#f2f2f2] duration-[260ms] ease-out animate-in fade-in-0">
          {info.map(([label, value], index) => (
            <LessonInfoRow key={label} first={index === 0} label={label} value={value} />
          ))}
        </div>
      ) : null}

      {detail && mine && started ? (
        detail.canEditAttendance ? (
          <LessonField label="Presenza">
            <LessonPresence value={presence} disabled={saving} onChange={(value) => void saveOutcome(value)} />
          </LessonField>
        ) : (
          <LessonField label="Presenza">
            <span
              className={cn(
                "whitespace-nowrap text-[14.5px]",
                mine.attendance === "pending" ? "font-medium text-[#111111]" : "text-[#6a6a6a]",
              )}
            >
              {ATTENDANCE_LABEL[mine.attendance]}
            </span>
          </LessonField>
        )
      ) : null}
    </div>
  );
}
