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
 * La riga apre la scheda come grande dialog sopra la lista (`dialog/`, prova del
 * 23/12/2026) con `history.pushState` (`?student=`, ex allievi `?former=`): niente
 * giro al server, la lista resta montata e visibile sotto, Indietro lo chiude.
 * `&pane=` lo apre già su una sotto-vista. `&scheda=pagina` riapre la scheda a
 * pagina intera di prima, finché Tiziano non sceglie.
 */

import * as React from "react";
import { useAtomValue } from "jotai";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { companyAtom } from "@/atoms/company.store";
import { Btn, IcoPlus, SidePanel, TipIconBtn } from "@/components/agenda-v3/kit";
import { BlockAppDialog } from "@/components/pages/Autoscuole/fascicolo/BlockAppDialog";
import { GiveGoDialog } from "@/components/pages/Autoscuole/fascicolo/GiveGoDialog";
import { useStudentNameOrder } from "@/components/pages/Autoscuole/student-name-order-context";
import { ExpandingSearch } from "@/components/ui/expanding-search";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { CloseGlyph } from "@/components/ui/v2/close-glyph";
import { Reveal } from "@/components/ui/skeleton-v2";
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
import { AffiliateDialog } from "./dialog/AffiliateDialog";
import { FormerDialog } from "./dialog/FormerDialog";
import { StudentDialog } from "./dialog/StudentDialog";
import { AffiliateProfile } from "./AffiliateProfile";
import { StudentProfile, warmTileIcons } from "./StudentProfile";
import { patchBoot, rememberLead, rememberQuick, rememberTabs, useStudentsData } from "./students-cache";
import s from "./students.module.css";
import { AwaitingList, FormerView, hasLead, IcoKey, lateDetailPanel, LateView, PhaseList, QuickFilterPill, quickCounts, SeatsBar, skMemory, StudentsLead, StudentsSkeleton, TodayView, type LeadFilter } from "./views";

const NO_FILTERS: ListFilters = { license: [], transmission: [], location: [], instructor: [], onlyReady: false };

const EMPTY_TITLES: Record<PhaseView, string> = {
  attesa: "Nessun allievo in attesa",
  teoria: "Nessun allievo in teoria",
  pratica: "Nessun allievo in pratica",
  patentati: "Nessun patentato",
};

type Panel =
  | { kind: "bulk" }
  | { kind: "new" }
  | { kind: "invite" }
  | { kind: "former"; userId: string; assignName: boolean }
  | { kind: "late"; id: string }
  | null;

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
  const studentParam = searchParams.get("student");
  const formerParam = searchParams.get("former");
  // la prova si confronta con la scheda di prima: `&scheda=pagina` la riapre com'era
  const asPage = searchParams.get("scheda") === "pagina";
  const profileId = asPage ? studentParam : null;
  const inUrl = asPage ? null : studentParam ? `s:${studentParam}` : formerParam ? `f:${formerParam}` : null;
  // si apre e si chiude SUBITO al tocco: l'URL (e il router, che ci mette di più) segue
  const [dialog, setDialog] = React.useState(inUrl);
  React.useEffect(() => setDialog(inUrl), [inUrl]);
  React.useEffect(() => {
    const onPop = () => {
      const q = new URLSearchParams(window.location.search);
      if (q.get("scheda") === "pagina") return;
      setDialog(q.get("student") ? `s:${q.get("student")}` : q.get("former") ? `f:${q.get("former")}` : null);
    };
    // in cattura: prima del router
    window.addEventListener("popstate", onPop, true);
    return () => window.removeEventListener("popstate", onPop, true);
  }, []);
  // il dialog resta montato mentre si richiude verso la riga
  const [mounted, setMounted] = React.useState(dialog);
  if (dialog && dialog !== mounted) setMounted(dialog);
  const origin = React.useRef<HTMLElement | null>(null);

  /* ── filtri salvati per autoscuola (come la lista di oggi, REG-841) ───── */
  const [filters, setFilters] = React.useState<ListFilters>(NO_FILTERS);
  const filtersFor = React.useRef<string | null>(null);
  // icone 3D delle tessere: in cache prima che si apra una scheda, ma solo a pagina ferma
  // (mai durante il caricamento: decodificare immagini lì dava le botte di lag)
  const warmed = React.useRef(false);
  React.useEffect(() => {
    if (!boot || warmed.current) return;
    warmed.current = true;
    const idle = (cb: () => void) => {
      if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(cb, { timeout: 4000 });
      else globalThis.setTimeout(cb, 1500);
    };
    const t = window.setTimeout(() => idle(warmTileIcons), 1200);
    return () => window.clearTimeout(t);
  }, [boot]);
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
  const [skMem] = React.useState(skMemory);
  // una fase che sparisce (es. Patentati vuota) riporta alla Pratica
  React.useEffect(() => {
    if (boot && !tabs.some((t) => t.v === view)) setView("pratica");
  }, [boot, tabs, view]);

  /* ── selezione e azioni di massa ───────────────────────────────────────── */
  // review 23/12/2026: niente modalità «Seleziona» nei tre puntini. La casella compare passando
  // sulla riga (sul telefono si tocca il volto); dalla prima scelta sale la barra delle azioni.
  const [selected, setSelected] = React.useState<ReadonlySet<string>>(new Set());
  const canSelect = isPhaseView(view) && SELECTABLE.has(view) && !affiliate;
  const selectable = React.useMemo(() => (isPhaseView(view) && SELECTABLE.has(view) ? groups[view] : []), [view, groups]);
  const selectedList = React.useMemo(() => selectable.filter((st) => selected.has(st.id)), [selectable, selected]);
  const dialogOpen = React.useRef(false);
  dialogOpen.current = Boolean(dialog);
  const endSelection = React.useCallback(() => setSelected(new Set()), []);
  React.useEffect(() => endSelection(), [view, endSelection]);
  React.useEffect(() => {
    if (!selected.size) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !dialogOpen.current && endSelection();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected.size, endSelection]);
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
      q.delete("former");
      q.set("tab", "students");
      q.set("student", id);
      // Guide, Fascicolo e Quiz (fase 5): la scheda nuova si apre già su quella tab
      if (pane) q.set("pane", pane);
      else q.delete("pane");
      void loadProfile(id);
      listScroll.current = window.scrollY;
      pushed.current = true;
      window.history.pushState(null, "", `${pathname}?${q.toString()}`);
      if (q.get("scheda") !== "pagina") setDialog(`s:${id}`);
    },
    [pathname],
  );
  const closeStudent = React.useCallback(() => {
    if (pushed.current) {
      pushed.current = false;
      setDialog(null);
      // un fotogramma di vantaggio: lo zoom di chiusura è già partito quando il router lavora
      requestAnimationFrame(() => setTimeout(() => window.history.back()));
      return;
    }
    const q = new URLSearchParams(window.location.search);
    q.delete("student");
    q.delete("former");
    q.delete("pane");
    setDialog(null);
    window.history.pushState(null, "", `${pathname}?${q.toString()}`);
  }, [pathname]);
  const openFormer = React.useCallback(
    (userId: string) => {
      const q = new URLSearchParams(window.location.search);
      for (const k of ["student", "pane"]) q.delete(k);
      q.set("former", userId);
      listScroll.current = window.scrollY;
      pushed.current = true;
      window.history.pushState(null, "", `${pathname}?${q.toString()}`);
      setDialog(`f:${userId}`);
    },
    [pathname],
  );
  // col dialog la lista non si muove: se «Indietro» fa riportare in cima dal router, si rimette dov'era
  const hadDialog = React.useRef(false);
  React.useLayoutEffect(() => {
    if (!inUrl && hadDialog.current) {
      const y = listScroll.current;
      const id = requestAnimationFrame(() => window.scrollY !== y && window.scrollTo(0, y));
      hadDialog.current = false;
      return () => cancelAnimationFrame(id);
    }
    if (inUrl) hadDialog.current = true;
  }, [inUrl]);
  // in cima all'apertura, lo scorrimento di prima al ritorno (prima del disegno)
  const wasProfile = React.useRef(profileId);
  // la lista riappare in dissolvenza solo tornando dalla scheda, mai alla prima apertura (ci pensa Reveal)
  const [backFromProfile, setBackFromProfile] = React.useState(false);
  React.useEffect(() => {
    if (profileId) setBackFromProfile(true);
  }, [profileId]);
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
      setPanel((p) => (p?.kind === "late" && p.id === id ? null : p));
    },
    [companyId, resolving, toast],
  );

  const [giveGo, setGiveGo] = React.useState<TodoPerson[] | null>(null);
  const [blocking, setBlocking] = React.useState<TodoPerson | null>(null);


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
  const openLate = panel?.kind === "late" ? late.find((c) => c.id === panel.id) ?? null : null;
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
              : panel?.kind === "late" && openLate
                ? lateDetailPanel({
                    c: openLate,
                    order,
                    busy: resolving === openLate.id,
                    onResolve: (a) => void resolve(openLate.id, a),
                    onOpenStudent: () => {
                      setPanel(null);
                      openStudent(openLate.studentId, "lessons");
                    },
                  })
                : null;
  // in chiusura il pannello tiene l'ultimo contenuto fino a fine scorrimento
  const lastPanel = React.useRef(panelContent);
  if (panelContent) lastPanel.current = panelContent;
  const shownPanel = panelContent ?? lastPanel.current;

  /* ── la card in cima come filtro (pronti, da pagare): accesa porta alla Pratica ── */
  const quick = React.useMemo(() => quickCounts(boot?.students ?? []), [boot?.students]);
  // quello che lo skeleton della prossima apertura deve ricordare
  React.useEffect(() => {
    if (!boot) return;
    rememberTabs(tabs.filter((t) => t.v !== "tardive" || late.length > 0));
    rememberLead(hasLead(boot.students));
    rememberQuick([quick.ready > 0 ? "Pronti per l'esame" : null, quick.unpaid > 0 ? "Guide da pagare" : null].filter((x): x is string => x !== null));
  }, [boot, tabs, late.length, quick]);
  const leadOnly: LeadFilter | null = filters.onlyReady ? "ready" : filters.onlyUnpaid ? "unpaid" : null;
  const setLeadOnly = React.useCallback((only: LeadFilter | null) => {
    setFilters((f) => ({ ...f, onlyReady: only === "ready", onlyUnpaid: only === "unpaid" }));
    if (only) setView("pratica");
  }, []);

  const phasePill = (t: (typeof tabs)[number]) => (
    <button
      key={t.v}
      type="button"
      className={cn(s.phx, t.v === view && s.on, t.right && s.phRight)}
      aria-current={t.v === view ? "page" : undefined}
      onClick={() => setView(t.v)}
    >
      {t.label}
      {t.n != null ? <span className={s.num}>{t.n}</span> : null}
    </button>
  );

  /* ── disegno ───────────────────────────────────────────────────────────── */
  // un solo «pronto» per la pagina: dati degli allievi e, col Gestionale, le cose da fare (il numero in «Da fare oggi»)
  const pageReady = Boolean(boot) && (!gestionale || todo !== null || todoFailed);
  const nFilters = filterCount(filters);
  const body = (() => {
    if (!boot) {
      if (failed)
        return (
          <div className={s.empty}>
            <b>Non siamo riusciti a caricare gli allievi</b>
            <span style={{ marginBottom: 16 }}>Controlla la connessione e riprova.</span>
            <Btn variant="secondary" onClick={reload}>
              Riprova
            </Btn>
          </div>
        );
      return null;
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
        return (
          <LateView
            items={late}
            decided={boot.lateDecided ?? []}
            order={order}
            openId={panel?.kind === "late" ? panel.id : null}
            onDetail={(c) => setPanel({ kind: "late", id: c.id })}
            onOpen={(id) => openStudent(id, "lessons")}
          />
        );
      case "ex":
        return <FormerView
            rows={former}
            order={order}
            openId={panel?.kind === "former" ? panel.userId : null}
            onHover={prefetchFormer}
            onOpen={(userId, assignName) => (asPage ? setPanel({ kind: "former", userId, assignName }) : openFormer(userId))}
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
              canSelect={canSelect}
              selected={selected}
              onToggle={toggle}
              onToggleAll={(ids) => setSelected(new Set(ids ?? []))}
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
      <div
        hidden={Boolean(profileId)}
        className={cn(backFromProfile && s.listWrap)}
        // la riga cliccata: il dialog cresce da lì e ci torna
        onClickCapture={(e) => (origin.current = (e.target as HTMLElement).closest<HTMLElement>("tr,button,[role=button]"))}
      >
      {/* UNO skeleton totale (testata compresa) e UN solo passaggio quando i dati ci sono TUTTI */}
      <Reveal ready={pageReady} skeleton={<StudentsSkeleton mem={skMem} />}>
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
        />
        {/* la chiave di accesso in vista, non più dietro i tre puntini (review 23/12/2026) */}
        {!affiliate && (
          <TipIconBtn
            label="Chiave di accesso"
            onPointerEnter={() => void prefetchInvite()}
            onClick={() => {
              void prefetchInvite();
              setPanel({ kind: "invite" });
            }}
          >
            <IcoKey size={20} />
          </TipIconBtn>
        )}
        <Btn variant="primary" className={s.headBtn} aria-label="Nuovo allievo" onClick={openNew}>
          <IcoPlus />
          <span className={s.label}>Nuovo allievo</span>
        </Btn>
      </div>

        {/* gerarchia del mobile: prima la cosa più importante, poi le fasi e le righe */}
        {boot && !query.trim() && !leadOnly ? <StudentsLead students={boot.students} order={order} onOpen={(id) => openStudent(id)} /> : null}

        <nav className={s.phases} aria-label="Fasi">
          {tabs.filter((t) => !t.right).map(phasePill)}
          {/* filtri veloci della Pratica: capsule-filtro accanto alle fasi, mai card (review 1b) */}
          {view === "pratica" && (quick.ready > 0 || quick.unpaid > 0 || leadOnly) ? <span aria-hidden className={s.qfSep} /> : null}
          {view === "pratica" && (quick.ready > 0 || leadOnly === "ready") ? (
            <QuickFilterPill label="Pronti per l'esame" n={quick.ready} on={leadOnly === "ready"} onToggle={() => setLeadOnly(leadOnly === "ready" ? null : "ready")} />
          ) : null}
          {view === "pratica" && (quick.unpaid > 0 || leadOnly === "unpaid") ? (
            <QuickFilterPill label="Guide da pagare" n={quick.unpaid} on={leadOnly === "unpaid"} onToggle={() => setLeadOnly(leadOnly === "unpaid" ? null : "unpaid")} />
          ) : null}
          {tabs.filter((t) => t.right).map(phasePill)}
        </nav>

        {/* la chiave cambia solo con la vista: sfuma il contenuto, mai la pagina */}
        <div key={view}>{body}</div>
      </Reveal>

      <div className={cn(s.bulk, selected.size > 0 && s.bulkOpen)} aria-hidden={selected.size === 0}>
        <button type="button" className={s.bulkX} aria-label="Togli la selezione" onClick={endSelection}>
          <CloseGlyph />
        </button>
        <span className={s.num}>{selectedList.length === 1 ? "1 selezionato" : `${selectedList.length} selezionati`}</span>
        {selectable.length > selected.size && (
          <button type="button" className={s.bulkBtn} onClick={() => setSelected(new Set(selectable.map((st) => st.id)))}>
            Tutti i {selectable.length}
          </button>
        )}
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

      {mounted?.startsWith("s:") && affiliate ? (
        <AffiliateDialog
          key={mounted}
          studentId={mounted.slice(2)}
          companyId={companyId}
          boot={boot}
          order={order}
          open={dialog === mounted}
          origin={origin.current}
          onClose={closeStudent}
          onExited={() => setMounted(null)}
        />
      ) : null}
      {mounted?.startsWith("s:") && !affiliate ? (
        <StudentDialog
          key={mounted}
          studentId={mounted.slice(2)}
          companyId={companyId}
          boot={boot}
          order={order}
          gestionale={gestionale}
          canWrite={company?.role === "admin"}
          open={dialog === mounted}
          origin={origin.current}
          onClose={closeStudent}
          onExited={() => setMounted(null)}
          onChanged={reload}
          onGiveGo={(person) => setGiveGo([person])}
          onBlockApp={(st) => setBlocking({ studentId: st.studentId, firstName: st.firstName, lastName: "", name: st.firstName })}
        />
      ) : null}
      {mounted?.startsWith("f:") ? (
        <FormerDialog key={mounted} userId={mounted.slice(2)} order={order} open={dialog === mounted} origin={origin.current} onClose={closeStudent} onExited={() => setMounted(null)} onChanged={reload} />
      ) : null}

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
