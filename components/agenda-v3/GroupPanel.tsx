"use client";

/**
 * Agenda v3, fase 6 — la guida di gruppo nel pannello, gestione compresa: al
 * posto del dialogo `GroupLessonManageDialog` di oggi. Stesse azioni e stesse
 * regole: presenze, partecipanti (aggiungi, togli), inviti ai posti liberi,
 * posti, istruttore, veicolo o flotta di moto con auto al seguito e tipo, moto
 * per allievo con lo scambio calcolato da `planMotoChange` (lo stesso del
 * server), nota.
 *
 * Presenza e scelte da lista scrivono subito (come la presenza della guida);
 * la nota con «Salva», spento finché non cambia niente.
 */

import * as React from "react";
import { cn } from "@/lib/utils";
import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  addGroupLessonParticipant,
  cancelGroupLesson,
  getGroupLesson,
  listEligibleGroupLessonInvitees,
  markGroupLessonAllPresent,
  removeGroupLessonParticipant,
  setGroupLessonParticipantMoto,
  setGroupLessonSeatOutcome,
  updateAutoscuolaAppointmentDetails,
  updateGroupLesson,
} from "@/lib/actions/autoscuole.actions";
import { inviteToGroupLesson } from "@/lib/actions/autoscuole-availability.actions";
import { instructorCanUseVehicle, MOTO_CHANGE_MESSAGES, planMotoChange, type MotoChangePlan, type MotoSeat } from "@/lib/autoscuole/group-moto";
import { isMotoLicenseCategory } from "@/lib/autoscuole/license";
import { matchesPersonSearch } from "@/lib/autoscuole/people-search";
import { formatStoredName, type StudentNameOrder } from "@/lib/autoscuole/student-name-order";
import { describeMotoSwap, firstStudentName } from "@/components/pages/Autoscuole/dialogs/GroupMotoPicker";
import { Btn, Check, Face, FieldInput, IcoSearch, Row, Rows, Sheet, TextArea, TextLink, styles as s } from "./kit";
import type { BlockHit } from "./Grid";
import { Back, OFFLINE, PickList, endOf, fail, stamp, toDate, whenLabel, type Boot, type PanelContent } from "./panel-kit";

export type GroupCtx = {
  boot: Boot;
  hit: BlockHit;
  nameOrder: StudentNameOrder;
  onChanged: () => Promise<void> | void;
  onClose: () => void;
  onMove: (() => void) | null;
  vehiclesEnabled: boolean;
};

type Seat = {
  appointmentId: string;
  studentId: string;
  studentName: string | null;
  attendance: string;
  vehicleId: string | null;
  vehicleName: string | null;
  studentLicenseCategory: string | null;
  studentTransmission: string | null;
  outcomeBy: { name: string | null } | null;
  outcomeAt: string | null;
  /** Nota del singolo allievo: sta sul suo posto (appuntamento). */
  notes: string | null;
};
type Fleet = { id: string; name: string; licenseCategory: string | null; transmission: string | null };
type GroupData = {
  id: string;
  capacity: number;
  kind: string;
  notes: string | null;
  instructorId: string | null;
  /** Colleghi che portano il gruppo col principale (REG-585, nessun tetto). */
  coInstructors?: Array<{ id: string; name: string }>;
  motoLessonType: "birilli" | "strada" | null;
  vehicleId: string | null;
  vehicleName: string | null;
  followVehicleId: string | null;
  followVehicleName: string | null;
  fleet: Fleet[];
  participants: Seat[];
};
const groupCache = new Map<string, GroupData>();

type Sub =
  | null
  | { k: "aggiungi" }
  | { k: "posto"; id: string }
  | { k: "istruttore" }
  | { k: "con" }
  | { k: "veicolo" }
  | { k: "flotta" }
  | { k: "seguito" }
  | { k: "tipo" }
  | { k: "posti" };
type Swap = { appointmentId: string; vehicleId: string; plan: Extract<MotoChangePlan, { kind: "swap" }> };

export function useGroup(ctx: GroupCtx | null): PanelContent | null {
  const rep = ctx ? ctx.boot.appointments.find((x) => ctx.hit.ids.includes(x.id)) ?? null : null;
  const glId = rep?.groupLessonId ?? null;
  const [data, setData] = React.useState<GroupData | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [err, setErr] = React.useState<string | null>(null);
  const [sub, setSub] = React.useState<Sub>(null);
  const [cancelOpen, setCancelOpen] = React.useState(false);
  const [removeId, setRemoveId] = React.useState<string | null>(null);
  const [swap, setSwap] = React.useState<Swap | null>(null);
  const [note, setNote] = React.useState<string | undefined>(undefined);
  // nota del singolo allievo: un posto alla volta, campo che si apre nella riga
  const [seatNote, setSeatNote] = React.useState<string | null>(null);
  const [fleetDraft, setFleetDraft] = React.useState<string[] | null>(null);
  const [coDraft, setCoDraft] = React.useState<string[] | null>(null);
  const [invitees, setInvitees] = React.useState<Array<{ id: string; name: string | null }> | null>(null);
  const [q, setQ] = React.useState("");
  const [invited, setInvited] = React.useState<number | null>(null);

  const load = React.useCallback(async (id: string) => {
    const r = await getGroupLesson(id);
    if (r.success && r.data) {
      const d = r.data as unknown as GroupData;
      groupCache.set(id, d);
      return d;
    }
    return null;
  }, []);
  React.useEffect(() => {
    setErr(null);
    setSub(null);
    setNote(undefined);
    setSeatNote(null);
    setInvited(null);
    if (!glId) return setData(null);
    setData(groupCache.get(glId) ?? null);
    let live = true;
    void load(glId).then((d) => live && d && setData(d));
    return () => {
      live = false;
    };
  }, [glId, load]);
  // gli invitabili si leggono quando si apre «Aggiungi allievo»
  const subKey = sub?.k ?? null;
  React.useEffect(() => {
    if (subKey !== "aggiungi" || !glId) return;
    setQ("");
    setInvitees(null);
    let live = true;
    void listEligibleGroupLessonInvitees(glId).then((r) => live && setInvitees(r.success && r.data ? r.data : []));
    return () => {
      live = false;
    };
  }, [subKey, glId]);

  if (!ctx || !rep || !glId) return null;
  const { onChanged, boot, nameOrder } = ctx;
  const moto = rep.groupLessonKind === "moto";
  const start = toDate(rep.startsAt);
  const end = endOf(rep);
  const started = start.getTime() - 10 * 60_000 <= Date.now();
  const past = end.getTime() <= Date.now();
  const seats = data?.participants.filter((p) => p.appointmentId) ?? [];
  const capacity = data?.capacity ?? rep.groupLessonCapacity ?? 3;
  const open = Math.max(0, capacity - seats.length);
  const nameOf = (p: Seat) => (p.studentName ? formatStoredName(p.studentName, nameOrder) : "Allievo");
  const insId = data?.instructorId ?? rep.instructor?.id ?? null;
  const coList = (data?.coInstructors ?? rep.coInstructors ?? []).filter((x) => x.id !== insId);
  const coName = (id: string) => boot.instructors.find((i) => i.id === id)?.name ?? coList.find((x) => x.id === id)?.name ?? "Istruttore";
  const usable = ctx.vehiclesEnabled
    ? boot.vehicles.filter((v) => !insId || instructorCanUseVehicle({ assignedInstructorId: v.assignedInstructorId ?? null, poolInstructorIds: v.poolInstructorIds ?? [] }, insId))
    : [];
  const cars = usable.filter((v) => !isMotoLicenseCategory(v.licenseCategory));
  const motos = usable.filter((v) => isMotoLicenseCategory(v.licenseCategory));
  const fleet = data?.fleet ?? [];
  const motoSeats: MotoSeat[] = seats.map((p) => ({
    appointmentId: p.appointmentId,
    vehicleId: p.vehicleId ?? null,
    license: { licenseCategory: p.studentLicenseCategory ?? null, transmission: p.studentTransmission ?? null },
  }));

  const refresh = async () => {
    const d = await load(glId);
    if (d) setData(d);
    await onChanged();
  };
  const run = async (tag: string, fn: () => Promise<{ success: boolean; message?: string }>) => {
    setBusy(tag);
    setErr(null);
    const e = fail(await fn().catch(OFFLINE));
    if (!e) await refresh();
    setBusy(null);
    if (e) setErr(e);
    return !e;
  };
  const update = (tag: string, patch: Omit<Parameters<typeof updateGroupLesson>[0], "groupLessonId">) =>
    run(tag, () => updateGroupLesson({ groupLessonId: glId, ...patch })).then((ok) => ok && setSub(null));

  const pickMoto = (appointmentId: string, vehicleId: string | null) => {
    const plan = planMotoChange({ fleet, seats: motoSeats, appointmentId, vehicleId });
    if (!plan.ok) return setErr(MOTO_CHANGE_MESSAGES[plan.reason]);
    if (plan.kind === "noop") return setSub(null);
    if (plan.kind === "swap" && vehicleId) return setSwap({ appointmentId, vehicleId, plan });
    void run(`moto:${appointmentId}`, () => setGroupLessonParticipantMoto({ groupLessonId: glId, appointmentId, vehicleId, swapWithAppointmentId: null })).then(
      (ok) => ok && setSub(null),
    );
  };

  /* ── sotto-viste ── */
  const page = (title: string, node: React.ReactNode, lead?: React.ReactNode) => (
    <>
      <Back onClick={() => setSub(null)} />
      <h2 className={s.ptitle}>{title}</h2>
      {lead}
      <div className={s.sec} style={{ marginTop: 20 }}>
        {node}
      </div>
      {err && <p className={s.err}>{err}</p>}
    </>
  );
  let body: React.ReactNode;
  let footer: React.ReactNode | undefined;
  const seat = sub?.k === "posto" ? seats.find((p) => p.appointmentId === sub.id) ?? null : null;

  if (sub?.k === "aggiungi") {
    const list = (invitees ?? []).filter((st) => !q.trim() || matchesPersonSearch(st.name ?? "", q)).slice(0, 40);
    body = page(
      "Aggiungi allievo",
      invitees === null ? (
        <p className={s.who}>Carico gli allievi…</p>
      ) : (
        <>
          <FieldInput icon={<IcoSearch />} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca un allievo" autoFocus />
          <div className={s.list} style={{ marginTop: 8 }}>
            {list.map((st) => {
              const nm = st.name ? formatStoredName(st.name, nameOrder) : "Allievo";
              return (
                <button
                  key={st.id}
                  type="button"
                  className={s.it}
                  disabled={busy !== null}
                  onClick={() => void run(`add:${st.id}`, () => addGroupLessonParticipant({ groupLessonId: glId, studentId: st.id })).then((ok) => ok && setSub(null))}
                >
                  <Face name={nm} />
                  <span className={s.grow}>{nm}</span>
                </button>
              );
            })}
          </div>
          {!list.length && <p className={s.who}>{invitees.length ? "Nessun allievo con questo nome." : "Nessun altro allievo ha scelto le guide di gruppo con questa patente."}</p>}
        </>
      ),
      open > 1 ? <p className={s.psub}>Ancora {open} posti.</p> : undefined,
    );
  } else if (seat) {
    const nm = nameOf(seat);
    body = page(
      nm,
      <>
        <Rows>
          {moto && (
            <Row k="Moto" wrap>
              {seat.vehicleName ?? "A rotazione"}
            </Row>
          )}
          {seat.outcomeBy?.name && seat.outcomeAt && (
            <Row k="Presenza">
              {seat.attendance === "present" ? "Presente" : "Assente"} · {seat.outcomeBy.name} · {stamp(seat.outcomeAt)}
            </Row>
          )}
        </Rows>
        {moto && fleet.length > 0 && (
          <div className={s.sec}>
            <p className={s.lbl}>Cambia moto</p>
            <PickList
              items={[
                ...fleet.map((m) => {
                  const holder = seats.find((p) => p.vehicleId === m.id && p.appointmentId !== seat.appointmentId);
                  return { value: m.id as string | null, label: m.name, sub: holder ? `Ora di ${firstStudentName(nameOf(holder))}` : undefined };
                }),
                { value: null, label: "A rotazione", sub: "Si alterna sulle moto libere" },
              ]}
              value={seat.vehicleId ?? null}
              onPick={(v) => pickMoto(seat.appointmentId, v)}
            />
          </div>
        )}
        {!past && (
          <Btn variant="secondary" style={{ marginTop: 24 }} onClick={() => setRemoveId(seat.studentId)}>
            Togli dal gruppo
          </Btn>
        )}
      </>,
    );
  } else if (sub?.k === "istruttore") {
    body = page(
      "Istruttore",
      <PickList items={boot.instructors.map((i) => ({ value: i.id, label: i.name, face: true, color: i.color }))} value={insId ?? ""} onPick={(id) => void update("ins", { instructorId: id })} />,
    );
  } else if (sub?.k === "con") {
    const orig = coList.map((x) => x.id);
    const cur = coDraft ?? orig;
    body = page(
      "Altri istruttori",
      <>
        {boot.instructors
          .filter((i) => i.id !== insId)
          .map((i) => (
            <Check key={i.id} face={{ name: i.name, color: i.color }} checked={cur.includes(i.id)} onChange={(on) => setCoDraft(on ? [...cur, i.id] : cur.filter((x) => x !== i.id))}>
              {i.name}
            </Check>
          ))}
      </>,
    );
    const same = cur.length === orig.length && cur.every((id) => orig.includes(id));
    footer = (
      <Btn variant="primary" size="lg" block disabled={same} loading={busy === "con"} onClick={() => void update("con", { coInstructorIds: cur })}>
        Salva
      </Btn>
    );
  } else if (sub?.k === "veicolo") {
    body = page("Veicolo", <PickList items={cars.map((v) => ({ value: v.id, label: v.name }))} value={data?.vehicleId ?? ""} onPick={(id) => void update("veh", { vehicleId: id })} />);
  } else if (sub?.k === "seguito") {
    body = page(
      "Auto al seguito",
      <PickList
        items={[{ value: "", label: "Nessuna" }, ...cars.map((v) => ({ value: v.id, label: v.name }))]}
        value={data?.followVehicleId ?? ""}
        onPick={(id) => void update("follow", { followVehicleId: id || null })}
      />,
    );
  } else if (sub?.k === "tipo") {
    body = page(
      "Tipo di guida moto",
      <PickList
        items={[
          { value: "", label: "Non specificato" },
          { value: "birilli", label: "Birilli", sub: "Area chiusa" },
          { value: "strada", label: "Strada" },
        ]}
        value={data?.motoLessonType ?? ""}
        onPick={(v) => void update("tipo", { motoLessonType: (v || null) as "birilli" | "strada" | null })}
      />,
    );
  } else if (sub?.k === "posti") {
    body = page(
      "Posti",
      <PickList
        items={Array.from({ length: 12 }, (_, i) => i + 1)
          .filter((n) => n >= Math.max(1, seats.length))
          .map((n) => ({ value: String(n), label: n === 1 ? "1 posto" : `${n} posti` }))}
        value={String(capacity)}
        onPick={(v) => void update("posti", { capacity: Number(v) })}
      />,
      seats.length > 1 ? <p className={s.psub}>Non meno di {seats.length}: tanti sono gli iscritti.</p> : undefined,
    );
  } else if (sub?.k === "flotta") {
    const cur = fleetDraft ?? fleet.map((m) => m.id);
    const held = new Set(seats.map((p) => p.vehicleId).filter(Boolean));
    body = page(
      "Moto",
      <>
        {motos.map((m) => (
          <Check key={m.id} checked={cur.includes(m.id)} onChange={(on) => setFleetDraft(on ? [...cur, m.id] : cur.filter((x) => x !== m.id))}>
            {m.name}
            {held.has(m.id) && <small className={s.small}>Assegnata a un allievo</small>}
          </Check>
        ))}
      </>,
    );
    const same = cur.length === fleet.length && cur.every((id) => fleet.some((m) => m.id === id));
    footer = (
      <Btn variant="primary" size="lg" block disabled={same || !cur.length} loading={busy === "flotta"} onClick={() => void update("flotta", { vehicleIds: cur })}>
        Salva
      </Btn>
    );
  } else {
    const curNote = note ?? data?.notes ?? "";
    const noteDirty = curNote.trim() !== (data?.notes ?? "").trim();
    body = (
      <>
        <h2 className={s.ptitle}>{moto ? "Guida di gruppo moto" : "Guida di gruppo"}</h2>
        <p className={cn(s.psub, s.num)}>{whenLabel(start, end)}</p>
        <div className={s.acts}>
          <Btn variant="secondary" onClick={ctx.onMove ?? undefined}>
            Sposta
          </Btn>
          <Btn variant="secondary" onClick={() => setCancelOpen(true)}>
            Annulla gruppo
          </Btn>
        </div>
        <div className={cn(s.sec, data && s.fadeIn)} style={data ? undefined : { opacity: 0 }}>
          <p className={s.lbl}>
            Partecipanti{" "}
            <span className={s.num} style={{ color: "var(--ink2)", fontWeight: 500 }}>
              {seats.length}/{capacity}
            </span>
          </p>
          {data && seats.length === 0 && <p className={s.who} style={{ marginTop: 0 }}>Nessun allievo iscritto.</p>}
          <div className={s.list}>
            {seats.map((p) => {
              const name = nameOf(p);
              const v = p.attendance === "present" ? "present" : p.attendance === "absent" ? "absent" : null;
              const line = [moto ? p.vehicleName ?? "A rotazione" : null, v && p.outcomeBy?.name && p.outcomeAt ? `${p.outcomeBy.name} · ${stamp(p.outcomeAt)}` : null]
                .filter(Boolean)
                .join(" · ");
              return (
                <div key={p.appointmentId} className={s.seat}>
                  {/* il nome apre il posto: moto, chi ha segnato, «Togli dal gruppo» */}
                  <button type="button" className={cn(s.seatHead, s.seatBtn)} onClick={() => setSub({ k: "posto", id: p.appointmentId })}>
                    <Face name={name} />
                    <span className={s.grow}>
                      <span className={s.seatName}>{name}</span>
                      {line && <small>{line}</small>}
                    </span>
                  </button>
                  <SeatNote
                    text={p.notes?.trim() || null}
                    editing={seatNote === p.appointmentId}
                    busy={busy === `nota:${p.appointmentId}`}
                    onOpen={() => setSeatNote(p.appointmentId)}
                    onCancel={() => setSeatNote(null)}
                    onSave={(text) =>
                      void run(`nota:${p.appointmentId}`, () =>
                        updateAutoscuolaAppointmentDetails({ appointmentId: p.appointmentId, notes: text.trim() || null } as Parameters<typeof updateAutoscuolaAppointmentDetails>[0]),
                      ).then((ok) => ok && setSeatNote(null))
                    }
                  />
                  {started && (
                    <SegmentedControl
                      fluid
                      className={cn(s.segOut, s.segFull)}
                      value={v}
                      onChange={(x) => void run(p.appointmentId, () => setGroupLessonSeatOutcome({ appointmentId: p.appointmentId, outcome: x }))}
                      options={[
                        { value: "present", label: "Presente" },
                        { value: "absent", label: "Assente" },
                      ]}
                    />
                  )}
                </div>
              );
            })}
          </div>
          <div className={s.acts} style={{ marginTop: 16 }}>
            {started && seats.some((p) => p.attendance !== "present") && (
              <Btn variant="secondary" loading={busy === "all"} onClick={() => void run("all", () => markGroupLessonAllPresent({ groupLessonId: glId }))}>
                Segna tutti presenti
              </Btn>
            )}
            {open > 0 && (
              <Btn variant="secondary" onClick={() => setSub({ k: "aggiungi" })}>
                Aggiungi allievo
              </Btn>
            )}
            {!started && open > 0 && (
              <Btn
                variant="secondary"
                loading={busy === "invite"}
                onClick={async () => {
                  setBusy("invite");
                  setErr(null);
                  const r = await inviteToGroupLesson({ groupLessonId: glId });
                  setBusy(null);
                  const e = fail(r);
                  if (e) return setErr(e);
                  setInvited((r as { data?: { invitedCount?: number } }).data?.invitedCount ?? 0);
                }}
              >
                Invita ai posti liberi
              </Btn>
            )}
          </div>
          {invited !== null && (
            <p className={s.who}>{invited === 0 ? "Nessun allievo da invitare." : invited === 1 ? "Invito mandato a 1 allievo." : `Invito mandato a ${invited} allievi.`}</p>
          )}
        </div>
        <Rows>
          <Row k="Istruttore" face={rep.instructor ? { name: rep.instructor.name } : undefined} onClick={() => setSub({ k: "istruttore" })}>
            {rep.instructor?.name ?? "Da scegliere"}
          </Row>
          {insId && boot.instructors.length > 1 && (
            <Row
              k="Con"
              face={coList.length === 1 ? { name: coName(coList[0].id) } : undefined}
              onClick={() => {
                setCoDraft(null);
                setSub({ k: "con" });
              }}
            >
              {coList.length ? coList.map((x) => coName(x.id)).join(", ") : <span className={s.muted}>Nessuno</span>}
            </Row>
          )}
          {ctx.vehiclesEnabled && !moto && (
            <Row k="Veicolo" onClick={() => setSub({ k: "veicolo" })}>
              {data?.vehicleName ?? <span className={s.muted}>Da scegliere</span>}
            </Row>
          )}
          {moto && (
            <>
              <Row
                k="Moto"
                onClick={() => {
                  setFleetDraft(null);
                  setSub({ k: "flotta" });
                }}
              >
                {fleet.length ? fleet.map((m) => m.name).join(", ") : <span className={s.muted}>Da scegliere</span>}
              </Row>
              <Row k="Auto al seguito" onClick={() => setSub({ k: "seguito" })}>
                {data?.followVehicleName ?? <span className={s.muted}>Nessuna</span>}
              </Row>
              <Row k="Guida moto" onClick={() => setSub({ k: "tipo" })}>
                {data?.motoLessonType === "birilli" ? "Birilli" : data?.motoLessonType === "strada" ? "Strada" : <span className={s.muted}>Non specificato</span>}
              </Row>
            </>
          )}
          <Row k="Posti" onClick={() => setSub({ k: "posti" })}>
            {capacity}
          </Row>
        </Rows>
        <div className={s.sec}>
          <p className={s.lbl}>Nota</p>
          <TextArea value={curNote} placeholder="Per l'istruttore" onChange={(e) => setNote(e.target.value)} />
        </div>
        {err && <p className={s.err}>{err}</p>}
      </>
    );
    footer = (
      <Btn
        variant="primary"
        size="lg"
        block
        disabled={!noteDirty}
        loading={busy === "note"}
        onClick={() => void run("note", () => updateGroupLesson({ groupLessonId: glId, notes: curNote.trim() || null })).then((ok) => ok && setNote(undefined))}
      >
        Salva
      </Btn>
    );
  }

  const removing = removeId ? seats.find((p) => p.studentId === removeId) ?? null : null;
  const swapDesc =
    swap && seat
      ? (() => {
          const other = seats.find((p) => p.appointmentId === swap.plan.otherAppointmentId);
          const picked = fleet.find((m) => m.id === swap.vehicleId);
          if (!other || !picked) return null;
          return describeMotoSwap({
            plan: swap.plan,
            moverName: firstStudentName(nameOf(seat)),
            otherName: firstStudentName(nameOf(other)),
            pickedMoto: picked,
            fleet,
            otherLicenseCategory: other.studentLicenseCategory,
          });
        })()
      : null;

  return {
    key: `gl:${glId}:${sub?.k ?? ""}`,
    body,
    footer,
    sheet: (
      <>
        <Sheet open={cancelOpen} onClose={() => busy !== "cancel" && setCancelOpen(false)}>
          <h2 className={s.stitle}>Annullare la guida di gruppo?</h2>
          <p className={s.scall}>
            {whenLabel(start, end)}. {seats.length ? `${seats.length === 1 ? "L'allievo viene avvisato" : `I ${seats.length} allievi vengono avvisati`}.` : ""}
          </p>
          {err && <p className={s.err}>{err}</p>}
          <Btn
            variant="primary"
            size="lg"
            block
            style={{ marginTop: 24 }}
            loading={busy === "cancel"}
            onClick={async () => {
              setBusy("cancel");
              const e = fail(await cancelGroupLesson(glId));
              setBusy(null);
              if (e) return setErr(e);
              setCancelOpen(false);
              await onChanged();
              ctx.onClose();
            }}
          >
            Annulla il gruppo
          </Btn>
        </Sheet>
        <Sheet open={removing !== null} onClose={() => busy !== "remove" && setRemoveId(null)}>
          <h2 className={s.stitle}>Togliere {removing ? firstStudentName(nameOf(removing)) : ""} dal gruppo?</h2>
          <p className={s.scall}>Il posto torna libero. L&apos;allievo viene avvisato.</p>
          <Btn
            variant="primary"
            size="lg"
            block
            style={{ marginTop: 24 }}
            loading={busy === "remove"}
            onClick={async () => {
              if (!removeId) return;
              const ok = await run("remove", () => removeGroupLessonParticipant({ groupLessonId: glId, studentId: removeId }));
              setRemoveId(null);
              if (ok) setSub(null);
            }}
          >
            Togli dal gruppo
          </Btn>
        </Sheet>
        <Sheet open={swap !== null} onClose={() => busy === null && setSwap(null)}>
          <h2 className={s.stitle}>{swapDesc?.title ?? "Scambiare le moto?"}</h2>
          {swapDesc && (
            <p className={s.scall}>
              {swapDesc.cleanSwap && swapDesc.otherNext
                ? `${swapDesc.pickedMoto.name} passa a ${seat ? firstStudentName(nameOf(seat)) : ""}, ${swapDesc.otherNext.name} all'altro allievo.`
                : swapDesc.warning}
            </p>
          )}
          <Btn
            variant="primary"
            size="lg"
            block
            style={{ marginTop: 24 }}
            loading={busy !== null}
            onClick={async () => {
              if (!swap) return;
              const ok = await run("swap", () =>
                setGroupLessonParticipantMoto({ groupLessonId: glId, appointmentId: swap.appointmentId, vehicleId: swap.vehicleId, swapWithAppointmentId: swap.plan.otherAppointmentId }),
              );
              setSwap(null);
              if (ok) setSub(null);
            }}
          >
            {swapDesc?.cleanSwap ? "Scambia" : "Conferma"}
          </Btn>
        </Sheet>
      </>
    ),
  };
}


/* Nota del singolo allievo, sotto il nome: «Aggiungi nota» o la nota in grigio;
   il tocco apre il campo nella riga. Le due parti si scambiano con l'altezza che
   scorre (grid 0fr → 1fr) e una dissolvenza: niente salti. */
function SeatNote({
  text,
  editing,
  busy,
  onOpen,
  onCancel,
  onSave,
}: {
  text: string | null;
  editing: boolean;
  busy: boolean;
  onOpen: () => void;
  onCancel: () => void;
  onSave: (text: string) => void;
}) {
  const area = React.useRef<HTMLTextAreaElement>(null);
  // la bozza vive qui: si scrive senza aspettare il pannello
  const [draft, setDraft] = React.useState(text ?? "");
  React.useEffect(() => {
    if (!editing) return;
    setDraft(text ?? "");
    const el = area.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    requestAnimationFrame(() => el.setSelectionRange(el.value.length, el.value.length));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing]);
  const dirty = draft.trim() !== (text ?? "");
  return (
    <div className={s.snote}>
      <div className={cn(s.fold, !editing && s.foldOn)} aria-hidden={editing}>
        <div>
          {text ? (
            <button type="button" className={s.snoteText} tabIndex={editing ? -1 : 0} onClick={onOpen}>
              {text}
            </button>
          ) : (
            <TextLink className={s.snoteAdd} tabIndex={editing ? -1 : 0} onClick={onOpen}>
              Aggiungi nota
            </TextLink>
          )}
        </div>
      </div>
      <div className={cn(s.fold, editing && s.foldOn)} aria-hidden={!editing}>
        <div>
          <div className={s.snoteEdit}>
            <TextArea
              ref={area}
              className={s.snoteArea}
              value={draft}
              placeholder="Nota per questo allievo"
              tabIndex={editing ? 0 : -1}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") onCancel();
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && dirty) onSave(draft);
              }}
            />
            <div className={s.snoteActs}>
              <Btn variant="secondary" tabIndex={editing ? 0 : -1} onClick={onCancel} disabled={busy}>
                Annulla
              </Btn>
              <Btn variant="primary" tabIndex={editing ? 0 : -1} disabled={!dirty} loading={busy} onClick={() => onSave(draft)}>
                Salva
              </Btn>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
