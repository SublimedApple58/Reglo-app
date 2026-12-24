"use client";

import { Fragment, useState } from "react";
import { NameAvatar } from "@/components/ui/name-avatar";
import { DataBody, DataList, DataRow, DataTable, PersonCell } from "@/components/ui/v2/data";
import { EmptyState } from "@/components/ui/v2/empty-state";
import { useStudentNameOrder } from "@/components/pages/Autoscuole/student-name-order-context";
import { formatStoredName } from "@/lib/autoscuole/student-name-order";

type WeakChapter = {
  chapterNumber: number;
  description: string;
  correctRate: number;
};

type StudentOverview = {
  studentId: string;
  studentName: string;
  studentEmail: string;
  totalExams: number;
  passRate: number;
  readinessScore: number;
  lastSessionAt: string | null;
  weakChapters: WeakChapter[];
};

/** Il dettaglio sotto la riga: i capitoli deboli con la percentuale di risposte giuste. */
function WeakChapters({ chapters }: { chapters: WeakChapter[] }) {
  return (
    <div className="space-y-3">
      {chapters.map((ch) => (
        <div key={ch.chapterNumber} className="flex items-center gap-4 text-[14px] leading-[18px] text-ink">
          <span className="w-[45%] shrink-0 truncate">
            {ch.chapterNumber}. {ch.description}
          </span>
          <span className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-[#ebebeb]">
            <span className="block h-full rounded-full bg-ink" style={{ width: `${ch.correctRate}%` }} />
          </span>
          <span className="w-10 text-right tabular-nums">{ch.correctRate}%</span>
        </div>
      ))}
    </div>
  );
}

const lastQuiz = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("it-IT", { day: "numeric", month: "short", year: "numeric" }) : "Mai");

/** Quiz Patente: più dati da confrontare fra gli allievi, quindi tabella; sul telefono lista. */
export function QuizStudentStatsPage({ students, error }: { students: StudentOverview[]; error?: string }) {
  const order = useStudentNameOrder();
  const [open, setOpen] = useState<string | null>(null);
  const nameOf = (st: StudentOverview) => formatStoredName(st.studentName, order);
  const toggle = (st: StudentOverview) => setOpen((cur) => (cur === st.studentId ? null : st.studentId));
  const detail = (st: StudentOverview) => (open === st.studentId && st.weakChapters.length ? <WeakChapters chapters={st.weakChapters} /> : null);
  return (
    <div className="page-frame page-list pb-12 pt-8">
      <h1 className="text-[32px] font-semibold leading-[38px] tracking-[-0.6px] text-ink">Quiz Patente</h1>
      <DataBody>
        {error ? (
          <p className="text-[16px] text-danger">{error}</p>
        ) : !students.length ? (
          <EmptyState icon="persone" title="Nessun quiz ancora" text="Quando gli allievi iniziano i quiz, qui trovi i loro progressi." />
        ) : (
          <>
            <DataTable<StudentOverview>
              className="max-lg:hidden"
              rows={students}
              rowKey={(st) => st.studentId}
              onRow={toggle}
              isOn={(st) => open === st.studentId}
              expanded={detail}
              cols={[
                {
                  key: "name",
                  label: "Allievo",
                  width: "30%",
                  sortBy: (st) => nameOf(st).toLocaleLowerCase("it"),
                  cell: (st) => <PersonCell face={<NameAvatar name={nameOf(st)} userId={st.studentId} size={40} />} name={nameOf(st)} />,
                },
                { key: "exams", label: "Esami", right: true, width: "11%", sortBy: (st) => st.totalExams, cell: (st) => st.totalExams },
                { key: "pass", label: "Superati", right: true, width: "13%", sortBy: (st) => (st.totalExams > 0 ? st.passRate : -1), cell: (st) => (st.totalExams > 0 ? `${st.passRate}%` : <span className="text-ink-3">–</span>) },
                { key: "ready", label: "Prontezza", right: true, width: "13%", sortBy: (st) => st.readinessScore, cell: (st) => `${st.readinessScore}%` },
                { key: "last", label: "Ultimo quiz", right: true, width: "16%", muted: true, sortBy: (st) => st.lastSessionAt ?? "", cell: (st) => lastQuiz(st.lastSessionAt) },
                { key: "weak", label: "Capitoli deboli", right: true, muted: true, sortBy: (st) => st.weakChapters.length, cell: (st) => (st.weakChapters.length ? st.weakChapters.map((c) => c.chapterNumber).join(", ") : <span className="text-ink-3">–</span>) },
              ]}
            />
            <DataList className="lg:hidden">
              {students.map((st) => (
                <Fragment key={st.studentId}>
                  <DataRow
                    face={<NameAvatar name={nameOf(st)} userId={st.studentId} size={48} />}
                    title={nameOf(st)}
                    sub={[`${st.totalExams} ${st.totalExams === 1 ? "esame" : "esami"}`, st.totalExams > 0 ? `${st.passRate}% superati` : null, st.lastSessionAt ? lastQuiz(st.lastSessionAt) : null].filter(Boolean).join(" · ")}
                    value={`${st.readinessScore}%`}
                    onClick={() => toggle(st)}
                  />
                  {detail(st) ? <div className="pb-5 pt-1">{detail(st)}</div> : null}
                </Fragment>
              ))}
            </DataList>
          </>
        )}
      </DataBody>
    </div>
  );
}
