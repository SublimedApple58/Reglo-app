"use client";

import * as React from "react";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { useStudentNameOrder } from "@/components/pages/Autoscuole/student-name-order-context";
import type { OutOfAvailabilityAppointment } from "@/components/pages/Autoscuole/OutOfAvailabilitySheet";
import { formatStoredName } from "@/lib/autoscuole/student-name-order";
import { Btn, Face, Sheet, styles as s } from "./kit";

const when = (a: OutOfAvailabilityAppointment) => {
  const st = new Date(a.startsAt);
  const en = new Date(a.endsAt);
  const day = st.toLocaleDateString("it-IT", { weekday: "short", day: "numeric", month: "short" });
  const t = (d: Date) => d.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
  return `${day.charAt(0).toUpperCase()}${day.slice(1)} · ${t(st)} – ${t(en)}`;
};

const why = (a: OutOfAvailabilityAppointment) => {
  const ins = a.outOfAvailabilityFor.includes("instructor");
  const veh = a.outOfAvailabilityFor.includes("vehicle");
  if (ins && veh) return `Fuori orario di ${a.instructorName ?? "istruttore"} e di ${a.vehicleName ?? "veicolo"}`;
  if (ins) return `Fuori orario di ${a.instructorName ?? "istruttore"}`;
  return `${a.vehicleName ?? "Il veicolo"} non è disponibile`;
};

/**
 * «Guide fuori orario» nello stile v3 (riscontro di Tiziano, 20/12): stesse rotte del foglio
 * di prima (`permanent-cancel`, `approve-override`), una riga per guida, «Cancella» chiede conferma
 * nella riga stessa.
 */
export function OutsideSheet({
  open,
  onClose,
  appointments,
  onDone,
  onOpenGuide,
}: {
  open: boolean;
  onClose: () => void;
  appointments: OutOfAvailabilityAppointment[];
  onDone: () => void;
  onOpenGuide?: (a: OutOfAvailabilityAppointment) => void;
}) {
  const nameOrder = useStudentNameOrder();
  const toast = useFeedbackToast();
  const [busy, setBusy] = React.useState<string | null>(null);
  const [asking, setAsking] = React.useState<string | null>(null);

  const act = async (id: string, action: "cancel" | "approve") => {
    setBusy(`${id}:${action}`);
    try {
      const res = await fetch(`/api/autoscuole/appointments/${id}/${action === "cancel" ? "permanent-cancel" : "approve-override"}`, { method: "POST" });
      const data = await res.json();
      if (!data.success) {
        toast.error({ description: data.message ?? "Operazione non riuscita." });
        return;
      }
      toast.success({ description: action === "cancel" ? "Guida cancellata." : "Guida tenuta." });
      setAsking(null);
      onDone();
    } catch {
      toast.error({ description: "Errore di rete." });
    } finally {
      setBusy(null);
    }
  };

  const n = appointments.length;
  return (
    <Sheet open={open} onClose={onClose}>
      <h2 className={s.stitle}>{n === 1 ? "Una guida fuori orario" : `${n} guide fuori orario`}</h2>
      <div style={{ marginTop: 8 }}>
        {n === 0 && <p className={s.who}>Nessuna guida fuori orario.</p>}
        {appointments.map((a) => {
          const name = formatStoredName(a.studentName, nameOrder);
          const ask = asking === a.id;
          return (
            <div key={a.id} className={s.seat}>
              <button type="button" className={s.seatHead} style={{ width: "100%", textAlign: "left", cursor: onOpenGuide ? "pointer" : "default" }} onClick={() => onOpenGuide?.(a)}>
                <Face name={name} />
                <span style={{ minWidth: 0, flex: 1 }}>
                  <span className={s.seatName}>{name}</span>
                  <small>{when(a)}</small>
                  <small>{why(a)}</small>
                </span>
              </button>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 12 }}>
                {ask ? (
                  <>
                    <Btn onClick={() => setAsking(null)} disabled={!!busy}>
                      Non cancellare
                    </Btn>
                    <Btn variant="primary" loading={busy === `${a.id}:cancel`} onClick={() => act(a.id, "cancel")}>
                      Cancella la guida
                    </Btn>
                  </>
                ) : (
                  <>
                    <Btn onClick={() => setAsking(a.id)} disabled={!!busy}>
                      Cancella
                    </Btn>
                    <Btn loading={busy === `${a.id}:approve`} disabled={!!busy} onClick={() => act(a.id, "approve")}>
                      Tieni
                    </Btn>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </Sheet>
  );
}
