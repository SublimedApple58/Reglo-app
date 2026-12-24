"use client";

import { NameAvatar } from "@/components/ui/name-avatar";
import { ExpandingSearch } from "@/components/ui/expanding-search";
import React from "react";
import { useRouter } from "next/navigation";
import { useLocale } from "next-intl";
import { Plus } from "lucide-react";

import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LoadingDots } from "@/components/ui/loading-dots";
import { Reveal, SkBlock, SkList, SkTable, useSkSync, type SkCol } from "@/components/ui/skeleton-v2";
import { DataBody, DataList, DataRow, DataSection, DataTable, PersonCell } from "@/components/ui/v2/data";
import { EmptyState } from "@/components/ui/v2/empty-state";
import {
  createConsorzioSchool,
  listConsorzioSchools,
  type ConsorzioSchoolListItem,
  type ConsorzioSchoolStudentRef,
} from "@/lib/actions/consorzio.actions";
import { useStudentNameOrder } from "@/components/pages/Autoscuole/student-name-order-context";
import { formatStoredName } from "@/lib/autoscuole/student-name-order";
import { searchStudents } from "@/lib/consorzio/student-search";

/**
 * Sezione "Autoscuole" del consorzio (?tab=scuole): tabella delle autoscuole
 * consorziate (dal prototipo di Gabriele: nome+città, titolare, allievi,
 * ultima guida, mezzo più usato, stato) + ricerca + "Aggiungi autoscuola".
 * Vedi docs/features/consorzio.md.
 */

const formatShortDate = (iso: string | null): string => {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("it-IT", {
    day: "numeric",
    month: "short",
    timeZone: "Europe/Rome",
  });
};

/**
 * Cosa dice la colonna "Stato" di un'autoscuola consorziata.
 *
 * Prima mostrava `ConsorzioSchool.status`, che è `active` per tutte: segnava
 * "Attiva" anche a chi Reglo non ce l'ha, quindi non diceva niente. Ora dice
 * la cosa che al consorzio interessa davvero — **se quella scuola ha Reglo
 * acceso** — e tiene la sospensione, che è l'unico stato dell'anagrafica che
 * qualcuno imposta sul serio (dal dettaglio scuola) e che altrimenti
 * sparirebbe dalla lista.
 *
 * "Reglo attivo" ≠ "Accede" della colonna accanto: quella dice se il titolare
 * riesce a entrare, questa se il servizio è comprato. Si può essere l'uno
 * senza l'altro, ed è il motivo per cui restano due colonne.
 */
const schoolState = (status: string, regloActive: boolean | undefined): { label: string; strong: boolean } => {
  if (status === "suspended") return { label: "Sospesa", strong: true };
  // Lo stato di accesso non è ancora arrivato: meglio niente che una bugia.
  if (regloActive === undefined) return { label: "—", strong: false };
  return regloActive ? { label: "Reglo attivo", strong: true } : { label: "Reglo non attivo", strong: false };
};

const emptySchoolForm = {
  name: "",
  city: "",
  ownerName: "",
  address: "",
  vatNumber: "",
  phone: "",
  email: "",
  accountingCode: "",
};


const SCHOOL_COLS: SkCol[] = [
  { label: "Autoscuola", width: "25%" },
  { label: "Titolare", width: "14%" },
  { label: "Codice", width: "9%" },
  { label: "Accesso", width: "12%" },
  { label: "Allievi", width: "8%", right: true },
  { label: "Ultima guida", width: "12%" },
  { label: "Mezzo più usato" },
  { label: "Stato", width: "12%" },
];

/** Filtri e lo skeleton di tutte le tabelle (lista sotto 1024). */
function SchoolListSkeleton() {
  return (
    <div style={useSkSync()}>
      <SkBlock className="h-10 w-[300px] max-w-full !rounded-full" />
      <DataBody>
        <SkTable shape="consorzio-scuole" className="max-lg:hidden" cols={SCHOOL_COLS} rows={6} />
        <SkList shape="consorzio-scuole" n={6} value className="lg:hidden" />
      </DataBody>
    </div>
  );
}

import { SegmentedPill } from "@/components/ui/segmented-pill";
import {
  listConsorzioSchoolsAccess,
  type AffiliateSchoolRow,
} from "@/lib/actions/consorzio-affiliate.actions";
import { affiliateInviteTargets } from "@/lib/consorzio/affiliate-invite-targets";
import { AffiliateBulkInviteDialog } from "@/components/pages/Backoffice/AffiliateBulkInviteDialog";
import { ACCESS_LABEL, matchesAccessFilter, type AccessFilter } from "./school-access";

/** Quanti allievi mostra la ricerca prima di "Mostra tutti". */
const STUDENT_RESULTS_CAP = 6;

/**
 * REG-756 — ricerca inversa: dal nome dell'allievo alla sua autoscuola.
 * Compare sopra la tabella solo quando la ricerca trova allievi; il clic apre
 * la scheda dell'autoscuola con il dettaglio dell'allievo già aperto.
 */
function StudentSearchResults({
  results,
  schoolsById,
  onOpen,
}: {
  results: ConsorzioSchoolStudentRef[];
  schoolsById: Map<string, ConsorzioSchoolListItem>;
  onOpen: (student: ConsorzioSchoolStudentRef) => void;
}) {
  const nameOrder = useStudentNameOrder();
  const [expanded, setExpanded] = React.useState(false);
  // Una ricerca nuova riparte compatta.
  React.useEffect(() => setExpanded(false), [results]);
  const shown = expanded ? results : results.slice(0, STUDENT_RESULTS_CAP);
  const hidden = results.length - shown.length;

  return (
    <DataSection title="Allievi" n={results.length}>
      <DataList>
        {shown.map((student) => {
          const school = schoolsById.get(student.schoolId);
          const name = formatStoredName(student.name, nameOrder);
          return (
            <DataRow
              key={student.userId}
              testId="consorzio-student-result"
              face={<NameAvatar name={name} userId={student.userId} size={48} />}
              title={name}
              sub={[school?.name ?? "Autoscuola", school?.city].filter(Boolean).join(" · ")}
              onClick={() => onOpen(student)}
            />
          );
        })}
      </DataList>
      {hidden > 0 && (
        <div>
          <Button type="button" variant="secondary" size="sm" onClick={() => setExpanded(true)}>
            Mostra tutti ({results.length})
          </Button>
        </div>
      )}
    </DataSection>
  );
}

export function ConsorzioSchoolsPage() {
  const router = useRouter();
  const locale = useLocale();
  const toast = useFeedbackToast();

  const [loading, setLoading] = React.useState(true);
  const [schools, setSchools] = React.useState<ConsorzioSchoolListItem[]>([]);
  const [totalStudents, setTotalStudents] = React.useState(0);
  const [students, setStudents] = React.useState<ConsorzioSchoolStudentRef[]>([]);
  const [search, setSearch] = React.useState("");

  const [access, setAccess] = React.useState<Map<string, AffiliateSchoolRow>>(new Map());
  const [accessFilter, setAccessFilter] = React.useState<AccessFilter>("all");
  const [bulkOpen, setBulkOpen] = React.useState(false);

  const [addOpen, setAddOpen] = React.useState(false);
  const [addForm, setAddForm] = React.useState(emptySchoolForm);
  const [saving, setSaving] = React.useState(false);

  const load = React.useCallback(async () => {
    // Le due letture viaggiano insieme: la seconda porta lo stato di accesso
    // del titolare (REG-454), che vive sul collegamento e non sull'anagrafica.
    const [res, accessRes] = await Promise.all([
      listConsorzioSchools(),
      listConsorzioSchoolsAccess(),
    ]);
    if (res.success) {
      setSchools(res.data.schools);
      setTotalStudents(res.data.totalStudents);
      setStudents(res.data.students);
    } else {
      toast.error({ description: res.message });
    }
    if (accessRes.success) {
      setAccess(new Map(accessRes.data.map((row) => [row.schoolId, row])));
    }
    setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  const filtered = React.useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return schools;
    return schools.filter((school) =>
      [school.name, school.city, school.ownerName, school.accountingCode]
        .filter(Boolean)
        .some((value) => (value as string).toLowerCase().includes(query)),
    );
  }, [schools, search]);

  const visible = React.useMemo(
    () =>
      filtered.filter((school) =>
        matchesAccessFilter(accessFilter, access.get(school.id)?.access),
      ),
    [filtered, accessFilter, access],
  );

  const schoolsById = React.useMemo(
    () => new Map(schools.map((school) => [school.id, school])),
    [schools],
  );

  // REG-756: gli allievi che la ricerca trova, rispettando il filtro di
  // accesso (se guardo solo "Accedono", non mi propone allievi delle altre).
  const studentResults = React.useMemo(
    () =>
      searchStudents(students, search).filter((student) =>
        matchesAccessFilter(accessFilter, access.get(student.schoolId)?.access),
      ),
    [students, search, accessFilter, access],
  );

  const openSchool = (school: ConsorzioSchoolListItem) => router.push(`/${locale}/user/autoscuole/scuole/${school.id}`);
  const accessOf = (school: ConsorzioSchoolListItem) => ACCESS_LABEL[access.get(school.id)?.access ?? "not_linked"];
  const stateOf = (school: ConsorzioSchoolListItem) => schoolState(school.status, access.get(school.id)?.regloActive);

  const openStudent = (student: ConsorzioSchoolStudentRef) =>
    router.push(
      `/${locale}/user/autoscuole/scuole/${student.schoolId}?allievo=${encodeURIComponent(student.userId)}`,
    );

  const accessCounts = React.useMemo(() => {
    let active = 0;
    let pending = 0;
    for (const school of schools) {
      if (access.get(school.id)?.access === "active") active += 1;
      else pending += 1;
    }
    return { all: schools.length, active, pending };
  }, [schools, access]);

  /**
   * Quanti titolari il pulsante riesce davvero a invitare — che NON è
   * `accessCounts.pending`: quello conta le *sedi* che non accedono (comprese
   * le già invitate), e il pulsante agisce sui *titolari* da invitare, uno per
   * email. Contandoli a modo suo diceva "37" e apriva un modale da "0".
   * La regola sta dove la legge anche il server: non possono più divergere.
   */
  const invitableOwners = React.useMemo(
    () => affiliateInviteTargets(Array.from(access.values())).groups.length,
    [access],
  );


  const handleCreate = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSaving(true);
    const res = await createConsorzioSchool(addForm);
    setSaving(false);
    if (!res.success) {
      toast.error({ description: res.message });
      return;
    }
    toast.success({ description: "Autoscuola aggiunta al consorzio." });
    setAddOpen(false);
    setAddForm(emptySchoolForm);
    void load();
    router.push(`/${locale}/user/autoscuole/scuole/${res.data.schoolId}`);
  };

  return (
    <div className="mx-auto w-full max-w-[var(--list-max)] pt-3 [line-height:normal]">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold leading-10 tracking-[-0.3px] text-[#222222]">
            Autoscuole
          </h1>
          <p className="mt-[6px] text-[14px] font-medium text-[#6a6a6a]">
            {totalStudents} allievi in guida superiore nelle autoscuole associate
          </p>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2.5 sm:w-auto">
          <ExpandingSearch value={search} onChange={setSearch} placeholder="Cerca autoscuola, titolare, codice o allievo" width={340} className="max-w-full" />
          {invitableOwners > 0 && (
            <button
              type="button"
              onClick={() => setBulkOpen(true)}
              className={buttonVariants({ variant: "secondary" })}
            >
              Invita i titolari non invitati · {invitableOwners}
            </button>
          )}
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className={buttonVariants()}
          >
            <Plus className="h-4 w-4" />
            Aggiungi autoscuola
          </button>
        </div>
      </div>

      <Reveal ready={!loading} skeleton={<SchoolListSkeleton />} className="mt-6">
        {schools.length > 0 && (
          <SegmentedPill
            value={accessFilter}
            onChange={setAccessFilter}
            options={[
              { value: "all", label: "Tutte", count: accessCounts.all },
              { value: "active", label: "Accedono", count: accessCounts.active },
              { value: "pending", label: "Da invitare", count: accessCounts.pending },
            ]}
          />
        )}
        <DataBody>
          {studentResults.length > 0 && <StudentSearchResults results={studentResults} schoolsById={schoolsById} onOpen={openStudent} />}
          {visible.length > 0 ? (
            <DataSection title={studentResults.length > 0 ? "Autoscuole" : undefined}>
              <DataTable<ConsorzioSchoolListItem>
                shape="consorzio-scuole"
                className="max-lg:hidden"
                rows={visible}
                rowKey={(school) => school.id}
                onRow={openSchool}
                cols={[
                  { ...SCHOOL_COLS[0], key: "name", sortBy: (x) => x.name.toLocaleLowerCase("it"), cell: (x) => <PersonCell face={<NameAvatar name={x.name} size={40} />} name={x.name} sub={x.city} /> },
                  { ...SCHOOL_COLS[1], key: "owner", muted: true, sortBy: (x) => x.ownerName?.toLocaleLowerCase("it") ?? "~", cell: (x) => x.ownerName ?? "—" },
                  { ...SCHOOL_COLS[2], key: "code", muted: true, sortBy: (x) => x.accountingCode ?? "~", cell: (x) => x.accountingCode ?? "—" },
                  { ...SCHOOL_COLS[3], key: "access", sortBy: accessOf, cell: accessOf },
                  { ...SCHOOL_COLS[4], key: "students", sortBy: (x) => x.studentsCount, cell: (x) => x.studentsCount },
                  { ...SCHOOL_COLS[5], key: "last", muted: true, sortBy: (x) => x.lastLessonAt ?? "", cell: (x) => formatShortDate(x.lastLessonAt) },
                  { ...SCHOOL_COLS[6], key: "vehicle", muted: true, cell: (x) => x.topVehicleName ?? "—" },
                  { ...SCHOOL_COLS[7], key: "state", sortBy: (x) => stateOf(x).label, cell: (x) => <span className={stateOf(x).strong ? "text-ink" : "text-ink-2"}>{stateOf(x).label}</span> },
                ]}
              />
              <DataList className="lg:hidden">
                {visible.map((x) => (
                  <DataRow
                    key={x.id}
                    face={<NameAvatar name={x.name} size={48} />}
                    title={x.name}
                    sub={[accessOf(x), stateOf(x).label, x.city].filter((v) => v && v !== "—").join(" · ")}
                    value={x.studentsCount === 1 ? "1 allievo" : `${x.studentsCount} allievi`}
                    onClick={() => openSchool(x)}
                  />
                ))}
              </DataList>
            </DataSection>
          ) : studentResults.length === 0 ? (
            <EmptyState
              icon="auto"
              title={schools.length === 0 ? "Nessuna autoscuola consorziata" : "Nessun risultato"}
              text={schools.length === 0 ? "Aggiungi la prima per iniziare." : "Nessuna autoscuola o allievo corrisponde alla ricerca."}
            />
          ) : null}
        </DataBody>
      </Reveal>

      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Aggiungi autoscuola</DialogTitle>
            <DialogDescription>
              Registra un&apos;autoscuola consorziata (anagrafica gestita dal consorzio).
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreate} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="school-name">Nome</Label>
              <Input
                id="school-name"
                placeholder="Autoscuola Rossi"
                value={addForm.name}
                onChange={(e) => setAddForm((p) => ({ ...p, name: e.target.value }))}
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="school-city">Città</Label>
                <Input
                  id="school-city"
                  placeholder="Genova"
                  value={addForm.city}
                  onChange={(e) => setAddForm((p) => ({ ...p, city: e.target.value }))}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="school-owner">Titolare</Label>
                <Input
                  id="school-owner"
                  placeholder="Mario Rossi"
                  value={addForm.ownerName}
                  onChange={(e) => setAddForm((p) => ({ ...p, ownerName: e.target.value }))}
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="school-address">Sede</Label>
              <Input
                id="school-address"
                placeholder="Via Roma 1, Genova"
                value={addForm.address}
                onChange={(e) => setAddForm((p) => ({ ...p, address: e.target.value }))}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="school-vat">Partita IVA</Label>
                <Input
                  id="school-vat"
                  placeholder="01234567890"
                  value={addForm.vatNumber}
                  onChange={(e) => setAddForm((p) => ({ ...p, vatNumber: e.target.value }))}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="school-phone">Telefono</Label>
                <Input
                  id="school-phone"
                  placeholder="010 000 0000"
                  value={addForm.phone}
                  onChange={(e) => setAddForm((p) => ({ ...p, phone: e.target.value }))}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="school-email">Email</Label>
                <Input
                  id="school-email"
                  type="email"
                  placeholder="info@autoscuola.it"
                  value={addForm.email}
                  onChange={(e) => setAddForm((p) => ({ ...p, email: e.target.value }))}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="school-code">Codice contabile</Label>
                <Input
                  id="school-code"
                  placeholder="AS-ROSSI"
                  value={addForm.accountingCode}
                  onChange={(e) =>
                    setAddForm((p) => ({ ...p, accountingCode: e.target.value.toUpperCase() }))
                  }
                />
              </div>
            </div>
            <DialogFooter>
              <Button type="submit" disabled={saving} className="w-full sm:w-auto">
                {saving ? <LoadingDots /> : "Aggiungi al consorzio"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {bulkOpen && (
        <AffiliateBulkInviteDialog
          onClose={() => setBulkOpen(false)}
          onDone={() => {
            setBulkOpen(false);
            void load();
          }}
        />
      )}
    </div>
  );
}
