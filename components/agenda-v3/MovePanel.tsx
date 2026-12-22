"use client";

/**
 * Agenda v3, fase 6 — spostare o allungare un blocco (anteprime `agenda-dropped`,
 * `agenda-move`, `agenda-resize`).
 *
 * Due strade, un solo pannello:
 * - dopo un trascinamento o un allungamento in griglia: «Spostare la guida?»
 *   con Prima / Dopo (e l'istruttore se cambia), si conferma o si lascia com'era;
 * - da «Sposta» nel dettaglio: la bozza grigia nasce sopra il blocco e si
 *   trascina, oppure si sceglie il «Nuovo orario» qui.
 * Niente si salva al rilascio: scrive solo il bottone nero.
 *
 * Azioni: guida → `rescheduleAutoscuolaAppointment` (orario, istruttore,
 * avviso all'allievo); gruppo → `updateGroupLesson` (orario, istruttore);
 * esame → `updateExamTime` (solo orario, l'istruttore si cambia dal suo
 * pannello); eventi bloccanti → `updateInstructorBlock` (solo orario).
 */

import * as React from "react";
import { DatePicker } from "@/components/ui/date-picker";
import { TimePickerInput } from "@/components/ui/time-picker";
import {
  rescheduleAutoscuolaAppointment,
  updateExamTime,
  updateGroupLesson,
  updateInstructorBlock,
} from "@/lib/actions/autoscuole.actions";
import { Btn, FieldButton, Row, Rows, Switch, styles as s, instructorColor } from "./kit";
import { hm } from "./model";
import { sameSlot, type BlockHit, type Slot } from "./Grid";
import { Back, DAY_LONG, MONTHS, PickList, fail, firstName, pad, type Boot, type PanelContent } from "./panel-kit";

export type MoveVia = "drag" | "resize" | "panel";

export type MoveCtx = {
  boot: Boot;
  hit: BlockHit;
  to: Slot;
  via: MoveVia;
  /** Nome di chi sta in una colonna. */
  instructorName: (id: string) => string;
  /** Il posto cade fuori dalla disponibilità dell'istruttore? */
  isOutside: (slot: Slot) => boolean;
  onTo: (slot: Slot) => void;
  /** «Lascia com'era»: si torna al dettaglio del blocco. */
  onRevert: () => void;
  /** Salvato: il pannello torna al dettaglio, il blocco al nuovo posto. */
  onSaved: (hit: BlockHit | null) => void;
  onChanged: () => Promise<void> | void;
};

const fromOf = (hit: BlockHit): Slot => ({ instructorId: hit.instructorId, day: hit.day, startMin: hit.startMin, endMin: hit.endMin });
const dateOf = (day: string, min: number) => {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d, Math.floor(min / 60), min % 60);
};
const dayLabel = (day: string) => {
  const d = dateOf(day, 0);
  return `${DAY_LONG[d.getDay()]} ${d.getDate()}`;
};
const slotLabel = (x: Slot, long = false) => {
  const d = dateOf(x.day, 0);
  const day = long ? `${DAY_LONG[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}` : dayLabel(x.day);
  return `${day}, ${hm(x.startMin)} – ${hm(x.endMin)}`;
};
const durLabel = (min: number) => {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (!h) return `${m} min`;
  if (!m) return h === 1 ? "1 ora" : `${h} ore`;
  return `${h} h ${m}`;
};
const toMin = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
};

/** Come si chiama la cosa che si sposta, nelle domande del pannello. */
function nounOf(kind: BlockHit["kind"]) {
  if (kind === "gruppo") return { the: "la guida di gruppo", short: "Sposta" };
  if (kind === "esame") return { the: "l'esame", short: "Sposta l'esame" };
  if (kind === "teoria") return { the: "la lezione di teoria", short: "Sposta" };
  if (kind === "blocco") return { the: "l'evento", short: "Sposta l'evento" };
  return { the: "la guida", short: "Sposta la guida" };
}

export function useMove(m: MoveCtx | null): PanelContent | null {
  const [notify, setNotify] = React.useState(true);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const [sub, setSub] = React.useState<null | "quando" | "istruttore">(null);
  const key = m ? `${m.hit.key}|${m.via}` : null;
  React.useEffect(() => {
    setNotify(true);
    setErr(null);
    setSub(null);
  }, [key]);
  React.useEffect(() => setErr(null), [m?.to.instructorId, m?.to.day, m?.to.startMin, m?.to.endMin]);

  if (!m) return null;
  const { hit, to, via, boot } = m;
  const from = fromOf(hit);
  const kind = hit.kind;
  const isGuide = kind === "guida" || kind === "proposta" || kind === "attesa";
  const appt = isGuide ? boot.appointments.find((a) => a.id === hit.ids[0]) ?? null : null;
  const studentName = appt ? hit.title : null;
  const changed = !sameSlot(from, to);
  const insChanged = to.instructorId !== from.instructorId;
  const resize = via === "resize";
  const noun = nounOf(kind);
  const outside = m.isOutside(to);
  // l'istruttore si cambia qui solo per guide e gruppi (esami ed eventi: dal loro pannello)
  const canPickInstructor = isGuide || kind === "gruppo";

  const save = async () => {
    setBusy(true);
    setErr(null);
    const startsAt = dateOf(to.day, to.startMin).toISOString();
    const endsAt = dateOf(to.day, to.endMin).toISOString();
    let r: { success: boolean; message?: string };
    if (isGuide) {
      r = await rescheduleAutoscuolaAppointment({
        appointmentId: hit.ids[0],
        startsAt,
        endsAt,
        notifyStudent: notify,
        ...(insChanged ? { instructorId: to.instructorId } : {}),
      });
    } else if (kind === "gruppo") {
      r = await updateGroupLesson({
        groupLessonId: hit.key.replace(/^gl:/, ""),
        startsAt,
        endsAt,
        ...(insChanged ? { instructorId: to.instructorId } : {}),
      });
    } else if (kind === "esame") {
      r = await updateExamTime({ appointmentIds: hit.ids, startsAt, endsAt });
    } else {
      r = await updateInstructorBlock({ blockId: hit.key.replace(/^bl:/, ""), startsAt, endsAt });
    }
    const e = fail(r);
    if (e) {
      setBusy(false);
      return setErr(e);
    }
    await m.onChanged();
    setBusy(false);
    // la chiave dell'esame dipende da orario e istruttore: dopo lo spostamento il pannello si chiude
    m.onSaved(kind === "esame" ? null : { ...hit, instructorId: to.instructorId, day: to.day, startMin: to.startMin, endMin: to.endMin });
  };

  const footer = sub ? undefined : (
    <div className={s.footRow}>
      <Btn variant="secondary" size="lg" style={{ flex: 1 }} disabled={busy} onClick={m.onRevert}>
        Lascia com&apos;era
      </Btn>
      <Btn variant="primary" size="lg" style={{ flex: 1.4 }} disabled={!changed} loading={busy} onClick={() => void save()}>
        {resize ? "Cambia durata" : noun.short}
      </Btn>
    </div>
  );

  const notifyRow =
    // nel passato il server non avvisa nessuno (correzione dello storico): niente interruttore
    isGuide && appt?.student?.id && changed && dateOf(to.day, to.startMin).getTime() > Date.now() ? (
      <div style={{ marginTop: 8 }}>
        <Switch checked={notify} onChange={setNotify}>
          Avvisa {firstName(studentName ?? "l'allievo")} con una notifica
        </Switch>
      </div>
    ) : isGuide && appt?.student?.id && changed ? (
      // nel passato il server non avvisa: lo si dice, senza un interruttore che non farebbe niente
      <p className={s.who}>Guida nel passato: {firstName(studentName ?? "l'allievo")} non riceve avvisi.</p>
    ) : null;
  const warn = outside && changed ? <p className={s.who}>Fuori dalla disponibilità di {m.instructorName(to.instructorId)}.</p> : null;

  let body: React.ReactNode;
  if (sub === "quando") {
    body = <WhenPicker slot={to} onBack={() => setSub(null)} onPick={(x) => m.onTo(x)} />;
  } else if (sub === "istruttore") {
    const ids = [...new Set([...(boot.instructors ?? []).map((i) => i.id)])];
    body = (
      <>
        <Back onClick={() => setSub(null)} />
        <h2 className={s.ptitle}>Istruttore</h2>
        <div className={s.sec} style={{ marginTop: 20 }}>
          <PickList
            items={ids.map((id) => ({ value: id, label: m.instructorName(id), face: true, color: instructorColor(id) }))}
            value={to.instructorId}
            onPick={(id) => {
              m.onTo({ ...to, instructorId: id });
              setSub(null);
            }}
          />
        </div>
      </>
    );
  } else if (via === "panel") {
    body = (
      <>
        <h2 className={s.ptitle}>{noun.short === "Sposta" ? `Sposta ${noun.the}` : noun.short}</h2>
        <p className={s.psub}>Trascinala nell&apos;agenda o scegli qui.</p>
        <div className={s.sec} style={{ marginTop: 24 }}>
          <WhenFields slot={to} onPick={(x) => m.onTo(x)} />
          {warn}
        </div>
        <Rows>
          <Row
            k="Istruttore"
            face={{ name: m.instructorName(to.instructorId), color: instructorColor(to.instructorId) }}
            onClick={canPickInstructor ? () => setSub("istruttore") : undefined}
          >
            {m.instructorName(to.instructorId)}
          </Row>
          {appt?.vehicle && <Row k="Veicolo">{appt.vehicle.name}</Row>}
        </Rows>
        {notifyRow}
        {err && <p className={s.err}>{err}</p>}
      </>
    );
  } else {
    body = (
      <>
        <h2 className={s.ptitle}>{resize ? "Cambiare la durata?" : `Spostare ${noun.the}?`}</h2>
        <p className={s.psub}>{hit.title}</p>
        <Rows>
          <Row k="Prima">
            <span className={s.num} style={{ color: "var(--ink2)" }}>
              {slotLabel(from)}
            </span>
          </Row>
          <Row k="Dopo" sub={resize ? durLabel(to.endMin - to.startMin) : undefined}>
            <span className={s.num}>{slotLabel(to)}</span>
          </Row>
          {insChanged && (
            <Row k="Istruttore" face={{ name: m.instructorName(to.instructorId), color: instructorColor(to.instructorId) }}>
              {m.instructorName(to.instructorId)}
            </Row>
          )}
        </Rows>
        {warn}
        {notifyRow}
        {err && <p className={s.err}>{err}</p>}
      </>
    );
  }

  return { key: `mv:${hit.key}:${via === "panel" ? "panel" : "drop"}:${sub ?? ""}`, body, footer };
}

/** Sotto-vista «Nuovo orario» / «Quando»: giorno sul calendario, inizio e fine a quarti d'ora. */
export function WhenPicker({ slot, onBack, onPick, title = "Nuovo orario" }: { slot: Slot; onBack: () => void; onPick: (x: Slot) => void; title?: string }) {
  return (
    <>
      <Back onClick={onBack} />
      <h2 className={s.ptitle}>{title}</h2>
      <div className={s.sec} style={{ marginTop: 20 }}>
        <WhenFields slot={slot} onPick={onPick} />
      </div>
    </>
  );
}

/** Giorno, Inizio e Fine in linea (pannello «Sposta» e sotto-vista «Quando»). */
export function WhenFields({ slot, onPick }: { slot: Slot; onPick: (x: Slot) => void }) {
  const dur = slot.endMin - slot.startMin;
  return (
    <>
      <p className={s.lbl}>Giorno</p>
      <DatePicker value={slot.day} onChange={(v) => onPick({ ...slot, day: v.slice(0, 10) })} />
      <div style={{ marginTop: 16 }}>
        <div className={s.footRow}>
          <div style={{ flex: 1 }}>
            <p className={s.lbl}>Inizio</p>
            <TimePickerInput
              value={`${pad(Math.floor(slot.startMin / 60))}:${pad(slot.startMin % 60)}`}
              onChange={(v) => {
                const st = toMin(v);
                onPick({ ...slot, startMin: st, endMin: Math.min(24 * 60, st + dur) });
              }}
            />
          </div>
          <div style={{ flex: 1 }}>
            <p className={s.lbl}>Fine</p>
            <TimePickerInput
              value={`${pad(Math.floor(slot.endMin / 60))}:${pad(slot.endMin % 60)}`}
              minTime={hm(slot.startMin + 15)}
              onChange={(v) => {
                const f = toMin(v);
                if (f > slot.startMin) onPick({ ...slot, endMin: f });
              }}
            />
          </div>
        </div>
      </div>
    </>
  );
}
