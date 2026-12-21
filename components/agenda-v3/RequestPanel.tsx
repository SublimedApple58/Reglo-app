"use client";

/**
 * Agenda v3, fase 6 — richiesta guida del CONSORZIO (`?guideRequestId=` dalla
 * campanella) nel pannello unico: la bozza grigia sta sullo slot richiesto (o
 * sulla controproposta già mandata) e si trascina; «Accetta» crea la guida con
 * l'istruttore della colonna, «Proponi questo orario» manda la controproposta,
 * «Rifiuta» chiude la richiesta. Stesse azioni di `AutoscuoleAgendaPage`.
 */

import * as React from "react";
import {
  acceptConsorzioGuideRequest,
  proposeConsorzioGuideRequestSlot,
  rejectConsorzioGuideRequest,
  type ConsorzioGuideRequestDetail,
} from "@/lib/actions/consorzio.actions";
import { Btn, Face, Row, Rows, Sheet, styles as s, instructorColor } from "./kit";
import type { Slot } from "./Grid";
import { slotLabel } from "./NewOthers";
import { fail, type PanelContent } from "./panel-kit";

export type RequestCtx = {
  req: ConsorzioGuideRequestDetail;
  slot: Slot;
  instructorName: (id: string) => string;
  isOutside: (slot: Slot) => boolean;
  onChanged: () => Promise<void> | void;
  onDone: () => void;
};

const dateOf = (day: string, min: number) => {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d, Math.floor(min / 60), min % 60);
};
const slotOf = (iso: string, dur: number, instructorId: string): Slot => {
  const d = new Date(iso);
  const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const startMin = d.getHours() * 60 + d.getMinutes();
  return { instructorId, day, startMin, endMin: Math.min(1440, startMin + dur) };
};
/** Lo slot da cui parte la bozza: la controproposta già mandata, se c'è. */
export const requestSlot = (r: ConsorzioGuideRequestDetail, instructorId: string) =>
  slotOf(r.proposedStartsAt ?? r.requestedStartsAt, r.proposedDurationMinutes ?? r.durationMinutes, instructorId);

export function useRequest(c: RequestCtx | null): PanelContent | null {
  const [busy, setBusy] = React.useState<null | "ok" | "propose" | "no">(null);
  const [err, setErr] = React.useState<string | null>(null);
  const [proposed, setProposed] = React.useState(false);
  const [rejectOpen, setRejectOpen] = React.useState(false);
  const id = c?.req.id;
  React.useEffect(() => {
    setErr(null);
    setProposed(false);
  }, [id]);
  if (!c) return null;
  const { req, slot } = c;
  const asked = requestSlot(req, slot.instructorId);
  const moved = asked.day !== slot.day || asked.startMin !== slot.startMin || asked.endMin !== slot.endMin;
  const payload = { requestId: req.id, startsAt: dateOf(slot.day, slot.startMin).toISOString(), durationMinutes: slot.endMin - slot.startMin, vehicleId: req.proposedStartsAt ? req.proposedVehicleId : req.vehicleId };
  const act = async (tag: "ok" | "propose" | "no", fn: () => Promise<{ success: boolean; message?: string }>) => {
    setBusy(tag);
    setErr(null);
    const e = fail(await fn());
    setBusy(null);
    if (e) return setErr(e), false;
    return true;
  };

  return {
    key: `req:${req.id}`,
    body: (
      <>
        <h2 className={s.ptitle}>{req.studentName}</h2>
        <p className={s.psub}>Richiesta di {req.schoolName}</p>
        <div className={s.sec}>
          <p className={s.lbl}>{moved ? "Nuovo orario" : "Orario richiesto"}</p>
          <p className={s.num}>{slotLabel(slot)}</p>
          {moved && <p className={s.who}>Richiesto: {slotLabel(asked)}</p>}
          {c.isOutside(slot) && <p className={s.who}>Fuori dalla disponibilità di {c.instructorName(slot.instructorId)}.</p>}
          <p className={s.who}>Trascina la bozza per cambiare orario.</p>
        </div>
        <Rows>
          <Row k="Istruttore" face={{ name: c.instructorName(slot.instructorId), color: instructorColor(slot.instructorId) }}>
            {c.instructorName(slot.instructorId)}
          </Row>
          {req.vehicleName && <Row k="Veicolo">{req.vehicleName}</Row>}
        </Rows>
        {req.note && (
          <div className={s.sec}>
            <p className={s.lbl}>Nota della scuola</p>
            <p className={s.psub}>{req.note}</p>
          </div>
        )}
        {proposed && <p className={s.who}>Proposta mandata a {req.schoolName}: riceverai la conferma.</p>}
        {err && <p className={s.err}>{err}</p>}
      </>
    ),
    footer: (
      <div className={s.footRow}>
        <Btn variant="secondary" size="lg" style={{ flex: 1 }} onClick={() => setRejectOpen(true)}>
          Rifiuta
        </Btn>
        {moved ? (
          <Btn
            variant="primary"
            size="lg"
            style={{ flex: 1.4 }}
            loading={busy === "propose"}
            onClick={async () => {
              if (await act("propose", () => proposeConsorzioGuideRequestSlot(payload))) setProposed(true);
            }}
          >
            Proponi questo orario
          </Btn>
        ) : (
          <Btn
            variant="primary"
            size="lg"
            style={{ flex: 1.4 }}
            loading={busy === "ok"}
            onClick={async () => {
              if (await act("ok", () => acceptConsorzioGuideRequest({ ...payload, instructorId: slot.instructorId }))) {
                await c.onChanged();
                c.onDone();
              }
            }}
          >
            Accetta
          </Btn>
        )}
      </div>
    ),
    sheet: (
      <Sheet open={rejectOpen} onClose={() => busy !== "no" && setRejectOpen(false)}>
        <h2 className={s.stitle}>Rifiutare la richiesta?</h2>
        <p className={s.scall}>
          <Face name={req.studentName} /> {req.studentName}, {slotLabel(asked)}. {req.schoolName} riceve il rifiuto.
        </p>
        <Btn
          variant="primary"
          size="lg"
          block
          style={{ marginTop: 24 }}
          loading={busy === "no"}
          onClick={async () => {
            if (await act("no", () => rejectConsorzioGuideRequest(req.id))) {
              setRejectOpen(false);
              c.onDone();
            }
          }}
        >
          Rifiuta
        </Btn>
      </Sheet>
    ),
  };
}
