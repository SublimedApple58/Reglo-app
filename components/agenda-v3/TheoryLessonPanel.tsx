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
import { Btn, Choice, Face, Row, Rows, Sheet, styles as s, instructorColor } from "./kit";
import { ymd } from "./model";
import type { BlockHit, Slot } from "./Grid";
import { WhenPicker } from "./MovePanel";
import { TimeAndDuration, dayLabel } from "./WhenFields";
import { StudentPicker } from "./NewOthers";
import { PickList, StepBack, TextStep, THEORY_NOTE_HINT, fail, noteLabel, toDate, whenLabel, type Boot, type PanelContent } from "./panel-kit";
import { cachedTheoryAttendance, loadTheoryAttendance, presentLabel, setTheoryAttendance, theoryStudentList } from "./theory-attendance";
import { ChapterStep, ChapterValue, loadTheoryChapters, useTheoryChapters, type TheoryChapter } from "./theory-chapter";
import { TheoryRollCall, rollGroups, type RollGroups } from "./TheoryRollCall";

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
  chapter?: { id: string; chapterNumber: number; title: string } | null;
  /** Lezione passata (fine reale, dal bootstrap): niente «Ci saranno». */
  ended?: boolean;
};

const minOf = (d: Date) => d.getHours() * 60 + d.getMinutes();
const dateOf = (day: string, min: number) => {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d, Math.floor(min / 60), min % 60);
};
const sameSlot = (a: Slot, b: Slot) => a.instructorId === b.instructorId && a.day === b.day && a.startMin === b.startMin && a.endMin === b.endMin;

type Sub = null | "quando" | "istruttore" | "argomento" | "presenti" | "cisaranno" | "nota";

/** Lezioni v2: l'appello aperto rilegge i presenti ogni 10 s (chi entra col QR compare da solo). */
const ROLL_POLL_MS = 10_000;

const romeHm = (iso: string) => new Date(iso).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Rome" });

async function putAttendanceDiff(blockId: string, add: string[], remove: string[]): Promise<string | null> {
  try {
    const r = await fetch(`/api/autoscuole/theory-lessons/${blockId}/attendance`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ add, remove }),
    });
    const j = (await r.json().catch(() => null)) as { success?: boolean; message?: string } | null;
    return j?.success ? null : j?.message || "Presenze non salvate. Riprova.";
  } catch {
    return "Presenze non salvate. Riprova.";
  }
}

export function useTheoryLesson(ctx: TheoryCtx | null): PanelContent | null {
  const blockId = ctx?.hit.key.startsWith("bl:") ? ctx.hit.key.slice(3) : null;
  const b = (ctx?.boot.instructorBlocks ?? []).find((x) => (x as { id: string }).id === blockId) as Lesson | undefined;
  const company = useAtomValue(companyAtom);
  const canPickInstructor = company?.role === "admin" || isOwner(company?.autoscuolaRole ?? null);
  const [when, setWhen] = React.useState<Slot | undefined>(undefined);
  const [topic, setTopic] = React.useState<TheoryChapter | null | undefined>(undefined);
  const [desc, setDesc] = React.useState<string | undefined>(undefined);
  const [present, setPresent] = React.useState<string[] | undefined>(undefined);
  const [att, setAtt] = React.useState<TheoryLessonAttendance | null | undefined>(undefined);
  const [sub, setSub] = React.useState<Sub>(null);
  const [pickOrder, setPickOrder] = React.useState<string[]>([]);
  const [groups, setGroups] = React.useState<RollGroups | null>(null);
  const touched = React.useRef<Set<string>>(new Set());
  const [busy, setBusy] = React.useState<null | "save" | "del">(null);
  const [err, setErr] = React.useState<string | null>(null);
  const [delOpen, setDelOpen] = React.useState(false);
  const [delScope, setDelScope] = React.useState<"one" | "all">("one");
  const topics = useTheoryChapters(Boolean(b));
  React.useEffect(() => {
    setWhen(undefined);
    setTopic(undefined);
    setDesc(undefined);
    setPresent(undefined);
    setSub(null);
    setErr(null);
    setDelScope("one");
    setGroups(null);
    touched.current = new Set();
    if (!blockId) return setAtt(undefined);
    setAtt(cachedTheoryAttendance(blockId));
    let live = true;
    void loadTheoryAttendance(blockId, true).then((x) => live && setAtt(x));
    return () => {
      live = false;
    };
  }, [blockId]);
  // Appello aperto: rilegge ogni 10 s; chi è entrato nel frattempo arriva spuntato (se non l'hai toccato tu).
  React.useEffect(() => {
    if (!blockId || sub !== "presenti") return;
    let live = true;
    const id = setInterval(() => {
      void loadTheoryAttendance(blockId, true).then((x) => {
        if (!live || !x) return;
        setAtt((prev) => {
          const before = new Set(prev?.rows.map((r) => r.studentId) ?? []);
          const fresh = x.rows.map((r) => r.studentId).filter((sid) => !before.has(sid) && !touched.current.has(sid));
          if (fresh.length) setPresent((p) => (p === undefined ? p : [...p, ...fresh.filter((sid) => !p.includes(sid))]));
          return x;
        });
      });
    }, ROLL_POLL_MS);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, [blockId, sub]);
  if (!ctx || !b) return null;

  const start = toDate(b.startsAt);
  const end = toDate(b.endsAt);
  const base: Slot = { instructorId: b.instructorId, day: ymd(start), startMin: minOf(start), endMin: minOf(end) || 24 * 60 };
  const slot = when ?? base;
  const slotChanged = !sameSlot(slot, base);
  const insChanged = slot.instructorId !== base.instructorId;
  const timeChanged = slot.day !== base.day || slot.startMin !== base.startMin || slot.endMin !== base.endMin;
  const curTopic = topic === undefined ? b.chapter ?? null : topic;
  const topicChanged = topic !== undefined && (topic?.id ?? null) !== (b.chapter?.id ?? null);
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
    // Presenze per differenza (lezioni v2): chi è entrato col QR nel frattempo resta com'è.
    const add = curPresent.filter((id) => !stored.includes(id) || proposed.some((r) => r.studentId === id));
    const remove = stored.filter((id) => !curPresent.includes(id));
    let e: string | null = presentDirty ? await putAttendanceDiff(b.id, add, remove) : null;
    const blockDirty = slotChanged || topicChanged || descChanged;
    if (!e && blockDirty)
      e = fail(
        await updateInstructorBlock({
          blockId: b.id,
          ...(timeChanged ? { startsAt: dateOf(slot.day, slot.startMin).toISOString(), endsAt: dateOf(slot.day, slot.endMin).toISOString() } : {}),
          ...(insChanged ? { instructorId: slot.instructorId } : {}),
          ...(topicChanged ? { chapterId: topic?.id ?? null } : {}),
          ...(descChanged ? { description: (desc ?? "").trim() || null } : {}),
        }),
      );
    if (!e && presentDirty) {
      const fresh = await loadTheoryAttendance(b.id, true);
      setTheoryAttendance(b.id, fresh);
      setAtt(fresh);
    }
    if (!e && topicChanged) void loadTheoryChapters(true);
    if (!e) await ctx.onChanged();
    setBusy(null);
    if (e) return setErr(e);
    setWhen(undefined);
    setTopic(undefined);
    setDesc(undefined);
    setPresent(undefined);
    touched.current = new Set();
  };

  const opensAt = att ? att.opensAt : null;
  const tooEarly = opensAt ? Date.now() < new Date(opensAt).getTime() : false;
  const going = att?.going ?? [];
  // Tiziano 29/12/2026: una lezione passata (fine reale) mostra solo «Presenti»; «Ci saranno» resta per le lezioni
  // future o in corso. Il dato fresco delle presenze vince su quello del bootstrap.
  const ended = att ? att.ended : !!b.ended;
  const showGoing = !ended && going.length > 0;

  let body: React.ReactNode;
  if (sub === "quando") body = <WhenPicker title="Quando" slot={slot} onBack={() => setSub(null)} onPick={(x) => setWhen(x)} />;
  else if (sub === "argomento")
    body = (
      <ChapterStep
        chapters={topics}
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
          {att && groups ? (
            <TheoryRollCall
              att={att}
              groups={groups}
              list={theoryStudentList(ctx.boot, ctx.nameOrder, [], new Set(proposed.map((r) => r.studentId)))}
              value={curPresent}
              nameOf={nameOf}
              onChange={(ids) => {
                for (const id of ids) if (!curPresent.includes(id)) touched.current.add(id);
                for (const id of curPresent) if (!ids.includes(id)) touched.current.add(id);
                setPresent(ids);
              }}
            />
          ) : (
            <StudentPicker list={theoryStudentList(ctx.boot, ctx.nameOrder, pickOrder, new Set(proposed.map((r) => r.studentId)))} value={curPresent} onChange={setPresent} />
          )}
        </div>
      </>
    );
  else if (sub === "cisaranno")
    body = (
      <>
        <StepBack onClick={() => setSub(null)} />
        <h2 className={s.ptitle}>Ci saranno</h2>
        <div className={s.sec} style={{ marginTop: 20 }}>
          {going.map((g) => {
            const r = att?.rows.find((x) => x.studentId === g.studentId);
            return (
              <div key={g.studentId} className={s.ck} style={{ cursor: "default" }}>
                <Face name={nameOf(g.studentId)} />
                <span className={s.grow}>
                  {nameOf(g.studentId)}
                  {r && <small className={s.small}>{r.status === "present" ? "Presente" : "In aula"}</small>}
                </span>
              </div>
            );
          })}
        </div>
      </>
    );
  else if (sub === "nota") body = <TextStep title="Nota" value={curDesc} onChange={setDesc} onBack={() => setSub(null)} hint={THEORY_NOTE_HINT} />;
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
            <ChapterValue chapter={curTopic} />
          </Row>
          {/* «Ci saranno» si apre e si chiude in altezza: nessun salto delle righe sotto. */}
          <div
            style={{
              display: "grid",
              gridTemplateRows: showGoing ? "1fr" : "0fr",
              opacity: showGoing ? 1 : 0,
              transition: "grid-template-rows 240ms cubic-bezier(0.2,0,0,1), opacity 200ms cubic-bezier(0.2,0,0,1)",
            }}
            aria-hidden={!showGoing || undefined}
          >
            <div style={{ overflow: "hidden", minHeight: 0 }}>
              {going.length > 0 && (
                <Row k="Ci saranno" onClick={showGoing ? () => setSub("cisaranno") : undefined}>
                  <span className={s.fadeIn}>{presentLabel(going.map((g) => g.studentId), nameOf)}</span>
                </Row>
              )}
            </div>
          </div>
          <Row
            k="Presenti"
            sub={att && proposed.length ? <span className={s.fadeIn}>{proposed.length === 1 ? "1 dal quiz in aula" : `${proposed.length} dal quiz in aula`}</span> : undefined}
            onClick={
              !att || (tooEarly && !curPresent.length)
                ? undefined
                : () => {
                    setPickOrder(curPresent);
                    setGroups(rollGroups(att, theoryStudentList(ctx.boot, ctx.nameOrder, [], new Set())));
                    setSub("presenti");
                  }
            }
          >
            {att === undefined ? (
              <span style={{ opacity: 0 }}>…</span>
            ) : att === null ? (
              <span className={s.muted}>Non disponibili</span>
            ) : tooEarly && !curPresent.length && opensAt ? (
              <span className={`${s.fadeIn} ${s.muted}`}>Dalle {romeHm(opensAt)}</span>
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
