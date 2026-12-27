"use client";
/**
 * REG-1006 — il pannello della lezione teorica, tipo a sé (anteprima approvata
 * `4-pannello-icone`, con le correzioni del 27/12): niente «Motivo» né
 * sottotitolo. Righe Quando (+ blocco orario), Istruttore, Argomento
 * (facoltativo, icona nuda), Presenti, Nota. Tutto resta in attesa e scrive
 * solo «Salva» (nera, spenta finché non cambi niente); «Elimina lezione» è il
 * bottone secondario sotto.
 */
import * as React from "react";
import { useAtomValue } from "jotai";
import { companyAtom } from "@/atoms/company.store";
import { isOwner } from "@/lib/autoscuole/roles";
import { deleteInstructorBlock, deleteInstructorBlockRecurrence, updateInstructorBlock } from "@/lib/actions/autoscuole.actions";
import type { TheoryLessonAttendance } from "@/lib/autoscuole/theory-attendance";
import { formatStudentName, type StudentNameOrder } from "@/lib/autoscuole/student-name-order";
import { Btn, Choice, Row, Rows, Sheet, styles as s, instructorColor } from "./kit";
import { ymd } from "./model";
import type { BlockHit, Slot } from "./Grid";
import { WhenPicker } from "./MovePanel";
import { TimeAndDuration, dayLabel } from "./WhenFields";
import { StudentPicker } from "./NewOthers";
import { PickList, StepBack, TextStep, fail, noteLabel, toDate, whenLabel, type Boot, type PanelContent } from "./panel-kit";
import { cachedTheoryAttendance, loadTheoryAttendance, presentLabel, setTheoryAttendance, theoryStudentList } from "./theory-attendance";
import { TopicStep, TopicValue, loadTheoryTopics, useTheoryTopics, type TheoryTopic } from "./theory-topic";

export type TheoryCtx = {
  boot: Boot;
  hit: BlockHit;
  nameOrder: StudentNameOrder;
  onChanged: () => Promise<void> | void;
  onClose: () => void;
};

type Lesson = {
  id: string;
  instructorId: string;
  startsAt: string;
  endsAt: string;
  description?: string | null;
  recurrenceGroupId?: string | null;
  topic?: { id: string; title: string; chapterNumber: number; chapterTitle: string } | null;
};

const minOf = (d: Date) => d.getHours() * 60 + d.getMinutes();
const dateOf = (day: string, min: number) => {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d, Math.floor(min / 60), min % 60);
};
const sameSlot = (a: Slot, b: Slot) => a.instructorId === b.instructorId && a.day === b.day && a.startMin === b.startMin && a.endMin === b.endMin;

type Sub = null | "quando" | "istruttore" | "argomento" | "presenti" | "nota";

export function useTheoryLesson(ctx: TheoryCtx | null): PanelContent | null {
  const blockId = ctx?.hit.key.startsWith("bl:") ? ctx.hit.key.slice(3) : null;
  const b = (ctx?.boot.instructorBlocks ?? []).find((x) => (x as { id: string }).id === blockId) as Lesson | undefined;
  const company = useAtomValue(companyAtom);
  const canPickInstructor = company?.role === "admin" || isOwner(company?.autoscuolaRole ?? null);
  const [when, setWhen] = React.useState<Slot | undefined>(undefined);
  const [topic, setTopic] = React.useState<TheoryTopic | null | undefined>(undefined);
  const [desc, setDesc] = React.useState<string | undefined>(undefined);
  const [present, setPresent] = React.useState<string[] | undefined>(undefined);
  const [att, setAtt] = React.useState<TheoryLessonAttendance | null | undefined>(undefined);
  const [sub, setSub] = React.useState<Sub>(null);
  const [pickOrder, setPickOrder] = React.useState<string[]>([]);
  const [busy, setBusy] = React.useState<null | "save" | "del">(null);
  const [err, setErr] = React.useState<string | null>(null);
  const [delOpen, setDelOpen] = React.useState(false);
  const [delScope, setDelScope] = React.useState<"one" | "all">("one");
  const topics = useTheoryTopics(Boolean(b));
  React.useEffect(() => {
    setWhen(undefined);
    setTopic(undefined);
    setDesc(undefined);
    setPresent(undefined);
    setSub(null);
    setErr(null);
    setDelScope("one");
    if (!blockId) return setAtt(undefined);
    setAtt(cachedTheoryAttendance(blockId));
    let live = true;
    void loadTheoryAttendance(blockId, true).then((x) => live && setAtt(x));
    return () => {
      live = false;
    };
  }, [blockId]);
  if (!ctx || !b) return null;

  const start = toDate(b.startsAt);
  const end = toDate(b.endsAt);
  const base: Slot = { instructorId: b.instructorId, day: ymd(start), startMin: minOf(start), endMin: minOf(end) || 24 * 60 };
  const slot = when ?? base;
  const slotChanged = !sameSlot(slot, base);
  const insChanged = slot.instructorId !== base.instructorId;
  const timeChanged = slot.day !== base.day || slot.startMin !== base.startMin || slot.endMin !== base.endMin;
  const curTopicRaw = topic === undefined ? b.topic ?? null : topic;
  // la miniatura del tema arriva con l'elenco degli argomenti (già letto all'apertura)
  const curTopic = curTopicRaw && { ...curTopicRaw, coverUrl: topics?.all.find((t) => t.id === curTopicRaw.id)?.coverUrl ?? null };
  const topicChanged = topic !== undefined && (topic?.id ?? null) !== (b.topic?.id ?? null);
  const curDesc = desc ?? b.description ?? "";
  const descChanged = desc !== undefined && desc.trim() !== (b.description ?? "").trim();
  const stored = att?.rows.map((r) => r.studentId) ?? [];
  const proposed = att?.rows.filter((r) => r.status === "proposed") ?? [];
  const curPresent = present ?? stored;
  // i proposti dal quiz in aula arrivano spuntati: «Salva» li conferma
  const presentDirty =
    att != null && (present !== undefined ? present.length !== stored.length || present.some((id) => !stored.includes(id)) || proposed.length > 0 : proposed.length > 0);
  const dirty = slotChanged || topicChanged || descChanged || presentDirty;
  const ins = ctx.boot.instructors.find((i) => i.id === slot.instructorId);
  const insName = ins?.name ?? "Istruttore";
  const nameOf = (id: string) => {
    const st = ctx.boot.students.find((x) => x.id === id);
    return st ? formatStudentName(st, ctx.nameOrder) : att?.rows.find((r) => r.studentId === id)?.name || "Allievo";
  };

  const save = async () => {
    setBusy("save");
    setErr(null);
    const e = fail(
      await updateInstructorBlock({
        blockId: b.id,
        ...(timeChanged ? { startsAt: dateOf(slot.day, slot.startMin).toISOString(), endsAt: dateOf(slot.day, slot.endMin).toISOString() } : {}),
        ...(insChanged ? { instructorId: slot.instructorId } : {}),
        ...(topicChanged ? { topicId: topic?.id ?? null } : {}),
        ...(descChanged ? { description: (desc ?? "").trim() || null } : {}),
        ...(presentDirty ? { studentIds: curPresent } : {}),
      }),
    );
    if (!e && presentDirty) {
      const fresh = await loadTheoryAttendance(b.id, true);
      setTheoryAttendance(b.id, fresh);
      setAtt(fresh);
    }
    if (!e && topicChanged) void loadTheoryTopics(true);
    if (!e) await ctx.onChanged();
    setBusy(null);
    if (e) return setErr(e);
    setWhen(undefined);
    setTopic(undefined);
    setDesc(undefined);
    setPresent(undefined);
  };

  let body: React.ReactNode;
  if (sub === "quando") body = <WhenPicker title="Quando" slot={slot} onBack={() => setSub(null)} onPick={(x) => setWhen(x)} />;
  else if (sub === "argomento")
    body = (
      <TopicStep
        topics={topics}
        value={curTopic?.id ?? null}
        onBack={() => setSub(null)}
        onPick={(t) => {
          setTopic(t);
          setSub(null);
        }}
      />
    );
  else if (sub === "istruttore")
    body = (
      <>
        <StepBack onClick={() => setSub(null)} />
        <h2 className={s.ptitle}>Istruttore</h2>
        <div className={s.sec} style={{ marginTop: 20 }}>
          <PickList
            items={ctx.boot.instructors.map((i) => ({ value: i.id, label: i.name, face: true, color: i.color }))}
            value={slot.instructorId}
            onPick={(id) => {
              setWhen({ ...slot, instructorId: id });
              setSub(null);
            }}
          />
        </div>
      </>
    );
  else if (sub === "presenti")
    body = (
      <>
        <StepBack onClick={() => setSub(null)} />
        <h2 className={s.ptitle}>Presenti</h2>
        <div className={s.sec} style={{ marginTop: 20 }}>
          <StudentPicker list={theoryStudentList(ctx.boot, ctx.nameOrder, pickOrder, new Set(proposed.map((r) => r.studentId)))} value={curPresent} onChange={setPresent} />
        </div>
      </>
    );
  else if (sub === "nota") body = <TextStep title="Nota" value={curDesc} onChange={setDesc} onBack={() => setSub(null)} />;
  else
    body = (
      <>
        <h2 className={s.ptitle}>Lezione teorica</h2>
        <Rows>
          <Row k="Quando" onClick={() => setSub("quando")}>
            {dayLabel(slot.day)}
          </Row>
        </Rows>
        <div className={s.sec} style={{ marginTop: 16 }}>
          <TimeAndDuration slot={slot} onPick={(x) => setWhen(x)} durations={[60, 90, 120]} />
        </div>
        <Rows>
          <Row k="Istruttore" face={{ name: insName, color: instructorColor(slot.instructorId) }} onClick={canPickInstructor ? () => setSub("istruttore") : undefined}>
            {insName}
          </Row>
          <Row k="Argomento" onClick={() => setSub("argomento")}>
            <TopicValue topic={curTopic} />
          </Row>
          <Row
            k="Presenti"
            sub={att && proposed.length ? <span className={s.fadeIn}>{proposed.length === 1 ? "1 dal quiz in aula" : `${proposed.length} dal quiz in aula`}</span> : undefined}
            onClick={
              att === null
                ? undefined
                : () => {
                    setPickOrder(curPresent);
                    setSub("presenti");
                  }
            }
          >
            {att === undefined ? (
              <span style={{ opacity: 0 }}>…</span>
            ) : att === null ? (
              <span className={s.muted}>Non disponibili</span>
            ) : (
              <span className={s.fadeIn}>{presentLabel(curPresent, nameOf) ?? <span className={s.muted}>Nessuno</span>}</span>
            )}
          </Row>
          <Row k="Nota" onClick={() => setSub("nota")}>
            {noteLabel(curDesc) ?? <span className={s.muted}>Facoltativa</span>}
          </Row>
        </Rows>
        {err && <p className={s.err}>{err}</p>}
      </>
    );

  return {
    key: `th:${b.id}:${sub ?? ""}`,
    body,
    footer:
      sub === "presenti" ? (
        <Btn variant="primary" size="lg" block onClick={() => setSub(null)}>
          {curPresent.length ? `Fatto · ${curPresent.length}` : "Fatto"}
        </Btn>
      ) : sub ? undefined : (
        <div style={{ display: "grid", gap: 8 }}>
          <Btn variant="primary" size="lg" block disabled={!dirty} loading={busy === "save"} onClick={() => void save()}>
            Salva
          </Btn>
          <Btn variant="secondary" size="lg" block onClick={() => setDelOpen(true)}>
            Elimina lezione
          </Btn>
        </div>
      ),
    sheet: (
      <Sheet open={delOpen} onClose={() => busy !== "del" && setDelOpen(false)}>
        <h2 className={s.stitle}>Eliminare la lezione teorica?</h2>
        <p className={s.scall}>
          {ins ? `${ins.name}, ` : ""}
          {whenLabel(start, end).toLowerCase()}.
          {delScope === "all" && b.recurrenceGroupId
            ? " Si cancellano anche le presenze segnate."
            : att && att.presentCount > 0
              ? ` Si cancellano anche ${att.presentCount === 1 ? "la presenza segnata" : `le ${att.presentCount} presenze segnate`}.`
              : ""}
        </p>
        {b.recurrenceGroupId && (
          <div className={s.sec} style={{ marginTop: 24 }}>
            <Choice
              value={delScope}
              onChange={setDelScope}
              options={[
                { value: "one", label: "Solo questa" },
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
