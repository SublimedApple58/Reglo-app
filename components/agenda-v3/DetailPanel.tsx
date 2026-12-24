"use client";

/**
 * Agenda v3, fase 5 — il pannello laterale al tocco di un blocco
 * (anteprime `agenda-detail`, `agenda-exam`, `agenda-cancel`).
 *
 * Un solo `SidePanel` sempre montato; ogni tipo di blocco è un hook che
 * restituisce titolo, corpo e piede, così cambiare blocco sfuma il contenuto
 * senza chiudere il pannello. Le sotto-viste (istruttore, veicolo, tipo,
 * partenza, pagellino, allievi dell'esame…) si aprono nello stesso pannello.
 *
 * Regole (CLAUDE.md, REG-823/828): una sola cosa protagonista (la card «Da
 * pagare» con la CTA nera), il resto in righe calme; presenza e pagamento
 * scrivono subito, il resto si salva con «Salva», spento finché non cambia
 * niente. Le azioni sono le stesse dell'Agenda di oggi e della scheda Allievi.
 */

import * as React from "react";
import { cn } from "@/lib/utils";
import { SegmentedControl } from "@/components/ui/segmented-control";
import type { AgendaBootstrapPayload } from "@/components/pages/Autoscuole/AutoscuoleAgendaPage";
import { useGroup } from "./GroupPanel";
import { useRequest } from "./RequestPanel";
import type { ConsorzioGuideRequestDetail } from "@/lib/actions/consorzio.actions";
import {
  addExamStudent,
  annulAutoscuolaAppointment,
  cancelExamEvent,
  cancelGroupLesson,
  deleteInstructorBlock,
  deleteInstructorBlockRecurrence,
  dismissCancelledAppointmentsFromAgenda,
  getGroupLesson,
  hardCleanupAutoscuolaAppointment,
  markGroupLessonAllPresent,
  removeExamStudent,
  setExamOutcome,
  setGroupLessonSeatOutcome,
  setManualPaymentStatus,
  updateAutoscuolaAppointmentDetails,
  updateAutoscuolaAppointmentStatus,
  updateCancelledLessonAgendaNote,
  updateExamDetails,
  updateExamInstructor,
  updateInstructorBlock,
} from "@/lib/actions/autoscuole.actions";
import { getAppointmentEvaluation } from "@/lib/actions/autoscuole-evaluation.actions";
import { asExamOutcome, canRecordExamOutcome, type ExamOutcome } from "@/lib/autoscuole/exam-outcome";
import { normalizeExaminers } from "@/lib/autoscuole/exam-examiners";
import { formatStudentName, type StudentNameOrder } from "@/lib/autoscuole/student-name-order";
import { useStudentNameOrder } from "@/components/pages/Autoscuole/student-name-order-context";
import { paymentTrailSummary } from "@/components/pages/Autoscuole/LessonPaymentTrail";
import {
  Btn,
  Check,
  Choice,
  Face,
  FieldInput,
  IconBtn,
  IcoClose,
  IcoDots,
  IcoPrev,
  IcoSearch,
  Menu,
  MenuItem,
  Row,
  Rows,
  Sheet,
  SidePanel,
  Switch,
  TextArea,
  TextLink,
  instructorColor,
  styles as s,
} from "./kit";
import { blockReasonLabel, hm, type BlockKind } from "./model";
import { cancellationNoticeLabel, cancelledByLabel, isShortNotice, lateCancellationLabel } from "@/lib/autoscuole/cancelled-lesson-blocks";
import type { BlockHit, Slot } from "./Grid";
import { useMove, type MoveVia } from "./MovePanel";
import { useNew, type NewSeed } from "./NewPanel";
import {
  Back,
  DAY_LONG,
  LESSON_TYPES,
  MONTHS,
  PickList,
  TYPE_VALUES,
  endOf,
  fail,
  firstName,
  hhmm,
  initialTypes,
  pad,
  sameDay,
  sameList,
  stamp,
  toDate,
  typeLabel,
  whenLabel,
  type Appointment,
  type Boot,
  type PanelContent,
  type Presence,
  BLOCK_REASONS,
  OFFLINE,
  PanelHead,
  PresenceSeg,
  StateCard,
  startsIn,
} from "./panel-kit";
import {
  loadLocations,
  loadPaymentMode,
  paymentState,
  useExtras,
  useOnce,
  type Location,
} from "./detail-data";

type Block = { id: string; instructorId: string; startsAt: string; endsAt: string; reason: string | null; description?: string | null; recurrenceGroupId?: string | null };

export { PresenceSeg, type Presence };

type Ctx = {
  boot: Boot;
  hit: BlockHit;
  nameOrder: StudentNameOrder;
  onChanged: () => Promise<void> | void;
  onClose: () => void;
  vehiclesEnabled: boolean;
  /** «Sposta»: la bozza nasce sopra il blocco e il pannello diventa «Sposta la guida». */
  onMove: (() => void) | null;
  /** «Assegna sostituto» e simili: il pannello diventa «Nuova guida» già compilato. */
  onNew: (seed: NewSeed) => void;
};

/** Le guide che aspettano qualcuno o vengono dal consorzio. */
const STATUS_CARD: Record<string, { title: string; sub?: string }> = {
  proposal: { title: "Proposta in attesa", sub: "L'allievo deve ancora rispondere" },
  consortium_pending: { title: "Richiesta in attesa", sub: "Deve rispondere il consorzio" },
  consortium_rejected: { title: "Rifiutata dal consorzio" },
  consortium_cancelled: { title: "Annullata dal consorzio" },
  consortium_busy: { title: "Posto occupato", sub: "Da un'altra autoscuola del consorzio" },
};

/* ══ Guida ════════════════════════════════════════════════════════════ */

type GuideDraft = {
  instructorId?: string;
  vehicleId?: string | null;
  types?: string[];
  locationId?: string | null;
  notes?: string;
  evaluations?: Record<string, number | null>;
};
type GuideSub = null | "istruttore" | "veicolo" | "tipo" | "luogo" | "pagellino" | "pagamento";

function useGuide(ctx: Ctx | null): PanelContent | null {
  const a = ctx ? ctx.boot.appointments.find((x) => x.id === ctx.hit.ids[0]) ?? null : null;
  const id = a?.id ?? null;
  const { extras, setExtras, reloadExtras } = useExtras(a ? { id: a.id, startsAt: a.startsAt, student: a.student } : null);
  const mode = useOnce(loadPaymentMode, null);
  const locations = useOnce(loadLocations, [] as Location[]);
  const [sub, setSub] = React.useState<GuideSub>(null);
  const [draft, setDraft] = React.useState<GuideDraft>({});
  const [busy, setBusy] = React.useState<null | "save" | "pay" | "presence">(null);
  const [err, setErr] = React.useState<string | null>(null);
  /** Presenza o pagamento non salvati: si dice nella card, dove si è toccato. */
  const [cardErr, setCardErr] = React.useState<string | null>(null);
  const [cancelOpen, setCancelOpen] = React.useState(false);
  const [evalSheet, setEvalSheet] = React.useState<null | {
    items: { id: string; label: string; scaleMax: number }[];
    scores: Record<string, number | null>;
  }>(null);

  React.useEffect(() => {
    setSub(null);
    setDraft({});
    setErr(null);
    setCardErr(null);
    setEvalSheet(null);
  }, [id]);
  React.useEffect(() => {
    if (!id) return;
    let live = true;
    void getAppointmentEvaluation(id).then((r) => {
      if (!live || !r.success || !r.data.enabled) return;
      const items = r.data.items.filter((i) => !i.archived).map((i) => ({ id: i.id, label: i.label, scaleMax: i.scaleMax }));
      const scores: Record<string, number | null> = {};
      for (const x of r.data.scores) scores[x.itemId] = x.notApplicable ? null : x.score;
      setEvalSheet({ items, scores });
    });
    return () => {
      live = false;
    };
  }, [id]);

  if (!ctx || !a) return null;
  const { boot, nameOrder, onChanged } = ctx;
  const start = toDate(a.startsAt);
  const end = endOf(a);
  const now = Date.now();
  const status = (a.status ?? "").toLowerCase();
  const name = formatStudentName(a.student, nameOrder);
  const isConsortium = status.startsWith("consortium_");
  const cancelled = status === "cancelled";

  /* valori attuali (bozza sopra la guida) */
  const curInstructorId = draft.instructorId ?? a.instructor?.id ?? null;
  const curInstructor = boot.instructors.find((i) => i.id === curInstructorId) ?? a.instructor ?? null;
  const curVehicleId = draft.vehicleId !== undefined ? draft.vehicleId : a.vehicle?.id ?? null;
  const curVehicle = boot.vehicles.find((v) => v.id === curVehicleId) ?? (curVehicleId === a.vehicle?.id ? a.vehicle : null);
  const origTypes = initialTypes(a);
  const curTypes = draft.types ?? origTypes;
  const curLocationId = draft.locationId !== undefined ? draft.locationId : a.location?.id ?? null;
  const curLocation = locations.find((l) => l.id === curLocationId) ?? (curLocationId === a.location?.id ? a.location : null);
  const curNotes = draft.notes ?? a.notes ?? "";
  const evalScores = { ...(evalSheet?.scores ?? {}), ...(draft.evaluations ?? {}) };

  const dirty =
    (draft.instructorId !== undefined && draft.instructorId !== (a.instructor?.id ?? null)) ||
    (draft.vehicleId !== undefined && draft.vehicleId !== (a.vehicle?.id ?? null)) ||
    (draft.types !== undefined && !sameList(draft.types, origTypes)) ||
    (draft.locationId !== undefined && draft.locationId !== (a.location?.id ?? null)) ||
    (draft.notes !== undefined && draft.notes !== (a.notes ?? "")) ||
    Object.keys(draft.evaluations ?? {}).length > 0;

  /* presenza (REG-824): sulle guide iniziate (10 minuti prima), non annullate né proposte */
  const canPresence = !cancelled && status !== "proposal" && !isConsortium && start.getTime() - 10 * 60_000 <= now;
  const presence: Presence | null = status === "checked_in" || status === "completed" ? "present" : status === "no_show" ? "absent" : null;
  const pay = paymentState(a, extras, mode);
  const trail = extras ? paymentTrailSummary(extras.paymentHistory, { manualPaymentStatus: extras.manualPaymentStatus, creditApplied: Boolean(a.creditApplied) }) : null;

  const setPresence = async (v: Presence) => {
    setBusy("presence");
    setCardErr(null);
    const r = await updateAutoscuolaAppointmentStatus({ appointmentId: a.id, status: v === "present" ? "checked_in" : "no_show" }).catch(OFFLINE);
    const e = fail(r);
    if (e) {
      setBusy(null);
      return setCardErr(e);
    }
    reloadExtras();
    await onChanged();
    setBusy(null); // dopo la rilettura: il cursore non torna indietro nel mezzo
  };
  const setPaid = async (paid: boolean) => {
    setBusy("pay");
    setCardErr(null);
    const r = await setManualPaymentStatus({ appointmentId: a.id, status: paid ? "paid" : "unpaid" }).catch(OFFLINE);
    setBusy(null);
    const e = fail(r);
    if (e) return setCardErr(e);
    const ev = (r as { data?: { paymentEvent?: (typeof extras & object)["paymentHistory"][number] | null } }).data?.paymentEvent;
    setExtras({
      manualPaymentStatus: paid ? "paid" : "unpaid",
      paymentHistory: ev ? [ev, ...(extras?.paymentHistory ?? [])] : extras?.paymentHistory ?? [],
    });
    if (sub === "pagamento") setSub(null);
  };
  const save = async () => {
    setBusy("save");
    setErr(null);
    const evals = draft.evaluations
      ? Object.entries(evalScores).map(([itemId, score]) => (score == null ? { itemId, notApplicable: true } : { itemId, score }))
      : undefined;
    const r = await updateAutoscuolaAppointmentDetails({
      appointmentId: a.id,
      ...(draft.instructorId !== undefined && draft.instructorId !== a.instructor?.id ? { instructorId: draft.instructorId } : {}),
      ...(draft.vehicleId !== undefined && draft.vehicleId !== (a.vehicle?.id ?? null) ? { vehicleId: draft.vehicleId } : {}),
      ...(draft.types !== undefined && !sameList(draft.types, origTypes) ? { lessonTypes: draft.types, lessonType: draft.types[0] } : {}),
      ...(draft.locationId !== undefined && draft.locationId !== (a.location?.id ?? null) ? { locationId: draft.locationId } : {}),
      ...(draft.notes !== undefined && draft.notes !== (a.notes ?? "") ? { notes: draft.notes.trim() || null } : {}),
      ...(evals ? { evaluations: evals } : {}),
    } as Parameters<typeof updateAutoscuolaAppointmentDetails>[0]);
    const e = fail(r);
    if (e) {
      setBusy(null);
      return setErr(e);
    }
    await onChanged();
    if (evals && evalSheet) setEvalSheet({ ...evalSheet, scores: evalScores });
    setDraft({});
    setBusy(null);
  };

  const key = `g:${a.id}`;
  const footerSave = (
    <Btn variant="primary" size="lg" block disabled={!dirty} loading={busy === "save"} onClick={() => void save()}>
      Salva
    </Btn>
  );
  const done = (patch: GuideDraft) => {
    setDraft((d) => ({ ...d, ...patch }));
    setSub(null);
  };

  /* ── sotto-viste ── */
  if (sub) {
    let body: React.ReactNode = null;
    if (sub === "istruttore")
      body = (
        <>
          <h2 className={s.ptitle}>Istruttore</h2>
          <div className={s.sec} style={{ marginTop: 16 }}>
            <PickList items={boot.instructors.map((i) => ({ value: i.id, label: i.name, face: true, color: i.color }))} value={curInstructorId ?? ""} onPick={(v) => done({ instructorId: v })} />
          </div>
        </>
      );
    if (sub === "veicolo")
      body = (
        <>
          <h2 className={s.ptitle}>Veicolo</h2>
          <div className={s.sec} style={{ marginTop: 16 }}>
            <PickList<string | null>
              items={[
                ...boot.vehicles.map((v) => ({ value: v.id as string | null, label: v.name, sub: v.licenseCategory ? `Patente ${v.licenseCategory}` : undefined })),
                { value: null, label: "Nessun veicolo" },
              ]}
              value={curVehicleId}
              onPick={(v) => done({ vehicleId: v })}
            />
          </div>
        </>
      );
    if (sub === "luogo")
      body = (
        <>
          <h2 className={s.ptitle}>Partenza</h2>
          <div className={s.sec} style={{ marginTop: 16 }}>
            <PickList<string | null>
              items={[...locations.map((l) => ({ value: l.id as string | null, label: l.name, sub: l.isDefault ? "Sede principale" : undefined })), { value: null, label: "Nessuna" }]}
              value={curLocationId}
              onPick={(v) => done({ locationId: v })}
            />
          </div>
        </>
      );
    if (sub === "tipo")
      body = (
        <>
          <h2 className={s.ptitle}>Tipo di guida</h2>
          <p className={s.psub}>Anche più di uno.</p>
          <div className={s.sec} style={{ marginTop: 16 }}>
            {LESSON_TYPES.map((t) => {
              const on = curTypes.includes(t.value);
              return (
                <Check
                  key={t.value}
                  checked={on}
                  onChange={() => {
                    const next = on ? curTypes.filter((x) => x !== t.value) : [...curTypes, t.value];
                    // almeno un tipo resta sempre scelto (come la scheda Allievi)
                    if (next.length) setDraft((d) => ({ ...d, types: LESSON_TYPES.map((x) => x.value).filter((x) => next.includes(x)) }));
                  }}
                >
                  {t.label}
                </Check>
              );
            })}
          </div>
        </>
      );
    if (sub === "pagellino" && evalSheet)
      body = (
        <>
          <h2 className={s.ptitle}>Pagellino</h2>
          {evalSheet.items.map((it) => {
            const v = evalScores[it.id];
            const opts = Array.from({ length: it.scaleMax }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }));
            return (
              <div key={it.id} className={s.sec} style={{ marginTop: 24 }}>
                <p className={s.lbl}>{it.label}</p>
                <SegmentedControl
                  fluid
                        value={v == null ? null : String(v)}
                  onChange={(x) => setDraft((d) => ({ ...d, evaluations: { ...(d.evaluations ?? {}), [it.id]: Number(x) } }))}
                  options={opts}
                />
              </div>
            );
          })}
        </>
      );
    if (sub === "pagamento")
      body = (
        <>
          <h2 className={s.ptitle}>Pagamento</h2>
          <p className={s.psub}>{pay?.label ?? ""}</p>
          {trail && (
            <p className={s.who}>
              {trail.label} · {trail.actorName ? `${trail.actorName} · ` : ""}
              {trail.day}, {trail.time}
            </p>
          )}
          <div className={s.sec}>
            <Btn variant="secondary" size="lg" block loading={busy === "pay"} onClick={() => void setPaid(false)}>
              Segna da pagare
            </Btn>
          </div>
        </>
      );
    return {
      key: `${key}:${sub}`,
      body: (
        <>
          <Back onClick={() => setSub(null)} />
          {body}
          {(cardErr ?? err) && <p className={s.err}>{cardErr ?? err}</p>}
        </>
      ),
      footer: sub === "tipo" || sub === "pagellino" ? (
        <Btn variant="primary" size="lg" block onClick={() => setSub(null)}>
          Fatto
        </Btn>
      ) : undefined,
    };
  }

  /* ── vista principale ── */
  const past = start.getTime() <= now;
  const canCancel = !cancelled && !isConsortium && a.cancellationKind !== "record_cleanup";
  const evalFilled = evalSheet ? evalSheet.items.filter((i) => evalScores[i.id] != null).length : 0;
  const phone = boot.students.find((x) => x.id === a.student.id)?.phone ?? extras?.phone ?? null;

  /* la protagonista: una cosa sola, la prima da fare; altrimenti com'è la guida */
  const payTodo = Boolean(pay?.due && pay.canToggle && (presence || cancelled));
  const evalTodo = !payTodo && presence === "present" && past && Boolean(evalSheet?.items.length) && evalFilled === 0;
  const dueLabel = status === "no_show" || cancelled ? `Penale da pagare${a.penaltyAmount ? ` · ${a.penaltyAmount} €` : ""}` : "Da pagare · in sede";
  const clock = !past ? startsIn(start, now) : end.getTime() > now ? `In corso fino alle ${hhmm(end)}` : `Finita alle ${hhmm(end)}`;
  const state: { title: string; sub?: string } = payTodo
    ? { title: status === "no_show" || cancelled ? "Penale da pagare" : "Da pagare", sub: a.penaltyAmount && status !== "completed" && status !== "checked_in" ? `${a.penaltyAmount} €` : "In sede" }
    : cancelled
      ? { title: "Guida annullata" }
      : STATUS_CARD[status]
        ? STATUS_CARD[status]
        : canPresence && !presence
          ? { title: "Presenza da segnare", sub: clock }
          : evalTodo
            ? { title: "Pagellino da compilare", sub: evalSheet!.items.length === 1 ? "1 voce" : `${evalSheet!.items.length} voci` }
            : { title: presence === "present" ? "Presente" : presence === "absent" ? "Assente" : "In programma", sub: clock };

  const body = (
    <>
      <PanelHead title={name} when={whenLabel(start, end)} person={{ name, userId: a.student.id }} />
      <StateCard
        title={state.title}
        sub={state.sub}
        action={
          payTodo ? (
            // con una modifica in sospeso la primaria è «Salva»
            <Btn variant={dirty ? "secondary" : "primary"} size="lg" block loading={busy === "pay"} onClick={() => void setPaid(true)}>
              Segna pagata
            </Btn>
          ) : evalTodo ? (
            <Btn variant={dirty ? "secondary" : "primary"} size="lg" block onClick={() => setSub("pagellino")}>
              Compila il pagellino
            </Btn>
          ) : undefined
        }
      >
        {(canPresence || cardErr) && (
          <>
            {canPresence && <PresenceSeg value={presence} onChange={(v) => void setPresence(v)} disabled={busy === "presence"} />}
            {cardErr && <p className={cn(s.err, s.fadeIn)}>{cardErr}</p>}
            {presence && extras?.outcomeBy?.name && extras.outcomeAt && (
              <p className={cn(s.who, s.fadeIn)}>
                {extras.outcomeBy.name} · {stamp(extras.outcomeAt)}
              </p>
            )}
          </>
        )}
      </StateCard>
      {canCancel && (
        <div className={s.acts}>
          {ctx.onMove && (
            <Btn variant="secondary" onClick={ctx.onMove ?? undefined}>
              Sposta
            </Btn>
          )}
          <Btn variant="secondary" onClick={() => setCancelOpen(true)}>
            {past ? "Rimuovi dallo storico" : "Annulla guida"}
          </Btn>
        </div>
      )}

      <Rows>
        <Row k="Istruttore" face={curInstructor ? { name: curInstructor.name, color: instructorColor(curInstructor.id) } : undefined} onClick={!isConsortium ? () => setSub("istruttore") : undefined}>
          {curInstructor?.name ?? "Da scegliere"}
        </Row>
        {(ctx.vehiclesEnabled || a.vehicle) && (
          <Row k="Veicolo" onClick={!isConsortium ? () => setSub("veicolo") : undefined}>
            {curVehicle?.name ?? "Nessuno"}
          </Row>
        )}
        <Row k="Tipo" onClick={!isConsortium ? () => setSub("tipo") : undefined}>
          {typeLabel(curTypes)}
        </Row>
        <Row k="Partenza" onClick={!isConsortium && locations.length ? () => setSub("luogo") : undefined}>
          {curLocation?.name ?? "Da scegliere"}
        </Row>
        {pay?.due && (
          <Row
            k="Pagamento"
            right={
              pay.canToggle && !payTodo ? (
                <Btn variant="secondary" loading={busy === "pay"} onClick={() => void setPaid(true)}>
                  Segna pagata
                </Btn>
              ) : undefined
            }
          >
            {dueLabel}
          </Row>
        )}
        {pay && !pay.due && (
          <Row
            k="Pagamento"
            sub={trail?.current ? `${trail.actorName ? `${trail.actorName} · ` : ""}${trail.day}, ${trail.time}` : undefined}
            onClick={pay.canToggle ? () => setSub("pagamento") : undefined}
          >
            {pay.label}
          </Row>
        )}
        {evalSheet && evalSheet.items.length > 0 && (
          <Row k="Pagellino" onClick={() => setSub("pagellino")}>
            {evalFilled ? `${evalFilled} voci su ${evalSheet.items.length}` : past ? "Da compilare" : "Da compilare a fine guida"}
          </Row>
        )}
        {phone && <Row k="Telefono">{phone}</Row>}
      </Rows>

      <div className={s.sec}>
        <p className={s.lbl}>Nota</p>
        <TextArea value={curNotes} placeholder="Facoltativa" onChange={(e) => setDraft((d) => ({ ...d, notes: e.target.value }))} />
      </div>
      {err && <p className={s.err}>{err}</p>}
    </>
  );

  return {
    key,
    body,
    footer: isConsortium ? undefined : footerSave,
    sheet: (
      <CancelSheet
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        a={a}
        name={name}
        past={past}
        onDone={async () => {
          setCancelOpen(false);
          await onChanged();
          ctx.onClose();
        }}
      />
    ),
  };
}

/* ── foglio «Annullare la guida?» (anteprima agenda-cancel) ───────────── */

type LateOutcome = "penalize" | "waive" | "defer";
export function CancelSheet({
  open,
  onClose,
  a,
  name,
  past,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  a: Appointment;
  name: string;
  past: boolean;
  onDone: () => Promise<void>;
}) {
  const [fault, setFault] = React.useState<"student" | "school" | null>(null);
  const [outcome, setOutcome] = React.useState<LateOutcome>("penalize");
  const [keepInHours, setKeepInHours] = React.useState<"drop" | "keep">("drop");
  const [refund, setRefund] = React.useState(false);
  const [notify, setNotify] = React.useState(true);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!open) return;
    setNotify(true);
    setFault(null);
    setOutcome("penalize");
    setKeepInHours("drop");
    setRefund(false);
    setErr(null);
  }, [open, a.id]);

  const start = toDate(a.startsAt);
  const cutoff = a.penaltyCutoffAt ? toDate(a.penaltyCutoffAt) : null;
  const late = !past && cutoff != null && Date.now() > cutoff.getTime();
  const coverage = a.creditApplied ? "credit" : a.paymentRequired ? "money" : "none";
  const first = firstName(name);
  const today = sameDay(start, new Date());
  const when = `${today ? "oggi" : `${DAY_LONG[start.getDay()].toLowerCase()} ${start.getDate()} ${MONTHS[start.getMonth()]}`} alle ${hhmm(start)}`;
  const status = (a.status ?? "").toLowerCase();
  const countsInHours = ["completed", "checked_in", "no_show"].includes(status);

  const confirm = async () => {
    setBusy(true);
    setErr(null);
    const r = past
      ? await hardCleanupAutoscuolaAppointment({ appointmentId: a.id, keepInHours: keepInHours === "keep", refundCredit: refund })
      : await annulAutoscuolaAppointment({
          appointmentId: a.id,
          notifyStudent: notify,
          ...(late ? { fault: fault ?? "student", lateOutcome: fault === "school" ? undefined : outcome } : {}),
        });
    setBusy(false);
    const e = fail(r);
    if (e) return setErr(e);
    await onDone();
  };

  let body: React.ReactNode;
  if (past) {
    body = (
      <>
        <h2 className={s.stitle}>Rimuovere la guida dallo storico?</h2>
        <p className={s.scall}>
          {name}, {when}. Sparisce dallo storico dell&apos;allievo e dall&apos;agenda, e non si può tornare indietro.
        </p>
        {countsInHours && (
          <div className={s.sec} style={{ marginTop: 24 }}>
            <p className={s.lbl}>Ore dell&apos;istruttore</p>
            <Choice
              value={keepInHours}
              onChange={setKeepInHours}
              options={[
                { value: "drop", label: "Togli anche dalle ore", sub: "L'istruttore non conta più questa guida" },
                { value: "keep", label: "Lasciala nelle ore", sub: "L'ha comunque fatta" },
              ]}
            />
          </div>
        )}
        {a.creditApplied && (
          <div style={{ marginTop: 8 }}>
            <Switch checked={refund} onChange={setRefund}>
              Restituisci il credito a {first}
            </Switch>
          </div>
        )}
      </>
    );
  } else if (!late) {
    body = (
      <>
        <h2 className={s.stitle}>Annullare la guida?</h2>
        <p className={s.scall}>
          {name}, {when}. Sei nei tempi: {coverage === "credit" ? `il credito torna a ${first}` : `${first} non paga niente`}.
        </p>
      </>
    );
  } else {
    const credit = coverage === "credit";
    body = (
      <>
        <h2 className={s.stitle}>Annullare la guida?</h2>
        <p className={s.scall}>
          {name}, {when}. Mancano meno di {cutoff ? Math.max(1, Math.round((start.getTime() - cutoff.getTime()) / 3_600_000)) : 24} ore: è un annullamento tardivo.
        </p>
        <div className={s.sec} style={{ marginTop: 24 }}>
          <p className={s.lbl}>Chi l&apos;ha chiesto</p>
          <SegmentedControl
            fluid
            value={fault}
            onChange={setFault}
            options={[
              { value: "student", label: "L'allievo" },
              { value: "school", label: "L'autoscuola" },
            ]}
          />
        </div>
        {fault === "student" && (
          <div className={s.sec} style={{ marginTop: 24 }}>
            <Choice
              value={outcome}
              onChange={setOutcome}
              options={[
                { value: "penalize", label: credit ? "Trattieni la guida" : "Addebita la guida", sub: credit ? `${first} la perde e la paga` : "Risulterà da pagare" },
                { value: "waive", label: credit ? "Restituiscila" : "Non addebitarla", sub: credit ? "Torna tra le sue guide, senza costi" : `Niente a carico di ${first}` },
                { value: "defer", label: "Decidi più tardi", sub: "Resta in Cancellazioni tardive" },
              ]}
            />
          </div>
        )}
        {fault === "school" && (
          <p className={s.scall} style={{ marginTop: 20 }}>
            Nessuna penale: {credit ? `il credito torna a ${first}` : `${first} non paga niente`}.
          </p>
        )}
      </>
    );
  }

  return (
    <Sheet open={open} onClose={() => !busy && onClose()}>
      {body}
      {!past && (
        <div style={{ marginTop: 8 }}>
          <Switch checked={notify} onChange={setNotify}>
            Avvisa {first} con una notifica
          </Switch>
        </div>
      )}
      {err && <p className={s.err}>{err}</p>}
      <Btn variant="primary" size="lg" block style={{ marginTop: 24 }} disabled={late && fault === null} loading={busy} onClick={() => void confirm()}>
        {past ? "Rimuovi dallo storico" : "Annulla la guida"}
      </Btn>
    </Sheet>
  );
}

/* ══ Esame ════════════════════════════════════════════════════════════ */

type ExamSub = null | "accompagna" | "con" | "allievi" | "esaminatori";
const isPlaceholder = (a: Appointment) => String(a.student.id).startsWith("exam-empty");

function useExam(ctx: Ctx | null): PanelContent | null {
  const rows = React.useMemo(
    () => (ctx ? ctx.boot.appointments.filter((x) => ctx.hit.ids.includes(x.id)) : []),
    [ctx],
  );
  const key = ctx ? `e:${ctx.hit.key}` : null;
  const [sub, setSub] = React.useState<ExamSub>(null);
  const [outcomes, setOutcomes] = React.useState<Record<string, ExamOutcome>>({});
  const [instructorId, setInstructorId] = React.useState<string | null | undefined>(undefined);
  const [coIds, setCoIds] = React.useState<string[] | undefined>(undefined);
  const [students, setStudents] = React.useState<string[] | undefined>(undefined);
  const [examiners, setExaminers] = React.useState<string[] | undefined>(undefined);
  const [notes, setNotes] = React.useState<string | undefined>(undefined);
  const [q, setQ] = React.useState("");
  const [newExaminer, setNewExaminer] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const [cancelOpen, setCancelOpen] = React.useState(false);
  const [cancelBusy, setCancelBusy] = React.useState(false);
  React.useEffect(() => {
    setSub(null);
    setOutcomes({});
    setInstructorId(undefined);
    setCoIds(undefined);
    setStudents(undefined);
    setExaminers(undefined);
    setNotes(undefined);
    setErr(null);
  }, [key]);

  if (!ctx || !rows.length) return null;
  const { boot, nameOrder, onChanged } = ctx;
  const first = rows[0];
  const real = rows.filter((r) => !isPlaceholder(r));
  const start = toDate(first.startsAt);
  const end = endOf(first);
  const hasTime = Boolean(first.endsAt);
  const cats = new Set(real.map((r) => boot.students.find((x) => x.id === r.student.id)?.licenseCategory).filter(Boolean));
  const title = cats.size === 1 ? `Esame di guida ${[...cats][0]}` : "Esame di guida";

  const origStudents = real.map((r) => r.student.id);
  const curStudents = students ?? origStudents;
  const origCo = (first.coInstructors ?? []).map((c) => c.id);
  const curCo = coIds ?? origCo;
  const curInstructorId = instructorId !== undefined ? instructorId : first.instructor?.id ?? null;
  const curInstructor = boot.instructors.find((i) => i.id === curInstructorId) ?? null;
  const origExaminers = normalizeExaminers(first.examiners ?? []);
  const curExaminers = examiners ?? origExaminers;
  const curNotes = notes ?? first.notes ?? "";

  const changedOutcomes = Object.entries(outcomes).filter(([apptId, o]) => asExamOutcome(rows.find((r) => r.id === apptId)?.examOutcome) !== o);
  const peopleChanged =
    !sameList([...curStudents].sort(), [...origStudents].sort()) ||
    (instructorId !== undefined && instructorId !== (first.instructor?.id ?? null)) ||
    (coIds !== undefined && !sameList([...curCo].sort(), [...origCo].sort()));
  const detailsChanged = (notes !== undefined && notes !== (first.notes ?? "")) || (examiners !== undefined && !sameList(curExaminers, origExaminers));
  const dirty = changedOutcomes.length > 0 || peopleChanged || detailsChanged;
  const onlyOutcomes = changedOutcomes.length > 0 && !peopleChanged && !detailsChanged;

  const save = async () => {
    setBusy(true);
    setErr(null);
    const ids = rows.map((r) => r.id);
    const run = async () => {
      for (const r of real) if (!curStudents.includes(r.student.id)) {
        const e = fail(await removeExamStudent(r.id));
        if (e) return e;
      }
      if ((instructorId !== undefined && instructorId !== (first.instructor?.id ?? null)) || coIds !== undefined) {
        const e = fail(await updateExamInstructor({ appointmentIds: ids, instructorId: curInstructorId, coInstructorIds: curCo.filter((x) => x !== curInstructorId) }));
        if (e) return e;
      }
      for (const sid of curStudents) if (!origStudents.includes(sid)) {
        const e = fail(
          await addExamStudent({
            studentId: sid,
            startsAt: start.toISOString(),
            endsAt: hasTime ? end.toISOString() : null,
            instructorId: curInstructorId,
            coInstructorIds: curCo,
            notes: curNotes || undefined,
            examiners: curExaminers,
          } as Parameters<typeof addExamStudent>[0]),
        );
        if (e) return e;
      }
      if (detailsChanged) {
        const e = fail(await updateExamDetails({ appointmentIds: ids, notes: curNotes.trim() || null, examiners: curExaminers }));
        if (e) return e;
      }
      for (const [appointmentId, outcome] of changedOutcomes) {
        const e = fail(await setExamOutcome({ appointmentId, outcome }));
        if (e) return e;
      }
      return null;
    };
    const e = await run();
    await onChanged();
    setBusy(false);
    if (e) return setErr(e);
    setOutcomes({});
    setInstructorId(undefined);
    setCoIds(undefined);
    setStudents(undefined);
    setExaminers(undefined);
    setNotes(undefined);
  };

  const k = `e:${ctx.hit.key}`;
  if (sub) {
    let body: React.ReactNode = null;
    if (sub === "accompagna")
      body = (
        <>
          <h2 className={s.ptitle}>Accompagna</h2>
          <div className={s.sec} style={{ marginTop: 16 }}>
            <PickList
              items={boot.instructors.map((i) => ({ value: i.id, label: i.name, face: true, color: i.color }))}
              value={curInstructorId ?? ""}
              onPick={(v) => {
                setInstructorId(v);
                setSub(null);
              }}
            />
          </div>
        </>
      );
    if (sub === "con")
      body = (
        <>
          <h2 className={s.ptitle}>Altri istruttori</h2>
          <div className={s.sec} style={{ marginTop: 16 }}>
            {boot.instructors
              .filter((i) => i.id !== curInstructorId)
              .map((i) => (
                <Check key={i.id} face={{ name: i.name, color: i.color }} checked={curCo.includes(i.id)} onChange={(on) => setCoIds(on ? [...curCo, i.id] : curCo.filter((x) => x !== i.id))}>
                  {i.name}
                </Check>
              ))}
          </div>
        </>
      );
    if (sub === "allievi") {
      const ql = q.trim().toLowerCase();
      const list = boot.students
        .filter((st) => curStudents.includes(st.id) || (ql && `${st.firstName} ${st.lastName}`.toLowerCase().includes(ql)))
        .slice(0, 40);
      body = (
        <>
          <h2 className={s.ptitle}>Allievi</h2>
          <div className={s.sec} style={{ marginTop: 16 }}>
            <FieldInput icon={<IcoSearch />} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca un allievo" autoFocus />
          </div>
          <div className={s.sec} style={{ marginTop: 8 }}>
            {list.map((st) => {
              const nm = formatStudentName(st, nameOrder);
              return (
                <Check key={st.id} face={{ name: nm }} checked={curStudents.includes(st.id)} onChange={(on) => setStudents(on ? [...curStudents, st.id] : curStudents.filter((x) => x !== st.id))}>
                  {nm}
                </Check>
              );
            })}
          </div>
        </>
      );
    }
    if (sub === "esaminatori")
      body = (
        <>
          <h2 className={s.ptitle}>Esaminatori</h2>
          <div className={s.list} style={{ marginTop: 16 }}>
            {curExaminers.map((n) => (
              <div key={n} className={s.it}>
                <span className={s.grow}>{n}</span>
                <IconBtn label={`Togli ${n}`} onClick={() => setExaminers(curExaminers.filter((x) => x !== n))}>
                  <IcoClose />
                </IconBtn>
              </div>
            ))}
          </div>
          <form
            className={s.sec}
            style={{ marginTop: 16 }}
            onSubmit={(e) => {
              e.preventDefault();
              const n = newExaminer.trim();
              if (n) setExaminers(normalizeExaminers([...curExaminers, n]));
              setNewExaminer("");
            }}
          >
            <FieldInput value={newExaminer} onChange={(e) => setNewExaminer(e.target.value)} placeholder="Nome dell'esaminatore, poi Invio" />
          </form>
        </>
      );
    return {
      key: `${k}:${sub}`,
      body: (
        <>
          <Back onClick={() => setSub(null)} />
          {body}
        </>
      ),
      footer:
        sub !== "accompagna" ? (
          <Btn variant="primary" size="lg" block onClick={() => setSub(null)}>
            Fatto
          </Btn>
        ) : undefined,
    };
  }

  const shownStudents = curStudents.map((sid) => {
    const row = real.find((r) => r.student.id === sid);
    const st = boot.students.find((x) => x.id === sid);
    return { sid, row, name: st ? formatStudentName(st, nameOrder) : row ? formatStudentName(row.student, nameOrder) : "Allievo", cat: st?.licenseCategory ?? null };
  });

  const recordable = real.filter((r) => canRecordExamOutcome({ type: r.type, status: r.status, studentId: r.student.id, startsAt: r.startsAt }));
  const withOutcome = recordable.filter((r) => asExamOutcome(r.examOutcome)).length;
  const body = (
    <>
      <PanelHead title={title} when={hasTime ? whenLabel(start, end) : `${DAY_LONG[start.getDay()]} ${start.getDate()} ${MONTHS[start.getMonth()]}, orario da definire`} />
      {recordable.length > 0 ? (
        <StateCard
          title={withOutcome < recordable.length ? "Esito da segnare" : "Esito segnato"}
          sub={recordable.length === 1 ? "1 allievo" : withOutcome < recordable.length ? `${withOutcome} su ${recordable.length} segnati` : `${recordable.length} allievi`}
        />
      ) : (
        start.getTime() > Date.now() && <StateCard title="In programma" sub={hasTime ? startsIn(start, Date.now()) : "Orario da definire"} />
      )}
      <div className={s.acts}>
        <Btn variant="secondary" onClick={ctx.onMove ?? undefined}>
          Sposta
        </Btn>
        <Btn variant="secondary" onClick={() => setCancelOpen(true)}>
          Annulla esame
        </Btn>
      </div>
      <div className={s.sec}>
        <p className={s.lbl}>{recordable.length ? "Esito" : "Allievi"}</p>
        <div className={s.list}>
          {shownStudents.length === 0 && <p className={s.psub}>Nessun allievo.</p>}
          {shownStudents.map(({ sid, row, name, cat }) => {
            const can = row ? canRecordExamOutcome({ type: row.type, status: row.status, studentId: row.student.id, startsAt: row.startsAt }) : false;
            const value = row ? outcomes[row.id] ?? asExamOutcome(row.examOutcome) : null;
            return (
              <div key={sid} className={s.it}>
                <Face name={name} />
                <span className={s.grow}>
                  {name}
                  <small>{row ? (cat ? `Patente ${cat}` : "") : "Da aggiungere"}</small>
                </span>
                {can && row && (
                  <SegmentedControl
                    className={s.segOut}
                    value={value}
                    onChange={(v) => setOutcomes((o) => ({ ...o, [row.id]: v }))}
                    options={[
                      { value: "idoneo", label: "Idoneo" },
                      { value: "respinto", label: "Respinto" },
                    ]}
                  />
                )}
              </div>
            );
          })}
        </div>
        <TextLink style={{ marginTop: 8 }} onClick={() => setSub("allievi")}>
          Aggiungi allievo
        </TextLink>
      </div>
      <Rows>
        <Row k="Accompagna" face={curInstructor ? { name: curInstructor.name, color: instructorColor(curInstructor.id) } : undefined} onClick={() => setSub("accompagna")}>
          {curInstructor?.name ?? "Da scegliere"}
        </Row>
        <Row
          k="Con"
          face={curCo.length === 1 ? { name: boot.instructors.find((i) => i.id === curCo[0])?.name ?? "" } : undefined}
          onClick={() => setSub("con")}
        >
          {curCo.length ? curCo.map((id) => boot.instructors.find((i) => i.id === id)?.name ?? "Istruttore").join(", ") : "Nessuno"}
        </Row>
        <Row k="Esaminatori" onClick={() => setSub("esaminatori")}>
          {curExaminers.length ? curExaminers.join(", ") : "Da scegliere"}
        </Row>
        {first.vehicle && <Row k="Veicolo">{first.vehicle.name}</Row>}
      </Rows>
      <div className={s.sec}>
        <p className={s.lbl}>Nota</p>
        <TextArea value={curNotes} placeholder="Facoltativa" onChange={(e) => setNotes(e.target.value)} />
      </div>
      {err && <p className={s.err}>{err}</p>}
    </>
  );

  return {
    key: k,
    body,
    footer: (
      <Btn variant="primary" size="lg" block disabled={!dirty} loading={busy} onClick={() => void save()}>
        {onlyOutcomes ? "Salva l'esito" : "Salva"}
      </Btn>
    ),
    sheet: (
      <Sheet open={cancelOpen} onClose={() => !cancelBusy && setCancelOpen(false)}>
        <h2 className={s.stitle}>Annullare l&apos;esame?</h2>
        <p className={s.scall}>
          {title}, {hasTime ? whenLabel(start, end).toLowerCase() : "orario da definire"}. {real.length === 1 ? "L'allievo viene avvisato." : real.length ? `I ${real.length} allievi vengono avvisati.` : ""}
        </p>
        {err && <p className={s.err}>{err}</p>}
        <Btn
          variant="primary"
          size="lg"
          block
          style={{ marginTop: 24 }}
          loading={cancelBusy}
          onClick={async () => {
            setCancelBusy(true);
            const e = fail(await cancelExamEvent(rows.map((r) => r.id)));
            setCancelBusy(false);
            if (e) return setErr(e);
            setCancelOpen(false);
            await onChanged();
            ctx.onClose();
          }}
        >
          Annulla l&apos;esame
        </Btn>
      </Sheet>
    ),
  };
}


/* ══ Guida annullata che resta in agenda (REG-623) ════════════════════ */

function useCancelled(ctx: Ctx | null): PanelContent | null {
  const rows = ctx ? ctx.boot.appointments.filter((x) => ctx.hit.ids.includes(x.id)) : [];
  const a = rows.find((r) => r.status === "cancelled") ?? rows[0] ?? null;
  const [note, setNote] = React.useState<string | undefined>(undefined);
  const [busy, setBusy] = React.useState<null | "note" | "dismiss">(null);
  const [err, setErr] = React.useState<string | null>(null);
  React.useEffect(() => {
    setNote(undefined);
    setErr(null);
  }, [a?.id]);
  if (!ctx || !a) return null;
  const { nameOrder, onChanged } = ctx;
  const start = toDate(a.startsAt);
  const end = endOf(a);
  const name = formatStudentName(a.student, nameOrder);
  const office = Boolean(ctx.boot.meta?.officeNotes);
  const curNote = note ?? a.agendaNote ?? "";
  const cancelledAt = a.cancelledAt ? toDate(a.cancelledAt) : null;
  const at = cancelledAt ? stamp(cancelledAt.toISOString()) : null;
  // stesse righe del riquadro di oggi (CancelledLessonBlock)
  const notice = cancellationNoticeLabel(start, cancelledAt);
  const shortNotice = isShortNotice(start, cancelledAt);
  const late = lateCancellationLabel(a.lateCancellationAction ?? null);
  const pendingLate = !late && !!cancelledAt && !!a.penaltyCutoffAt && cancelledAt > toDate(a.penaltyCutoffAt) && a.cancelledBy?.role === "student";
  const offer = a.slotFillOffer;
  const ids = rows.map((r) => r.id);
  const upcoming = start.getTime() > Date.now();
  const noteDirty = note !== undefined && note !== (a.agendaNote ?? "");
  const substitute = (variant: "primary" | "secondary") => (
    <Btn
      variant={variant}
      size={variant === "primary" || upcoming ? "lg" : "md"}
      block={upcoming}
      onClick={() =>
        // lo stesso posto, un altro allievo: «Nuova guida» già sullo slot liberato
        ctx.onNew({ slot: { instructorId: ctx.hit.instructorId, day: ctx.hit.day, startMin: ctx.hit.startMin, endMin: ctx.hit.endMin }, type: "guida" })
      }
    >
      Assegna sostituto
    </Btn>
  );

  const body = (
    <>
      <PanelHead title={name} when={whenLabel(start, end)} person={{ name, userId: a.student.id }} />
      <StateCard title="Guida annullata" sub={upcoming ? "Il posto è ancora libero" : undefined} action={upcoming ? substitute(noteDirty ? "secondary" : "primary") : undefined} />
      <div className={s.acts}>
        {!upcoming && substitute("secondary")}
        <Btn
          variant="secondary"
          loading={busy === "dismiss"}
          onClick={async () => {
            setBusy("dismiss");
            const e = fail(await dismissCancelledAppointmentsFromAgenda({ appointmentIds: ids }));
            setBusy(null);
            if (e) return setErr(e);
            await onChanged();
            ctx.onClose();
          }}
        >
          Togli dall&apos;agenda
        </Btn>
      </div>
      <Rows>
        <Row k="Quando">{at ?? "—"}</Row>
        <Row k="Da chi">{cancelledByLabel(a.cancelledBy)}</Row>
        <Row k="Preavviso">{[notice ?? "—", shortNotice ? "meno di 24 ore" : null].filter(Boolean).join(" · ")}</Row>
        {late && <Row k="Penale">{late}</Row>}
        {pendingLate && <Row k="Penale">Da decidere in Cancellazioni tardive</Row>}
        {a.creditRefundedAt && <Row k="Credito">Guida restituita all&apos;allievo</Row>}
        {offer && (
          <Row k="Posto" wrap>
            {toDate(offer.expiresAt).getTime() < Date.now()
              ? `Offerto agli allievi, nessuno l'ha preso${offer.declined ? ` (${offer.declined} no)` : ""}`
              : `Offerto agli allievi alle ${hm(toDate(offer.sentAt).getHours() * 60 + toDate(offer.sentAt).getMinutes())}, in attesa`}
          </Row>
        )}
        {a.instructor && (
          <Row k="Istruttore" face={{ name: a.instructor.name, color: instructorColor(a.instructor.id) }}>
            {a.instructor.name}
          </Row>
        )}
        {initialTypes(a).length > 0 && <Row k="Tipo">{typeLabel(initialTypes(a))}</Row>}
        {a.vehicle && <Row k="Veicolo">{a.vehicle.name}</Row>}
      </Rows>
      {office && (
        <div className={s.sec}>
          <p className={s.lbl}>Nota dell&apos;ufficio</p>
          <TextArea value={curNote} placeholder="Solo per l'ufficio" onChange={(e) => setNote(e.target.value)} />
        </div>
      )}
      {err && <p className={s.err}>{err}</p>}
    </>
  );
  return {
    key: `cx:${a.id}`,
    body,
    footer: office ? (
      <Btn
        variant="primary"
        size="lg"
        block
        disabled={!noteDirty}
        loading={busy === "note"}
        onClick={async () => {
          setBusy("note");
          const e = fail(await updateCancelledLessonAgendaNote({ appointmentIds: ids, note: curNote.trim() }));
          if (!e) await onChanged();
          setBusy(null);
          if (e) return setErr(e);
          setNote(undefined);
        }}
      >
        Salva
      </Btn>
    ) : undefined,
  };
}

/* ══ Eventi bloccanti (malattia, ferie, pausa, teoria, blocco) ═════════ */

// stesse parole della creazione (`BLOCK_REASONS`), con «Blocco» in fondo come prima
const REASONS = [...BLOCK_REASONS.slice(1), BLOCK_REASONS[0]];

function useBlock(ctx: Ctx | null): PanelContent | null {
  const blockId = ctx?.hit.key.startsWith("bl:") ? ctx.hit.key.slice(3) : null;
  const b = (ctx?.boot.instructorBlocks ?? []).find((x) => (x as { id: string }).id === blockId) as Block | undefined;
  const [reason, setReason] = React.useState<string | undefined>(undefined);
  const [desc, setDesc] = React.useState<string | undefined>(undefined);
  const [busy, setBusy] = React.useState<null | "save" | "del">(null);
  const [err, setErr] = React.useState<string | null>(null);
  const [delOpen, setDelOpen] = React.useState(false);
  const [delScope, setDelScope] = React.useState<"one" | "all">("one");
  React.useEffect(() => {
    setReason(undefined);
    setDesc(undefined);
    setErr(null);
    setDelScope("one");
  }, [blockId]);
  if (!ctx || !b) return null;
  const known = REASONS.some((r) => r.value === (b.reason ?? ""));
  const origReason = known ? b.reason ?? "" : null; // titolo libero: resta com'è
  const curReason = reason ?? origReason;
  const curDesc = desc ?? b.description ?? "";
  const title = curReason == null ? blockReasonLabel(b.reason) : REASONS.find((r) => r.value === curReason)?.label ?? "Blocco";
  const ins = ctx.boot.instructors.find((i) => i.id === b.instructorId);
  const dirty = (reason !== undefined && reason !== origReason) || (desc !== undefined && desc !== (b.description ?? ""));

  const body = (
    <>
      <PanelHead title={title} when={whenLabel(toDate(b.startsAt), toDate(b.endsAt))} />
      <div className={s.acts}>
        {/* ferie e malattie di uno o più giorni interi non si spostano */}
        {ctx.hit.startMin > 0 && ctx.hit.endMin < 24 * 60 && sameDay(toDate(b.startsAt), new Date(toDate(b.endsAt).getTime() - 1)) && (
          <Btn variant="secondary" onClick={ctx.onMove ?? undefined}>
            Sposta
          </Btn>
        )}
        <Btn variant="secondary" onClick={() => setDelOpen(true)}>
          Elimina
        </Btn>
      </div>
      <Rows>
        {ins && (
          <Row k="Istruttore" face={{ name: ins.name, color: instructorColor(ins.id) }}>
            {ins.name}
          </Row>
        )}
        {b.recurrenceGroupId && <Row k="Ripeti">Ogni settimana</Row>}
      </Rows>
      {curReason != null && (
        <div className={s.sec}>
          <p className={s.lbl}>Motivo</p>
          <Choice
            value={curReason}
            onChange={setReason}
            // la lezione teorica ha un suo flusso (titolo, ricorrenza): non si ottiene cambiando motivo a un blocco
            options={REASONS.filter((r) => r.value !== "theory_lesson" || b.reason === "theory_lesson").map((r) => ({ value: r.value, label: r.label }))}
          />
        </div>
      )}
      <div className={s.sec}>
        <p className={s.lbl}>Nota</p>
        <TextArea value={curDesc} maxLength={500} placeholder="Facoltativa" onChange={(e) => setDesc(e.target.value)} />
      </div>
      {err && <p className={s.err}>{err}</p>}
    </>
  );
  return {
    key: `bl:${b.id}`,
    body,
    footer: (
      <Btn
        variant="primary"
        size="lg"
        block
        disabled={!dirty}
        loading={busy === "save"}
        onClick={async () => {
          setBusy("save");
          setErr(null);
          const e = fail(
            await updateInstructorBlock({
              blockId: b.id,
              ...(reason !== undefined ? { reason } : {}),
              ...(desc !== undefined ? { description: desc.trim() || null } : {}),
            }),
          );
          if (!e) await ctx.onChanged();
          setBusy(null);
          if (e) return setErr(e);
          setReason(undefined);
          setDesc(undefined);
        }}
      >
        Salva
      </Btn>
    ),
    sheet: (
      <Sheet open={delOpen} onClose={() => busy !== "del" && setDelOpen(false)}>
        <h2 className={s.stitle}>Eliminare {title.toLowerCase()}?</h2>
        <p className={s.scall}>
          {ins ? `${ins.name}, ` : ""}
          {whenLabel(toDate(b.startsAt), toDate(b.endsAt)).toLowerCase()}.
        </p>
        {b.recurrenceGroupId && (
          <div className={s.sec} style={{ marginTop: 24 }}>
            <Choice
              value={delScope}
              onChange={setDelScope}
              options={[
                { value: "one", label: "Solo questo" },
                { value: "all", label: "Tutta la serie", sub: "Ogni settimana, anche le passate" },
              ]}
            />
          </div>
        )}
        {err && <p className={s.err}>{err}</p>}
        <Btn
          variant="primary"
          size="lg"
          block
          style={{ marginTop: 24 }}
          loading={busy === "del"}
          onClick={async () => {
            setBusy("del");
            const r = delScope === "all" && b.recurrenceGroupId ? await deleteInstructorBlockRecurrence(b.recurrenceGroupId) : await deleteInstructorBlock(b.id);
            const e = fail(r);
            setBusy(null);
            if (e) return setErr(e);
            setDelOpen(false);
            await ctx.onChanged();
            ctx.onClose();
          }}
        >
          Elimina
        </Btn>
      </Sheet>
    ),
  };
}

/* ══ Il pannello: dettaglio, «Sposta», «Nuova guida» in un solo SidePanel ══ */

export type PanelState =
  | { mode: "detail"; hit: BlockHit }
  | { mode: "move"; hit: BlockHit; to: Slot; via: MoveVia }
  | { mode: "new"; seed: NewSeed }
  | { mode: "request"; req: ConsorzioGuideRequestDetail; slot: Slot };

const GUIDE_KINDS = new Set<BlockKind>(["guida", "proposta", "assente", "attesa", "rifiutata", "occupato"]);

export function AgendaPanel({
  state,
  setState,
  boot,
  vehiclesEnabled,
  onChanged,
  instructorName,
  isOutside,
}: {
  state: PanelState | null;
  setState: (s: PanelState | null) => void;
  boot: Boot | null;
  vehiclesEnabled: boolean;
  onChanged: () => Promise<void> | void;
  instructorName: (id: string) => string;
  isOutside: (slot: Slot) => boolean;
}) {
  const nameOrder = useStudentNameOrder();
  const onClose = React.useCallback(() => setState(null), [setState]);
  const hit = state?.mode === "detail" ? state.hit : null;
  const ctx = React.useMemo<Ctx | null>(
    () =>
      hit && boot
        ? {
            boot,
            hit,
            nameOrder,
            onChanged,
            onClose,
            vehiclesEnabled,
            onMove: hit.locked ? null : () => setState({ mode: "move", hit, to: { instructorId: hit.instructorId, day: hit.day, startMin: hit.startMin, endMin: hit.endMin }, via: "panel" }),
            onNew: (seed) => setState({ mode: "new", seed }),
          }
        : null,
    [hit, boot, nameOrder, onChanged, onClose, vehiclesEnabled, setState],
  );
  const kind = hit?.kind;
  // tutti gli hook girano sempre (stesso ordine); vince quello dello stato
  const guide = useGuide(ctx && kind && GUIDE_KINDS.has(kind) ? ctx : null);
  const exam = useExam(ctx && kind === "esame" ? ctx : null);
  const group = useGroup(ctx && kind === "gruppo" ? ctx : null);
  const cancelled = useCancelled(ctx && kind === "annullata" ? ctx : null);
  const block = useBlock(ctx && (kind === "blocco" || kind === "teoria") ? ctx : null);
  const move = useMove(
    state?.mode === "move" && boot
      ? {
          boot,
          hit: state.hit,
          to: state.to,
          via: state.via,
          instructorName,
          isOutside,
          onTo: (to) => setState({ ...state, to }),
          onRevert: () => setState({ mode: "detail", hit: state.hit }),
          onSaved: (h) => setState(h ? { mode: "detail", hit: h } : null),
          onChanged,
        }
      : null,
  );
  const create = useNew(
    state?.mode === "new" && boot
      ? {
          boot,
          seed: state.seed,
          instructorName,
          isOutside,
          onSeed: (seed) => setState({ mode: "new", seed }),
          onChanged,
          onClose,
          onCreated: (h) => setState(h ? { mode: "detail", hit: h } : null),
          vehiclesEnabled,
        }
      : null,
  );
  const request = useRequest(
    state?.mode === "request"
      ? { req: state.req, slot: state.slot, instructorName, isOutside, onChanged, onDone: onClose }
      : null,
  );
  const content = guide ?? exam ?? group ?? cancelled ?? block ?? move ?? create ?? request;

  // il blocco può sparire (annullato, eliminato, settimana cambiata): il pannello si chiude
  const open = Boolean(state && content);
  React.useEffect(() => {
    if (state && boot && !content) onClose();
  }, [state, boot, content, onClose]);

  return (
    <>
      <SidePanel open={open} onClose={onClose} contentKey={content?.key ?? "none"} right={content?.right} footer={content?.footer}>
        {content ? <div className={s.ap}>{content.body}</div> : null}
      </SidePanel>
      {content?.sheet}
    </>
  );
}
