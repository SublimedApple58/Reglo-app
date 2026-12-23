"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { deleteInstructorFerie, deleteInstructorSickLeave } from "@/lib/actions/autoscuole.actions";
import { TimePickerInput } from "@/components/ui/time-picker";
import { Toggle } from "@/components/ui/v2/toggle";
import { Btn } from "@/components/agenda-v3/kit";
import { DialogPanel } from "@/components/students-v2/dialog/ProfileDialog";
import type { useFeedbackToast } from "@/components/ui/feedback-toast";
import { cn } from "@/lib/utils";
import {
  dayMonth,
  periodDetail,
  periodTitle,
  periodsOf,
  refreshInstructorsOverview,
  useInstructorsOverview,
  ymd,
  type AbsenceKind,
  type AbsencePeriod,
} from "./overview";
import { IcoChevL, IcoChevR, MONTHS, SecondaryButton, RoundIcon, RowLink, SectionHead } from "./shared";

type Toast = ReturnType<typeof useFeedbackToast>;

const COPY: Record<AbsenceKind, { title: string; add: string; empty: string; note: string; route: string; added: string; removed: string }> = {
  sick_leave: {
    title: "Malattia",
    add: "Aggiungi malattia",
    empty: "Nessuna malattia registrata",
    note: "Le guide nei giorni di malattia vengono annullate. Togliere la malattia non le ripristina.",
    route: "/api/autoscuole/instructor-sick-leave",
    added: "Malattia aggiunta.",
    removed: "Malattia tolta. Le guide già annullate non tornano.",
  },
  ferie: {
    title: "Ferie",
    add: "Aggiungi ferie",
    empty: "Nessuna ferie registrata",
    note: "Le guide nei giorni di ferie vengono annullate. Togliere le ferie non le ripristina.",
    route: "/api/autoscuole/instructor-vacation",
    added: "Ferie aggiunte.",
    removed: "Ferie tolte. Le guide già annullate non tornano.",
  },
};

const WD = ["L", "M", "M", "G", "V", "S", "D"];
const days = (a: string, b: string) =>
  Math.round((new Date(b + "T00:00:00").getTime() - new Date(a + "T00:00:00").getTime()) / 86_400_000) + 1;

/** Calendario a intervallo del pannello (come quello delle date di Airbnb). */
function RangeMonth({
  start,
  end,
  onPick,
}: {
  start: string | null;
  end: string | null;
  onPick: (iso: string) => void;
}) {
  const todayIso = ymd(new Date());
  const [offset, setOffset] = React.useState(() => {
    if (!start) return 0;
    const s = new Date(start + "T00:00:00");
    const t = new Date();
    return (s.getFullYear() - t.getFullYear()) * 12 + s.getMonth() - t.getMonth();
  });
  const t = new Date();
  const view = new Date(t.getFullYear(), t.getMonth() + offset, 1);
  const lead = (view.getDay() + 6) % 7;
  const count = new Date(view.getFullYear(), view.getMonth() + 1, 0).getDate();
  const isos = Array.from({ length: count }, (_, d) => ymd(new Date(view.getFullYear(), view.getMonth(), d + 1)));
  return (
    <div>
      <div className="mb-3 mt-1 flex items-center justify-between">
        <RoundIcon label="Mese precedente" onClick={() => setOffset((o) => o - 1)}>
          <IcoChevL />
        </RoundIcon>
        <span className="text-[16px] font-semibold text-[#222222]">
          {MONTHS[view.getMonth()]} {view.getFullYear()}
        </span>
        <RoundIcon label="Mese successivo" onClick={() => setOffset((o) => o + 1)}>
          <IcoChevR />
        </RoundIcon>
      </div>
      <div className="grid grid-cols-7 gap-y-0.5 text-center text-[14px]">
        {WD.map((w, i) => (
          <div key={i} className="h-7 text-[12px] leading-7 text-[#6a6a6a]">
            {w}
          </div>
        ))}
        {Array.from({ length: lead }, (_, i) => (
          <div key={`l${i}`} />
        ))}
        {isos.map((iso) => {
          const a = start === iso;
          const z = end === iso && end !== start;
          const inside = start && end && iso > start && iso < end;
          const edge = a || z;
          return (
            <button
              key={iso}
              type="button"
              onClick={() => onPick(iso)}
              aria-pressed={edge || Boolean(inside)}
              aria-label={dayMonth(iso)}
              className={cn(
                "relative h-10 cursor-pointer tabular-nums",
                inside && "bg-[#f7f7f7]",
                a && end && end !== start && "rounded-l-[20px] bg-[#f7f7f7]",
                z && "rounded-r-[20px] bg-[#f7f7f7]",
                iso < todayIso && !edge && !inside && "text-[#b0b0b0]",
              )}
            >
              <span
                className={cn(
                  "inline-grid size-10 place-items-center rounded-full transition-colors duration-150",
                  edge ? "bg-[#222222] font-semibold text-white" : "hover:shadow-[inset_0_0_0_1.5px_#222222]",
                  iso === todayIso && !edge && "font-semibold",
                )}
              >
                {Number(iso.slice(-2))}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Malattia e Ferie (tavola 4): prima l'elenco («In corso e in arrivo», «Passate»),
 * l'aggiunta nel pannello laterale con il calendario a intervallo e la mezza
 * giornata. Stesse rotte di prima (instructor-sick-leave / instructor-vacation)
 * e stesse rimozioni; i dati arrivano dalla GET unica degli istruttori.
 */
export function AbsenceTab({
  kind,
  instructorId,
  refreshAgenda,
  toast,
}: {
  kind: AbsenceKind;
  instructorId: string;
  refreshAgenda: () => void;
  toast: Toast;
}) {
  const c = COPY[kind];
  const overview = useInstructorsOverview();
  const todayIso = ymd(new Date());
  const periods = periodsOf(overview, instructorId, kind);
  const current = periods.filter((p) => p.end >= todayIso);
  const past = periods.filter((p) => p.end < todayIso).reverse();

  const [open, setOpen] = React.useState(false);
  const [start, setStart] = React.useState<string | null>(todayIso);
  const [end, setEnd] = React.useState<string | null>(todayIso);
  const [half, setHalf] = React.useState(false);
  const [time, setTime] = React.useState("14:00");
  const [saving, setSaving] = React.useState(false);
  const [removing, setRemoving] = React.useState<string | null>(null);
  const [host, setHost] = React.useState<HTMLElement | null>(null);
  React.useEffect(() => setHost(document.body), []);

  const openPanel = () => {
    setStart(todayIso);
    setEnd(todayIso);
    setHalf(false);
    setTime("14:00");
    setOpen(true);
  };

  const pick = (iso: string) => {
    // Primo tocco = inizio; il secondo chiude l'intervallo (prima dell'inizio = nuovo inizio).
    if (!start || (start && end && start !== end) || iso < start) {
      setStart(iso);
      setEnd(iso);
      return;
    }
    if (start === end) setEnd(iso);
  };

  const save = async () => {
    if (!start || !end) return;
    setSaving(true);
    try {
      const res = await fetch(c.route, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ instructorId, startDate: start, endDate: end, startTime: half ? time : undefined }),
      });
      const data = await res.json();
      if (!data.success) {
        toast.error({ description: data.message ?? "Errore nel salvataggio." });
        return;
      }
      const cancelled = (data.data?.appointmentsCancelled as number) ?? 0;
      await refreshInstructorsOverview();
      refreshAgenda();
      setOpen(false);
      toast.success({
        description: `${c.added}${cancelled > 0 ? ` ${cancelled} ${cancelled === 1 ? "guida annullata" : "guide annullate"}.` : ""}`,
      });
    } catch {
      toast.error({ description: "Errore nel salvataggio." });
    } finally {
      setSaving(false);
    }
  };

  const remove = async (p: AbsencePeriod) => {
    setRemoving(p.ids[0]);
    const res = kind === "ferie" ? await deleteInstructorFerie(p.ids) : await deleteInstructorSickLeave(p.ids);
    if (!res.success) {
      setRemoving(null);
      toast.error({ description: res.message ?? "Impossibile togliere il periodo." });
      return;
    }
    await refreshInstructorsOverview();
    setRemoving(null);
    refreshAgenda();
    toast.success({ description: c.removed });
  };

  const row = (p: AbsencePeriod, removable: boolean) => (
    <motion.div
      key={p.ids[0]}
      layout="position"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2, ease: "easeOut" }}
      className="flex items-start justify-between gap-6 border-b border-[#ebebeb] py-6"
    >
      <div className="min-w-0">
        <div className="text-[16px] leading-5 tabular-nums text-[#222222]">{periodTitle(p, todayIso)}</div>
        <div className="mt-1 text-[14px] leading-[18px] tabular-nums text-[#6a6a6a]">{periodDetail(p)}</div>
      </div>
      {removable ? (
        <RowLink onClick={() => void remove(p)} busy={removing === p.ids[0]}>
          Rimuovi
        </RowLink>
      ) : null}
    </motion.div>
  );

  const n = start && end ? days(start, end) : 0;
  const sub = !start ? "Scegli il primo e l'ultimo giorno" : start === end ? `${dayMonth(start)} · 1 giorno` : `Dal ${dayMonth(start)} al ${dayMonth(end!)} · ${n} giorni`;

  return (
    <div data-testid={`absence-${kind}`}>
      <section>
        <SectionHead title={current.length ? "In corso e in arrivo" : c.title} action={<SecondaryButton onClick={openPanel}>{c.add}</SecondaryButton>} />
        {overview && !current.length ? (
          <div className="border-b border-[#ebebeb] py-6">
            <div className="text-[16px] text-[#222222]">{c.empty}</div>
            <div className="mt-1 text-[14px] text-[#6a6a6a]">{c.note}</div>
          </div>
        ) : (
          <AnimatePresence initial={false}>{current.map((p) => row(p, true))}</AnimatePresence>
        )}
      </section>
      {past.length ? (
        <section className="mt-12">
          <SectionHead title="Passate" />
          {past.map((p) => row(p, true))}
        </section>
      ) : null}
      {host &&
        createPortal(
          <DialogPanel
            open={open}
            onClose={() => setOpen(false)}
            contentKey={`absence-${kind}`}
            top={72}
            footer={
              <Btn variant="primary" size="lg" block loading={saving} disabled={!start || !end} onClick={() => void save()}>
                {c.add}
              </Btn>
            }
          >
            <div className="pt-2">
              <div className="text-[26px] font-semibold leading-8 tracking-[-0.5px] text-[#222222]">{c.add}</div>
              <p className="mt-1 text-[14px] leading-5 tabular-nums text-[#6a6a6a]">{sub}</p>
              <div className="mt-4">
                <RangeMonth key={open ? "o" : "c"} start={start} end={end} onPick={pick} />
              </div>
              <div className="mt-4 border-t border-[#ebebeb]" />
              <div className="flex items-start justify-between gap-6 border-b border-[#ebebeb] py-5">
                <div>
                  <div className="text-[16px] leading-5 text-[#222222]">Mezza giornata</div>
                  <div className="mt-1 text-[14px] leading-[18px] text-[#6a6a6a]">
                    {kind === "ferie" ? "Le ferie iniziano" : "La malattia inizia"} a un orario del primo giorno.
                  </div>
                </div>
                <Toggle checked={half} onChange={() => setHalf((v) => !v)} />
              </div>
              {half ? (
                <div className="flex items-center gap-3 pt-5">
                  <span className="text-[16px] text-[#222222]">Dalle</span>
                  <TimePickerInput
                    freeInput
                    value={time}
                    onChange={setTime}
                    minTime="06:00"
                    maxTime="20:00"
                    className="h-12 w-[104px] justify-start rounded-[var(--radius)] border border-[#b0b0b0] bg-white px-3.5 text-[16px] tabular-nums shadow-none [&>svg]:hidden"
                  />
                  {start ? <span className="text-[14px] text-[#6a6a6a]">del {dayMonth(start)}</span> : null}
                </div>
              ) : null}
            </div>
          </DialogPanel>,
          host,
        )}
    </div>
  );
}
