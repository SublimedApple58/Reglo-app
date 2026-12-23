"use client";

import React from "react";

import { DetailPanel } from "@/components/ui/detail-panel";
import { FadeIn } from "@/components/ui/fade-in";
import { Skeleton } from "@/components/ui/skeleton";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { EditStudentLicenseDialog } from "@/components/pages/Autoscuole/dialogs/EditStudentLicenseDialog";
import { ChangeStudentPhaseDialog } from "@/components/pages/Autoscuole/dialogs/ChangeStudentPhaseDialog";
import {
  studentPhaseLabel,
} from "@/components/pages/Consorzio/student-phase";
import {
  ExamOutcomePanel,
  type ExamOutcomeRow,
} from "@/components/pages/Autoscuole/ExamOutcomePanel";
import { EXAM_OUTCOME_LABELS, asExamOutcome } from "@/lib/autoscuole/exam-outcome";
import { formatLessonDuration } from "@/lib/autoscuole/lesson-duration";
import {
  LessonField,
  LessonMonth,
  LessonRow,
  groupByMonth,
  lessonCtaSizeClass,
  lessonGhostClass,
} from "@/components/pages/Autoscuole/student-lessons-ui";
import {
  StudentAvatar,
  sectionLabelClass,
  splitFullName,
} from "@/components/pages/Autoscuole/student-detail-ui";
import { updateStudentPhone } from "@/lib/actions/autoscuole.actions";
import {
  licenseCategoryShort,
  licensePathPhrase,
} from "@/lib/autoscuole/license";
import {
  ALL_LESSON_PATHS,
  closedPathsNewestFirst,
  currentPath,
  lessonsPathFilterId,
  openPath,
  pathForDate,
  pathLabel,
} from "@/lib/autoscuole/license-paths";
import { StartNewLicensePathDialog } from "@/components/pages/Autoscuole/dialogs/StartNewLicensePathDialog";
import { cn } from "@/lib/utils";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  ClosedPathsSection,
  DetailAddButton,
  DetailBodySkeleton,
  DetailRow,
  DetailRows,
  DetailSection,
  DetailSections,
  DetailStats,
  DrawerHeader,
  DrawerTabs,
  PhoneRow,
  drawerBodyClass,
} from "@/components/pages/Autoscuole/student-detail-sheet";
import { useAtomValue } from "jotai";
import { companyAtom } from "@/atoms/company.store";
import { StudentWhatsAppButton } from "@/components/pages/Autoscuole/StudentWhatsAppButton";
import {
  getConsorzioStudentDetail,
  setConsorzioMemberAccountingCodes,
  type ConsorzioStudentDetail,
} from "@/lib/actions/consorzio.actions";
import { useStudentNameOrder } from "@/components/pages/Autoscuole/student-name-order-context";
import { formatStoredName, splitStoredName, storedNameInitials } from "@/lib/autoscuole/student-name-order";

/**
 * Drawer laterale dettaglio allievo del consorzio.
 *
 * REG-465: stessa forma del dettaglio allievo delle autoscuole normali —
 * `DetailPanel` con header centrato (avatar 96, nome, recapito, pill) e tab
 * Riepilogo / Guide / Costi — costruito sui primitivi condivisi in
 * `student-detail-ui`. Restano consorzio-only i CODICI CONTABILI (vedi e
 * assegna) e il riepilogo costi verso l'autoscuola (REG-459/462).
 * Vedi docs/features/consorzio.md.
 */

const formatHours = (minutes: number): string => {
  if (minutes === 0) return "0";
  const hours = minutes / 60;
  return Number.isInteger(hours) ? `${hours}h` : `${hours.toFixed(1).replace(".", ",")}h`;
};

const formatMoney = (value: number): string =>
  `€ ${value.toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const plural = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;

type DrawerTab = "summary" | "lessons" | "costs";

/** Skeleton del contenuto drawer mentre carica il dettaglio allievo. */
function DrawerSkeleton() {
  return (
    <>
      <div className="px-4 pt-5 sm:px-6 sm:pt-6">
        <div className="flex items-center gap-4">
          <Skeleton className="size-16 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-6 w-44" />
            <Skeleton className="h-4 w-36" />
          </div>
        </div>
        <div className="mt-6 flex items-stretch gap-6 border-b border-[#efefef] pb-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-4 flex-1" />
          ))}
        </div>
      </div>
      <div className={drawerBodyClass}>
        <DetailBodySkeleton />
      </div>
    </>
  );
}

const emptyRowClass = "pt-8 text-center text-[13px] font-medium text-[#929292]";

export function ConsorzioStudentDrawer({
  userId,
  onClose,
  onChanged,
}: {
  /** Null = chiuso. */
  userId: string | null;
  onClose: () => void;
  /** Dopo add/remove codici o modifiche anagrafiche (per aggiornare la tabella sotto). */
  onChanged?: () => void;
}) {
  const toast = useFeedbackToast();
  const nameOrder = useStudentNameOrder();
  const company = useAtomValue(companyAtom);
  const [detail, setDetail] = React.useState<ConsorzioStudentDetail | null>(null);
  const [tab, setTab] = React.useState<DrawerTab>("summary");
  /**
   * REG-458 — quale percorso si sta guardando nel tab Guide. `null` = nessuna
   * scelta, vale il default (il percorso corrente); `ALL_LESSON_PATHS` = tutte.
   * Gemello di `AutoscuoleStudentsPage`: stessa regola, stesso comportamento,
   * perche' la stessa domanda non puo' avere due risposte a seconda di chi
   * guarda l'allievo.
   */
  const [lessonsPathChoice, setLessonsPathChoice] = React.useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [licenseDialogOpen, setLicenseDialogOpen] = React.useState(false);
  const [newPathDialogOpen, setNewPathDialogOpen] = React.useState(false);

  const [phaseDialogOpen, setPhaseDialogOpen] = React.useState(false);
  // Esame di cui si sta registrando l'esito: stessa modalina di agenda e
  // dettaglio allievo delle autoscuole.
  const [outcomeExamId, setOutcomeExamId] = React.useState<string | null>(null);
  // REG-824: la riga chiusa è in sola lettura, «Registra esito» sta dentro quella aperta.
  const [openExamId, setOpenExamId] = React.useState<string | null>(null);
  const [editingPhone, setEditingPhone] = React.useState(false);
  const [phoneDraft, setPhoneDraft] = React.useState("");
  const [phoneSaving, setPhoneSaving] = React.useState(false);

  React.useEffect(() => {
    if (!userId) {
      setDetail(null);
      setPickerOpen(false);
      return;
    }
    setTab("summary");
    setLessonsPathChoice(null);
    setEditingPhone(false);
    void getConsorzioStudentDetail(userId).then((res) => {
      if (res.success) setDetail(res.data);
      else toast.error({ description: res.message });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  const refresh = async () => {
    if (!userId) return;
    const res = await getConsorzioStudentDetail(userId);
    if (res.success) setDetail(res.data);
  };

  const saveCodes = async (codeIds: string[]) => {
    if (!userId) return;
    setBusy(true);
    const res = await setConsorzioMemberAccountingCodes({ userId, codeIds });
    setBusy(false);
    if (!res.success) {
      toast.error({ description: res.message });
      return;
    }
    await refresh();
    onChanged?.();
  };

  const savePhone = async () => {
    if (!userId || phoneSaving) return;
    setPhoneSaving(true);
    const res = await updateStudentPhone({ studentId: userId, phone: phoneDraft });
    setPhoneSaving(false);
    if (!res.success) {
      toast.error({ description: res.message ?? "Impossibile aggiornare il numero." });
      return;
    }
    setDetail((prev) => (prev ? { ...prev, phone: res.data?.phone ?? null } : prev));
    setEditingPhone(false);
    toast.success({ description: res.message ?? "Numero aggiornato." });
    onChanged?.();
  };

  const assignedIds = new Set(detail?.codes.map((code) => code.id) ?? []);
  const nameParts = detail ? splitFullName(detail.name) : { firstName: "", lastName: "" };
  const toCertifyMinutes = detail
    ? detail.lessons.reduce(
        (sum, lesson) => sum + (lesson.certified ? 0 : lesson.durationMinutes),
        0,
      )
    : 0;

  const renderSummary = (data: ConsorzioStudentDetail) => {
    const activePath = openPath(data.licensePaths ?? []);
    const closedPaths = closedPathsNewestFirst(data.licensePaths ?? []);
    return (
      <DetailSections>
        {/* Percorso: patente e fase, con i loro dialog. */}
        <DetailSection testId="student-path">
          <DetailRows>
            <DetailRow
              label="Patente"
              description={activePath ? "Percorso in corso" : undefined}
              value={pathLabel(data)}
              onClick={() => setLicenseDialogOpen(true)}
              testId="student-license-row"
            />
            <DetailRow
              label="Fase"
              value={studentPhaseLabel(data.studentPhase)}
              onClick={() => setPhaseDialogOpen(true)}
              testId="student-phase-row"
            />
          </DetailRows>
          {/* REG-458 — la scala C → CE → CQC qui è la norma, non l'eccezione:
              prima si rimediava registrando due volte la stessa persona. */}
          <DetailAddButton onClick={() => setNewPathDialogOpen(true)}>
            Avvia un nuovo percorso
          </DetailAddButton>
        </DetailSection>

        {/* Attività col consorzio */}
        <DetailSection title="Attività col consorzio">
          <DetailStats
            items={[
              { value: String(data.lessonsCount), label: "Guide superiori" },
              { value: formatHours(data.certifiedMinutes), label: "Ore certificate" },
              { value: formatHours(toCertifyMinutes), label: "Da certificare" },
            ]}
          />
        </DetailSection>

        {/* Codici contabili — la parte consorzio-only */}
        <DetailSection title="Codici contabili" testId="student-codes">
          {data.codes.length === 0 ? (
            <p className="py-3 text-[15px] font-medium text-[#6a6a6a]">
              Nessun codice assegnato a questo allievo.
            </p>
          ) : (
            <DetailRows>
              {data.codes.map((code) => (
                <DetailRow
                  key={code.id}
                  label={<span className="tabular-nums">{code.code}</span>}
                  description={code.description ?? undefined}
                  right={
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Rimuovi ${code.code}`}
                      disabled={busy}
                      onClick={() =>
                        void saveCodes(data.codes.filter((c) => c.id !== code.id).map((c) => c.id))
                      }
                    >
                      <X className="text-[#6a6a6a]" strokeWidth={1.8} />
                    </Button>
                  }
                />
              ))}
            </DetailRows>
          )}

          <div
            className={cn(
              "grid transition-[grid-template-rows,opacity] duration-[250ms] ease-[cubic-bezier(.22,.7,.24,1)]",
              pickerOpen ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
            )}
            aria-hidden={!pickerOpen}
          >
            <div className="overflow-hidden">
              <p className="mb-2 mt-3 text-[13px] font-medium text-[#929292]">
                Scegli dall&apos;elenco del consorzio
              </p>
              <div className="max-h-[236px] overflow-y-auto rounded-[14px] bg-white px-4 shadow-clay-sink">
                <DetailRows>
                  {data.allCodes.map((code) => {
                    const assigned = assignedIds.has(code.id);
                    return (
                      <DetailRow
                        key={code.id}
                        className="min-h-[52px]"
                        label={<span className="tabular-nums">{code.code}</span>}
                        description={code.description ?? undefined}
                        value={assigned ? "Assegnato" : undefined}
                        right={
                          assigned ? null : (
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              tabIndex={pickerOpen ? 0 : -1}
                              disabled={busy}
                              onClick={() => void saveCodes([...assignedIds, code.id])}
                            >
                              Aggiungi
                            </Button>
                          )
                        }
                      />
                    );
                  })}
                </DetailRows>
              </div>
            </div>
          </div>

          <DetailAddButton onClick={() => setPickerOpen((prev) => !prev)}>
            {pickerOpen ? "Chiudi l'elenco" : "Aggiungi codice"}
          </DetailAddButton>
        </DetailSection>

        {/* Contatti e accesso — il nome sta già nella testata (REG-775). */}
        <DetailSection title="Contatti e accesso" testId="student-contacts">
          <DetailRows>
            <DetailRow label="Email" value={<span className="break-all">{data.email || "—"}</span>} />
            <PhoneRow
              phone={data.phone}
              editing={editingPhone}
              draft={phoneDraft}
              saving={phoneSaving}
              onStart={() => {
                setPhoneDraft(data.phone ?? "");
                setEditingPhone(true);
              }}
              onDraftChange={setPhoneDraft}
              onSave={() => void savePhone()}
              onCancel={() => setEditingPhone(false)}
            />
            <DetailRow
              label="Autoscuola"
              value={[data.schoolName, data.schoolCity].filter(Boolean).join(" · ") || "—"}
            />
            <DetailRow label="Accesso all'app" value={data.email ? "Attivo" : "Non attivo"} />
          </DetailRows>
        </DetailSection>

        {/* REG-458 — percorsi già chiusi. Il titolo evita la parola «patenti»:
            CQC e ADR sono qualificazioni, non patenti. */}
        {closedPaths.length > 0 ? (
          <ClosedPathsSection
            paths={closedPaths}
            onOpenLessons={(pathId) => {
              setLessonsPathChoice(pathId);
              setTab("lessons");
            }}
          />
        ) : null}
      </DetailSections>
    );
  };

  const renderLessons = (data: ConsorzioStudentDetail) => {
    const allRows = [
      ...data.lessons.map((lesson) => ({ kind: "guide" as const, ...lesson })),
      ...data.exams.map((exam) => ({ kind: "exam" as const, ...exam })),
    ].sort((a, b) => (a.startsAt < b.startsAt ? 1 : -1));

    // REG-458 — a quale percorso appartiene una riga si ricava dalla data: le
    // guide non hanno una colonna che lo dica. Il banner esiste solo con piu'
    // di un percorso, e parte da quello corrente.
    const paths = data.licensePaths ?? [];
    const filterId = lessonsPathFilterId(paths, lessonsPathChoice);
    const filteredPath = filterId ? paths.find((p) => p.id === filterId) ?? null : null;
    const thisPath = currentPath(paths);
    const showPathBanner = paths.length > 1;
    const rows = filterId
      ? allRows.filter((row) => pathForDate(paths, row.startsAt)?.id === filterId)
      : allRows;

    const banner = showPathBanner ? (
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-[12px] bg-[#f7f7f7] px-4 py-3">
        <p className="text-[13px] font-medium text-foreground">
          {filteredPath ? (
            <>
              Solo le guide del percorso{" "}
              <span className="font-semibold">{licenseCategoryShort(filteredPath.licenseCategory) || "—"}</span>
            </>
          ) : (
            "Tutte le guide, di tutti i percorsi"
          )}
        </p>
        <button
          type="button"
          className={cn(lessonGhostClass, "-mr-2.5 text-[#111111]")}
          onClick={() =>
            setLessonsPathChoice(
              filteredPath ? ALL_LESSON_PATHS : thisPath?.id ?? ALL_LESSON_PATHS,
            )
          }
        >
          {filteredPath
            ? "Mostra tutte"
            : `Solo il percorso ${licenseCategoryShort(thisPath?.licenseCategory) || "attuale"}`}
        </button>
      </div>
    ) : null;

    if (rows.length === 0) {
      return (
        <div>
          {banner}
          <p className={emptyRowClass}>
            {filteredPath && allRows.length > 0
              ? "Nessuna guida in questo percorso. Le altre sono sotto «Mostra tutte»."
              : "Nessuna guida col consorzio finora."}
          </p>
        </div>
      );
    }

    return (
      <div>
        {banner}
        {groupByMonth(rows, (row) => row.startsAt).map((group, index) => (
          <React.Fragment key={group.key}>
            <LessonMonth first={index === 0}>{group.label}</LessonMonth>
            {group.rows.map((row) => {
              const start = new Date(row.startsAt);
              const time = (d: Date) =>
                d.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Rome" });
              if (row.kind === "exam") {
                const outcome = asExamOutcome(row.outcome);
                const canRecord = !outcome && start.getTime() <= Date.now();
                return (
                  <LessonRow
                    key={row.appointmentId}
                    testId="student-lesson-exam"
                    startsAt={start}
                    title={time(start)}
                    subtitle={["Esame", row.vehicleName, row.instructorName].filter(Boolean).join(" · ")}
                    meta={outcome ? EXAM_OUTCOME_LABELS[outcome] : null}
                    statusTop={row.settled ? "Saldato" : "Da saldare"}
                    statusTopQuiet={row.settled}
                    statusBottom={formatMoney(row.price)}
                    open={openExamId === row.appointmentId}
                    onToggle={
                      canRecord
                        ? () => setOpenExamId((id) => (id === row.appointmentId ? null : row.appointmentId))
                        : undefined
                    }
                  >
                    {canRecord
                      ? () => (
                          <LessonField first label="Esito" caption="Da registrare">
                            <Button
                              size="bare"
                              className={lessonCtaSizeClass}
                              data-testid="exam-record-outcome"
                              onClick={() => setOutcomeExamId(row.appointmentId)}
                            >
                              Registra esito
                            </Button>
                          </LessonField>
                        )
                      : null}
                  </LessonRow>
                );
              }
              const end = new Date(start.getTime() + row.durationMinutes * 60000);
              return (
                <LessonRow
                  key={row.appointmentId}
                  testId="student-lesson-guide"
                  startsAt={start}
                  off={row.absence}
                  title={
                    <>
                      {time(start)}
                      {row.durationMinutes > 0 ? (
                        <>
                          {" – "}
                          {time(end)}
                          <span className="font-normal text-[#6a6a6a]"> · {formatLessonDuration(row.durationMinutes)}</span>
                        </>
                      ) : null}
                    </>
                  }
                  subtitle={[row.vehicleName, row.instructorName].filter(Boolean).join(" · ") || "—"}
                  statusTop={row.absence ? "Assenza" : row.certified ? "Certificata" : "Da certificare"}
                  statusTopQuiet={!row.absence && row.certified}
                  statusBottom={row.absence ? "—" : formatHours(row.durationMinutes)}
                />
              );
            })}
          </React.Fragment>
        ))}
      </div>
    );
  };

  const renderCosts = (data: ConsorzioStudentDetail) => (
    <section data-testid="student-costs">
      <p className={sectionLabelClass}>Riepilogo costi</p>
      <div className="rounded-[14px] border border-[#ebebeb] px-4 py-1">
        {[
          {
            key: "guides",
            label: "Guide",
            sub: plural(data.costs.guides.count, "guida", "guide"),
            value: data.costs.guides.includedInCourse
              ? "Incluse nel percorso"
              : formatMoney(data.costs.guides.amount),
            muted: data.costs.guides.includedInCourse,
          },
          ...(data.costs.course
            ? [
                {
                  key: "course",
                  label: "Percorso completo",
                  sub: `Prezzo unico ${data.costs.course.category}${
                    data.costs.course.settled ? " · saldato" : ""
                  }`,
                  value: formatMoney(data.costs.course.amount),
                  muted: false,
                },
              ]
            : []),
          {
            key: "exams",
            label: "Esami",
            sub: plural(data.costs.exams.count, "esame", "esami"),
            value: formatMoney(data.costs.exams.amount),
            muted: false,
          },
          // Solo se ce n'è almeno una: una riga "0 assenze" è rumore (REG-507).
          ...(data.costs.absences.count
            ? [
                {
                  key: "absences",
                  label: "Assenze",
                  sub: plural(data.costs.absences.count, "guida non svolta", "guide non svolte"),
                  value: formatMoney(data.costs.absences.amount),
                  muted: false,
                },
              ]
            : []),
        ].map((row) => (
          <div
            key={row.key}
            data-testid={`student-cost-${row.key}`}
            className="flex items-center justify-between gap-4 border-b border-[#f2f2f2] py-3"
          >
            <div className="min-w-0">
              <p className="text-sm font-semibold text-foreground">{row.label}</p>
              <p className="mt-0.5 text-[12.5px] font-medium text-[#929292]">{row.sub}</p>
            </div>
            <span
              className={
                row.muted
                  ? "shrink-0 text-[13px] font-semibold text-[#a0a0a0]"
                  : "shrink-0 text-sm font-bold tabular-nums text-foreground"
              }
            >
              {row.value}
            </span>
          </div>
        ))}
        <div className="flex items-center justify-between gap-4 py-3">
          <span className="text-sm font-bold text-foreground">Totale</span>
          <span
            data-testid="student-cost-total"
            className="text-[16px] font-extrabold tabular-nums tracking-[-0.3px] text-foreground"
          >
            {formatMoney(data.costs.total)}
          </span>
        </div>
      </div>
      <p className="mt-3 text-[12px] font-medium leading-[1.5] text-[#a3a3a3]">
        È quanto il consorzio fattura all&apos;autoscuola per questo allievo. Gli importi già
        congelati in Fatturazione non cambiano più.
      </p>
    </section>
  );

  return (
    <>
      <DetailPanel
        open={Boolean(userId)}
        onOpenChange={(next) => {
          if (!next) onClose();
        }}
        testId="student-drawer"
      >
        {!detail ? (
          <DrawerSkeleton />
        ) : (
          <FadeIn>
            {/* Testata — stessa del dettaglio allievo autoscuole (REG-775) */}
            <DrawerHeader
              onClose={onClose}
              closeLabel="Chiudi dettaglio allievo"
              avatar={
                <StudentAvatar
                  student={{ id: detail.userId, ...nameParts }}
                  size={64}
                  nameOrder={nameOrder}
                />
              }
              name={formatStoredName(detail.name, nameOrder)}
              subtitle={
                [
                  detail.schoolName,
                  licenseCategoryShort(detail.licenseCategory) || null,
                  studentPhaseLabel(detail.studentPhase),
                ]
                  .filter(Boolean)
                  .join(" · ")
              }
              status={
                !detail.email && !detail.phone ? (
                  <p className="text-[13.5px] font-medium text-[#929292]">Nessun recapito</p>
                ) : null
              }
              actions={
                // REG-767: messaggio di benvenuto su WhatsApp, solo titolare e segreteria.
                <StudentWhatsAppButton
                  align="start"
                  canWrite={company?.role === "admin"}
                  student={{
                    phone: detail.phone,
                    firstName: nameParts.firstName,
                    lastName: nameParts.lastName,
                    licenseCategory:
                      openPath(detail.licensePaths ?? [])?.licenseCategory ?? detail.licenseCategory,
                    schoolName: detail.schoolName,
                  }}
                  onAddPhone={() => {
                    setTab("summary");
                    setPhoneDraft(detail.phone ?? "");
                    setEditingPhone(true);
                  }}
                />
              }
              tabs={
                <DrawerTabs
                  tabs={[
                    { key: "summary" as const, label: "Riepilogo" },
                    { key: "lessons" as const, label: "Guide" },
                    { key: "costs" as const, label: "Costi" },
                  ]}
                  value={tab}
                  onChange={setTab}
                />
              }
            />

            <div className={drawerBodyClass}>
              {tab === "summary" && renderSummary(detail)}
              {tab === "lessons" && renderLessons(detail)}
              {tab === "costs" && renderCosts(detail)}
            </div>
          </FadeIn>
        )}
      </DetailPanel>

      {detail && (
        <EditStudentLicenseDialog
          open={licenseDialogOpen}
          onOpenChange={setLicenseDialogOpen}
          studentId={detail.userId}
          studentName={formatStoredName(detail.name, nameOrder)}
          currentLicenseCategory={detail.licenseCategory}
          currentTransmission={detail.transmission}
          onSuccess={(next) => {
            setDetail((prev) =>
              prev
                ? {
                    ...prev,
                    licenseCategory: next.licenseCategory,
                    transmission: next.transmission,
                  }
                : prev,
            );
            void refresh();
            onChanged?.();
          }}
        />
      )}

      {detail && (
        <StartNewLicensePathDialog
          open={newPathDialogOpen}
          onOpenChange={setNewPathDialogOpen}
          studentId={detail.userId}
          studentName={formatStoredName(detail.name, nameOrder)}
          currentPath={(() => {
            const open = openPath(detail.licensePaths ?? []);
            return open
              ? {
                  licenseCategory: open.licenseCategory,
                  transmission: open.transmission,
                  startedAt: open.startedAt,
                  licenseNumber: open.licenseNumber,
                }
              : null;
          })()}
          theoryPhaseEnabled={detail.phasesEnabled.includes("TEORIA")}
          onSuccess={() => {
            // Percorso, fase, storico e obbligo cambiano insieme: si ricarica.
            void refresh();
            onChanged?.();
          }}
        />
      )}

      {detail && outcomeExamId && (() => {
        const exam = detail.exams.find((e) => e.appointmentId === outcomeExamId);
        if (!exam) return null;
        const rows: ExamOutcomeRow[] = [
          {
            appointmentId: exam.appointmentId,
            studentId: detail.userId,
            name: formatStoredName(detail.name, nameOrder),
            subtitle: detail.licenseCategory ? licensePathPhrase(detail.licenseCategory) : null,
            initials: storedNameInitials(detail.name, nameOrder),
            outcome: asExamOutcome(exam.outcome),
          },
        ];
        return (
          <ExamOutcomePanel
            open
            onClose={() => setOutcomeExamId(null)}
            subtitle={`Esame del ${new Date(exam.startsAt).toLocaleDateString("it-IT", { day: "numeric", month: "long" })}`}
            rows={rows}
            searchable={false}
            licenseNumberByStudent={{ [detail.userId]: detail.licenseNumber }}
            onRegistered={() => {
              void refresh();
              onChanged?.();
            }}
            className="fixed right-[calc(min(600px,100vw)+14px)] top-[110px] z-[210]"
          />
        );
      })()}

      {detail && (
        <ChangeStudentPhaseDialog
          open={phaseDialogOpen}
          onOpenChange={setPhaseDialogOpen}
          studentId={detail.userId}
          studentName={formatStoredName(detail.name, nameOrder)}
          currentPhase={detail.studentPhase}
          // La teoria non è raggiungibile su un account consorzio, quindi il
          // campo della data d'esame teorico non compare mai: si passa null.
          currentTheoryExamAt={null}
          phasesEnabled={detail.phasesEnabled}
          onSuccess={(next) => {
            setDetail((prev) => (prev ? { ...prev, studentPhase: next.phase } : prev));
            void refresh();
            // La tabella sotto mostra il badge e i contatori dei filtri:
            // senza questo resterebbe indietro fino al prossimo caricamento.
            onChanged?.();
          }}
        />
      )}
    </>
  );
}
