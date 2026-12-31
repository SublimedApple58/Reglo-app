"use client";

/**
 * Agenda v3, fase 6 — i moduli «Nuovo esame», «Nuovo blocco» e «Nuova guida di
 * gruppo» del pannello unico. Stesse regole dei dialoghi di oggi
 * (`AutoscuoleAgendaPage` per esame e blocco, `GroupLessonCreateDialog` per il
 * gruppo); qui il «Quando» è la bozza grigia in griglia.
 */

import * as React from "react";
import { useAtomValue } from "jotai";
import { companyAtom } from "@/atoms/company.store";
import { isTheoryEnabled } from "@/lib/services";
import { examLabel, type ExamKind } from "@/lib/autoscuole/exam-kind";
import {
  createExamEvent,
  createGroupLesson,
  createInstructorBlock,
  listOptedInGroupLessonStudents,
} from "@/lib/actions/autoscuole.actions";
import { inviteToGroupLesson } from "@/lib/actions/autoscuole-availability.actions";
import { countHolidayRangeAppointments, createHolidayRange } from "@/lib/actions/autoscuole-holidays.actions";
import { isOwner } from "@/lib/autoscuole/roles";
import { TimePickerInput } from "@/components/ui/time-picker";
import { instructorCanUseVehicle } from "@/lib/autoscuole/group-moto";
import { isMotoLicenseCategory, licensePathPhrase, vehicleServesLicense } from "@/lib/autoscuole/license";
import { resolveGroupPrefilledLocation } from "@/lib/autoscuole/location-for-license";
import { matchesPersonSearch } from "@/lib/autoscuole/people-search";
import { formatStudentName } from "@/lib/autoscuole/student-name-order";
import { useStudentNameOrder } from "@/components/pages/Autoscuole/student-name-order-context";
import { Btn, Check, FieldButton, FieldInput, IcoSearch, Row, Rows, Sheet, Switch, TextArea, styles as s, instructorColor } from "./kit";
import { hm } from "./model";
import type { BlockHit, Slot } from "./Grid";
import { WhenPicker } from "./MovePanel";
import { KindSub } from "./KindSwitch";
import { DayRange, EXAM_DURATIONS, RepeatPick, StepDetails, TimeAndDuration, dayLabel } from "./WhenFields";
import { loadLocations, useOnce, type Location } from "./detail-data";
import { presentLabel, theoryStudentList } from "./theory-attendance";
import { ChapterStep, ChapterValue, loadTheoryChapters, useTheoryChapters, type TheoryChapter } from "./theory-chapter";
import { usePortaleAgenda } from "./portale-agenda";
import { isGestionaleEnabled } from "@/lib/services";
import type { SedutaNuovoEsame } from "@/lib/portale/reading/sedute-nuovo-esame";
import { Back, BLOCK_REASONS, ChoiceStep, StepBack, TextStep, THEORY_NOTE_HINT, noteLabel, DAY_LONG, MONTHS, PickList, durationOptions, fail, lessonDurations, type Boot, type PanelContent } from "./panel-kit";

export type OtherCtx = {
  boot: Boot;
  slot: Slot;
  /** Titolo e segmentato in cima, uguali per tutti i moduli. */
  head: React.ReactNode;
  instructorName: (id: string) => string;
  isOutside: (slot: Slot) => boolean;
  onSlot: (slot: Slot) => void;
  onChanged: () => Promise<void> | void;
  onCreated: (hit: BlockHit | null) => void;
  vehiclesEnabled: boolean;
  /** Allievo già scelto (dalla scheda allievo). */
  studentId?: string | null;
  /** Tipo d'esame già scelto (dalla scheda allievo). */
  examKind?: ExamKind;
  /** «Nuovo impegno» (REG-1005): l'esame parte con «Accompagna · Nessuno». */
  noEscort?: boolean;
  /** REG-882 piano 023: «Mettilo in agenda» (foglio «in sospeso»): allievi e seduta del Portale, già al passo 2. */
  portale?: { studentIds: string[]; quando: string };
};

const dateOf = (day: string, min: number) => {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d, Math.floor(min / 60), min % 60);
};
export const slotLabel = (x: Slot) => {
  const d = dateOf(x.day, 0);
  return `${DAY_LONG[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}, ${hm(x.startMin)} – ${hm(x.endMin)}`;
};

/** «Quando»: campo che apre calendario e orari, più le durate tipiche. */
function When({ c, durations, onOpen, availability = false }: { c: OtherCtx; durations: number[]; onOpen: () => void; availability?: boolean }) {
  const { slot } = c;
  return (
    <div className={s.sec}>
      <p className={s.lbl}>Quando</p>
      <FieldButton onClick={onOpen}>
        <span>{dayLabel(slot.day)}</span>
      </FieldButton>
      <div style={{ marginTop: 12 }}>
        <TimeAndDuration slot={slot} onPick={c.onSlot} durations={durations} />
      </div>
      {availability && c.isOutside(slot) && <p className={s.who}>Fuori dalla disponibilità di {c.instructorName(slot.instructorId)}.</p>}
    </div>
  );
}

/** Conferma in un foglio del kit (mai `window.confirm`). */
function useAsk() {
  const [ask, setAsk] = React.useState<{ title: string; text: string; cta: string; resolve: (ok: boolean) => void } | null>(null);
  const confirm = (title: string, text: string, cta: string) => new Promise<boolean>((resolve) => setAsk({ title, text, cta, resolve }));
  const close = (ok: boolean) => {
    ask?.resolve(ok);
    setAsk(null);
  };
  const sheet = (
    <Sheet open={ask !== null} onClose={() => close(false)}>
      <h2 className={s.stitle}>{ask?.title}</h2>
      <p className={s.scall}>{ask?.text}</p>
      <div className={s.footRow} style={{ marginTop: 24 }}>
        <Btn variant="secondary" size="lg" style={{ flex: 1 }} onClick={() => close(false)}>
          Annulla
        </Btn>
        <Btn variant="primary" size="lg" style={{ flex: 1.4 }} onClick={() => close(true)}>
          {ask?.cta}
        </Btn>
      </div>
    </Sheet>
  );
  return { confirm, sheet };
}

const pastOk = async (slot: Slot, confirm: ReturnType<typeof useAsk>["confirm"], what: string) =>
  dateOf(slot.day, slot.startMin).getTime() >= Date.now() || confirm(`${what} è nel passato`, `${slotLabel(slot)}. La registri lo stesso?`, "Registrala");

/** Lista di allievi con ricerca e caselle (esame, gruppo, presenti alla teoria). */
export function StudentPicker({
  list,
  value,
  onChange,
  max,
}: {
  list: { id: string; name: string; sub?: string }[];
  value: string[];
  onChange: (ids: string[]) => void;
  max?: number;
}) {
  const [q, setQ] = React.useState("");
  // suggeriti subito, prima di scrivere (riscontro di Tiziano, 20/12)
  // ordine fisso: spuntare un allievo non sposta le righe
  const shown = q.trim() ? list.filter((st) => value.includes(st.id) || matchesPersonSearch(st.name, q)).slice(0, 40) : list.filter((st, i) => i < 40 || value.includes(st.id));
  return (
    <>
      <FieldInput icon={<IcoSearch />} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca un allievo" autoFocus />
      <div style={{ marginTop: 8 }}>
        {shown.map((st) => (
          <Check
            key={st.id}
            face={{ name: st.name }}
            checked={value.includes(st.id)}
            onChange={(on) => {
              if (on && max !== undefined && value.length >= max) return;
              onChange(on ? [...value, st.id] : value.filter((x) => x !== st.id));
            }}
          >
            {st.name}
            {st.sub && <small className={s.small}>{st.sub}</small>}
          </Check>
        ))}
        {q.trim() && !shown.length && <p className={s.who}>Nessun allievo con questo nome.</p>}
      </div>
    </>
  );
}

const namesLabel = (ids: string[], nameOf: (id: string) => string) =>
  ids.length === 0 ? null : ids.length <= 2 ? ids.map(nameOf).join(", ") : `${nameOf(ids[0])} e altri ${ids.length - 1}`;

/* ══ Nuovo esame ═══════════════════════════════════════════════════════ */

export function useNewExam(c: OtherCtx | null): PanelContent | null {
  const nameOrder = useStudentNameOrder();
  const company = useAtomValue(companyAtom);
  const theoryOn = isTheoryEnabled(company?.services ?? null);
  const active = Boolean(c);
  const [kind, setKind] = React.useState<ExamKind>("driving");
  const [ids, setIds] = React.useState<string[]>([]);
  const [notes, setNotes] = React.useState("");
  /** undefined = l'istruttore della colonna; null = senza accompagnatore (teoria e guida, decisione 26/12). */
  const [escort, setEscort] = React.useState<string | null | undefined>(undefined);
  const [vehicleId, setVehicleId] = React.useState<string | null>(null);
  const [sub, setSub] = React.useState<null | "quando" | "allievi" | "istruttore" | "auto" | "nota">(null);
  const [step, setStep] = React.useState<1 | 2>(1);
  // nessuna voce scelta all'apertura: si accende dopo il primo tocco
  const [picked, setPicked] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const readiness = useQuizReadiness(active && theoryOn);
  const ask = useAsk();
  // REG-882 piano 023: le sedute del Portale, già in cache dall'apertura dell'agenda
  const portale = usePortaleAgenda(isGestionaleEnabled(company?.services ?? null));
  /** Seduta scelta in «Quando» (o arrivata da «Mettilo in agenda»): vale finché il giorno resta il suo. */
  const [seduta, setSeduta] = React.useState<{ date: string; quando: string; id: string | null } | null>(null);
  const seedStudent = c?.studentId ?? null;
  const seedKind = c?.examKind ?? "driving";
  const seedNoEscort = c?.noEscort === true;
  const seedPortale = c?.portale ?? null;
  const seedDay = c?.slot.day ?? "";
  // Il seme si applica DURANTE il render dell'apertura (non in un effetto): il primo fotogramma è già il passo
  // giusto. Con l'effetto «Mettilo in agenda» si apriva sul passo 1 e sfumava al 2 (visto col bundle di
  // produzione, 31/12).
  const seedKey = active ? JSON.stringify([seedStudent, seedKind, seedNoEscort, seedPortale]) : null;
  const [appliedSeed, setAppliedSeed] = React.useState<string | null>(null);
  if (seedKey !== appliedSeed) {
    setAppliedSeed(seedKey);
    if (seedKey !== null) {
      setKind(seedKind);
      setIds(seedPortale ? seedPortale.studentIds : seedStudent ? [seedStudent] : []);
      setNotes("");
      setEscort(seedNoEscort ? null : undefined);
      setVehicleId(null);
      setSub(null);
      setStep(seedPortale ? 2 : 1);
      setPicked(Boolean(seedPortale));
      setErr(null);
      setSeduta(seedPortale ? { date: seedDay, quando: seedPortale.quando, id: null } : null);
    }
  }
  if (!c) return null;
  const { boot, slot } = c;
  const theory = theoryOn && kind === "theory";
  const instructorId = escort === undefined ? slot.instructorId : escort;
  const nameOf = (id: string) => {
    const st = boot.students.find((x) => x.id === id);
    return st ? formatStudentName(st, nameOrder) : "Allievo";
  };
  const vehicles = c.vehiclesEnabled ? boot.vehicles ?? [] : [];
  const vehicle = vehicles.find((v) => v.id === vehicleId) ?? null;
  const sedute: SedutaNuovoEsame[] = portale?.sedute[theory ? "theory" : "driving"] ?? [];
  const sedutaOn = seduta && seduta.date === slot.day ? seduta : null;
  // la seduta arrivata da «Mettilo in agenda» si spunta nell'elenco se c'è (stesso giorno)
  const sedutaCheck = sedutaOn ? sedutaOn.id ?? sedute.find((x) => x.date === sedutaOn.date)?.id ?? null : null;

  const create = async () => {
    if (!ids.length) return;
    if (!(await pastOk(slot, ask.confirm, "L'esame"))) return;
    setBusy(true);
    setErr(null);
    const res = await createExamEvent({
      kind: theory ? "theory" : "driving",
      studentIds: ids,
      startsAt: dateOf(slot.day, slot.startMin).toISOString(),
      endsAt: dateOf(slot.day, slot.endMin).toISOString(),
      instructorId: instructorId || null,
      ...(!theory && vehicleId ? { vehicleId } : {}),
      notes: notes.trim() || undefined,
    } as Parameters<typeof createExamEvent>[0]);
    const e = fail(res);
    if (e) {
      setBusy(false);
      return setErr(e);
    }
    await c.onChanged();
    setBusy(false);
    c.onCreated(null);
  };
  /* allievi: per la teoria prima chi è in Teoria, dal più pronto ai quiz */
  const studentList = () => {
    const rows = boot.students.map((st) => {
      const score = readiness?.get(st.id);
      const inTheory = st.studentPhase === "TEORIA";
      const subLine = theory && inTheory
        ? score === undefined
          ? "In teoria"
          : `Prontezza quiz ${score}%${score >= READY_SCORE ? " · pronto per l'esame" : ""}`
        : licensePathPhrase(st.licenseCategory, st.transmission) || undefined;
      return { id: st.id, name: formatStudentName(st, nameOrder), sub: subLine, rank: theory ? (inTheory ? 1000 + (score ?? 0) : 0) : 0 };
    });
    return theory ? [...rows].sort((a, b) => b.rank - a.rank) : rows;
  };

  let body: React.ReactNode;
  if (sub === "quando")
    body = (
      <WhenPicker
        title="Quando"
        slot={slot}
        onBack={() => setSub(null)}
        onPick={(x) => {
          setSeduta(null);
          c.onSlot(x);
        }}
        hideValue={Boolean(sedutaCheck)}
        before={
          sedute.length > 0 ? (
            <div className={s.sec} style={{ marginTop: 20 }}>
              <p className={s.lbl}>Sedute del Portale</p>
              <PickList<string | null>
                items={sedute.map((x) => ({ value: x.id, label: x.title, sub: x.sub }))}
                value={sedutaCheck}
                onPick={(id) => {
                  const x = sedute.find((y) => y.id === id);
                  if (!x) return;
                  setSeduta({ date: x.date, quando: x.quando, id: x.id });
                  c.onSlot({ ...slot, day: x.date });
                  setSub(null);
                }}
              />
              <p className={s.who}>
                {portale?.sedute.letti ? `Lette dal Portale ${portale.sedute.letti}. ` : ""}L&apos;ora la scegli tu: il Portale dà solo il giorno.
              </p>
            </div>
          ) : undefined
        }
      />
    );
  else if (sub === "istruttore")
    body = (
      <>
        <Back onClick={() => setSub(null)} />
        <h2 className={s.ptitle}>Accompagna</h2>
        <div className={s.sec} style={{ marginTop: 20 }}>
          <PickList<string>
            items={[
              { value: "", label: "Nessuno", sub: "L'esame non occupa nessun istruttore" },
              ...boot.instructors.map((i) => ({ value: i.id, label: i.name, face: true, color: i.color })),
            ]}
            value={instructorId ?? ""}
            onPick={(id) => {
              if (!id) setEscort(null);
              else {
                setEscort(undefined);
                c.onSlot({ ...slot, instructorId: id });
              }
              setSub(null);
            }}
          />
        </div>
      </>
    );
  else if (sub === "auto")
    body = (
      <>
        <Back onClick={() => setSub(null)} />
        <h2 className={s.ptitle}>Auto</h2>
        <div className={s.sec} style={{ marginTop: 20 }}>
          <PickList<string>
            items={[{ value: "", label: "Nessuna" }, ...vehicles.map((v) => ({ value: v.id, label: v.name }))]}
            value={vehicleId ?? ""}
            onPick={(id) => {
              setVehicleId(id || null);
              setSub(null);
            }}
          />
        </div>
      </>
    );
  else if (sub === "allievi")
    body = (
      <>
        <Back onClick={() => setSub(null)} />
        <h2 className={s.ptitle}>Allievi</h2>
        <div className={s.sec} style={{ marginTop: 20 }}>
          <StudentPicker list={studentList()} value={ids} onChange={setIds} />
        </div>
      </>
    );
  else if (sub === "nota") body = <TextStep title="Nota" value={notes} onChange={setNotes} onBack={() => setSub(null)} />;
  else if (step === 1)
    body = (
      <ChoiceStep
        head={c.head}
        title="Che esame"
        items={(theoryOn ? (["driving", "theory"] as ExamKind[]) : (["driving"] as ExamKind[])).map((v) => ({ value: v, label: examLabel(v) }))}
        value={picked ? kind : null}
        onPick={(v) => {
          setKind(v);
          setPicked(true);
          setErr(null);
          setStep(2);
        }}
      />
    );
  else
    body = (
      <StepDetails
        title="Nuovo esame"
        choice={{ k: "Che esame", value: examLabel(theory ? "theory" : "driving"), onClick: () => setStep(1) }}
        onBack={() => setStep(1)}
        slot={slot}
        onDay={() => setSub("quando")}
        daySub={sedutaOn?.quando}
        onPick={c.onSlot}
        durations={EXAM_DURATIONS}
      >
        <Rows>
          <Row k="Allievi" onClick={() => setSub("allievi")}>
            {/* tutti i nomi, la riga li taglia coi puntini (anteprima REG-882 «Nuovo esame» dal Portale) */}
            {ids.length ? ids.map(nameOf).join(", ") : <span className={s.muted}>Da scegliere</span>}
          </Row>
          {instructorId ? (
            <Row k="Accompagna" face={{ name: c.instructorName(instructorId), color: instructorColor(instructorId) }} onClick={() => setSub("istruttore")}>
              {c.instructorName(instructorId)}
            </Row>
          ) : (
            <Row k="Accompagna" onClick={() => setSub("istruttore")}>
              Nessuno
            </Row>
          )}
          {!theory && vehicles.length > 0 && (
            <Row k="Auto" onClick={() => setSub("auto")}>
              {vehicle?.name ?? <span className={s.muted}>Nessuna</span>}
            </Row>
          )}
          <Row k="Nota" onClick={() => setSub("nota")}>
            {noteLabel(notes) ?? <span className={s.muted}>Facoltativa</span>}
          </Row>
        </Rows>
        {ids.length > 0 && <p className={s.who}>{ids.length === 1 ? "L'allievo riceve" : "Gli allievi ricevono"} una notifica.</p>}
        {err && <p className={s.err}>{err}</p>}
      </StepDetails>
    );

  return {
    key: `new:${sub ?? ""}:${step}`,
    body,
    footer:
      sub === "allievi" ? (
        <Btn variant="primary" size="lg" block onClick={() => setSub(null)}>
          {ids.length ? `Fatto · ${ids.length}` : "Fatto"}
        </Btn>
      ) : sub || step === 1 ? undefined : (
        <Btn variant="primary" size="lg" block disabled={!ids.length} loading={busy} onClick={() => void create()}>
          Crea esame
        </Btn>
      ),
    sheet: ask.sheet,
  };
}

/** Soglia di «pronto per l'esame» dei quiz (D10): come la sala quiz. */
const READY_SCORE = 70;

/**
 * Prontezza ai quiz per allievo (0-100), dalla GET della sala quiz. Avviata
 * all'apertura del modulo, così l'elenco degli allievi è già ordinato quando
 * si apre. Solo il titolare la riceve: per gli altri resta vuota e l'elenco
 * mette comunque prima chi è in Teoria.
 */
function useQuizReadiness(enabled: boolean): Map<string, number> | null {
  const [map, setMap] = React.useState<Map<string, number> | null>(null);
  const started = React.useRef(false);
  React.useEffect(() => {
    if (!enabled || started.current) return;
    started.current = true;
    void fetch("/api/autoscuole/quiz/stats/owner")
      .then((r) => (r.ok ? r.json() : null))
      .then((res: { success?: boolean; data?: { studentId: string; readinessScore: number }[] } | null) => {
        if (!res?.success || !Array.isArray(res.data)) return;
        setMap(new Map(res.data.map((x) => [x.studentId, x.readinessScore])));
      })
      .catch(() => undefined);
  }, [enabled]);
  return map;
}

/* ══ Nuovo blocco (pausa, ferie, malattia, lezione teorica) ═════════════ */

const WEEKS = [4, 8, 12, 26] as const;

export function useNewBlock(c: OtherCtx | null): PanelContent | null {
  const active = Boolean(c);
  const [reason, setReason] = React.useState<string>("");
  const [desc, setDesc] = React.useState("");
  const [repeat, setRepeat] = React.useState(false);
  const [weeks, setWeeks] = React.useState<number>(12);
  const [sub, setSub] = React.useState<null | "quando" | "istruttore" | "presenti" | "descrizione" | "nome">(null);
  // Ferie, Malattia e Chiusura sono a GIORNI interi (Tiziano 27/12): dal / al, niente orario
  const [range, setRange] = React.useState<{ from: string; to: string } | null>(null);
  const [sickFrom, setSickFrom] = React.useState<string | null>(null);
  const [closeName, setCloseName] = React.useState("");
  // chiusura con guide in quei giorni: la domanda arriva al momento di chiudere (Tiziano 27/12)
  const [closeAsk, setCloseAsk] = React.useState<number | null>(null);
  const company = useAtomValue(companyAtom);
  const canClose = company?.role === "admin" || isOwner(company?.autoscuolaRole ?? null);
  // step 1 «Che cos'è», step 2 i dettagli (Tiziano 27/12: niente modulo lungo da scorrere)
  const [step, setStep] = React.useState<1 | 2>(1);
  const [picked, setPicked] = React.useState(false);
  const [present, setPresent] = React.useState<string[]>([]);
  // ordine dell'elenco fissato all'apertura della scelta: spuntare non sposta le righe
  const [pickOrder, setPickOrder] = React.useState<string[]>([]);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const nameOrder = useStudentNameOrder();
  React.useEffect(() => {
    if (!active) return;
    setReason("");
    setDesc("");
    setRepeat(false);
    setWeeks(12);
    setSub(null);
    setStep(1);
    setPicked(false);
    setPresent([]);
    setRange(null);
    setSickFrom(null);
    setCloseName("");
    setCloseAsk(null);
    setErr(null);
  }, [active]);
  if (!c) return null;
  const { boot, slot } = c;
  const closure = reason === "closure";
  const label = closure ? "Chiusura autoscuola" : BLOCK_REASONS.find((r) => r.value === reason)?.label ?? "Blocco";
  const theory = reason === "theory_lesson";
  const byDays = closure || reason === "ferie" || reason === "sick_leave";
  const days = range ?? { from: slot.day, to: slot.day };

  /** Ferie e malattia: le rotte della scheda Assenze (blocchi a giornata, guide annullate con notifica). */
  const createDays = async (cancelAppointments = false) => {
    setBusy(true);
    setErr(null);
    let e: string | null = null;
    if (closure) {
      e = fail(await createHolidayRange({ from: days.from, to: days.to, label: closeName.trim() || undefined, cancelAppointments }));
    } else {
      const res = await fetch(reason === "ferie" ? "/api/autoscuole/instructor-vacation" : "/api/autoscuole/instructor-sick-leave", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ instructorId: slot.instructorId, startDate: days.from, endDate: days.to, startTime: reason === "sick_leave" && sickFrom ? sickFrom : undefined }),
      })
        .then((r) => r.json())
        .catch(() => ({ success: false, message: "Connessione assente. Riprova." }));
      e = res?.success ? null : res?.message ?? "Errore nel salvataggio.";
    }
    if (e) {
      setBusy(false);
      return setErr(e);
    }
    await c.onChanged();
    setBusy(false);
    c.onCreated(null);
  };
  /** «Chiudi l'autoscuola»: senza guide chiude subito, altrimenti chiede che fare. */
  const closeSchool = async () => {
    setBusy(true);
    setErr(null);
    const res = await countHolidayRangeAppointments({ from: days.from, to: days.to });
    const e = fail(res);
    if (e) {
      setBusy(false);
      return setErr(e);
    }
    const n = (res as { data?: { count?: number } }).data?.count ?? 0;
    if (n > 0) {
      setBusy(false);
      return setCloseAsk(n);
    }
    await createDays(false);
  };
  const nameOf = (id: string) => {
    const st = boot.students.find((x) => x.id === id);
    return st ? formatStudentName(st, nameOrder) : "Allievo";
  };

  const create = async () => {
    setBusy(true);
    setErr(null);
    const res = await createInstructorBlock({
      instructorId: slot.instructorId,
      startsAt: dateOf(slot.day, slot.startMin).toISOString(),
      endsAt: dateOf(slot.day, slot.endMin).toISOString(),
      reason: reason || undefined,
      description: desc.trim() || undefined,
      recurring: repeat,
      recurringWeeks: repeat ? weeks : undefined,
      studentIds: theory && present.length ? present : undefined,
    });
    const e = fail(res);
    if (e) {
      setBusy(false);
      return setErr(e);
    }
    await c.onChanged();
    setBusy(false);
    const id = (res as { data?: { id?: string } }).data?.id;
    c.onCreated(
      id
        ? { key: `bl:${id}`, kind: reason === "theory_lesson" ? "teoria" : "blocco", ids: [id], instructorId: slot.instructorId, day: slot.day, startMin: slot.startMin, endMin: slot.endMin, title: label }
        : null,
    );
  };

  let body: React.ReactNode;
  if (sub === "quando")
    body = (
      <WhenPicker title="Quando" slot={slot} onBack={() => setSub(null)} onPick={c.onSlot}>
        <RepeatPick
          value={repeat ? weeks : 1}
          options={WEEKS}
          onChange={(n) => {
            setRepeat(n > 1);
            if (n > 1) setWeeks(n);
          }}
        />
      </WhenPicker>
    );
  else if (sub === "presenti")
    body = (
      <>
        <Back onClick={() => setSub(null)} />
        <h2 className={s.ptitle}>Presenti</h2>
        <div className={s.sec} style={{ marginTop: 20 }}>
          <StudentPicker list={theoryStudentList(boot, nameOrder, pickOrder)} value={present} onChange={setPresent} />
        </div>
      </>
    );
  else if (sub === "istruttore")
    body = (
      <>
        <Back onClick={() => setSub(null)} />
        <h2 className={s.ptitle}>Istruttore</h2>
        <div className={s.sec} style={{ marginTop: 20 }}>
          <PickList
            items={boot.instructors.map((i) => ({ value: i.id, label: i.name, face: true, color: i.color }))}
            value={slot.instructorId}
            onPick={(id) => {
              c.onSlot({ ...slot, instructorId: id });
              setSub(null);
            }}
          />
        </div>
      </>
    );
  else if (sub === "descrizione") body = <TextStep title="Descrizione" value={desc} onChange={setDesc} onBack={() => setSub(null)} />;
  else if (sub === "nome") body = <TextStep title="Nome" value={closeName} onChange={setCloseName} onBack={() => setSub(null)} maxLength={80} />;
  else if (step === 1)
    body = (
      <ChoiceStep
        head={c.head}
        title="Che cos'è"
        items={[
          ...BLOCK_REASONS.filter((r) => r.value !== "theory_lesson").map((r) => ({ value: r.value as string, label: r.label })),
          ...(canClose ? [{ value: "closure", label: "Chiusura autoscuola", sub: "Per tutta l'autoscuola" }] : []),
        ]}
        value={picked ? reason : null}
        onPick={(v) => {
          setReason(v);
          setPicked(true);
          setStep(2);
        }}
      />
    );
  else if (byDays)
    body = (
      <div className={s.stepForm}>
        <StepBack onClick={() => setStep(1)} />
        <h2 className={s.ptitle}>{label}</h2>
        <Rows>
          <Row k="Che cos'è" onClick={() => setStep(1)}>
            {label}
          </Row>
        </Rows>
        <div className={s.sec}>
          <DayRange from={days.from} to={days.to} onChange={(from, to) => setRange({ from, to })} />
        </div>
        <Rows>
          {closure ? (
            <Row k="Nome" onClick={() => setSub("nome")}>
              {closeName.trim() || <span className={s.muted}>Facoltativo</span>}
            </Row>
          ) : (
            <Row k="Istruttore" face={{ name: c.instructorName(slot.instructorId), color: instructorColor(slot.instructorId) }} onClick={() => setSub("istruttore")}>
              {c.instructorName(slot.instructorId)}
            </Row>
          )}
          {reason === "sick_leave" && (
            <Row
              k="Dalle"
              right={
                <TimePickerInput variant="text" value={sickFrom} placeholder="Giornata intera" onChange={setSickFrom} onClear={() => setSickFrom(null)} clearLabel="Giornata intera" />
              }
            >
              <span className={s.muted}>{sickFrom ? "Il primo giorno" : ""}</span>
            </Row>
          )}
        </Rows>
        {!closure && <p className={s.who}>Le guide di quei giorni vengono annullate e gli allievi ricevono una notifica.</p>}
        {err && <p className={s.err}>{err}</p>}
      </div>
    );
  else
    body = (
      <StepDetails
        title={theory ? "Nuova lezione teorica" : "Nuovo blocco"}
        choice={{ k: "Che cos'è", value: label, onClick: () => setStep(1) }}
        onBack={() => setStep(1)}
        slot={slot}
        onDay={() => setSub("quando")}
        onPick={c.onSlot}
        durations={[15, 30, 60, 120]}
        repeat={repeat ? weeks : 1}
      >
        <Rows>
          <Row k="Istruttore" face={{ name: c.instructorName(slot.instructorId), color: instructorColor(slot.instructorId) }} onClick={() => setSub("istruttore")}>
            {c.instructorName(slot.instructorId)}
          </Row>
          {theory && (
            <Row
              k="Presenti"
              onClick={() => {
                setPickOrder(present);
                setSub("presenti");
              }}
            >
              {presentLabel(present, nameOf) ?? <span className={s.muted}>Nessuno</span>}
            </Row>
          )}
          <Row k="Descrizione" onClick={() => setSub("descrizione")}>
            {noteLabel(desc) ?? <span className={s.muted}>Facoltativa</span>}
          </Row>
        </Rows>
        {err && <p className={s.err}>{err}</p>}
      </StepDetails>
    );

  return {
    key: `new:${sub ?? ""}:${step}`,
    body,
    footer:
      step === 1 && !sub ? undefined : sub === "presenti" ? (
        <Btn variant="primary" size="lg" block onClick={() => setSub(null)}>
          {present.length ? `Fatto · ${present.length}` : "Fatto"}
        </Btn>
      ) : sub ? undefined : byDays ? (
        <Btn variant="primary" size="lg" block loading={busy} onClick={() => void (closure ? closeSchool() : createDays())}>
          {closure ? "Chiudi l'autoscuola" : reason === "ferie" ? "Aggiungi ferie" : "Aggiungi malattia"}
        </Btn>
      ) : (
        <Btn variant="primary" size="lg" block loading={busy} onClick={() => void create()}>
          {theory ? "Crea lezione" : `Crea ${label.toLowerCase()}`}
        </Btn>
      ),
    sheet: (
      <Sheet open={closeAsk !== null} onClose={() => setCloseAsk(null)}>
        <h2 className={s.stitle}>{closeAsk === 1 ? "C'è una guida in quei giorni" : `Ci sono ${closeAsk ?? 0} guide in quei giorni`}</h2>
        <p className={s.scall}>Cosa ne facciamo? L&apos;autoscuola resta chiusa in ogni caso.</p>
        <div style={{ display: "grid", gap: 8, marginTop: 24 }}>
          <Btn
            variant="primary"
            size="lg"
            block
            loading={busy}
            onClick={() => {
              setCloseAsk(null);
              void createDays(true);
            }}
          >
            Annulla le guide e avvisa gli allievi
          </Btn>
          <Btn
            variant="secondary"
            size="lg"
            block
            onClick={() => {
              setCloseAsk(null);
              void createDays(false);
            }}
          >
            Lasciale in agenda
          </Btn>
        </div>
      </Sheet>
    ),
  };
}

/* ══ Nuova lezione teorica (REG-1006) ══════════════════════════════════ */

/**
 * La lezione teorica è un tipo a sé (pill «Teoria»): modulo unico come Guida e
 * Gruppo, argomento dell'Aula facoltativo, presenti, ricorrenza settimanale.
 */
export function useNewTheory(c: OtherCtx | null): PanelContent | null {
  const active = Boolean(c);
  const [topic, setTopic] = React.useState<TheoryChapter | null>(null);
  const [present, setPresent] = React.useState<string[]>([]);
  const [pickOrder, setPickOrder] = React.useState<string[]>([]);
  const [desc, setDesc] = React.useState("");
  const [weeks, setWeeks] = React.useState(1);
  const [sub, setSub] = React.useState<null | "quando" | "istruttore" | "argomento" | "presenti" | "nota">(null);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const nameOrder = useStudentNameOrder();
  // gli argomenti partono appena si apre il modulo: la sotto-pagina arriva già piena
  const topics = useTheoryChapters(active);
  React.useEffect(() => {
    if (!active) return;
    setTopic(null);
    setPresent([]);
    setDesc("");
    setWeeks(1);
    setSub(null);
    setErr(null);
  }, [active]);
  React.useEffect(() => setErr(null), [c?.slot.startMin, c?.slot.endMin, c?.slot.day, c?.slot.instructorId]);
  if (!c) return null;
  const { boot, slot } = c;
  const nameOf = (id: string) => {
    const st = boot.students.find((x) => x.id === id);
    return st ? formatStudentName(st, nameOrder) : "Allievo";
  };

  const create = async () => {
    setBusy(true);
    setErr(null);
    const res = await createInstructorBlock({
      instructorId: slot.instructorId,
      startsAt: dateOf(slot.day, slot.startMin).toISOString(),
      endsAt: dateOf(slot.day, slot.endMin).toISOString(),
      reason: "theory_lesson",
      description: desc.trim() || undefined,
      recurring: weeks > 1,
      recurringWeeks: weeks > 1 ? weeks : undefined,
      studentIds: present.length ? present : undefined,
      chapterId: topic?.id ?? null,
    });
    const e = fail(res);
    if (e) {
      setBusy(false);
      return setErr(e);
    }
    if (topic) void loadTheoryChapters(true);
    await c.onChanged();
    setBusy(false);
    const id = (res as { data?: { id?: string } }).data?.id;
    c.onCreated(
      id
        ? { key: `bl:${id}`, kind: "teoria", ids: [id], instructorId: slot.instructorId, day: slot.day, startMin: slot.startMin, endMin: slot.endMin, title: "Lezione teorica" }
        : null,
    );
  };

  let body: React.ReactNode;
  if (sub === "quando") body = <WhenPicker title="Quando" slot={slot} onBack={() => setSub(null)} onPick={c.onSlot} />;
  else if (sub === "argomento")
    body = (
      <ChapterStep
        chapters={topics}
        value={topic?.id ?? null}
        onBack={() => setSub(null)}
        onPick={(t) => {
          setTopic(t);
          setSub(null);
        }}
      />
    );
  else if (sub === "presenti")
    body = (
      <>
        <StepBack onClick={() => setSub(null)} />
        <h2 className={s.ptitle}>Presenti</h2>
        <div className={s.sec} style={{ marginTop: 20 }}>
          <StudentPicker list={theoryStudentList(boot, nameOrder, pickOrder)} value={present} onChange={setPresent} />
        </div>
      </>
    );
  else if (sub === "istruttore")
    body = (
      <>
        <StepBack onClick={() => setSub(null)} />
        <h2 className={s.ptitle}>Istruttore</h2>
        <div className={s.sec} style={{ marginTop: 20 }}>
          <PickList
            items={boot.instructors.map((i) => ({ value: i.id, label: i.name, face: true, color: i.color }))}
            value={slot.instructorId}
            onPick={(id) => {
              c.onSlot({ ...slot, instructorId: id });
              setSub(null);
            }}
          />
        </div>
      </>
    );
  else if (sub === "nota") body = <TextStep title="Nota" value={desc} onChange={setDesc} onBack={() => setSub(null)} hint={THEORY_NOTE_HINT} />;
  else
    body = (
      <>
        {c.head}
        <When c={c} durations={[60, 90, 120]} onOpen={() => setSub("quando")} />
        <Rows>
          <Row k="Istruttore" face={{ name: c.instructorName(slot.instructorId), color: instructorColor(slot.instructorId) }} onClick={() => setSub("istruttore")}>
            {c.instructorName(slot.instructorId)}
          </Row>
          <Row k="Argomento" onClick={() => setSub("argomento")}>
            <ChapterValue chapter={topic} />
          </Row>
          <Row
            k="Presenti"
            onClick={() => {
              setPickOrder(present);
              setSub("presenti");
            }}
          >
            {presentLabel(present, nameOf) ?? <span className={s.muted}>Nessuno</span>}
          </Row>
          <Row k="Nota" onClick={() => setSub("nota")}>
            {noteLabel(desc) ?? <span className={s.muted}>Facoltativa</span>}
          </Row>
        </Rows>
        <RepeatPick value={weeks} options={WEEKS} onChange={setWeeks} />
        {err && <p className={s.err}>{err}</p>}
      </>
    );

  return {
    key: `newT:${sub ?? ""}`,
    body,
    footer:
      sub === "presenti" ? (
        <Btn variant="primary" size="lg" block onClick={() => setSub(null)}>
          {present.length ? `Fatto · ${present.length}` : "Fatto"}
        </Btn>
      ) : sub ? undefined : (
        <Btn variant="primary" size="lg" block loading={busy} onClick={() => void create()}>
          {weeks > 1 ? `Crea ${weeks} lezioni` : "Crea lezione"}
        </Btn>
      ),
  };
}

/* ══ Nuova guida di gruppo ═════════════════════════════════════════════ */

type Opted = { id: string; name: string | null; licenseCategory: string | null; transmission: string | null; defaultLocationId?: string | null };
type GSub = null | "quando" | "istruttore" | "con" | "veicolo" | "moto" | "seguito" | "tipo" | "posti" | "allievi" | "luogo";

export function useNewGroup(c: OtherCtx | null): PanelContent | null {
  const locations = useOnce(loadLocations, [] as Location[]);
  const active = Boolean(c);
  const [opted, setOpted] = React.useState<Opted[] | null>(null);
  const [kind, setKind] = React.useState<"standard" | "moto">("standard");
  const [vehicleId, setVehicleId] = React.useState<string | null>(null);
  const [fleet, setFleet] = React.useState<string[]>([]);
  const [followId, setFollowId] = React.useState<string | null>(null);
  const [motoType, setMotoType] = React.useState<"birilli" | "strada" | null>(null);
  const [capacity, setCapacity] = React.useState(3);
  const [ids, setIds] = React.useState<string[]>([]);
  /** Colleghi che portano il gruppo con l'istruttore principale (REG-585: nessun tetto). */
  const [coIds, setCoIds] = React.useState<string[]>([]);
  const [locTouched, setLocTouched] = React.useState<string | null>(null);
  const [invite, setInvite] = React.useState(true);
  const [notes, setNotes] = React.useState("");
  const [sub, setSub] = React.useState<GSub>(null);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const ask = useAsk();
  React.useEffect(() => {
    if (!active) return;
    setKind("standard");
    setVehicleId(null);
    setFleet([]);
    setFollowId(null);
    setMotoType(null);
    setCapacity(3);
    setIds([]);
    setCoIds([]);
    setLocTouched(null);
    setInvite(true);
    setNotes("");
    setSub(null);
    setErr(null);
    let live = true;
    void listOptedInGroupLessonStudents().then((r) => live && setOpted(r.success && r.data ? (r.data as Opted[]) : []));
    return () => {
      live = false;
    };
  }, [active]);

  if (!c) return null;
  const { boot, slot } = c;
  const ins = slot.instructorId;
  // il principale non è anche un collega (se lo si sceglie come principale esce dai colleghi)
  const co = coIds.filter((id) => id !== ins && boot.instructors.some((i) => i.id === id));
  const usable = c.vehiclesEnabled
    ? boot.vehicles.filter((v) => instructorCanUseVehicle({ assignedInstructorId: v.assignedInstructorId ?? null, poolInstructorIds: v.poolInstructorIds ?? [] }, ins))
    : [];
  const motos = usable.filter((v) => isMotoLicenseCategory(v.licenseCategory));
  const cars = usable.filter((v) => !isMotoLicenseCategory(v.licenseCategory));
  const isMoto = kind === "moto";
  // una scelta che l'istruttore non può usare decade (come oggi)
  const vehicle = vehicleId ? cars.find((v) => v.id === vehicleId) ?? null : null;
  const fleetV = motos.filter((v) => fleet.includes(v.id));
  const follow = followId ? cars.find((v) => v.id === followId) ?? null : null;
  const lic = (v: { licenseCategory?: string | null; transmission?: string | null } | null) =>
    v ? { licenseCategory: v.licenseCategory ?? null, transmission: v.transmission ?? null } : null;
  const serves = (st: Opted) =>
    isMoto ? fleetV.length > 0 && fleetV.some((v) => vehicleServesLicense(lic(v)!, st)) : !vehicle || vehicleServesLicense(lic(vehicle)!, st);
  const eligible = (opted ?? []).filter(serves);
  const chosen = ids.filter((id) => eligible.some((st) => st.id === id)).slice(0, capacity);
  const loc = resolveGroupPrefilledLocation({
    locations,
    studentDefaultLocationIds: chosen.map((id) => eligible.find((st) => st.id === id)?.defaultLocationId ?? null),
    licenseCategories: isMoto ? fleetV.map(lic) : [lic(vehicle)],
  });
  const locationId = locTouched ?? loc.locationId ?? null;
  const nameOf = (id: string) => eligible.find((st) => st.id === id)?.name ?? "Allievo";

  const missing = isMoto ? !fleetV.length : c.vehiclesEnabled && !vehicle;
  const locMissing = locations.length > 0 && loc.ambiguous && !locationId;

  const create = async () => {
    if (missing || locMissing) return;
    if (!(await pastOk(slot, ask.confirm, "La guida"))) return;
    setBusy(true);
    setErr(null);
    const res = await createGroupLesson({
      startsAt: dateOf(slot.day, slot.startMin).toISOString(),
      endsAt: dateOf(slot.day, slot.endMin).toISOString(),
      instructorId: ins,
      coInstructorIds: co,
      ...(isMoto
        ? { kind: "moto" as const, vehicleIds: fleetV.map((v) => v.id), followVehicleId: follow?.id, motoLessonType: motoType, capacity }
        : { vehicleId: c.vehiclesEnabled ? vehicle?.id : undefined, capacity }),
      studentIds: chosen,
      ...(locationId ? { locationId } : {}),
      notes: notes.trim() || undefined,
    });
    const e = fail(res);
    const data = (res as { data?: { groupLessonId: string; participants: number; capacity: number } }).data;
    if (e || !data) {
      setBusy(false);
      return setErr(e ?? "Creazione non riuscita.");
    }
    if (invite && data.participants < data.capacity) {
      const inv = await inviteToGroupLesson({ groupLessonId: data.groupLessonId });
      if (!inv.success) setErr(`Guida creata, ma gli inviti non sono partiti: ${inv.message ?? "errore inatteso."}`);
    }
    await c.onChanged();
    setBusy(false);
    c.onCreated({ key: `gl:${data.groupLessonId}`, kind: "gruppo", ids: [], instructorId: ins, day: slot.day, startMin: slot.startMin, endMin: slot.endMin, title: "Guida di gruppo" });
  };

  const pick = (title: string, node: React.ReactNode, note?: string) => (
    <>
      <Back onClick={() => setSub(null)} />
      <h2 className={s.ptitle}>{title}</h2>
      {note && <p className={s.psub}>{note}</p>}
      <div className={s.sec} style={{ marginTop: 20 }}>
        {node}
      </div>
    </>
  );
  const close = <T,>(f: (v: T) => void) => (v: T) => {
    f(v);
    setSub(null);
  };

  let body: React.ReactNode;
  if (sub === "quando") body = <WhenPicker title="Quando" slot={slot} onBack={() => setSub(null)} onPick={c.onSlot} />;
  else if (sub === "istruttore")
    body = pick(
      "Istruttore",
      <PickList items={boot.instructors.map((i) => ({ value: i.id, label: i.name, face: true, color: i.color }))} value={ins} onPick={close((id: string) => c.onSlot({ ...slot, instructorId: id }))} />,
    );
  else if (sub === "con")
    body = pick(
      "Altri istruttori",
      <>
        {boot.instructors
          .filter((i) => i.id !== ins)
          .map((i) => (
            <Check key={i.id} face={{ name: i.name, color: i.color }} checked={co.includes(i.id)} onChange={(on) => setCoIds(on ? [...co, i.id] : co.filter((x) => x !== i.id))}>
              {i.name}
            </Check>
          ))}
      </>,
    );
  else if (sub === "veicolo")
    body = pick("Veicolo", <PickList items={cars.map((v) => ({ value: v.id, label: v.name }))} value={vehicleId} onPick={close(setVehicleId)} />);
  else if (sub === "moto")
    body = pick(
      "Moto",
      <>
        {motos.map((v) => (
          <Check key={v.id} checked={fleet.includes(v.id)} onChange={(on) => setFleet(on ? [...fleet, v.id] : fleet.filter((x) => x !== v.id))}>
            {v.name}
          </Check>
        ))}
      </>,
    );
  else if (sub === "seguito")
    body = pick(
      "Auto al seguito",
      <PickList items={[{ value: "", label: "Nessuna" }, ...cars.map((v) => ({ value: v.id, label: v.name }))]} value={followId ?? ""} onPick={close((v: string) => setFollowId(v || null))} />,
    );
  else if (sub === "tipo")
    body = pick(
      "Tipo di guida moto",
      <PickList
        items={[
          { value: "", label: "Non specificato" },
          { value: "birilli", label: "Birilli", sub: "Area chiusa" },
          { value: "strada", label: "Strada" },
        ]}
        value={motoType ?? ""}
        onPick={close((v: string) => setMotoType((v || null) as "birilli" | "strada" | null))}
      />,
    );
  else if (sub === "posti")
    body = pick(
      "Posti",
      <PickList
        items={Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: i === 0 ? "1 posto" : `${i + 1} posti` }))}
        value={String(capacity)}
        onPick={close((v: string) => setCapacity(Number(v)))}
      />,
    );
  else if (sub === "allievi")
    body = pick(
      "Allievi",
      opted === null ? (
        <p className={s.who}>Carico gli allievi…</p>
      ) : (
        <>
          {eligible.length === 0 && (
            <p className={s.who}>
              {!isMoto && c.vehiclesEnabled && !vehicle
                ? "Scegli prima il veicolo: qui compare chi ha la sua patente."
                : isMoto && !fleetV.length
                  ? "Scegli prima le moto: qui compare chi ha la loro patente."
                  : "Nessun allievo ha scelto le guide di gruppo per questa patente. Puoi crearla vuota e invitarli."}
            </p>
          )}
          <StudentPicker
            list={eligible.map((st) => ({ id: st.id, name: st.name ?? "Allievo", sub: licensePathPhrase(st.licenseCategory, st.transmission) || undefined }))}
            value={chosen}
            onChange={setIds}
            max={capacity}
          />
        </>
      ),
      `Al massimo ${capacity}.`,
    );
  else if (sub === "luogo") {
    const ok = new Set(loc.compatibleIds);
    body = pick(
      "Partenza",
      <PickList
        items={[...locations].sort((a, b) => Number(ok.has(b.id)) - Number(ok.has(a.id))).map((l) => ({ value: l.id, label: l.name, sub: loc.filtered && !ok.has(l.id) ? "Non per queste patenti" : undefined }))}
        value={locationId}
        onPick={close((id: string | null) => setLocTouched(id))}
      />,
    );
  } else {
    const free = capacity - chosen.length;
    body = (
      <>
        {c.head}
        {c.vehiclesEnabled && motos.length > 0 && (
          <KindSub
            value={kind}
            onChange={(k) => setKind(k as "standard" | "moto")}
            items={[
              { value: "standard", label: "Auto" },
              { value: "moto", label: "Moto" },
            ]}
          />
        )}
        <When c={c} durations={[60, 120, 180, 240]} availability onOpen={() => setSub("quando")} />
        <Rows>
          <Row k="Istruttore" face={{ name: c.instructorName(ins), color: instructorColor(ins) }} onClick={() => setSub("istruttore")}>
            {c.instructorName(ins)}
          </Row>
          {boot.instructors.length > 1 && (
            <Row k="Con" face={co.length === 1 ? { name: c.instructorName(co[0]), color: instructorColor(co[0]) } : undefined} onClick={() => setSub("con")}>
              {co.length ? co.map((id) => c.instructorName(id)).join(", ") : <span className={s.muted}>Nessuno</span>}
            </Row>
          )}
          {c.vehiclesEnabled && !isMoto && (
            <Row k="Veicolo" onClick={() => setSub("veicolo")}>
              {vehicle ? vehicle.name : <span className={s.muted}>{cars.length ? "Da scegliere" : "Nessun veicolo per questo istruttore"}</span>}
            </Row>
          )}
          {isMoto && (
            <>
              <Row k="Moto" onClick={() => setSub("moto")}>
                {fleetV.length ? fleetV.map((v) => v.name).join(", ") : <span className={s.muted}>Da scegliere</span>}
              </Row>
              <Row k="Auto al seguito" onClick={() => setSub("seguito")}>
                {follow ? follow.name : <span className={s.muted}>Nessuna</span>}
              </Row>
              <Row k="Guida moto" onClick={() => setSub("tipo")}>
                {motoType === "birilli" ? "Birilli" : motoType === "strada" ? "Strada" : <span className={s.muted}>Facoltativo</span>}
              </Row>
            </>
          )}
          <Row k="Posti" onClick={() => setSub("posti")}>
            {capacity}
          </Row>
          <Row k="Allievi" onClick={() => setSub("allievi")}>
            {namesLabel(chosen, nameOf) ?? <span className={s.muted}>Nessuno</span>}
          </Row>
          {locations.length > 0 && (
            <Row k="Partenza" onClick={() => setSub("luogo")}>
              {locationId ? locations.find((l) => l.id === locationId)?.name ?? "Sede" : <span className={s.muted}>Da scegliere</span>}
            </Row>
          )}
        </Rows>
        {free > 0 && (
          <div className={s.sec}>
            <Switch checked={invite} onChange={setInvite}>
              Invita gli allievi ai {free === 1 ? "posto libero" : `${free} posti liberi`}
            </Switch>
          </div>
        )}
        <div className={s.sec}>
          <p className={s.lbl}>Nota</p>
          <TextArea value={notes} placeholder="Facoltativa" onChange={(e) => setNotes(e.target.value)} />
        </div>
        {err && <p className={s.err}>{err}</p>}
      </>
    );
  }

  return {
    key: `new:${sub ?? ""}`,
    body,
    footer:
      sub === "allievi" || sub === "moto" || sub === "con" ? (
        <Btn variant="primary" size="lg" block onClick={() => setSub(null)}>
          Fatto
        </Btn>
      ) : sub ? undefined : (
        <Btn variant="primary" size="lg" block disabled={missing || locMissing} loading={busy} onClick={() => void create()}>
          Crea guida di gruppo
        </Btn>
      ),
    sheet: ask.sheet,
  };
}

