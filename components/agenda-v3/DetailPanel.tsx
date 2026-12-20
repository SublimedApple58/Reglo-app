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
import { GroupLessonManageDialog } from "@/components/pages/Autoscuole/dialogs/GroupLessonManageDialog";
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
  styles as s,
} from "./kit";
import { blockReasonLabel, hm, type BlockKind } from "./model";
import { cancellationNoticeLabel, cancelledByLabel, isShortNotice, lateCancellationLabel } from "@/lib/autoscuole/cancelled-lesson-blocks";
import type { BlockHit } from "./Grid";
import {
  loadLocations,
  loadPaymentMode,
  paymentState,
  useExtras,
  useOnce,
  type Location,
} from "./detail-data";

type Boot = AgendaBootstrapPayload;
type Appointment = Boot["appointments"][number];
type Block = { id: string; instructorId: string; startsAt: string; endsAt: string; reason: string | null; description?: string | null; recurrenceGroupId?: string | null };

/* ── parole e date ────────────────────────────────────────────────────── */

const DAY_LONG = ["Domenica", "Lunedì", "Martedì", "Mercoledì", "Giovedì", "Venerdì", "Sabato"];
const MONTHS = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
const MON_SHORT = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"];
const pad = (n: number) => String(n).padStart(2, "0");
const toDate = (v: string | Date) => (v instanceof Date ? v : new Date(v));
const hhmm = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const endOf = (a: { startsAt: string | Date; endsAt?: string | Date | null }) =>
  a.endsAt ? toDate(a.endsAt) : new Date(toDate(a.startsAt).getTime() + 30 * 60_000);
const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();
function whenLabel(start: Date, end: Date) {
  const day = `${DAY_LONG[start.getDay()]} ${start.getDate()} ${MONTHS[start.getMonth()]}`;
  if (start.getHours() === 0 && start.getMinutes() === 0 && end.getTime() - start.getTime() >= 86_400_000 - 60_000) return `${day}, tutto il giorno`;
  return sameDay(start, end) ? `${day}, ${hhmm(start)} – ${hhmm(end)}` : `${day}, ${hhmm(start)} – ${end.getDate()} ${MONTHS[end.getMonth()]}, ${hhmm(end)}`;
}
const stamp = (iso: string) => {
  const d = new Date(iso);
  return `${d.getDate()} ${MON_SHORT[d.getMonth()]}, ${hhmm(d)}`;
};
const firstName = (n: string) => n.trim().split(/\s+/)[0] ?? n;

const LESSON_TYPES = [
  { value: "manovre", label: "Manovre" },
  { value: "urbano", label: "Urbano" },
  { value: "extraurbano", label: "Extraurbano" },
  { value: "notturna", label: "Notturna" },
  { value: "autostrada", label: "Autostrada" },
  { value: "parcheggio", label: "Parcheggio" },
  { value: "altro", label: "Altro" },
] as const;
const TYPE_VALUES = new Set<string>(LESSON_TYPES.map((t) => t.value));
const typeLabel = (types: string[]) =>
  types.length ? types.map((t) => LESSON_TYPES.find((x) => x.value === t)?.label ?? t).join(", ") : "Da scegliere";
const initialTypes = (a: Appointment) => {
  const list = (a.types ?? []).filter((t) => TYPE_VALUES.has(t));
  return list.length ? list : TYPE_VALUES.has(a.type) ? [a.type] : [];
};

const STATUS_NOTE: Record<string, string> = {
  proposal: "Proposta all'allievo, in attesa di risposta",
  consortium_pending: "Richiesta al consorzio, in attesa",
  consortium_rejected: "Rifiutata dal consorzio",
  consortium_cancelled: "Annullata dal consorzio",
  consortium_busy: "Occupato da un'altra autoscuola del consorzio",
};

const sameList = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);
const fail = (r: { success: boolean; message?: string }) => (r.success ? null : r.message ?? "Non è andata. Riprova.");

/* ── pezzi comuni ─────────────────────────────────────────────────────── */

function Back({ onClick }: { onClick: () => void }) {
  return (
    <TextLink className={s.back} onClick={onClick} style={{ textDecoration: "none" }}>
      <IcoPrev size={18} />
      Indietro
    </TextLink>
  );
}

/** Lista di scelte a una riga (istruttore, veicolo, partenza…). */
function PickList<T extends string | null>({
  items,
  value,
  onPick,
}: {
  items: { value: T; label: string; sub?: string; face?: boolean }[];
  value: T;
  onPick: (v: T) => void;
}) {
  return (
    <div className={s.list}>
      {items.map((it) => (
        <button key={String(it.value)} type="button" className={cn(s.it, it.value === value && s.itOn)} onClick={() => onPick(it.value)}>
          {it.face && <Face name={it.label} />}
          <span className={s.grow}>
            {it.label}
            {it.sub && <small>{it.sub}</small>}
          </span>
          {it.value === value && (
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="m5 12 5 5 9-10" />
            </svg>
          )}
        </button>
      ))}
    </div>
  );
}

type Presence = "present" | "absent";
function PresenceSeg({ value, onChange, disabled }: { value: Presence | null; onChange: (v: Presence) => void; disabled?: boolean }) {
  return (
    <div style={disabled ? { pointerEvents: "none", opacity: 0.6 } : undefined}>
      <SegmentedControl
        fluid
        className={cn(s.segLg, value === "present" && s.presYes, value === "absent" && s.presNo)}
        value={value}
        onChange={onChange}
        options={[
          { value: "present", label: "Presente" },
          { value: "absent", label: "Assente" },
        ]}
      />
    </div>
  );
}

export type PanelContent = { key: string; body: React.ReactNode; footer?: React.ReactNode; right?: React.ReactNode; sheet?: React.ReactNode };
type Ctx = {
  boot: Boot;
  hit: BlockHit;
  nameOrder: StudentNameOrder;
  onChanged: () => Promise<void> | void;
  onClose: () => void;
  vehiclesEnabled: boolean;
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
  const [cancelOpen, setCancelOpen] = React.useState(false);
  const [evalSheet, setEvalSheet] = React.useState<null | {
    items: { id: string; label: string; scaleMax: number }[];
    scores: Record<string, number | null>;
  }>(null);

  React.useEffect(() => {
    setSub(null);
    setDraft({});
    setErr(null);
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
    setErr(null);
    const r = await updateAutoscuolaAppointmentStatus({ appointmentId: a.id, status: v === "present" ? "checked_in" : "no_show" });
    setBusy(null);
    const e = fail(r);
    if (e) return setErr(e);
    reloadExtras();
    await onChanged();
  };
  const setPaid = async (paid: boolean) => {
    setBusy("pay");
    setErr(null);
    const r = await setManualPaymentStatus({ appointmentId: a.id, status: paid ? "paid" : "unpaid" });
    setBusy(null);
    const e = fail(r);
    if (e) return setErr(e);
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
            <PickList items={boot.instructors.map((i) => ({ value: i.id, label: i.name, face: true }))} value={curInstructorId ?? ""} onPick={(v) => done({ instructorId: v })} />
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
                  className={s.segLg}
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
          {err && <p className={s.err}>{err}</p>}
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

  const body = (
    <>
      <h2 className={s.ptitle}>{name}</h2>
      <p className={cn(s.psub, s.num)}>{whenLabel(start, end)}</p>
      {(STATUS_NOTE[status] || cancelled) && <p className={s.psub}>{cancelled ? "Guida annullata" : STATUS_NOTE[status]}</p>}
      {canCancel && (
        <div className={s.acts}>
          <Btn variant="secondary" disabled title="Arriva con i gesti (fase 6)">
            Sposta
          </Btn>
          <Btn variant="secondary" onClick={() => setCancelOpen(true)}>
            {past ? "Rimuovi dallo storico" : "Annulla guida"}
          </Btn>
        </div>
      )}

      {/* una sola cosa protagonista: il pagamento da incassare */}
      {pay?.due && (
        <div className={cn(s.hero, s.fadeIn)}>
          <h3>Da pagare</h3>
          <p className={s.num}>
            {status === "no_show" || cancelled
              ? `Penale per annullamento tardivo${a.penaltyAmount ? ` · ${a.penaltyAmount} €` : ""}`
              : "Pagamento in sede"}
          </p>
          {pay.canToggle && (
            <Btn variant="primary" block loading={busy === "pay"} onClick={() => void setPaid(true)}>
              Segna come pagata
            </Btn>
          )}
        </div>
      )}

      {canPresence && (
        <div className={s.sec}>
          <p className={s.lbl}>{presence ? "Presenza" : "Presenza da segnare"}</p>
          <PresenceSeg value={presence} onChange={(v) => void setPresence(v)} disabled={busy === "presence"} />
          {presence && extras?.outcomeBy?.name && extras.outcomeAt && (
            <p className={cn(s.who, s.fadeIn)}>
              {extras.outcomeBy.name} · {stamp(extras.outcomeAt)}
            </p>
          )}
        </div>
      )}

      <Rows>
        <Row k="Istruttore" face={curInstructor ? { name: curInstructor.name } : undefined} onClick={!isConsortium ? () => setSub("istruttore") : undefined}>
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
function CancelSheet({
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
            className={s.segLg}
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
              items={boot.instructors.map((i) => ({ value: i.id, label: i.name, face: true }))}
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
          <h2 className={s.ptitle}>Con</h2>
          <p className={s.psub}>Gli altri istruttori che accompagnano.</p>
          <div className={s.sec} style={{ marginTop: 16 }}>
            {boot.instructors
              .filter((i) => i.id !== curInstructorId)
              .map((i) => (
                <Check key={i.id} face={{ name: i.name }} checked={curCo.includes(i.id)} onChange={(on) => setCoIds(on ? [...curCo, i.id] : curCo.filter((x) => x !== i.id))}>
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

  const body = (
    <>
      <h2 className={s.ptitle}>{title}</h2>
      <p className={cn(s.psub, s.num)}>{hasTime ? whenLabel(start, end) : `${DAY_LONG[start.getDay()]} ${start.getDate()} ${MONTHS[start.getMonth()]}, orario da definire`}</p>
      <div className={s.acts}>
        <Btn variant="secondary" disabled title="Arriva con i gesti (fase 6)">
          Sposta
        </Btn>
        <Btn variant="secondary" disabled title="Arriva col menu «…» (fase 7)">
          Stampa
        </Btn>
        <Btn variant="secondary" onClick={() => setCancelOpen(true)}>
          Annulla esame
        </Btn>
      </div>
      <div className={s.sec}>
        <p className={s.lbl}>{real.some((r) => canRecordExamOutcome({ type: r.type, status: r.status, studentId: r.student.id, startsAt: r.startsAt })) ? "Esito" : "Allievi"}</p>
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
                    className={cn(s.segOut, value === "idoneo" && s.outYes, value === "respinto" && s.outNo)}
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
        <Row k="Accompagna" face={curInstructor ? { name: curInstructor.name } : undefined} onClick={() => setSub("accompagna")}>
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

/* ══ Guida di gruppo ══════════════════════════════════════════════════ */

type GroupData = {
  id: string;
  startsAt: string;
  endsAt: string | null;
  capacity: number;
  kind: string;
  instructorName: string | null;
  vehicleName: string | null;
  followVehicleName: string | null;
  notes: string | null;
  participants: Array<{ appointmentId: string; studentName: string | null; attendance: string; vehicleName: string | null; outcomeBy: { name: string | null } | null; outcomeAt: string | null }>;
};
const groupCache = new Map<string, GroupData>();

function useGroup(ctx: Ctx | null): PanelContent | null {
  const rep = ctx ? ctx.boot.appointments.find((x) => ctx.hit.ids.includes(x.id)) ?? null : null;
  const glId = rep?.groupLessonId ?? null;
  const [data, setData] = React.useState<GroupData | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [err, setErr] = React.useState<string | null>(null);
  const [menu, setMenu] = React.useState(false);
  const [manage, setManage] = React.useState(false);
  const [cancelOpen, setCancelOpen] = React.useState(false);
  const moreRef = React.useRef<HTMLButtonElement>(null);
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
    if (!glId) return setData(null);
    setData(groupCache.get(glId) ?? null);
    let live = true;
    void load(glId).then((d) => live && d && setData(d));
    return () => {
      live = false;
    };
  }, [glId, load]);

  if (!ctx || !rep || !glId) return null;
  const { onChanged } = ctx;
  const moto = rep.groupLessonKind === "moto";
  const start = toDate(rep.startsAt);
  const end = endOf(rep);
  const started = start.getTime() - 10 * 60_000 <= Date.now();
  const seats = data?.participants.filter((p) => p.appointmentId) ?? [];
  const refresh = async () => {
    const d = await load(glId);
    if (d) setData(d);
    await onChanged();
  };
  const run = async (tag: string, fn: () => Promise<{ success: boolean; message?: string }>) => {
    setBusy(tag);
    setErr(null);
    const e = fail(await fn());
    if (!e) await refresh();
    setBusy(null);
    if (e) setErr(e);
  };

  const body = (
    <>
      <h2 className={s.ptitle}>{moto ? "Guida di gruppo moto" : "Guida di gruppo"}</h2>
      <p className={cn(s.psub, s.num)}>{whenLabel(start, end)}</p>
      <div className={s.acts}>
        <Btn variant="secondary" disabled title="Arriva con i gesti (fase 6)">
          Sposta
        </Btn>
        <Btn variant="secondary" onClick={() => setCancelOpen(true)}>
          Annulla gruppo
        </Btn>
      </div>
      <div className={cn(s.sec, data && s.fadeIn)} style={data ? undefined : { opacity: 0 }}>
        <p className={s.lbl}>
          Partecipanti <span className={s.num} style={{ color: "var(--ink2)", fontWeight: 500 }}>{seats.length}/{data?.capacity ?? rep.groupLessonCapacity ?? 3}</span>
        </p>
        <div className={s.list}>
          {seats.map((p) => {
            const name = p.studentName ?? "Allievo";
            const v: Presence | null = p.attendance === "present" ? "present" : p.attendance === "absent" ? "absent" : null;
            const sub = [p.vehicleName, v && p.outcomeBy?.name && p.outcomeAt ? `${p.outcomeBy.name} · ${stamp(p.outcomeAt)}` : null].filter(Boolean).join(" · ");
            return (
              <div key={p.appointmentId} className={s.seat}>
                <div className={s.seatHead}>
                  <Face name={name} />
                  <span className={s.grow}>
                    <span className={s.seatName}>{name}</span>
                    {sub && <small>{sub}</small>}
                  </span>
                </div>
                {started && (
                  <SegmentedControl
                    fluid
                    className={cn(s.segOut, s.segFull, v === "present" && s.outYes, v === "absent" && s.outNo)}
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
        {started && seats.some((p) => p.attendance !== "present") && (
          <Btn variant="secondary" style={{ marginTop: 16 }} loading={busy === "all"} onClick={() => void run("all", () => markGroupLessonAllPresent({ groupLessonId: glId }))}>
            Segna tutti presenti
          </Btn>
        )}
      </div>
      <Rows>
        <Row k="Istruttore" face={rep.instructor ? { name: rep.instructor.name } : undefined}>
          {rep.instructor?.name ?? "Da scegliere"}
        </Row>
        {data?.vehicleName && <Row k="Veicolo">{data.vehicleName}</Row>}
        {data?.followVehicleName && <Row k="Auto al seguito">{data.followVehicleName}</Row>}
      </Rows>
      {data?.notes && (
        <div className={s.sec}>
          <p className={s.lbl}>Nota</p>
          <p className={s.psub}>{data.notes}</p>
        </div>
      )}
      {err && <p className={s.err}>{err}</p>}
    </>
  );

  return {
    key: `gl:${glId}`,
    body,
    right: (
      <IconBtn label="Altro" ref={moreRef} onClick={() => setMenu((o) => !o)}>
        <IcoDots />
      </IconBtn>
    ),
    sheet: (
      <>
        <Menu open={menu} onClose={() => setMenu(false)} anchor={moreRef}>
          <MenuItem
            sub="Partecipanti, moto, capienza, inviti"
            onClick={() => {
              setMenu(false);
              setManage(true);
            }}
          >
            Gestisci il gruppo
          </MenuItem>
        </Menu>
        {/* la gestione completa resta quella di oggi finché non si rifà (fase 6) */}
        <GroupLessonManageDialog
          open={manage}
          onOpenChange={setManage}
          groupLessonId={glId}
          instructors={ctx.boot.instructors}
          vehicles={ctx.boot.vehicles}
          vehiclesEnabled={ctx.vehiclesEnabled}
          onChanged={() => void refresh()}
        />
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
      </>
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

  const body = (
    <>
      <h2 className={s.ptitle}>{name}</h2>
      <p className={cn(s.psub, s.num)}>{whenLabel(start, end)}</p>
      <p className={s.psub}>Guida annullata</p>
      <div className={s.acts}>
        <Btn variant="secondary" disabled title="Arriva con la creazione (fase 6)">
          Assegna sostituto
        </Btn>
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
          <Row k="Istruttore" face={{ name: a.instructor.name }}>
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
        disabled={note === undefined || note === (a.agendaNote ?? "")}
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

const REASONS = [
  { value: "sick_leave", label: "Malattia" },
  { value: "ferie", label: "Ferie" },
  { value: "lesson_buffer", label: "Pausa" },
  { value: "theory_lesson", label: "Lezione teorica" },
  { value: "", label: "Blocco" },
] as const;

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
      <h2 className={s.ptitle}>{title}</h2>
      <p className={cn(s.psub, s.num)}>{whenLabel(toDate(b.startsAt), toDate(b.endsAt))}</p>
      <div className={s.acts}>
        <Btn variant="secondary" disabled title="Arriva con i gesti (fase 6)">
          Sposta
        </Btn>
        <Btn variant="secondary" onClick={() => setDelOpen(true)}>
          Elimina
        </Btn>
      </div>
      <Rows>
        {ins && (
          <Row k="Istruttore" face={{ name: ins.name }}>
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

/* ══ Il pannello ══════════════════════════════════════════════════════ */

const GUIDE_KINDS = new Set<BlockKind>(["guida", "proposta", "assente", "attesa", "rifiutata", "occupato"]);

export function DetailPanel({
  hit,
  boot,
  vehiclesEnabled,
  onClose,
  onChanged,
}: {
  hit: BlockHit | null;
  boot: Boot | null;
  vehiclesEnabled: boolean;
  onClose: () => void;
  onChanged: () => Promise<void> | void;
}) {
  const nameOrder = useStudentNameOrder();
  const ctx = React.useMemo<Ctx | null>(
    () => (hit && boot ? { boot, hit, nameOrder, onChanged, onClose, vehiclesEnabled } : null),
    [hit, boot, nameOrder, onChanged, onClose, vehiclesEnabled],
  );
  const kind = hit?.kind;
  // tutti gli hook girano sempre (stesso ordine); vince quello del blocco toccato
  const guide = useGuide(ctx && kind && GUIDE_KINDS.has(kind) ? ctx : null);
  const exam = useExam(ctx && kind === "esame" ? ctx : null);
  const group = useGroup(ctx && kind === "gruppo" ? ctx : null);
  const cancelled = useCancelled(ctx && kind === "annullata" ? ctx : null);
  const block = useBlock(ctx && (kind === "blocco" || kind === "teoria") ? ctx : null);
  const content = guide ?? exam ?? group ?? cancelled ?? block;

  // il blocco può sparire (annullato, eliminato, settimana cambiata): il pannello si chiude
  const open = Boolean(hit && content);
  React.useEffect(() => {
    if (hit && boot && !content) onClose();
  }, [hit, boot, content, onClose]);

  return (
    <>
      <SidePanel open={open} onClose={onClose} contentKey={content?.key ?? "none"} right={content?.right} footer={content?.footer}>
        {content?.body ?? null}
      </SidePanel>
      {content?.sheet}
    </>
  );
}
