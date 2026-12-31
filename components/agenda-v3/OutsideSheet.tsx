"use client";

import * as React from "react";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { useStudentNameOrder } from "@/components/pages/Autoscuole/student-name-order-context";
import type { OutOfAvailabilityAppointment } from "@/components/pages/Autoscuole/OutOfAvailabilitySheet";
import { formatStoredName } from "@/lib/autoscuole/student-name-order";
import type { EsamePortaleNonInAgenda } from "@/lib/portale/reading/esami-non-in-agenda";
import { examLabel } from "@/lib/autoscuole/exam-kind";
import { Btn, Face, Sheet, styles as s } from "./kit";
import { DAY_LONG, MONTHS } from "./panel-kit";

/** Allievo di un esame del Portale: nome già nell'ordine scelto e la riga sotto («Patente B»). */
export type PortaleStudent = { name: string; sub: string | null };

const dayLong = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return `${DAY_LONG[dt.getDay()].toLowerCase()} ${d} ${MONTHS[m - 1]}`;
};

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
 * «N in sospeso» (REG-882 piano 023, punto 4 di Tiziano, anteprima approvata il 31/12): un solo foglio con gli
 * esami prenotati sul Portale che non sono in agenda (per seduta, i nostri allievi, «Mettilo in agenda») e le
 * «Guide fuori orario» nello stile v3 (riscontro di Tiziano, 20/12), invariate: stesse rotte del foglio di prima
 * (`permanent-cancel`, `approve-override`), una riga per guida, «Cancella» chiede conferma nella riga stessa.
 */
export function OutsideSheet({
  open,
  onClose,
  appointments: liveAppointments,
  onDone,
  onOpenGuide,
  portale: livePortale = [],
  studentOf: liveStudentOf,
  onPlace,
}: {
  open: boolean;
  onClose: () => void;
  appointments: OutOfAvailabilityAppointment[];
  onDone: () => void;
  onOpenGuide?: (a: OutOfAvailabilityAppointment) => void;
  /** Esami del Portale non in agenda. */
  portale?: EsamePortaleNonInAgenda[];
  studentOf?: (id: string) => PortaleStudent | null;
  /** «Mettilo in agenda»: «Nuovo esame» già compilato con giorno e allievi. */
  onPlace?: (e: EsamePortaleNonInAgenda) => void;
}) {
  // Mentre il foglio si chiude il contenuto resta quello di quando era aperto: «Mettilo in agenda» cambia
  // settimana e i dati sotto cambiano (prima il titolo passava a «0 in sospeso» durante l'uscita).
  const shown = React.useRef({ appointments: liveAppointments, portale: livePortale, studentOf: liveStudentOf });
  if (open) shown.current = { appointments: liveAppointments, portale: livePortale, studentOf: liveStudentOf };
  const { appointments, portale, studentOf } = shown.current;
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
  const esami = portale.filter((e) => e.studentIds.some((id) => studentOf?.(id)));
  const total = n + esami.length;
  return (
    <Sheet open={open} onClose={onClose}>
      <h2 className={s.stitle}>{`${total} in sospeso`}</h2>
      {esami.length > 0 && (
        <div className={s.sec} style={{ marginTop: 24 }}>
          <p className={s.lbl}>{esami.length === 1 ? "Esame del Portale non in agenda" : "Esami del Portale non in agenda"}</p>
          {esami.map((e) => {
            const who = e.studentIds.map((id) => ({ id, st: studentOf?.(id) ?? null })).filter((x) => x.st);
            return (
              <div key={e.id} className={s.seat} style={{ paddingTop: 4 }}>
                <p style={{ margin: 0, fontSize: 16, fontWeight: 500 }}>
                  {examLabel(e.kind)} · {dayLong(e.date)}
                </p>
                <p className={s.who} style={{ margin: "2px 0 6px" }}>
                  {[e.where, who.length === 1 ? "1 allievo tuo prenotato" : `${who.length} allievi tuoi prenotati`].filter(Boolean).join(" · ")}
                </p>
                {who.map(({ id, st }) => {
                  const name = st!.name;
                  return (
                    <div key={id} className={s.seatHead} style={{ padding: "10px 0" }}>
                      <Face name={name} />
                      <span style={{ minWidth: 0, flex: 1 }}>
                        <span className={s.seatName}>{name}</span>
                        {st!.sub && <small>{st!.sub}</small>}
                      </span>
                    </div>
                  );
                })}
                <div style={{ marginTop: 12 }}>
                  <Btn style={{ width: "100%" }} onClick={() => onPlace?.(e)}>
                    Mettilo in agenda
                  </Btn>
                </div>
              </div>
            );
          })}
        </div>
      )}
      <div className={esami.length > 0 ? s.sec : undefined} style={esami.length > 0 ? undefined : { marginTop: 8 }}>
        {esami.length > 0 && n > 0 && <p className={s.lbl}>Guide fuori orario</p>}
        {total === 0 && <p className={s.who}>Niente in sospeso.</p>}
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
