"use client";

import { NameAvatar } from "@/components/ui/name-avatar";
import React from "react";
import Image from "next/image";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { ExpandingSearch } from "@/components/ui/expanding-search";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { LoadingDots } from "@/components/ui/loading-dots";
import { Reveal, SkList, SkTable, useSkSync, type SkCol } from "@/components/ui/skeleton-v2";
import { DataBody, DataList, DataRow, DataTable, PersonCell, TruncText } from "@/components/ui/v2/data";
import { cn } from "@/lib/utils";
import {
  getConsorzioBilling,
  setConsorzioAppointmentAccountingCodes,
  setConsorzioCourseBillingFlags,
  setConsorzioLessonBillingFlags,
  type ConsorzioBillingLesson,
  type ConsorzioBillingSchoolGroup,
} from "@/lib/actions/consorzio.actions";
import { useStudentNameOrder } from "@/components/pages/Autoscuole/student-name-order-context";
import { formatStoredName } from "@/lib/autoscuole/student-name-order";
import { licenseCategoryShort } from "@/lib/autoscuole/license";

/**
 * Sezione "Fatturazione" del consorzio (?tab=fatturazione) — riproduzione 1:1
 * del prototipo Consorzi.html (computed styles estratti): titolo 28/700 −0.4,
 * totali 14.5, navigatore mese con frecce circolari 30px, search pill 320×39,
 * chip codici 12.5/600 (attivo navy, inattivo #F2F2F2), gruppi scuola h68 con
 * avatar 40, righe guida h44 (badge patente e chip codici #F0F0F0/#111111,
 * quadratini saldata/fattura 16px), placeholder mese futuro con sfera di
 * cristallo. Voci percorso (REG-462): riga con tag "Percorso" e prezzo unico;
 * le guide di quella patente mostrano "Incluso" al posto del prezzo. Esami
 * (REG-459): riga con tag "Esame" a tariffa esame.
 * Vedi docs/features/consorzio.md.
 */

const monthKey = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;

const monthLabel = (key: string): string => {
  const [year, month] = key.split("-").map(Number);
  const label = new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString("it-IT", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  return label.charAt(0).toUpperCase() + label.slice(1);
};

const shiftMonth = (key: string, delta: number): string => {
  const [year, month] = key.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1 + delta, 1));
  return monthKey(new Date(date.getUTCFullYear(), date.getUTCMonth(), 1));
};

const isFutureMonth = (key: string): boolean => key > monthKey(new Date());

const formatMoney = (value: number): string =>
  `€ ${value.toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const formatLessonDate = (iso: string): string =>
  new Date(iso).toLocaleDateString("it-IT", {
    day: "numeric",
    month: "short",
    timeZone: "Europe/Rome",
  });

/** "3 guide · 1 esame · 1 percorso" per il sottotitolo del gruppo autoscuola. */
const groupSummary = (lessons: ConsorzioBillingLesson[]): string => {
  const guides = lessons.filter((l) => l.kind === "guide").length;
  const exams = lessons.filter((l) => l.kind === "exam").length;
  const courses = lessons.filter((l) => l.kind === "course").length;
  const absences = lessons.filter((l) => l.kind === "absence").length;
  return [
    guides ? `${guides} ${guides === 1 ? "guida" : "guide"}` : null,
    exams ? `${exams} ${exams === 1 ? "esame" : "esami"}` : null,
    courses ? `${courses} ${courses === 1 ? "percorso" : "percorsi"}` : null,
    absences ? `${absences} ${absences === 1 ? "assenza" : "assenze"}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
};

const GROUP_COLS: SkCol[] = [{ label: "Autoscuola", width: "40%" }, { label: "Cosa c'è" }, { label: "Totale", width: "18%", right: true }];

function BillingListSkeleton() {
  return (
    <div style={useSkSync()}>
      <SkTable shape="consorzio-fatture" className="max-lg:hidden" cols={GROUP_COLS} rows={4} />
      <SkList shape="consorzio-fatture" n={4} value className="lg:hidden" />
    </div>
  );
}

/** Saldata (verde) e Fattura inviata (nero): la casella di sempre, con l'area del tocco intorno. */
function FlagBox({ on, color, title, onClick }: { on: boolean; color: string; title: string; onClick: () => void }) {
  return (
    <button type="button" aria-pressed={on} title={title} aria-label={title} onClick={onClick} className="-m-2 inline-grid size-9 cursor-pointer place-items-center align-middle">
      <span className="size-5 rounded-[6px] transition-colors" style={on ? { background: color } : { boxShadow: "inset 0 0 0 1.5px #b0b0b0", background: "#fff" }} />
    </button>
  );
}

export function ConsorzioBillingPage() {
  const nameOrder = useStudentNameOrder();
  const toast = useFeedbackToast();

  const [month, setMonth] = React.useState(() => monthKey(new Date()));
  const [loading, setLoading] = React.useState(true);
  const [groups, setGroups] = React.useState<ConsorzioBillingSchoolGroup[]>([]);
  const [codes, setCodes] = React.useState<Array<{ id: string; code: string }>>([]);
  const [search, setSearch] = React.useState("");
  const [codeFilter, setCodeFilter] = React.useState<string | null>(null);
  const [expanded, setExpanded] = React.useState<Set<string>>(new Set());

  // Ricerca per codice contabile (stesso componente della sezione Allievi):
  // con ~40 codici la fila di chip non si scorre più a occhio.
  const [codeSearch, setCodeSearch] = React.useState("");
  const [codeSearchOpen, setCodeSearchOpen] = React.useState(false);

  const [lessonCodesFor, setLessonCodesFor] = React.useState<ConsorzioBillingLesson | null>(null);
  const [lessonCodesDraft, setLessonCodesDraft] = React.useState<string[]>([]);
  const [lessonCodesSaving, setLessonCodesSaving] = React.useState(false);

  const load = React.useCallback(async () => {
    const res = await getConsorzioBilling({ month });
    if (res.success) {
      setGroups(res.data.groups);
      setCodes(res.data.codes);
    } else {
      toast.error({ description: res.message });
    }
    setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [month]);

  React.useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);

  // Filtro ricerca + codice, con totali ricalcolati sul filtrato.
  const filteredGroups = React.useMemo(() => {
    const query = search.trim().toLowerCase();
    return groups
      .filter((group) => !query || group.schoolName.toLowerCase().includes(query))
      .map((group) => {
        const lessons = codeFilter
          ? group.lessons.filter((lesson) => lesson.codes.some((c) => c.id === codeFilter))
          : group.lessons;
        return {
          ...group,
          lessons,
          total: Math.round(lessons.reduce((sum, l) => sum + l.price, 0) * 100) / 100,
        };
      })
      .filter((group) => group.lessons.length > 0);
  }, [groups, search, codeFilter]);

  const totals = React.useMemo(() => {
    const lessons = filteredGroups.flatMap((group) => group.lessons);
    const total = Math.round(lessons.reduce((sum, l) => sum + l.price, 0) * 100) / 100;
    const settled =
      Math.round(lessons.filter((l) => l.settled).reduce((sum, l) => sum + l.price, 0) * 100) /
      100;
    return { total, settled, outstanding: Math.round((total - settled) * 100) / 100 };
  }, [filteredGroups]);

  const CODE_CHIP_CAP = 12;
  const visibleCodes = React.useMemo(() => {
    const query = codeSearch.trim().toLowerCase();
    const matching = query
      ? codes.filter((code) => code.code.toLowerCase().includes(query))
      : codes;
    return { matching, shown: query ? matching : matching.slice(0, CODE_CHIP_CAP) };
  }, [codes, codeSearch]);

  const toggleExpanded = (schoolId: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(schoolId)) next.delete(schoolId);
      else next.add(schoolId);
      return next;
    });
  };

  const toggleFlag = async (
    lesson: ConsorzioBillingLesson,
    flag: "settled" | "invoiceSent",
  ) => {
    const patch =
      flag === "settled" ? { settled: !lesson.settled } : { invoiceSent: !lesson.invoiceSent };
    const res =
      lesson.kind === "course" || !lesson.appointmentId
        ? await setConsorzioCourseBillingFlags({
            studentUserId: lesson.studentUserId,
            licenseCategory: lesson.licenseCategory as Parameters<
              typeof setConsorzioCourseBillingFlags
            >[0]["licenseCategory"],
            month,
            ...patch,
          })
        : await setConsorzioLessonBillingFlags({ appointmentId: lesson.appointmentId, ...patch });
    if (!res.success) {
      toast.error({ description: res.message });
      return;
    }
    void load();
  };

  const openLessonCodes = (lesson: ConsorzioBillingLesson) => {
    setLessonCodesFor(lesson);
    setLessonCodesDraft(lesson.codes.map((code) => code.id));
  };

  const handleSaveLessonCodes = async () => {
    if (!lessonCodesFor?.appointmentId) return;
    setLessonCodesSaving(true);
    const res = await setConsorzioAppointmentAccountingCodes({
      appointmentId: lessonCodesFor.appointmentId,
      codeIds: lessonCodesDraft,
    });
    setLessonCodesSaving(false);
    if (!res.success) {
      toast.error({ description: res.message });
      return;
    }
    setLessonCodesFor(null);
    void load();
  };

  /* ── una voce: cosa è, prezzo, caselle (uguali nella tabella e nella lista) ── */
  const codesOf = (l: ConsorzioBillingLesson) => l.codes.map((c) => c.code).join(", ");
  const lineKind = (l: ConsorzioBillingLesson) =>
    [
      l.kind === "course" ? "Percorso" : l.kind === "exam" ? "Esame" : l.kind === "absence" ? "Assenza" : "Guida",
      l.licenseCategory ? licenseCategoryShort(l.licenseCategory) : null,
    ]
      .filter(Boolean)
      .join(" ");
  const lineDetail = (l: ConsorzioBillingLesson) =>
    l.kind === "course"
      ? "Prezzo unico · guide incluse"
      : [l.kind === "exam" ? null : `${l.durationMinutes} min`, l.kind === "absence" ? "guida non svolta" : null, l.instructorName, l.vehicleName].filter(Boolean).join(" · ");
  const priceOf = (l: ConsorzioBillingLesson) =>
    l.includedInCourse && l.price === 0 ? (
      <span className="text-ink-2" title="Compresa nel prezzo unico del percorso">
        Incluso
      </span>
    ) : (
      formatMoney(l.price)
    );
  const settledBox = (l: ConsorzioBillingLesson) => (
    <FlagBox on={l.settled} color="#1F6B2A" title={l.settled ? "Saldata — clic per togliere" : "Segna saldata"} onClick={() => void toggleFlag(l, "settled")} />
  );
  const invoiceBox = (l: ConsorzioBillingLesson) => (
    <FlagBox on={l.invoiceSent} color="#111111" title={l.invoiceSent ? "Fattura inviata — clic per togliere" : "Segna fattura inviata"} onClick={() => void toggleFlag(l, "invoiceSent")} />
  );

  return (
    <div className="mx-auto w-full max-w-[var(--list-max)] pt-3 [line-height:normal]">
      {/* Header: titolo + totali a sinistra, navigatore mese a destra */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="mb-2 text-[28px] font-bold tracking-[-0.4px] text-[#222222]">
            Fatturazione
          </h1>
          <p className="flex flex-wrap items-center gap-x-2.5 text-[14.5px] font-medium text-[#6a6a6a]">
            <span>
              Totale <span className="font-bold text-[#222222]">{formatMoney(totals.total)}</span>
            </span>
            <span className="text-[#d8d8d8]">·</span>
            <span>
              Saldato{" "}
              <span className="font-bold text-[#1f6b2a]">{formatMoney(totals.settled)}</span>
            </span>
            <span className="text-[#d8d8d8]">·</span>
            <span>
              Da incassare{" "}
              <span className="font-bold text-[#222222]">{formatMoney(totals.outstanding)}</span>
            </span>
          </p>
        </div>
        <div className="-mb-1.5 flex items-center gap-1">
          <button
            type="button"
            onClick={() => setMonth((m) => shiftMonth(m, -1))}
            className="flex h-[30px] w-[30px] cursor-pointer items-center justify-center rounded-full text-[#555555] transition-colors hover:bg-[#f2f2f2]"
            aria-label="Mese precedente"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <div className="px-[6px] text-center text-[15px] font-semibold text-[#222222]">
            {monthLabel(month)}
          </div>
          <button
            type="button"
            onClick={() => setMonth((m) => shiftMonth(m, 1))}
            className="flex h-[30px] w-[30px] cursor-pointer items-center justify-center rounded-full text-[#555555] transition-colors hover:bg-[#f2f2f2]"
            aria-label="Mese successivo"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Search a sinistra, legenda a destra */}
      <div className="mt-9 flex flex-wrap items-center justify-between gap-4">
        <ExpandingSearch value={search} onChange={setSearch} placeholder="Cerca autoscuola" width={320} />
        <div className="flex items-center gap-4 text-[12.5px] font-medium text-[#6a6a6a]">
          <span className="flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-[3px]" style={{ background: "#1F6B2A" }} /> Saldata
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-[3px]" style={{ background: "#111111" }} /> Fattura
            inviata
          </span>
        </div>
      </div>

      {/* Filtro per codice contabile */}
      <div className="mt-3.5 flex flex-wrap items-center gap-2">
        <span className="mr-0.5 text-[12.5px] font-semibold text-[#929292]">
          Codice contabile
        </span>
        <button
          type="button"
          onClick={() => setCodeFilter(null)}
          className={cn(
            "cursor-pointer rounded-[999px] px-[11px] py-1.5 text-[12.5px] font-semibold transition-colors",
            codeFilter === null
              ? "bg-[#111111] text-white"
              : "bg-[#f2f2f2] text-[#444444] hover:bg-[#e9e9e9]",
          )}
        >
          Tutti
        </button>
        {visibleCodes.shown.map((code) => (
          <button
            key={code.id}
            type="button"
            onClick={() => setCodeFilter((prev) => (prev === code.id ? null : code.id))}
            className={cn(
              "cursor-pointer rounded-[999px] px-[11px] py-1.5 text-[12.5px] font-semibold transition-colors",
              codeFilter === code.id
                ? "bg-[#111111] text-white"
                : "bg-[#f2f2f2] text-[#444444] hover:bg-[#e9e9e9]",
            )}
          >
            {code.code}
          </button>
        ))}
        {codeSearch.trim() && visibleCodes.matching.length === 0 && (
          <span className="text-[12.5px] font-medium text-[#b0b0b0]">
            Nessun codice trovato
          </span>
        )}
        {!codeSearch.trim() && codes.length > CODE_CHIP_CAP && (
          <span className="text-[12.5px] font-medium text-[#b0b0b0]">
            +{codes.length - CODE_CHIP_CAP} — cerca per codice
          </span>
        )}
        <ExpandingSearch
          open={codeSearchOpen}
          onOpenChange={setCodeSearchOpen}
          value={codeSearch}
          onChange={setCodeSearch}
          placeholder="Cerca codice"
          width={190}
        />
      </div>

      <DataBody>
      <Reveal ready={!loading} skeleton={<BillingListSkeleton />}>
        {filteredGroups.length === 0 ? (
        /* Placeholder mese vuoto — 1:1 dal prototipo (sfera di cristallo). */
        <div className="flex flex-col items-center px-6 pb-16 pt-14 text-center">
          <Image
            src="/images/3d/sfera-cristallo-3d.png"
            alt=""
            width={200}
            height={200}
            className="mb-[26px] block h-[200px] w-[200px] object-contain"
          />
          <div className="mb-2 text-[22px] font-bold tracking-[-0.4px] text-[#222222]">
            {isFutureMonth(month)
              ? "Non riusciamo ANCORA a vedere nel futuro"
              : `Niente da fatturare a ${monthLabel(month).toLowerCase()}`}
          </div>
          <p className="max-w-[380px] text-[14.5px] font-medium leading-[1.55] text-[#6a6a6a]">
            Guide ed esami di {monthLabel(month)} compariranno qui man mano che vengono fatti.
          </p>
        </div>
        ) : (
          <>
            <DataTable<ConsorzioBillingSchoolGroup>
              shape="consorzio-fatture"
              className="max-lg:hidden"
              rows={filteredGroups}
              rowKey={(g) => g.schoolId}
              onRow={(g) => toggleExpanded(g.schoolId)}
              isOn={(g) => expanded.has(g.schoolId)}
              cols={[
                { ...GROUP_COLS[0], key: "school", sortBy: (g) => g.schoolName.toLocaleLowerCase("it"), cell: (g) => <PersonCell face={<NameAvatar name={g.schoolName} size={40} />} name={g.schoolName} sub={g.schoolCity} /> },
                { ...GROUP_COLS[1], key: "what", muted: true, cell: (g) => groupSummary(g.lessons) },
                { ...GROUP_COLS[2], key: "total", sortBy: (g) => g.total, cell: (g) => formatMoney(g.total) },
              ]}
              expanded={(g) =>
                expanded.has(g.schoolId) ? (
                  <div className="py-3 pl-[52px]">
                    <DataTable<ConsorzioBillingLesson>
                      rows={g.lessons}
                      rowKey={(l) => l.lineId}
                      rowTestId="billing-line"
                      cols={[
                        { key: "day", label: "Data", width: "9%", muted: true, cell: (l) => formatLessonDate(l.startsAt) },
                        { key: "who", label: "Allievo", width: "21%", cell: (l) => <TruncText>{formatStoredName(l.studentName, nameOrder)}</TruncText> },
                        { key: "what", label: "Voce", cell: lineKind, sub: lineDetail },
                        {
                          key: "codes",
                          label: "Codici",
                          width: "15%",
                          cell: (l) =>
                            l.kind === "course" ? (
                              <span title="Codici dell'allievo">{codesOf(l) || "—"}</span>
                            ) : (
                              <button type="button" title="Modifica codici della guida" onClick={() => openLessonCodes(l)} className="cursor-pointer underline decoration-[#b0b0b0] underline-offset-[3px] hover:decoration-ink">
                                {codesOf(l) || "Aggiungi"}
                              </button>
                            ),
                        },
                        { key: "price", label: "Prezzo", width: "13%", right: true, cell: priceOf },
                        { key: "settled", label: "Saldata", width: "9%", right: true, cell: settledBox },
                        { key: "invoice", label: "Fattura", width: "9%", right: true, cell: invoiceBox },
                      ]}
                    />
                  </div>
                ) : null
              }
            />
            <DataList className="lg:hidden">
              {filteredGroups.map((g) => (
                <React.Fragment key={g.schoolId}>
                  <DataRow
                    face={<NameAvatar name={g.schoolName} size={48} />}
                    title={g.schoolName}
                    sub={[g.schoolCity, groupSummary(g.lessons)].filter(Boolean).join(" · ")}
                    value={formatMoney(g.total)}
                    strong
                    on={expanded.has(g.schoolId)}
                    onClick={() => toggleExpanded(g.schoolId)}
                  />
                  {expanded.has(g.schoolId)
                    ? g.lessons.map((l) => (
                        <DataRow
                          key={l.lineId}
                          title={formatStoredName(l.studentName, nameOrder)}
                          sub={[formatLessonDate(l.startsAt), lineKind(l), codesOf(l)].filter(Boolean).join(" · ")}
                          onClick={l.kind === "course" ? undefined : () => openLessonCodes(l)}
                          action={
                            <span className="flex items-center gap-4 text-[14px] tabular-nums text-ink">
                              {priceOf(l)}
                              {settledBox(l)}
                              {invoiceBox(l)}
                            </span>
                          }
                        />
                      ))
                    : null}
                </React.Fragment>
              ))}
            </DataList>
          </>
        )}
      </Reveal>
      </DataBody>

      {/* Codici della singola guida */}
      <Dialog
        open={lessonCodesFor !== null}
        onOpenChange={(open) => !open && setLessonCodesFor(null)}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>
              {lessonCodesFor?.kind === "exam" ? "Codici dell'esame" : "Codici della guida"}
            </DialogTitle>
            <DialogDescription>
              {lessonCodesFor
                ? `${formatStoredName(lessonCodesFor.studentName, nameOrder)} · ${formatLessonDate(lessonCodesFor.startsAt)}`
                : null}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap gap-1.5">
            {codes.map((code) => {
              const active = lessonCodesDraft.includes(code.id);
              return (
                <button
                  key={code.id}
                  type="button"
                  onClick={() =>
                    setLessonCodesDraft((prev) =>
                      active ? prev.filter((id) => id !== code.id) : [...prev, code.id],
                    )
                  }
                  className={cn(
                    "cursor-pointer rounded-[999px] px-[11px] py-1.5 text-[12.5px] font-semibold transition-colors",
                    active ? "bg-[#111111] text-white" : "bg-[#f2f2f2] text-[#444444] hover:bg-[#e9e9e9]",
                  )}
                >
                  {code.code}
                </button>
              );
            })}
          </div>
          <DialogFooter>
            <Button
              onClick={() => void handleSaveLessonCodes()}
              disabled={lessonCodesSaving}
              className="w-full sm:w-auto"
            >
              {lessonCodesSaving ? <LoadingDots /> : "Salva"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
