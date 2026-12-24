"use client";

/**
 * L'ex allievo nello stesso dialog della scheda allievo. Si scrivono solo
 * il nome e il pagamento di una guida.
 */

import { countsInTotal } from "@/lib/autoscuole/lesson-totals";
import * as React from "react";

import { Btn, Face, FieldInput, Row, Rows, styles as kit } from "@/components/agenda-v3/kit";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { LessonItem } from "@/components/ui/v2/lesson-item";
import { setManualPaymentStatus } from "@/lib/actions/autoscuole.actions";
import { assignFormerStudentName, getAutoscuolaFormerStudentDetail, type FormerStudentDetail, type FormerStudentLesson } from "@/lib/actions/autoscuole-former-students.actions";
import { FORMER_STUDENT_NAME_MAX_LENGTH, FORMER_STUDENT_REASON_LABELS } from "@/lib/autoscuole/former-students";
import { pathLabel } from "@/lib/autoscuole/license-paths";
import { formatStudentName, type StudentNameOrder } from "@/lib/autoscuole/student-name-order";
import s from "../students.module.css";
import t from "../tabs.module.css";
import { DialogSkeleton } from "./DialogSkeleton";
import { Layer, ProfileDialog, Section, useStack } from "./ProfileDialog";
import { DataList } from "@/components/ui/v2/data";
import d from "./dialog.module.css";

const MONTHS = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
const dayMonth = (iso: string | null) => {
  if (!iso) return "—";
  const d = new Date(iso);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
};
const dayMonthYear = (iso: string | null) => {
  if (!iso) return "—";
  const d = new Date(iso);
  const y = d.getFullYear();
  return y === new Date().getFullYear() ? dayMonth(iso) : `${dayMonth(iso)} ${y}`;
};

/** `+393331234567` → `+39 333 123 4567`: come l'allievo vedrà il suo numero di accesso. */
const formerCache = new Map<string, FormerStudentDetail>();
export const prefetchFormer = (userId: string) => {
  if (formerCache.has(userId)) return;
  void getAutoscuolaFormerStudentDetail(userId).then((r) => r.success && formerCache.set(userId, r.data));
};

const STATUS: Record<string, string> = {
  completed: "Presente",
  checked_in: "Presente",
  no_show: "Assente",
  scheduled: "Programmata",
  confirmed: "Programmata",
  cancelled: "Annullata",
  proposal: "Proposta",
  pending_review: "Presenza da segnare",
};
const hhmm = (iso: string) => new Date(iso).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
const canMark = (l: FormerStudentLesson) => l.unpaid && !(l.paymentRequired && l.manualPaymentStatus == null);
const payWord = (l: FormerStudentLesson) =>
  canMark(l) ? "Da pagare" : l.unpaid ? "Pagamento automatico" : l.manualPaymentStatus === "paid" ? "Pagata" : l.creditApplied ? "Coperta da credito" : null;

type Route = { k: "nome" } | { k: "guide"; f: "unpaid" | "all" } | { k: "guida"; id: string };
const byRecent = (a: FormerStudentLesson, b: FormerStudentLesson) => b.startsAt.localeCompare(a.startsAt);

export function FormerDialog({
  userId,
  order,
  open,
  origin,
  onClose,
  onExited,
  onChanged,
}: {
  userId: string;
  order: StudentNameOrder;
  open: boolean;
  origin: HTMLElement | null;
  onClose: () => void;
  onExited: () => void;
  /** Saldo o nome cambiati: la lista si rilegge. */
  onChanged: () => void;
}) {
  const toast = useFeedbackToast();
  const nav = useStack<Route>(() => []);
  const [detail, setDetail] = React.useState<FormerStudentDetail | null>(() => formerCache.get(userId) ?? null);
  const [failed, setFailed] = React.useState(false);
  const [name, setName] = React.useState("");
  const [busy, setBusy] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    const r = await getAutoscuolaFormerStudentDetail(userId);
    if (!r.success) return null;
    formerCache.set(userId, r.data);
    return r.data;
  }, [userId]);
  React.useEffect(() => {
    let live = true;
    void load().then((x) => {
      if (!live) return;
      if (x) setDetail(x);
      else setFailed(true);
    });
    return () => {
      live = false;
    };
  }, [load]);

  const x = detail;
  const shown = x?.name ? formatStudentName({ firstName: x.name, lastName: "" }, order).trim() || x.name : null;
  const lessons = React.useMemo(() => [...(x?.lessons ?? [])].sort(byRecent), [x?.lessons]);
  const unpaid = lessons.filter((l) => l.unpaid);

  if (failed && !x)
    return (
      <ProfileDialog open={open} origin={origin} label="Ex allievo" onClose={onClose} onExited={onExited}>
        <Layer>
          <div className={s.empty}>
            <b>Non riusciamo ad aprire la scheda</b>
          </div>
        </Layer>
      </ProfileDialog>
    );

  const askName = () => {
    setName(x?.name ?? "");
    nav.push({ k: "nome" });
  };
  const saveName = async () => {
    if (!x || !name.trim()) return;
    setBusy("name");
    const r = await assignFormerStudentName({ userId, name: name.trim() });
    setBusy(null);
    if (!r.success) return void toast.error({ description: r.message ?? "Non è andata. Riprova." });
    const next = { ...x, name: r.data.name };
    formerCache.set(userId, next);
    setDetail(next);
    toast.success({ description: "Nome assegnato." });
    nav.pop();
    onChanged();
  };
  const setPaid = async (id: string, status: "paid" | "unpaid") => {
    setBusy(id);
    const r = await setManualPaymentStatus({ appointmentId: id, status });
    const fresh = await load();
    setBusy(null);
    if (fresh) setDetail(fresh);
    if (!r.success) return void toast.error({ description: r.message ?? "Non è andata. Riprova." });
    toast.success({ description: status === "paid" ? "Guida segnata come pagata." : "Guida segnata da pagare." });
    onChanged();
  };

  const line = (l: FormerStudentLesson) => (
    <LessonItem
      key={l.id}
      at={l.startsAt}
      sub={[`${hhmm(l.startsAt)} – ${hhmm(l.endsAt)}`, l.instructorName, STATUS[l.status] ?? l.status].filter(Boolean).join(" · ")}
      state={payWord(l)}
      todo={canMark(l)}
      off={l.status === "cancelled" || l.status === "no_show"}
      onClick={() => nav.push({ k: "guida", id: l.id })}
    />
  );
  const hours = x ? `${Math.floor(x.drivenMinutes / 60)} h${x.drivenMinutes % 60 ? ` ${x.drivenMinutes % 60} min` : ""}` : "";
  const data: Array<[string, string]> = x
    ? [
        ["Motivo dell'uscita", FORMER_STUDENT_REASON_LABELS[x.reason]],
        ...(x.licenseCategory ? ([["Patente", pathLabel(x)]] as Array<[string, string]>) : []),
        ["Iscritto dal", dayMonthYear(x.joinedAt)],
      ]
    : [];

  const body = (r: Route) => {
    if (!x) return null;
    if (r.k === "nome")
      return (
        <>
          <h2 className={kit.ptitle}>{x.name ? "Nome" : "Assegna un nome"}</h2>
          <p className={s.plead}>
            Riconoscilo dalle guide: {x.lessonsCount === 1 ? "1 guida" : `${x.lessonsCount} guide`}, l&apos;ultima il {dayMonthYear(x.lastLessonAt)}.
          </p>
          <FieldInput autoFocus maxLength={FORMER_STUDENT_NAME_MAX_LENGTH} placeholder="Nome e cognome" value={name} onChange={(e) => setName(e.target.value)} />
        </>
      );
    if (r.k === "guide") return <FormerGuides start={r.f} lessons={lessons} unpaid={unpaid} line={line} />;
    const l = lessons.find((v) => v.id === r.id);
    if (!l) return null;
    const when = `${new Date(l.startsAt).toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" })} · ${hhmm(l.startsAt)}–${hhmm(l.endsAt)}`;
    const paid = l.manualPaymentStatus === "paid";
    return (
      <>
        <h2 className={kit.ptitle}>{l.isGroup ? "Guida di gruppo" : "Guida"}</h2>
        <p className={s.plead}>{when.charAt(0).toUpperCase() + when.slice(1)}</p>
        <Rows>
          <Row k="Presenza">{STATUS[l.status] ?? l.status}</Row>
          {payWord(l) && (
            <Row
              k="Pagamento"
              right={
                canMark(l) || paid ? (
                  <Btn variant="secondary" loading={busy === l.id} onClick={() => void setPaid(l.id, paid ? "unpaid" : "paid")}>
                    {paid ? "Segna da pagare" : "Segna pagata"}
                  </Btn>
                ) : undefined
              }
            >
              {payWord(l)}
            </Row>
          )}
          {l.instructorName && <Row k="Istruttore">{l.instructorName}</Row>}
          {l.vehicleName && <Row k="Veicolo">{l.vehicleName}</Row>}
          {l.lateCancellationAction === "charged" && <Row k="Annullata tardi">Segnata da pagare</Row>}
        </Rows>
      </>
    );
  };

  return (
    <ProfileDialog
      open={open}
      origin={origin}
      label={shown ?? "Ex allievo"}
      testId="former-dialog"
      onClose={onClose}
      onExited={onExited}
      ready={x !== null}
      skeleton={<DialogSkeleton name="Nome Cognome" meta="Ex allievo dal 12 novembre" figures={["Guide fatte", "Ore di guida", "Da pagare"]} facts={[]} due={0} done={4} tiles={["Nome", "Motivo dell'uscita", "Iscritto dal"]} />}
      aside={
        x ? (
          <>
            <div className={d.who}>
              {shown ? <Face name={shown} size={128} /> : <span className={s.exFaceNone} style={{ width: 128, height: 128, fontSize: 40 }}>?</span>}
              <div className={d.name}>{shown ?? "Senza nome"}</div>
              <div className={d.meta}>Ex allievo dal {dayMonthYear(x.leftAt)}</div>
            </div>
            <div className={d.figures}>
              <div className={d.figure}>
                <span>Guide fatte</span>
                <b>{x.completedCount}</b>
              </div>
              <div className={d.figure}>
                <span>Ore di guida</span>
                <b>{hours}</b>
              </div>
              <div className={d.figure}>
                <span>Da pagare</span>
                <b>{x.unpaidCount}</b>
              </div>
            </div>
          </>
        ) : null
      }
    >
      <Layer covered={nav.depth > 0}>
        {unpaid.length > 0 ? (
          <Section title="Da pagare" n={unpaid.length}>
            <DataList>{unpaid.slice(0, 3).map(line)}</DataList>
            {unpaid.length > 3 ? (
              <Btn variant="secondary" className={d.more} onClick={() => nav.push({ k: "guide", f: "unpaid" })}>
                Mostra tutte le guide da pagare ({unpaid.length})
              </Btn>
            ) : null}
          </Section>
        ) : null}
        <Section title="Guide">
          {lessons.length ? (
            <>
              <DataList>{(lessons.some((l) => !l.unpaid) ? lessons.filter((l) => !l.unpaid) : lessons).slice(0, 4).map(line)}</DataList>
              <Btn variant="secondary" className={d.more} onClick={() => nav.push({ k: "guide", f: "all" })}>
                Mostra tutte le guide ({lessons.filter((l) => countsInTotal(l.status)).length})
              </Btn>
            </>
          ) : (
            <p className={d.none}>Nessuna guida in archivio</p>
          )}
        </Section>
        <Section title="Dati">
          <div className={d.kv}>
            <span>Nome</span>
            <span>{shown ?? "Da assegnare"}</span>
            <Btn variant="secondary" onClick={askName}>
              {shown ? "Modifica" : "Assegna"}
            </Btn>
          </div>
          {data.map(([k, v]) => (
            <div key={k} className={d.kv}>
              <span>{k}</span>
              <span>{v}</span>
            </div>
          ))}
          <p className={d.none} style={{ marginTop: 16 }}>
            Contatti, foto e firma sono cancellati: restano nome, guide e pagamenti per la contabilità.
          </p>
        </Section>
      </Layer>
      {nav.items.map((it) => (
        <Layer
          key={it.id}
          open={it.open}
          covered={it.covered}
          onBack={nav.pop}
          footer={
            it.route.k === "nome" ? (
              <Btn variant="primary" size="lg" disabled={!name.trim() || name.trim() === (x?.name ?? "")} loading={busy === "name"} onClick={() => void saveName()}>
                Salva
              </Btn>
            ) : undefined
          }
        >
          {body(it.route)}
        </Layer>
      ))}
    </ProfileDialog>
  );
}

const month = (iso: string) => {
  const m = new Date(iso).toLocaleDateString("it-IT", { month: "long", year: "numeric" });
  return m.charAt(0).toUpperCase() + m.slice(1);
};

function FormerGuides({ start, lessons, unpaid, line }: { start: "unpaid" | "all"; lessons: FormerStudentLesson[]; unpaid: FormerStudentLesson[]; line: (l: FormerStudentLesson) => React.ReactNode }) {
  const [filter, setFilter] = React.useState<"all" | "unpaid" | "cancelled">(start);
  const groups = [
    { value: "all" as const, label: "Tutte", rows: lessons.filter((l) => countsInTotal(l.status)) },
    { value: "unpaid" as const, label: "Da pagare", rows: unpaid },
    { value: "cancelled" as const, label: "Annullate", rows: lessons.filter((l) => !countsInTotal(l.status)) },
  ];
  const shown = groups.filter((g) => g.value === "all" || g.value === filter || g.rows.length > 0);
  const rows = groups.find((g) => g.value === filter)!.rows;
  return (
    <>
      <h2 className={kit.ptitle}>Tutte le guide</h2>
      {shown.length > 1 ? (
        <div className={`${t.seg} mt-4`}>
          <SegmentedControl
            value={filter}
            onChange={setFilter}
            options={shown.map((g) => ({ value: g.value, label: g.label, count: g.rows.length }))}
          />
        </div>
      ) : null}
      {rows.length === 0 ? <p className={t.empty}>Nessuna guida qui.</p> : null}
      <div key={filter} className={t.fade}>
        {rows
          .map((l) => month(l.startsAt))
          .filter((m, i, all) => i === 0 || all[i - 1] !== m)
          .map((m) => (
            <section key={m}>
              <p className={t.month}>{m}</p>
              <DataList>{rows.filter((l) => month(l.startsAt) === m).map(line)}</DataList>
            </section>
          ))}
      </div>
    </>
  );
}
