"use client";

/**
 * Agenda v3, fase 6 — «Nuova guida» nello stesso pannello del dettaglio
 * (anteprime `agenda-create`, `agenda-examform`). La bozza grigia in griglia è
 * il «Quando»: si disegna, si trascina, si allunga, e il pannello la segue.
 *
 * Guida singola: stesse regole del form di oggi (`AutoscuoleAgendaPage`
 * `handleCreate`): veicolo precompilato con `resolveCreateVehicleId`, partenza
 * con `resolvePrefilledLocation`, auto al seguito per le moto se l'autoscuola
 * la chiede, conferme del server (passato, limite settimanale, pausa, crediti)
 * che si sommano tentativo dopo tentativo. Qui le conferme sono fogli del kit,
 * non `window.confirm`.
 */

import * as React from "react";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { checkAutoscuolaAppointmentBatch, createAutoscuolaAppointment, createAutoscuolaAppointmentBatch } from "@/lib/actions/autoscuole.actions";
import {
  resolveCreateVehicleId,
  vehicleOfferedInCreate,
  vehicleUsableInCreate,
} from "@/components/pages/Autoscuole/AutoscuoleAgendaPage";
import { resolvePrefilledLocation } from "@/lib/autoscuole/location-for-license";
import { isMotoLicenseCategory, licensePathPhrase, vehicleServesLicense } from "@/lib/autoscuole/license";
import { formatStudentName } from "@/lib/autoscuole/student-name-order";
import { useStudentNameOrder } from "@/components/pages/Autoscuole/student-name-order-context";
import { Btn, Check, Face, FieldButton, FieldInput, IcoSearch, Row, Rows, Sheet, Switch, TextArea, TypeFade, styles as s, instructorColor } from "./kit";
import { examClashFor, hm } from "./model";
import { cn } from "@/lib/utils";
import type { BlockHit, Slot } from "./Grid";
import { WhenPicker } from "./MovePanel";
import { KindTop } from "./KindSwitch";
import { TimeAndDuration, dayLabel } from "./WhenFields";
import { useNewBlock, useNewExam, useNewGroup, useNewTheory, type OtherCtx } from "./NewOthers";
import { loadLocations, useOnce, type Location } from "./detail-data";
import { Back, DAY_LONG, LESSON_TYPES, MONTHS, PickList, durationOptions, fail, lessonDurations, type Boot, type PanelContent } from "./panel-kit";

export type NewType = "guida" | "gruppo" | "esame" | "teoria" | "blocco";
export type NewSeed = {
  slot: Slot;
  type: NewType;
  /** «Assegna sostituto», richiesta di guida: allievo già scelto. */
  studentId?: string | null;
  /** REG-1005: «Fissa l'esame di teoria» dalla scheda allievo. */
  examKind?: "driving" | "theory";
  /** REG-1005: «Nuovo impegno» dall'agenda Impegni: l'esame nasce senza accompagnatore. */
  noEscort?: boolean;
  /** REG-882 piano 023: «Mettilo in agenda» dal foglio «in sospeso»: allievi prenotati sul Portale e la seduta. */
  portale?: { studentIds: string[]; quando: string };
};

export type NewCtx = {
  boot: Boot;
  seed: NewSeed;
  instructorName: (id: string) => string;
  isOutside: (slot: Slot) => boolean;
  onSeed: (seed: NewSeed) => void;
  onChanged: () => Promise<void> | void;
  onClose: () => void;
  /** Creata: il pannello mostra il dettaglio della cosa nuova. */
  onCreated: (hit: BlockHit | null) => void;
  vehiclesEnabled: boolean;
};

export const NEW_TITLE: Record<NewType, string> = { guida: "Nuova guida", gruppo: "Nuova guida di gruppo", esame: "Nuovo esame", teoria: "Nuova lezione teorica", blocco: "Nuovo blocco" };

const dateOf = (day: string, min: number) => {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d, Math.floor(min / 60), min % 60);
};
const slotLabel = (x: Slot) => {
  const d = dateOf(x.day, 0);
  return `${DAY_LONG[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}, ${hm(x.startMin)} – ${hm(x.endMin)}`;
};

type Sub = null | "allievo" | "quando" | "istruttore" | "veicolo" | "seguito" | "tipo" | "luogo" | "moto";
type Ask = { title: string; text: string; cta: string; resolve: (ok: boolean) => void };

/** Il segmentato in cima: cambia il modulo senza chiudere il pannello. */
function TypeSeg({ value, onChange, groups }: { value: NewType; onChange: (t: NewType) => void; groups: boolean }) {
  // l'indicatore si sposta al tocco (aggiornamento urgente, solo il segmentato);
  // il modulo nuovo arriva dopo, in una transizione, e sfuma
  const [shown, setShown] = React.useState(value);
  React.useEffect(() => setShown(value), [value]);
  return (
    <KindTop
      value={shown}
      onChange={(t) => {
        setShown(t);
        React.startTransition(() => onChange(t));
      }}
      items={[
        { value: "guida", label: "Guida" },
        // gruppi solo col modulo attivo: mai offrire ciò che il server rifiuta
        ...(groups ? [{ value: "gruppo" as const, label: "Gruppo" }] : []),
        { value: "esame", label: "Esame" },
        { value: "teoria", label: "Teoria" },
        { value: "blocco", label: "Blocco" },
      ]}
    />
  );
}

export function useNew(c: NewCtx | null): PanelContent | null {
  const nameOrder = useStudentNameOrder();
  const locations = useOnce(loadLocations, [] as Location[]);
  const active = Boolean(c);
  const [studentId, setStudentId] = React.useState<string | null>(null);
  const [q, setQ] = React.useState("");
  const [vehicleTouched, setVehicleTouched] = React.useState<string | null>(null);
  const [followId, setFollowId] = React.useState<string | null>(null); // "none" = nessuna
  const [motoType, setMotoType] = React.useState<"birilli" | "strada" | null>(null);
  const [types, setTypes] = React.useState<string[]>([]);
  const [locationTouched, setLocationTouched] = React.useState<string | null>(null);
  const [notes, setNotes] = React.useState("");
  /** Prenotazione multipla: la stessa guida per N settimane (1 = solo questa). */
  const [weeks, setWeeks] = React.useState(1);
  const [sub, setSub] = React.useState<Sub>(null);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const [ask, setAsk] = React.useState<Ask | null>(null);

  // ogni «Nuova guida» parte pulita (o con l'allievo del sostituto)
  const seedStudent = c?.seed.studentId ?? null;
  React.useEffect(() => {
    if (!active) return;
    setStudentId(seedStudent);
    setQ("");
    setVehicleTouched(null);
    setFollowId(null);
    setMotoType(null);
    setTypes([]);
    setLocationTouched(null);
    setNotes("");
    setWeeks(1);
    setSub(null);
    setErr(null);
  }, [active, seedStudent]);
  React.useEffect(() => setErr(null), [c?.seed.slot.startMin, c?.seed.slot.endMin, c?.seed.slot.day, c?.seed.slot.instructorId, studentId]);

  const boot = c?.boot ?? null;
  const slot = c?.seed.slot ?? null;
  const student = boot && studentId ? boot.students.find((x) => x.id === studentId) ?? null : null;
  const vehiclesEnabled = c?.vehiclesEnabled ?? false;
  const mode: "auto" | "moto" = student && isMotoLicenseCategory(student.licenseCategory) ? "moto" : "auto";
  const lastByIns = React.useMemo(
    () => Object.fromEntries((boot?.lastVehicleByInstructor ?? []).map((x) => [x.instructorId, x.vehicleId])) as Record<string, string>,
    [boot],
  );
  const autoVehicle =
    boot && slot && vehiclesEnabled
      ? resolveCreateVehicleId({ vehicles: boot.vehicles, student, instructorId: slot.instructorId, bookingMode: mode, lastVehicleByInstructor: lastByIns })
      : "";
  // la scelta a mano resta finché il veicolo è ancora offerto (come oggi)
  const touched = vehicleTouched ? boot?.vehicles.find((v) => v.id === vehicleTouched) ?? null : null;
  const vehicleId = touched && vehicleOfferedInCreate(touched, student, mode) ? touched.id : autoVehicle;
  const vehicle = vehicleId ? boot?.vehicles.find((v) => v.id === vehicleId) ?? null : null;
  const loc = resolvePrefilledLocation({
    locations,
    studentDefaultLocationId: student?.defaultLocationId ?? null,
    studentLocationIds: (student as { locationIds?: string[] } | null)?.locationIds ?? [],
    student,
    vehicle,
  });
  const locationId = locationTouched ?? loc.locationId ?? null;
  const groups = boot?.groupLessonsEnabled === true;
  // Titolo e segmentato: STESSO elemento, nella stessa posizione, per tutti i tipi.
  // Prima «Guida» li metteva sciolti e gli altri dentro un frammento: React vedeva un
  // tipo diverso in testa e rimontava il segmentato, che saltava invece di scorrere.
  const headOf = (type: NewType) => (
    <React.Fragment key="new-head">
      <h2 className={s.ptitle}>{NEW_TITLE[type]}</h2>
      <div className={s.sec} style={{ marginTop: 20 }}>
        <TypeSeg groups={groups} value={type} onChange={(t) => c && c.onSeed({ ...c.seed, type: t })} />
      </div>
    </React.Fragment>
  );
  const other = (type: NewType): OtherCtx | null =>
    c && boot && slot && c.seed.type === type
      ? {
          boot,
          slot,
          head: headOf(type),
          instructorName: c.instructorName,
          isOutside: c.isOutside,
          onSlot: (x) => c.onSeed({ ...c.seed, slot: x }),
          onChanged: c.onChanged,
          onCreated: c.onCreated,
          vehiclesEnabled,
          studentId: c.seed.studentId ?? null,
          examKind: c.seed.examKind,
          noEscort: c.seed.noEscort,
          portale: c.seed.portale,
        }
      : null;
  const exam = useNewExam(other("esame"));
  const block = useNewBlock(other("blocco"));
  const theory = useNewTheory(other("teoria"));
  const group = useNewGroup(groups ? other("gruppo") : null);
  const needFollow = vehiclesEnabled && mode === "moto" && Object.values(boot?.followCarRules ?? {}).some((r) => r?.enabled === true);

  if (!c || !boot || !slot) return null;
  // l'allievo all'esame in quell'orario: il server rifiuta la guida (stesso allievo, stessa ora), quindi non si propone
  const clash = examClashFor(boot.appointments, studentId, slot.day, slot.startMin, slot.endMin);
  const { seed } = c;

  // il pannello resta fermo al cambio di tipo: sfumano solo i campi e l'etichetta del bottone
  const faded = <T extends { body: React.ReactNode; footer?: React.ReactNode } | null>(x: T): T =>
    x && {
      ...x,
      body: <TypeFade k={seed.type}>{x.body}</TypeFade>,
      footer: x.footer && (
        <TypeFade k={seed.type} label>
          {x.footer}
        </TypeFade>
      ),
    };
  if (seed.type === "esame") return faded(exam);
  if (seed.type === "blocco") return faded(block);
  if (seed.type === "teoria") return faded(theory);
  if (seed.type === "gruppo") return faded(group);

  const confirmAsk = (title: string, text: string, cta: string) => new Promise<boolean>((resolve) => setAsk({ title, text, cta, resolve }));
  const closeAsk = (ok: boolean) => {
    ask?.resolve(ok);
    setAsk(null);
  };

  const missing = !studentId
    ? "Scegli l'allievo"
    : vehiclesEnabled && !vehicleId
      ? "Scegli il veicolo"
      : needFollow && !followId
        ? "Scegli l'auto al seguito"
        : loc.ambiguous && !locationId
          ? "Scegli la partenza"
          : null;

  const create = async () => {
    if (missing || !student) return;
    if (vehiclesEnabled && vehicle && !vehicleServesLicense(vehicle, student)) return setErr("Il veicolo scelto non è idoneo alla patente dell'allievo.");
    const start = dateOf(slot.day, slot.startMin);
    const end = dateOf(slot.day, slot.endMin);
    if (weeks > 1) return createMany(start, end);
    const flags = { past: false, skip: false, noBuffer: false, credits: false };
    if (start.getTime() < Date.now()) {
      if (!(await confirmAsk("La guida è nel passato", `${slotLabel(slot)}. La registri lo stesso?`, "Registrala"))) return;
      flags.past = true;
    }
    setBusy(true);
    setErr(null);
    const payload = () => ({
      studentId: student.id,
      type: types[0] ?? "guida",
      types: types.length ? types : ["guida"],
      startsAt: start.toISOString(),
      endsAt: end.toISOString(),
      instructorId: slot.instructorId,
      vehicleId: vehiclesEnabled ? vehicleId || null : null,
      followVehicleId: needFollow && followId && followId !== "none" ? followId : null,
      extraMotoVehicleIds: [],
      motoLessonType: mode === "moto" ? motoType : null,
      locationId,
      notes: notes.trim() || undefined,
      ...(flags.skip ? { skipWeeklyLimitCheck: true } : {}),
      ...(flags.noBuffer ? { confirmNoBuffer: true } : {}),
      ...(flags.credits ? { confirmLessonCredits: true } : {}),
      ...(flags.past ? { allowPast: true } : {}),
    });
    let res = await createAutoscuolaAppointment(payload());
    // le conferme si sommano: ogni «sì» resta nel tentativo dopo
    for (let round = 0; round < 3 && !res.success; round += 1) {
      const code = (res as { code?: string }).code;
      const msg = res.message ?? "";
      let ok = false;
      setBusy(false);
      if (code === "WEEKLY_LIMIT_CONFIRM") ok = flags.skip = await confirmAsk("Limite settimanale", msg || "L'allievo ha raggiunto il limite settimanale.", "Prenota lo stesso");
      else if (code === "LESSON_BUFFER_CONFIRM") ok = flags.noBuffer = await confirmAsk("Niente pausa dopo", msg || "Non avrai tempo per una pausa.", "Prenota lo stesso");
      else if (code === "LESSON_CREDITS_CONFIRM")
        ok = flags.credits = await confirmAsk((res as { title?: string }).title ?? "L'allievo non ha crediti", msg || "La guida resterà da pagare.", "Prenota lo stesso");
      else break;
      if (!ok) return;
      setBusy(true);
      res = await createAutoscuolaAppointment(payload());
    }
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
        ? { key: id, kind: "guida", ids: [id], instructorId: slot.instructorId, day: slot.day, startMin: slot.startMin, endMin: slot.endMin, title: formatStudentName(student, nameOrder) }
        : null,
    );
  };

  /** La multipla: prova a vuoto, conflitti nel foglio, poi le guide libere in un colpo. */
  const createMany = async (start: Date, end: Date) => {
    if (!student) return;
    const all = Array.from({ length: weeks }, (_, i) => ({
      startsAt: new Date(start.getTime() + i * 7 * 86_400_000).toISOString(),
      endsAt: new Date(end.getTime() + i * 7 * 86_400_000).toISOString(),
    }));
    const flags = { past: false, skip: false, credits: false };
    if (start.getTime() < Date.now()) {
      if (!(await confirmAsk("La prima guida è nel passato", `${slotLabel(slot)}. Le registri lo stesso?`, "Registrale"))) return;
      flags.past = true;
    }
    setBusy(true);
    setErr(null);
    const shared = {
      instructorId: slot.instructorId,
      vehicleId: vehiclesEnabled ? vehicleId || null : null,
      followVehicleId: needFollow && followId && followId !== "none" ? followId : null,
      extraMotoVehicleIds: [] as string[],
    };
    const check = await checkAutoscuolaAppointmentBatch({ ...shared, entries: all });
    const ce = fail(check);
    if (ce || !check.success) {
      setBusy(false);
      return setErr(ce ?? "Impossibile verificare le date.");
    }
    let entries = all;
    if (check.data.conflictCount) {
      setBusy(false);
      const bad = check.data.entries.filter((x) => x.conflict);
      const list = bad
        .map((x) => `${new Date(all[x.index].startsAt).toLocaleDateString("it-IT", { weekday: "short", day: "numeric", month: "short" })}: ${x.conflict!.label}`)
        .join("\n");
      if (!check.data.freeCount) return setErr(`Nessuna data è libera.\n${list}`);
      const ok = await confirmAsk(
        `${bad.length === 1 ? "Una data non va" : `${bad.length} date non vanno`}`,
        list,
        check.data.freeCount === 1 ? "Crea solo quella libera" : `Crea solo le ${check.data.freeCount} libere`,
      );
      if (!ok) return;
      entries = all.filter((_, i) => !bad.some((x) => x.index === i));
      setBusy(true);
    }
    const payload = () => ({
      studentId: student.id,
      ...shared,
      motoLessonType: mode === "moto" ? motoType : null,
      locationId,
      type: types[0] ?? "guida",
      types: types.length ? types : ["guida"],
      notes: notes.trim() || undefined,
      entries,
      ...(flags.skip ? { skipWeeklyLimitCheck: true } : {}),
      ...(flags.credits ? { confirmLessonCredits: true } : {}),
      ...(flags.past ? { allowPast: true } : {}),
    });
    let res = await createAutoscuolaAppointmentBatch(payload());
    for (let round = 0; round < 2 && !res.success; round += 1) {
      const code = (res as { code?: string }).code;
      const msg = res.message ?? "";
      let ok = false;
      setBusy(false);
      if (code === "WEEKLY_LIMIT_CONFIRM") ok = flags.skip = await confirmAsk("Limite settimanale", msg || "L'allievo supererebbe il limite settimanale.", "Prenota lo stesso");
      else if (code === "LESSON_CREDITS_CONFIRM")
        ok = flags.credits = await confirmAsk((res as { title?: string }).title ?? "L'allievo non ha crediti", msg || "Le guide resteranno da pagare.", "Prenota lo stesso");
      else break;
      if (!ok) return;
      setBusy(true);
      res = await createAutoscuolaAppointmentBatch(payload());
    }
    const e = fail(res);
    if (e) {
      setBusy(false);
      return setErr(e);
    }
    await c.onChanged();
    setBusy(false);
    c.onCreated(null);
  };

  /* ── sotto-viste ── */
  let body: React.ReactNode;
  const pick = (node: React.ReactNode, title: string) => (
    <>
      <Back onClick={() => setSub(null)} />
      <h2 className={s.ptitle}>{title}</h2>
      <div className={s.sec} style={{ marginTop: 20 }}>
        {node}
      </div>
    </>
  );
  const offered = boot.vehicles.filter((v) => vehicleOfferedInCreate(v, student, mode));
  if (sub === "allievo") {
    // scelta a parte (riscontro di Tiziano, 20/12): il modulo non si muove mai; suggeriti subito, prima di scrivere
    const ql = q.trim().toLowerCase();
    const list = ql
      ? boot.students.filter((st) => `${st.firstName} ${st.lastName}`.toLowerCase().includes(ql) || `${st.lastName} ${st.firstName}`.toLowerCase().includes(ql))
      : boot.students;
    body = pick(
      <>
        <FieldInput icon={<IcoSearch />} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca un allievo" autoFocus />
        <div className={s.list} style={{ marginTop: 8 }}>
          {list.slice(0, 40).map((st) => {
            const nm = formatStudentName(st, nameOrder);
            return (
              <button
                key={st.id}
                type="button"
                className={s.it}
                onClick={() => {
                  setStudentId(st.id);
                  setQ("");
                  setSub(null);
                }}
              >
                <Face name={nm} />
                <span className={s.grow}>
                  {nm}
                  {st.licenseCategory && <small>{licensePathPhrase(st.licenseCategory, st.transmission)}</small>}
                </span>
              </button>
            );
          })}
          {ql && !list.length && <p className={s.who}>Nessun allievo con questo nome.</p>}
        </div>
      </>,
      "Allievo",
    );
  } else if (sub === "quando") {
    body = <WhenPicker title="Quando" slot={slot} onBack={() => setSub(null)} onPick={(x) => c.onSeed({ ...seed, slot: x })} />;
  } else if (sub === "istruttore") {
    body = pick(
      <PickList
        items={boot.instructors.map((i) => ({ value: i.id, label: i.name, face: true, color: i.color }))}
        value={slot.instructorId}
        onPick={(id) => {
          c.onSeed({ ...seed, slot: { ...slot, instructorId: id } });
          setSub(null);
        }}
      />,
      "Istruttore",
    );
  } else if (sub === "veicolo") {
    body = pick(
      <PickList
        items={offered.map((v) => ({
          value: v.id,
          label: v.name,
          sub: vehicleUsableInCreate(v, student, mode, slot.instructorId) ? undefined : `Di ${c.instructorName(v.assignedInstructorId ?? "")}`,
        }))}
        value={vehicleId || null}
        onPick={(id) => {
          setVehicleTouched(id);
          setSub(null);
        }}
      />,
      "Veicolo",
    );
  } else if (sub === "seguito") {
    body = pick(
      <PickList
        items={[
          { value: "none", label: "Nessuna auto al seguito" },
          ...boot.vehicles.filter((v) => !isMotoLicenseCategory(v.licenseCategory)).map((v) => ({ value: v.id, label: v.name })),
        ]}
        value={followId}
        onPick={(id) => {
          setFollowId(id);
          setSub(null);
        }}
      />,
      "Auto al seguito",
    );
  } else if (sub === "moto") {
    body = pick(
      <PickList
        items={[
          { value: "birilli", label: "Birilli", sub: "Area chiusa" },
          { value: "strada", label: "Strada" },
        ]}
        value={motoType}
        onPick={(v) => {
          setMotoType(v as "birilli" | "strada");
          setSub(null);
        }}
      />,
      "Tipo di guida moto",
    );
  } else if (sub === "tipo") {
    body = pick(
      <>
        {LESSON_TYPES.map((t) => (
          <Check key={t.value} checked={types.includes(t.value)} onChange={(on) => setTypes(on ? [...types, t.value] : types.filter((x) => x !== t.value))}>
            {t.label}
          </Check>
        ))}
      </>,
      "Tipo",
    );
  } else if (sub === "luogo") {
    const compatible = new Set(loc.compatibleIds);
    const sorted = [...locations].sort((a, b) => Number(compatible.has(b.id)) - Number(compatible.has(a.id)));
    body = pick(
      <PickList
        items={sorted.map((l) => ({ value: l.id, label: l.name, sub: loc.filtered && !compatible.has(l.id) ? "Non per questa patente" : undefined }))}
        value={locationId}
        onPick={(id) => {
          setLocationTouched(id);
          setSub(null);
        }}
      />,
      "Partenza",
    );
  } else {
    /* ── il modulo (anteprima agenda-create) ── */
    const dur = slot.endMin - slot.startMin;
    const locName = locationId ? locations.find((l) => l.id === locationId)?.name ?? "Sede" : "Da scegliere";
    body = (
      <>
        {headOf("guida")}
        <div className={s.sec} style={{ marginTop: 28 }}>
          <p className={s.lbl}>Allievo</p>
          <FieldButton onClick={() => setSub("allievo")}>
            {student ? (
              <span className={s.fieldFace}>
                <Face name={formatStudentName(student, nameOrder)} />
                <span className={s.grow}>
                  {formatStudentName(student, nameOrder)}
                  {student.licenseCategory && <small className={s.small}>{licensePathPhrase(student.licenseCategory, student.transmission)}</small>}
                </span>
              </span>
            ) : (
              <span className={s.fieldFace}>
                <IcoSearch />
                <span className={s.grow} style={{ color: "var(--ink3)" }}>
                  Scegli l&apos;allievo
                </span>
              </span>
            )}
          </FieldButton>
        </div>
        <div className={s.sec}>
          <p className={s.lbl}>Quando</p>
          <FieldButton onClick={() => setSub("quando")}>
            <span>{dayLabel(slot.day)}</span>
          </FieldButton>
          <div style={{ marginTop: 12 }}>
            <TimeAndDuration slot={slot} onPick={(x) => c.onSeed({ ...seed, slot: x })} durations={lessonDurations(boot, slot.instructorId)} />
          </div>
          {c.isOutside(slot) && <p className={s.who}>Fuori dalla disponibilità di {c.instructorName(slot.instructorId)}.</p>}
          {(() => {
            return clash && student ? (
              <p className={cn(s.warnTxt, s.fadeIn)}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" aria-hidden>
                  <circle cx="12" cy="12" r="9" />
                  <path d="M12 7.5v5.5M12 16.5v.01" />
                </svg>
                {student.firstName} è all&apos;{clash.noun} dalle {clash.at}: scegli un altro orario.
              </p>
            ) : null;
          })()}
        </div>
        <Rows>
          <Row k="Istruttore" face={{ name: c.instructorName(slot.instructorId), color: instructorColor(slot.instructorId) }} onClick={() => setSub("istruttore")}>
            {c.instructorName(slot.instructorId)}
          </Row>
          {vehiclesEnabled && (
            <Row k="Veicolo" onClick={() => setSub("veicolo")}>
              {vehicle ? vehicle.name : <span className={s.muted}>{offered.length ? "Da scegliere" : "Nessun veicolo per questa patente"}</span>}
            </Row>
          )}
          {needFollow && (
            <Row k="Auto al seguito" onClick={() => setSub("seguito")}>
              {followId === "none" ? "Nessuna" : followId ? boot.vehicles.find((v) => v.id === followId)?.name : <span className={s.muted}>Da scegliere</span>}
            </Row>
          )}
          {mode === "moto" && (
            <Row k="Guida moto" onClick={() => setSub("moto")}>
              {motoType === "birilli" ? "Birilli" : motoType === "strada" ? "Strada" : <span className={s.muted}>Facoltativo</span>}
            </Row>
          )}
          <Row k="Tipo" onClick={() => setSub("tipo")}>
            {types.length ? types.map((t) => LESSON_TYPES.find((x) => x.value === t)?.label ?? t).join(", ") : "Guida"}
          </Row>
          {locations.length > 0 && (
            <Row k="Partenza" onClick={() => setSub("luogo")}>
              {locationId ? locName : <span className={s.muted}>Da scegliere</span>}
            </Row>
          )}
        </Rows>
        <div className={s.sec}>
          <Switch checked={weeks > 1} onChange={(on) => setWeeks(on ? 4 : 1)}>
            Ripeti ogni settimana
          </Switch>
          {weeks > 1 && (
            <div style={{ marginTop: 12 }}>
              <SegmentedControl
                fluid
                value={String(weeks)}
                onChange={(v) => setWeeks(Number(v))}
                options={[2, 4, 6, 8].map((w) => ({ value: String(w), label: `${w} sett.` }))}
              />
            </div>
          )}
        </div>
        <div className={s.sec}>
          <p className={s.lbl}>Nota</p>
          <TextArea value={notes} placeholder="Facoltativa" onChange={(e) => setNotes(e.target.value)} />
        </div>
        {err && <p className={s.err}>{err}</p>}
      </>
    );
  }

  return faded({
    key: `new:${sub ?? ""}`,
    body,
    footer: sub ? undefined : (
      <Btn variant="primary" size="lg" block disabled={Boolean(missing) || Boolean(clash)} loading={busy} onClick={() => void create()}>
        {weeks > 1 ? `Crea ${weeks} guide` : "Crea guida"}
      </Btn>
    ),
    sheet: (
      <Sheet open={ask !== null} onClose={() => closeAsk(false)}>
        <h2 className={s.stitle}>{ask?.title}</h2>
        <p className={s.scall}>{ask?.text}</p>
        <div className={s.footRow} style={{ marginTop: 24 }}>
          <Btn variant="secondary" size="lg" style={{ flex: 1 }} onClick={() => closeAsk(false)}>
            Annulla
          </Btn>
          <Btn variant="primary" size="lg" style={{ flex: 1.4 }} onClick={() => closeAsk(true)}>
            {ask?.cta}
          </Btn>
        </div>
      </Sheet>
    ),
  });
}
