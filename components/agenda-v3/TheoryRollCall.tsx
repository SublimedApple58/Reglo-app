"use client";
/**
 * Lezioni v2 — l'appello della lezione teorica (anteprima approvata `06-appello-C`): tre gruppi.
 * - «In aula»: chi è già nel registro (entrato col QR, dal quiz in aula o segnato a mano), con l'ora; a destra
 *   «N · col QR». Arrivano spuntati.
 * - «Hanno detto «ci sarò»»: chi l'ha detto e non è ancora in aula, con «Segna tutti e N».
 * - «Altri allievi in teoria»: il resto, con la ricerca.
 * Le righe non si spostano mai al tocco: i gruppi si fissano all'apertura, chi entra col QR mentre l'appello è
 * aperto si aggiunge in fondo a «In aula» (il pannello rilegge ogni 10 s).
 */
import * as React from "react";
import { Check, FieldInput, IcoSearch, styles as s } from "./kit";
import { matchesPersonSearch } from "@/lib/autoscuole/people-search";
import type { TheoryLessonAttendance } from "@/lib/autoscuole/theory-attendance";
import type { PickStudent, RollGroups } from "./theory-attendance";

export { rollGroups, type RollGroups } from "./theory-attendance";

const hhmm = (iso: string) =>
  new Date(iso).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Rome" });

export function TheoryRollCall({
  att,
  groups,
  list,
  value,
  onChange,
  nameOf,
}: {
  att: TheoryLessonAttendance;
  groups: RollGroups;
  list: PickStudent[];
  value: string[];
  onChange: (ids: string[]) => void;
  nameOf: (id: string) => string;
}) {
  const [q, setQ] = React.useState("");
  const row = new Map(att.rows.map((r) => [r.studentId, r]));
  const sub = new Map(list.map((x) => [x.id, x.sub]));
  // chi è entrato dopo l'apertura va in fondo a «In aula», senza spostare gli altri
  const late = att.rows.map((r) => r.studentId).filter((id) => !groups.inRoom.includes(id));
  const lateSet = new Set(late);
  const inRoom = [...groups.inRoom, ...late];
  const going = groups.going.filter((id) => !lateSet.has(id));
  const others = groups.others.filter((id) => !lateSet.has(id));
  const qr = att.rows.filter((r) => r.source !== "manual").length;
  const toggle = (id: string, on: boolean) => onChange(on ? [...value, id] : value.filter((x) => x !== id));
  const goingOff = going.filter((id) => !value.includes(id));
  const shownOthers = q.trim()
    ? others.filter((id) => value.includes(id) || matchesPersonSearch(nameOf(id), q)).slice(0, 40)
    : others.filter((id, i) => i < 40 || value.includes(id));

  const inRoomSub = (id: string) => {
    const r = row.get(id);
    if (!r) return null;
    if (r.source === "manual") return r.markedBy?.name ? `Segnato da ${r.markedBy.name}` : "Segnato a mano";
    const at = r.markedAt ? hhmm(r.markedAt) : null;
    return r.source === "aula_qr" ? ["Dal quiz in aula", at].filter(Boolean).join(" · ") : at;
  };

  return (
    <>
      {inRoom.length > 0 && (
        <section className={s.rollSec}>
          <div className={s.rollHead}>
            <span>In aula</span>
            {qr > 0 && <span className={s.rollNote}>{qr} · col QR</span>}
          </div>
          {inRoom.map((id) => (
            <Check key={id} face={{ name: nameOf(id) }} checked={value.includes(id)} onChange={(on) => toggle(id, on)}>
              {nameOf(id)}
              {inRoomSub(id) && <small className={s.small}>{inRoomSub(id)}</small>}
            </Check>
          ))}
        </section>
      )}
      {going.length > 0 && (
        <section className={s.rollSec}>
          <div className={s.rollHead}>
            <span>Hanno detto «ci sarò»</span>
            {goingOff.length > 0 && (
              <button type="button" className={s.rollAll} onClick={() => onChange([...value, ...goingOff])}>
                {goingOff.length === 1 ? "Segna" : `Segna tutti e ${goingOff.length}`}
              </button>
            )}
          </div>
          {going.map((id) => (
            <Check key={id} face={{ name: nameOf(id) }} checked={value.includes(id)} onChange={(on) => toggle(id, on)}>
              {nameOf(id)}
              <small className={s.small}>{att.live ? "Non ancora in aula" : "Ha detto «ci sarò»"}</small>
            </Check>
          ))}
        </section>
      )}
      <section className={s.rollSec}>
        <div className={s.rollHead}>
          <span>{inRoom.length || going.length ? "Altri allievi in teoria" : "Allievi in teoria"}</span>
        </div>
        <FieldInput icon={<IcoSearch />} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca un allievo" />
        <div style={{ marginTop: 8 }}>
          {shownOthers.map((id) => (
            <Check key={id} face={{ name: nameOf(id) }} checked={value.includes(id)} onChange={(on) => toggle(id, on)}>
              {nameOf(id)}
              {sub.get(id) && <small className={s.small}>{sub.get(id)}</small>}
            </Check>
          ))}
          {q.trim() && !shownOthers.length && <p className={s.who}>Nessun allievo con questo nome.</p>}
        </div>
      </section>
    </>
  );
}
