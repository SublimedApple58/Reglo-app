"use client";

/**
 * Allievi v2 — la lista (piano plans/ui/003-allievi-v2.md, fase 3; anteprime
 * /tmp/hiro-anteprime/web-v2/allievi/fase2/l-*.png). La predefinita dal 20/12/2026
 * (come l'Agenda v3); `?v2=0` riapre la pagina di prima.
 *
 * Fluidità prima di tutto: i dati arrivano da una GET sola, prefetchata dal
 * guscio delle schede e tenuta in cache per autoscuola; ricerca, filtri e fasi
 * lavorano sulla lista già in memoria (niente giri al server, niente skeleton al
 * cambio di fase). Lo skeleton c'è solo alla primissima apertura.
 *
 * La riga apre la scheda nuova a pagina intera (`?student=`, fase 4) con
 * `history.pushState`: niente giro al server, la lista resta montata sotto e al
 * ritorno è com'era (fase, filtri, ricerca, scorrimento). Con `&pane=` (Guide,
 * Fascicolo, Quiz, fino alla fase 5) si apre ancora la scheda di oggi; «Nuovo
 * allievo» apre il modulo di oggi (`?new=1`), l'ex allievo il suo pannello.
 */

import * as React from "react";
import { useAtomValue } from "jotai";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { companyAtom } from "@/atoms/company.store";
import { Btn, IcoDots, IcoFilters, IcoPlus, IconBtn, Menu, MenuItem, SidePanel } from "@/components/agenda-v3/kit";
import { BlockAppDialog } from "@/components/pages/Autoscuole/fascicolo/BlockAppDialog";
import { GiveGoDialog } from "@/components/pages/Autoscuole/fascicolo/GiveGoDialog";
import { useStudentNameOrder } from "@/components/pages/Autoscuole/student-name-order-context";
import { ExpandingSearch } from "@/components/ui/expanding-search";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { SkBar } from "@/components/ui/skeleton-v2";
import { resolveLateCancellation, setStudentsBookingBlock } from "@/lib/actions/autoscuole.actions";
import { grantQuizSeat } from "@/lib/actions/autoscuole-settings.actions";
import { blockUntilDateToInstant } from "@/lib/autoscuole/booking-block";
import type { TodoPerson } from "@/lib/autoscuole/fascicolo/todo";
import { parseStudentFilters, studentFiltersKey } from "@/lib/autoscuole/student-filters";
import { isGestionaleEnabled } from "@/lib/services";
import { cn } from "@/lib/utils";

import {
  applyFilters,
  byPhase,
  filterCount,
  isPhaseView,
  matchesQuery,
  SELECTABLE,
  type ListFilters,
  type PhaseView,
  type Sort,
  type View,
} from "./model";
import { bulkBlockPanel, StudentFilters } from "./panels";
import { loadProfile } from "./profile-cache";
import { prefetchFormer, prefetchInvite, useFormer, useInvite, useNewStudent } from "./sheets";
import { AffiliateProfile } from "./AffiliateProfile";
import { StudentProfile, warmTileIcons } from "./StudentProfile";
import { lastTabs, patchBoot, rememberTabs, useStudentsData } from "./students-cache";
import s from "./students.module.css";
import { AwaitingList, FormerView, LateView, ListSkeleton, PhaseList, SeatsBar, StudentsLead, TodayView } from "./views";

const NO_FILTERS: ListFilters = { license: [], transmission: [], location: [], instructor: [], onlyReady: false };

const EMPTY_TITLES: Record<PhaseView, string> = {
  attesa: "Nessun allievo in attesa",
  teoria: "Nessun allievo in teoria",
  pratica: "Nessun allievo in pratica",
  patentati: "Nessun patentato",
};

type Panel = { kind: "bulk" } | { kind: "new" } | { kind: "invite" } | { kind: "former"; userId: string; assignName: boolean } | null;

export function StudentsV2Page({ affiliate = false }: { affiliate?: boolean } = {}) {
  const company = useAtomValue(companyAtom);
  const companyId = company?.id ?? null;
  // consorziata senza Reglo (REG-429): solo l'anagrafica, niente Gestionale
  const gestionale = !affiliate && isGestionaleEnabled(company?.services ?? null);
  const order = useStudentNameOrder();
  const toast = useFeedbackToast();
  const router = useRouter();
  const pathname = usePathname();
  const { boot, todo, failed, todoFailed, reload, reloadTodo } = useStudentsData(companyId, gestionale, affiliate);
  const searchParams = useSearchParams();
  const profileId = searchParams.get("student");

  /* ── filtri salvati per autoscuola (come la lista di oggi, REG-841) ───── */
  const [filters, setFilters] = React.useState<ListFilters>(NO_FILTERS);
  const filtersFor = React.useRef<string | null>(null);
  // icone 3D delle tessere: in cache prima che si apra una scheda
  React.useEffect(() => {
    const t = window.setTimeout(warmTileIcons, 600);
    return () => window.clearTimeout(t);
  }, []);
  React.useEffect(() => {
    if (!companyId) return;
    let saved = parseStudentFilters(null);
    try {
      saved = parseStudentFilters(window.localStorage.getItem(studentFiltersKey(companyId)));
    } catch {
      /* niente filtri salvati */
    }
    setFilters({ ...saved, onlyReady: false, onlyUnpaid: false });
    filtersFor.current = companyId;
  }, [companyId]);
  React.useEffect(() => {
    if (!companyId || filtersFor.current !== companyId) return;
    try {
      const { onlyReady: _ready, onlyUnpaid: _unpaid, ...persisted } = filters; // eslint-disable-line @typescript-eslint/no-unused-vars
      window.localStorage.setItem(studentFiltersKey(companyId), JSON.stringify(persisted));
    } catch {
      /* solo una comodità */
    }
  }, [companyId, filters]);

  const [sort, setSort] = React.useState<Sort>("recent");
  const [query, setQuery] = React.useState("");
  const deferredQuery = React.useDeferredValue(query);
  const [view, setView] = React.useState<View>("pratica");

  /* ── dati derivati ─────────────────────────────────────────────────────── */
  const instructorMap = React.useMemo(() => new Map((boot?.instructors ?? []).map((i) => [i.id, i.name])), [boot?.instructors]);
  const visible = React.useMemo(() => {
    const list = applyFilters(boot?.students ?? [], filters);
    return deferredQuery.trim() ? list.filter((st) => matchesQuery(st, deferredQuery)) : list;
  }, [boot?.students, filters, deferredQuery]);
  const groups = React.useMemo(() => byPhase(visible, sort, order), [visible, sort, order]);
  const allGroups = React.useMemo(() => byPhase(boot?.students ?? [], "recent", order), [boot?.students, order]);
  const former = React.useMemo(() => {
    const term = deferredQuery.trim().toLowerCase();
    const rows = boot?.former ?? [];
    const list = term ? rows.filter((r) => (r.name ?? "").toLowerCase().includes(term)) : rows;
    return sort === "name" ? [...list].sort((a, b) => (a.name ?? "~").localeCompare(b.name ?? "~", "it")) : list;
  }, [boot?.former, deferredQuery, sort]);
  const late = boot?.late ?? [];
  const theory = boot?.quiz?.phasesEnabled.includes("TEORIA") ?? false;

  const tabs = React.useMemo(() => {
    const t: Array<{ v: View; label: string; n: number | null; right?: boolean }> = [];
    if (gestionale) t.push({ v: "oggi", label: "Da fare oggi", n: todo?.count ?? null });
    if (theory || allGroups.attesa.length) t.push({ v: "attesa", label: "In attesa", n: groups.attesa.length });
    if (theory || allGroups.teoria.length) t.push({ v: "teoria", label: "Teoria", n: groups.teoria.length });
    t.push({ v: "pratica", label: "Pratica", n: groups.pratica.length });
    if (allGroups.patentati.length) t.push({ v: "patentati", label: "Patentati", n: groups.patentati.length });
    if ((boot?.former.length ?? 0) > 0) t.push({ v: "ex", label: "Ex allievi", n: former.length });
    if (late.length > 0 || (boot?.lateDecided?.length ?? 0) > 0 || view === "tardive") t.push({ v: "tardive", label: "Cancellazioni tardive", n: late.length, right: true });
    return t;
  }, [gestionale, todo?.count, theory, allGroups, groups, boot?.former.length, boot?.lateDecided?.length, former.length, late.length, view]);
  // finché i dati non ci sono, le fasi dell'ultima visita: all'arrivo non si sposta niente
  const [stubTabs] = React.useState(lastTabs);
  React.useEffect(() => {
    if (boot) rememberTabs(tabs.filter((t) => t.v !== "tardive" || late.length > 0));
  }, [boot, tabs, late.length]);
  const shownTabs = boot ? tabs : stubTabs.map((t) => ({ ...t, v: t.v as View, n: null }));
  // una fase che sparisce (es. Patentati vuota) riporta alla Pratica
  React.useEffect(() => {
    if (boot && !tabs.some((t) => t.v === view)) setView("pratica");
  }, [boot, tabs, view]);

  /* ── selezione e azioni di massa ───────────────────────────────────────── */
  const [selecting, setSelecting] = React.useState(false);
  const [selected, setSelected] = React.useState<ReadonlySet<string>>(new Set());
  const selectable = React.useMemo(() => (isPhaseView(view) && SELECTABLE.has(view) ? groups[view] : []), [view, groups]);
  const selectedList = React.useMemo(() => selectable.filter((st) => selected.has(st.id)), [selectable, selected]);
  const endSelection = React.useCallback(() => {
    setSelecting(false);
    setSelected(new Set());
  }, []);
  React.useEffect(() => {
    if (!SELECTABLE.has(view)) endSelection();
  }, [view, endSelection]);
  const toggle = React.useCallback((id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const [panel, setPanel] = React.useState<Panel>(null);
  const [bulkMode, setBulkMode] = React.useState<"indefinite" | "date">("indefinite");
  const [bulkUntil, setBulkUntil] = React.useState("");
  const [bulkSaving, setBulkSaving] = React.useState<"block" | "unblock" | null>(null);
  const applyBlock = React.useCallback(
    async (blocked: boolean) => {
      const ids = selectedList.map((st) => st.id);
      if (!ids.length || !companyId || bulkSaving) return;
      const useDate = blocked && bulkMode === "date";
      setBulkSaving(blocked ? "block" : "unblock");
      const res = await setStudentsBookingBlock({ studentIds: ids, blocked, until: useDate ? bulkUntil : null });
      setBulkSaving(null);
      if (!res.success) {
        toast.error({ description: res.message ?? "Non è andata. Riprova." });
        return;
      }
      toast.success({ description: res.message ?? (blocked ? "Prenotazioni bloccate." : "Prenotazioni sbloccate.") });
      const untilIso = useDate && bulkUntil ? blockUntilDateToInstant(bulkUntil)?.toISOString() ?? null : null;
      const idSet = new Set(ids);
      patchBoot(companyId, (b) => ({
        ...b,
        students: b.students.map((st) =>
          idSet.has(st.id)
            ? { ...st, bookingBlocked: blocked, bookingBlockReason: blocked ? "manual" : null, bookingBlockUntil: blocked ? untilIso : null }
            : st,
        ),
      }));
      setPanel(null);
      endSelection();
    },
    [selectedList, companyId, bulkSaving, bulkMode, bulkUntil, toast, endSelection],
  );

  /* ── altre azioni ──────────────────────────────────────────────────────── */
  /* ── scheda allievo: si apre sopra la lista, che resta montata ────────── */
  const listScroll = React.useRef(0);
  const pushed = React.useRef(false);
  const openStudent = React.useCallback(
    (id: string, pane?: string) => {
      const q = new URLSearchParams(window.location.search);
      q.set("tab", "students");
      q.set("student", id);
      // Guide, Fascicolo e Quiz (fase 5): la scheda nuova si apre già su quella tab
      if (pane) q.set("pane", pane);
      else q.delete("pane");
      void loadProfile(id);
      listScroll.current = window.scrollY;
      pushed.current = true;
      window.history.pushState(null, "", `${pathname}?${q.toString()}`);
    },
    [pathname],
  );
  const closeStudent = React.useCallback(() => {
    if (pushed.current) {
      pushed.current = false;
      window.history.back();
      return;
    }
    const q = new URLSearchParams(window.location.search);
    q.delete("student");
    q.delete("pane");
    window.history.pushState(null, "", `${pathname}?${q.toString()}`);
  }, [pathname]);
  // in cima all'apertura, lo scorrimento di prima al ritorno (prima del disegno)
  const wasProfile = React.useRef(profileId);
  React.useLayoutEffect(() => {
    if (wasProfile.current === profileId) return;
    if (profileId && !wasProfile.current) window.scrollTo(0, 0);
    if (!profileId && wasProfile.current) {
      const y = listScroll.current;
      window.scrollTo(0, y);
      // il router, al ritorno con «Indietro», può riportare in cima dopo il disegno
      requestAnimationFrame(() => window.scrollY !== y && window.scrollTo(0, y));
    }
    wasProfile.current = profileId;
  }, [profileId]);
  // «Nuovo allievo» nel pannello unico (fase 6): niente giro al server
  const openNew = React.useCallback(() => setPanel({ kind: "new" }), []);
  // `?new=1` (link da altre pagine) apre lo stesso foglio
  React.useEffect(() => {
    if (searchParams.get("new") !== "1") return;
    setPanel({ kind: "new" });
    const q = new URLSearchParams(window.location.search);
    q.delete("new");
    router.replace(`${pathname}?${q.toString()}`, { scroll: false });
  }, [searchParams, router, pathname]);

  const [granting, setGranting] = React.useState<string | null>(null);
  const grant = React.useCallback(
    async (id: string) => {
      if (!companyId) return;
      setGranting(id);
      const res = await grantQuizSeat({ studentId: id });
      setGranting(null);
      if (!res.success) {
        toast.error({ description: res.message ?? "Non è andata. Riprova." });
        return;
      }
      toast.success({ description: res.message ?? "Licenza assegnata." });
      reload();
    },
    [companyId, toast, reload],
  );

  const [resolving, setResolving] = React.useState<string | null>(null);
  const resolve = React.useCallback(
    async (id: string, action: "charge" | "dismiss") => {
      if (!companyId || resolving) return;
      setResolving(id);
      const res = await resolveLateCancellation({ appointmentId: id, action });
      setResolving(null);
      if (!res.success) {
        toast.error({ description: res.message ?? "Non è andata. Riprova." });
        return;
      }
      toast.success({ description: res.message ?? "Fatto." });
      patchBoot(companyId, (b) => ({ ...b, late: b.late.filter((c) => c.id !== id) }));
    },
    [companyId, resolving, toast],
  );

  const [giveGo, setGiveGo] = React.useState<TodoPerson[] | null>(null);
  const [blocking, setBlocking] = React.useState<TodoPerson | null>(null);

  const [menuOpen, setMenuOpen] = React.useState(false);
  const moreRef = React.useRef<HTMLButtonElement>(null);

  /* ── fogli della fase 6 (sheets.tsx) ───────────────────────────────────── */
  const closePanel = React.useCallback(() => setPanel(null), []);
  const newSheet = useNewStudent({
    open: panel?.kind === "new",
    boot,
    affiliate,
    canWelcome: company?.role === "admin",
    companyId,
    order,
    onClose: closePanel,
    onCreated: reload,
  });
  const inviteSheet = useInvite({ open: panel?.kind === "invite", boot });
  const formerSheet = useFormer({
    userId: panel?.kind === "former" ? panel.userId : null,
    assignName: panel?.kind === "former" && panel.assignName,
    order,
    onClose: closePanel,
    onChanged: reload,
  });

  /* ── pannello laterale ─────────────────────────────────────────────────── */
  const licenses = React.useMemo(() => {
    const set = new Set<string>();
    for (const st of boot?.students ?? []) if (st.licenseCategory) set.add(st.licenseCategory);
    return [...set].sort((a, b) => a.localeCompare(b, "it", { numeric: true }));
  }, [boot?.students]);
  const countFor = (f: ListFilters) => {
    const list = applyFilters(boot?.students ?? [], f);
    const found = deferredQuery.trim() ? list.filter((st) => matchesQuery(st, deferredQuery)) : list;
    return isPhaseView(view) ? byPhase(found, sort, order)[view].length : found.length;
  };
  const panelContent =
    panel?.kind === "bulk"
        ? bulkBlockPanel({
            count: selectedList.length,
            mode: bulkMode,
            onMode: setBulkMode,
            until: bulkUntil,
            onUntil: setBulkUntil,
            saving: bulkSaving === "block",
            onSubmit: () => void applyBlock(true),
          })
        : panel?.kind === "new"
          ? newSheet
          : panel?.kind === "invite"
            ? inviteSheet
            : panel?.kind === "former"
              ? formerSheet
              : null;
  // in chiusura il pannello tiene l'ultimo contenuto fino a fine scorrimento
  const lastPanel = React.useRef(panelContent);
  if (panelContent) lastPanel.current = panelContent;
  const shownPanel = panelContent ?? lastPanel.current;

  /* ── disegno ───────────────────────────────────────────────────────────── */
  const ready = Boolean(boot);
  const nFilters = filterCount(filters);
  const body = (() => {
    if (!boot) {
      if (failed)
        return (
          <div className={s.empty}>
            <b>Non siamo riusciti a caricare gli allievi</b>
            <span style={{ marginBottom: 16 }}>Controlla la connessione e riprova.</span>
            <Btn variant="outline" onClick={reload}>
              Riprova
            </Btn>
          </div>
        );
      return <ListSkeleton />;
    }
    switch (view) {
      case "oggi":
        return (
          <TodayView
            todo={todo}
            failed={todoFailed}
            order={order}
            onRetry={reloadTodo}
            onOpen={(id) => openStudent(id, "fascicolo")}
            onGiveGo={setGiveGo}
            onBlock={setBlocking}
          />
        );
      case "tardive":
        return <LateView items={late} decided={boot.lateDecided ?? []} order={order} busy={resolving} onResolve={(id, a) => void resolve(id, a)} onOpen={(id) => openStudent(id, "lessons")} />;
      case "ex":
        return <FormerView
            rows={former}
            order={order}
            openId={panel?.kind === "former" ? panel.userId : null}
            onHover={prefetchFormer}
            onOpen={(userId, assignName) => setPanel({ kind: "former", userId, assignName })}
          />;
      case "attesa":
        return (
          <>
            {boot.quiz && theory && <SeatsBar quiz={boot.quiz} />}
            <AwaitingList list={groups.attesa} order={order} quiz={boot.quiz} granting={granting} onGrant={(id) => void grant(id)} onOpen={openStudent} />
          </>
        );
      default:
        return (
          <>
            {view === "teoria" && boot.quiz && <SeatsBar quiz={boot.quiz} />}
            <PhaseList
              phase={view}
              list={groups[view]}
              order={order}
              instructors={instructorMap}
              selecting={selecting}
              selected={selected}
              onToggle={toggle}
              onOpen={openStudent}
              emptyTitle={query.trim() || nFilters ? "Nessun allievo con questi criteri" : EMPTY_TITLES[view]}
            />
          </>
        );
    }
  })();

  return (
    <div className={s.root} data-testid="students-v2-page">
      {profileId && affiliate && (
        <AffiliateProfile key={profileId} studentId={profileId} companyId={companyId} boot={boot} order={order} onBack={closeStudent} />
      )}
      {profileId && !affiliate && (
        <StudentProfile
          key={profileId}
          studentId={profileId}
          companyId={companyId}
          boot={boot}
          order={order}
          gestionale={gestionale}
          canWrite={company?.role === "admin"}
          onBack={closeStudent}
          onChanged={reload}
          onGiveGo={(person) => setGiveGo([person])}
          onBlockApp={(st) => setBlocking({ studentId: st.studentId, firstName: st.firstName, lastName: "", name: st.firstName })}
        />
      )}
      {/* nascosta, non smontata: tornando è com'era; riappare in dissolvenza */}
      <div hidden={Boolean(profileId)} className={s.listWrap}>
      {selecting ? (
        <div className={s.head}>
          <h1 className={cn(s.title, s.num)}>{selected.size === 1 ? "1 selezionato" : `${selected.size} selezionati`}</h1>
          {selectable.length > selected.size && (
            <button type="button" className={s.link} style={{ marginRight: 12 }} onClick={() => setSelected(new Set(selectable.map((st) => st.id)))}>
              Seleziona tutti i {selectable.length}
            </button>
          )}
          <Btn variant="secondary" className={s.headBtn} onClick={endSelection}>
            Fine
          </Btn>
        </div>
      ) : (
        <div className={s.head}>
          <h1 className={s.title}>Allievi</h1>
          <ExpandingSearch value={query} onChange={setQuery} placeholder="Cerca per nome, email o telefono" ariaLabel="Cerca allievo" />
          <StudentFilters
            filters={filters}
            onFilters={setFilters}
            sort={sort}
            onSort={setSort}
            licenses={licenses}
            instructors={(boot?.instructors ?? []).map((i) => ({ value: i.id, label: i.name }))}
            locations={(boot?.locations ?? []).map((l) => ({ value: l.id, label: l.name }))}
            countFor={countFor}
            className={s.headBtn}
            labelClassName={s.label}
          />
          {!affiliate && (
          <IconBtn
            label="Altro"
            ref={moreRef}
            className={s.headIcon}
            onPointerEnter={() => void prefetchInvite()}
            onClick={() => {
              void prefetchInvite();
              setMenuOpen((o) => !o);
            }}
          >
            <IcoDots />
          </IconBtn>
          )}
          <Btn variant="primary" className={s.headBtn} aria-label="Nuovo allievo" onClick={openNew}>
            <IcoPlus />
            <span className={s.label}>Nuovo allievo</span>
          </Btn>
        </div>
      )}

      {/* gerarchia del mobile: prima la cosa più importante, poi le fasi e le righe */}
      {!selecting && !query.trim() && boot ? (
        <StudentsLead
          students={boot.students}
          order={order}
          onGo={(t) => {
            if (t.kind === "student") return openStudent(t.id);
            // la card porta alla Pratica già filtrata: «Vedi la pratica» → solo i pronti, «Vedi chi» → solo chi ha guide da pagare
            setView(t.view as View);
            if (t.only) setFilters((f) => ({ ...f, onlyReady: t.only === "ready", onlyUnpaid: t.only === "unpaid" }));
          }}
        />
      ) : null}

      <nav className={s.phases} aria-label="Fasi">
        {shownTabs.map((t) => (
          <button
            key={t.v}
            type="button"
            className={cn(s.phx, t.v === view && s.on, t.right && s.phRight)}
            aria-current={t.v === view ? "page" : undefined}
            onClick={() => setView(t.v)}
          >
            {t.label}
            {ready && t.n != null ? <span className={s.num}>{t.n}</span> : <SkBar w={14} h={12} style={{ alignSelf: "center" }} />}
          </button>
        ))}
      </nav>

      {/* la chiave cambia solo con la vista: sfuma il contenuto, mai la pagina */}
      <div key={view}>{body}</div>

      <div className={cn(s.bulk, selecting && selected.size > 0 && s.bulkOpen)} aria-hidden={!(selecting && selected.size > 0)}>
        <span className={s.num}>{selectedList.length === 1 ? "1 allievo" : `${selectedList.length} allievi`}</span>
        <button
          type="button"
          className={s.bulkBtn}
          disabled={!selectedList.some((st) => st.bookingBlocked) || bulkSaving !== null}
          onClick={() => void applyBlock(false)}
        >
          Sblocca
        </button>
        <button
          type="button"
          className={cn(s.bulkBtn, s.bulkPrimary)}
          onClick={() => {
            setBulkMode("indefinite");
            setBulkUntil("");
            setPanel({ kind: "bulk" });
          }}
        >
          Blocca prenotazioni
        </button>
      </div>

      </div>

      <SidePanel open={panel !== null} onClose={() => setPanel(null)} contentKey={shownPanel?.key ?? "none"} footer={shownPanel?.footer}>
        {shownPanel?.body}
      </SidePanel>

      <Menu open={menuOpen} onClose={() => setMenuOpen(false)} anchor={moreRef}>
        {SELECTABLE.has(view) && selectable.length > 0 && (
          <MenuItem
            onClick={() => {
              setMenuOpen(false);
              setSelecting(true);
            }}
          >
            Seleziona allievi
          </MenuItem>
        )}
        <MenuItem
          onClick={() => {
            setMenuOpen(false);
            setPanel({ kind: "invite" });
          }}
        >
          Chiave di accesso
        </MenuItem>
      </Menu>

      {gestionale && (
        <>
          <GiveGoDialog
            students={giveGo ?? []}
            open={giveGo !== null}
            onOpenChange={(next) => {
              if (!next) setGiveGo(null);
            }}
            phasesEnabled={boot?.quiz?.phasesEnabled ?? ["PRATICA"]}
            // stessa regola della lista di oggi (`approvalPhaseFromSettings`)
            forcedPhase={
              !boot?.quiz
                ? undefined
                : !boot.quiz.phasesEnabled.includes("TEORIA")
                  ? "PRATICA"
                  : boot.quiz.signupStartPhase === "AWAITING"
                    ? null
                    : boot.quiz.signupStartPhase
            }
            quizSeatsAvailable={boot?.quiz?.available ?? 0}
            onDone={() => {
              reloadTodo();
              reload();
            }}
          />
          <BlockAppDialog
            student={blocking ? { studentId: blocking.studentId, firstName: blocking.firstName } : null}
            open={blocking !== null}
            onOpenChange={(next) => {
              if (!next) setBlocking(null);
            }}
            onDone={() => {
              setBlocking(null);
              reloadTodo();
            }}
          />
        </>
      )}
    </div>
  );
}
