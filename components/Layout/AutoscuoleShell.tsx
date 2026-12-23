"use client";

import { loadInstructorColors } from "@/components/ui/instructor-colors-store";
import React from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { PrefetchKind } from "next/dist/client/components/router-reducer/router-reducer-types";
import {
  goToSection,
  mainReturn,
  rememberMain,
  restoreScroll,
  SECTION_IN_MS,
  SECTION_OUT_MS,
  sectionArrived,
  sectionKind,
  usePendingSection,
  useSettingsCover,
  COVER_OUT_MS,
  type SectionKind,
} from "@/lib/ui/section-nav";
import { SecondaryHeader } from "@/components/Layout/SecondaryHeader";
import { SettingsPageSkeleton } from "@/components/pages/Autoscuole/settings-v2/PaneSkeleton";
import { useLocale } from "next-intl";
import { useAtomValue, useSetAtom } from "jotai";
import { IconCheck, IconChevronDown, IconKey, IconMenu2, IconPlus, IconSchool, IconStar } from "@tabler/icons-react";

import { LineIcon } from "@/components/ui/line-icon";
import { NameAvatar } from "@/components/ui/name-avatar";
import { MENU_CARD, MENU_ITEM, MENU_SEPARATOR, MENU_TITLE, MENU_TRANSITION } from "@/components/ui/v2/menu";

import { companyAtom, companyListAtom, companyRefreshAtom } from "@/atoms/company.store";
import { userSessionAtom } from "@/atoms/user.store";
import { signOutUser } from "@/lib/actions/user.actions";
import { setActiveCompany } from "@/lib/actions/company.actions";
import { getSupportUnreadCount } from "@/lib/actions/support.actions";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/animate-ui/radix/dropdown-menu";
import { AutoscuoleNav } from "@/components/pages/Autoscuole/AutoscuoleNav";
import {
  NOVITA_ENTRIES,
  NovitaDialog,
  type NovitaEntryKey,
} from "@/components/Layout/NovitaDialog";
import { ComunicatoDialog } from "@/components/Layout/ComunicatoDialog";
import { AgendaPauseNewsDialog } from "@/components/Layout/news/AgendaPauseNewsDialog";
import { OwnerNotificationsBell } from "@/components/Layout/OwnerNotificationsBell";
import { FeedbackDialog } from "@/components/Layout/FeedbackDialog";
import { ExistingStudentsDialog } from "@/components/pages/Autoscuole/fascicolo/ExistingStudentsDialog";
import { existingStudentsChoice } from "@/lib/autoscuole/fascicolo/existing-students";
import {
  getServiceLimits,
  isAffiliateWithoutReglo,
  isAulaEnabled,
  isGestionaleEnabled,
  isSecretaryOnly,
  isServiceActive,
} from "@/lib/services";
import { isInstructor, isOwner } from "@/lib/autoscuole/roles";
import { crossfadeArrived, crossfadeTo, rememberAulaReturn } from "@/components/aula-v2/navigation";
import { ATTIVA_REGLO_URL } from "@/components/pages/Autoscuole/locked/locked-features";
import { LockedMenuItem } from "@/components/pages/Autoscuole/locked/LockedMenuItem";
import { cn } from "@/lib/utils";
import { StudentNameOrderProvider } from "@/components/pages/Autoscuole/student-name-order-context";

// Sezione "Novità" del menu utente (riattivata 2026-07-21).
const SHOW_NOVITA = true;

// Annuncio "Richieste agenda in pausa": compare una volta al primo accesso web
// (titolari/segretarie). Bumpando questa chiave si ri-mostra a tutti.
const AGENDA_PAUSE_NEWS_KEY = "reglo-news-seen:agenda-pausa-2026-07";

export function AutoscuoleShell({ children }: { children: React.ReactNode }) {
  const company = useAtomValue(companyAtom);
  const companyList = useAtomValue(companyListAtom);
  const setCompanyRefresh = useSetAtom(companyRefreshAtom);
  // i colori degli istruttori per i volti, una volta per autoscuola
  React.useEffect(() => {
    if (company?.id) loadInstructorColors(company.id);
  }, [company?.id]);
  const session = useAtomValue(userSessionAtom);
  const router = useRouter();
  const pathname = usePathname();
  const toast = useFeedbackToast();
  const searchParams = useSearchParams();
  // L'agenda è la landing (nessun ?tab) oltre che ?tab=agenda.
  const tabParam = searchParams.get("tab");
  const isAgenda = tabParam === "agenda" || (tabParam === null && /\/user\/autoscuole\/?$/.test(pathname ?? ""));
  // Sezioni secondarie: via la testata, resta solo «Fatto» (lib/ui/section-nav.ts).
  // Durante il passaggio comanda la sezione chiesta: la testata cambia al tocco.
  const locale = useLocale();
  const home = `/${locale}/user/autoscuole`;
  const search = searchParams.size ? `?${searchParams.toString()}` : "";
  const urlKind = sectionKind(pathname ?? "", search);
  const pendingSection = usePendingSection();
  const secondary = (pendingSection?.kind ?? urlKind) === "secondary";
  // Impostazioni: lo skeleton totale entra al tocco e copre il montaggio della pagina.
  const cover = useSettingsCover();
  const covered = cover !== null;
  const coveredRef = React.useRef(covered);
  coveredRef.current = covered;
  const mainRef = React.useRef<HTMLElement>(null);
  const shownKind = React.useRef<SectionKind>(urlKind);
  React.useLayoutEffect(() => {
    const arrived = sectionArrived(window.location.pathname, window.location.search);
    const changed = shownKind.current !== urlKind;
    shownKind.current = urlKind;
    if (arrived) {
      if (arrived.y) restoreScroll(arrived.y);
      else window.scrollTo(0, 0);
    }
    // solo opacità, sul contenitore: niente si rimonta e niente si sposta
    if ((arrived || changed) && !coveredRef.current)
      mainRef.current?.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: SECTION_IN_MS,
        easing: "cubic-bezier(0.2, 0, 0, 1)",
      });
  }, [pathname, search, urlKind]);
  // CTA nera nelle secondarie (globals.css): su <html> per pannelli e dialog, che stanno in un portale.
  React.useLayoutEffect(() => {
    document.documentElement.dataset.section = urlKind;
    return () => {
      delete document.documentElement.dataset.section;
    };
  }, [urlKind]);
  React.useEffect(() => {
    rememberMain(window.location.pathname, window.location.search);
  }, [pathname, search]);
  // «Fatto» deve tornare subito: la schermata di partenza è già pronta.
  React.useEffect(() => {
    if (urlKind === "secondary") router.prefetch(mainReturn(home).href, { kind: PrefetchKind.FULL });
  }, [urlKind, home, router]);
  // Le secondarie si scaricano appena ci si avvicina al menu: al tocco sono già lì.
  const warmSections = () => {
    for (const path of ["?tab=settings", "/ore-guida", "/assistenza"])
      router.prefetch(`${home}${path}`, { kind: PrefetchKind.FULL });
    router.prefetch(`${home}/utenti`);
    void import("@/components/pages/Autoscuole/AutoscuoleResourcesPage").catch(() => undefined);
  };
  const openSection = (path: string) => goToSection(router, `${home}${path}`);
  const done = () => {
    const back = mainReturn(home);
    goToSection(router, back.href, back.y);
  };
  const [agendaStoredMode, setAgendaStoredMode] = React.useState("instructor");
  React.useEffect(() => {
    if (!isAgenda) return;
    const stored = localStorage.getItem("reglo-agenda-mode") || "instructor";
    setAgendaStoredMode(stored);
    const handler = () => setAgendaStoredMode(localStorage.getItem("reglo-agenda-mode") || "instructor");
    window.addEventListener("storage", handler);
    // Also poll briefly to catch same-tab changes
    const interval = setInterval(handler, 300);
    return () => { window.removeEventListener("storage", handler); clearInterval(interval); };
  }, [isAgenda]);
  const isWideLayout = isAgenda && agendaStoredMode !== "classic";
  const [novitaEntry, setNovitaEntry] = React.useState<NovitaEntryKey | null>(null);
  const [comunicatoOpen, setComunicatoOpen] = React.useState(false);
  const [feedbackOpen, setFeedbackOpen] = React.useState(false);
  // Annuncio "Richieste agenda in pausa": null = chiuso, "splash" = auto-show al
  // login, "detail" = aperto dal menu Novità. L'auto-show scatta una volta sola
  // per dispositivo (localStorage).
  const [agendaNewsView, setAgendaNewsView] = React.useState<"splash" | "detail" | null>(null);
  React.useEffect(() => {
    if (!session) return;
    try {
      if (localStorage.getItem(AGENDA_PAUSE_NEWS_KEY)) return;
    } catch {
      return;
    }
    setAgendaNewsView("splash");
  }, [session]);
  const closeAgendaNews = React.useCallback(() => {
    try {
      localStorage.setItem(AGENDA_PAUSE_NEWS_KEY, "1");
    } catch {
      /* storage non disponibile: pazienza, si ri-mostra */
    }
    setAgendaNewsView(null);
  }, []);
  // Risposte del team Reglo non ancora lette: pallino sull'hamburger + conteggio
  // sulla voce "Centro assistenza". Si azzera aprendo la chat (mark-read server).
  const [supportUnread, setSupportUnread] = React.useState(0);
  React.useEffect(() => {
    if (!session) return;
    let active = true;
    const load = async () => {
      const res = await getSupportUnreadCount();
      if (active && res.success && res.data) setSupportUnread(res.data.unread);
    };
    void load();
    const interval = setInterval(() => void load(), 60_000);
    return () => {
      active = false;
      clearInterval(interval);
    };
    // pathname: rientrando dalla chat il badge si aggiorna subito.
  }, [session, pathname]);

  const handleCompanySwitch = React.useCallback(
    async (companyId: string) => {
      if (!company || companyId === company.id) return;
      const res = await setActiveCompany({ companyId });
      if (!res.success) {
        toast.error({
          description: res.message ?? "Impossibile cambiare autoscuola.",
        });
        return;
      }
      setCompanyRefresh(true);
      window.location.reload();
    },
    [company, toast, setCompanyRefresh],
  );

  const serviceActive = React.useMemo(
    () => isServiceActive(company?.services ?? null, "AUTOSCUOLE", true),
    [company?.services],
  );
  /**
   * Autoscuola consorziata che non ha (ancora) comprato Reglo: la shell è
   * quella di sempre — stesse tab, stessa campanella, stesso menu — e cambia
   * solo che alcune voci sono bloccate (REG-429). È l'unico caso in cui un
   * servizio spento non porta al cartello "Servizio non attivo".
   */
  const affiliateReduced = React.useMemo(
    () => isAffiliateWithoutReglo(company?.services ?? null),
    [company?.services],
  );
  const shellActive = serviceActive || affiliateReduced;
  // Modalità "solo Segretaria": nasconde le voci operative "guida" del menu.
  const secretaryOnly = React.useMemo(
    () => isSecretaryOnly(company?.services ?? null),
    [company?.services],
  );

  // REG-872 — «Come vuoi gestire gli allievi già iscritti?»: al titolare, a
  // modulo Gestionale acceso, finché la scelta manca (si fa una volta; dopo
  // solo dal backoffice). Chiuso senza scegliere torna al prossimo accesso
  // (sessionStorage), mai sopra l'annuncio delle novità.
  const asksExistingStudents = React.useMemo(
    () =>
      company?.role === "admin" &&
      isGestionaleEnabled(company.services ?? null) &&
      !affiliateReduced &&
      existingStudentsChoice(getServiceLimits(company.services ?? null, "AUTOSCUOLE") as Record<string, unknown>) === null,
    [company?.role, company?.services, affiliateReduced],
  );
  const existingStudentsKey = company ? `reglo-existing-students-later:${company.id}` : null;
  const [existingStudentsOpen, setExistingStudentsOpen] = React.useState(false);
  const [existingStudentsDone, setExistingStudentsDone] = React.useState(false);
  React.useEffect(() => {
    if (!session || !asksExistingStudents || existingStudentsDone || !existingStudentsKey) return;
    if (agendaNewsView !== null) return;
    try {
      if (sessionStorage.getItem(existingStudentsKey)) return;
    } catch {
      /* storage non disponibile: si chiede lo stesso */
    }
    setExistingStudentsOpen(true);
  }, [session, asksExistingStudents, existingStudentsDone, existingStudentsKey, agendaNewsView]);
  const closeExistingStudents = React.useCallback(
    (next: boolean) => {
      if (next) return;
      try {
        if (existingStudentsKey) sessionStorage.setItem(existingStudentsKey, "1");
      } catch {
        /* storage non disponibile: pazienza, si richiede */
      }
      setExistingStudentsOpen(false);
    },
    [existingStudentsKey],
  );

  // Reglo Aula: spazio a parte (non una tab), dal menu. Stesso gate delle
  // azioni (`lib/aula/access.ts`): `aulaEnabled` + titolare/istruttore.
  const aulaHref = `/${locale}/aula`;
  const aulaRole = company?.autoscuolaRole ?? null;
  const aulaVisible =
    !affiliateReduced &&
    isAulaEnabled(company?.services ?? null) &&
    (isOwner(aulaRole) || isInstructor(aulaRole));
  // Di ritorno da Aula: la pagina è montata, parte la dissolvenza incrociata.
  React.useEffect(() => {
    crossfadeArrived();
  }, []);

  return (
    <div data-section={urlKind} className="flex min-h-screen flex-col bg-white">
      {/* Testata 84 px — logo e autoscuola a sinistra, tab al centro, campanella e menu a destra.
          Nelle sezioni secondarie sopra c'è `SecondaryHeader`; la fascia nel flusso resta uguale. */}
      <header
        className={cn(
          "sticky top-0 z-30 h-16 w-full border-b bg-white transition-[border-color] duration-200 ease-v2 md:h-[84px]",
          secondary ? "border-transparent" : "border-line",
        )}
      >
        <SecondaryHeader shown={secondary} onDone={done} />
        <div
          aria-hidden={secondary}
          inert={secondary}
          className={cn(
            "transition-opacity duration-200 ease-v2",
            secondary && "pointer-events-none opacity-0",
            "mx-auto grid h-full max-w-[1440px] grid-cols-[1fr_auto] items-stretch px-4 md:grid-cols-[1fr_auto_1fr] lg:px-10",
          )}
        >
          {/* Logo */}
          <div className="flex items-center">
            <Link href="/user/autoscuole" className="flex items-center">
              <Image
                src="/images/nav/logo-reglo-tight.png"
                alt="Reglo"
                width={30}
                height={30}
                className="block h-[30px] w-[30px] object-contain"
              />
            </Link>
            {/* Nome dell'autoscuola → cambio autoscuola */}
            <DropdownMenu animateOnHover={false}>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="group ml-3.5 hidden h-[22px] max-w-[280px] cursor-pointer items-center gap-1 border-l border-line-strong pl-4 text-[16px] font-normal text-ink-2 transition-colors duration-200 ease-v2 hover:text-ink md:flex"
                >
                  <span className="truncate">{company?.name ?? "Autoscuola"}</span>
                  <IconChevronDown aria-hidden size={16} stroke={1.6} className="flex-none transition-transform duration-200 ease-v2 group-data-[state=open]:rotate-180" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="start"
                sideOffset={14}
                transition={MENU_TRANSITION}
                className={cn(MENU_CARD, "w-80 origin-top-left")}
              >
                <div className={MENU_TITLE}>Le tue autoscuole</div>
                {companyList.map((entry) => (
                  <DropdownMenuItem
                    key={entry.id}
                    onClick={() => handleCompanySwitch(entry.id)}
                    className={cn(MENU_ITEM, "h-14")}
                  >
                    <NameAvatar name={entry.name} src={entry.logoUrl} size={32} />
                    <span className={cn("flex-1 truncate text-left", entry.id === company?.id && "font-medium")}>
                      {entry.name}
                    </span>
                    {entry.id === company?.id && <IconCheck aria-hidden size={20} stroke={1.8} className="flex-none text-ink" />}
                  </DropdownMenuItem>
                ))}
                <DropdownMenuSeparator className={MENU_SEPARATOR} />
                <DropdownMenuItem className={MENU_ITEM} onClick={() => router.push("/select-company")}>
                  <IconPlus aria-hidden size={22} stroke={1.6} className="flex-none text-ink" />
                  <span className="flex-1 truncate text-left">Nuova autoscuola</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          {/* Tab centrali */}
          <div className="hidden items-stretch justify-center overflow-x-auto [scrollbar-width:none] md:flex">
            {shellActive && <AutoscuoleNav />}
          </div>

          {/* Campanella + menu */}
          <div className="flex items-center justify-end gap-3">
            {/* Campanella notifiche titolare (annullamenti allievi, consorzio) */}
            {shellActive && <OwnerNotificationsBell />}
            {/* Menu → sezioni secondarie.

                `modal={false}` non è un dettaglio: da modale, Radix mette
                `pointer-events: none` sul body e lascia vivo solo il proprio
                contenuto. I pannelli delle voci bloccate stanno in un portal
                FUORI dal menu, quindi non ricevevano né hover né click — il CTA
                "Attiva Reglo" era irraggiungibile (segnalato da Tiziano,
                REG-429). */}
            {session ? (
              <DropdownMenu
                modal={false}
                animateOnHover={false}
                onOpenChange={(open) => {
                  if (!open) return;
                  if (aulaVisible) router.prefetch(aulaHref);
                  warmSections();
                }}
              >
                <DropdownMenuTrigger asChild>
                  {/* Tondo della testata di Airbnb: hamburger + volto, filo che si scurisce col passaggio */}
                  <button
                    type="button"
                    className="relative flex h-10 shrink-0 cursor-pointer items-center gap-2.5 rounded-full bg-white pl-3.5 pr-1 shadow-[inset_0_0_0_1px_#dddddd] transition-[box-shadow,transform] duration-200 ease-v2 hover:shadow-[inset_0_0_0_1px_#dddddd,var(--shadow-v2-card)] active:scale-[0.97] data-[state=open]:shadow-[inset_0_0_0_1px_#dddddd,var(--shadow-v2-card)]"
                    aria-label="Menu"
                    onPointerEnter={warmSections}
                  >
                    <IconMenu2 aria-hidden size={18} stroke={1.8} className="text-ink" />
                    <NameAvatar name={company?.name} src={company?.logoUrl} size={32} />
                    {supportUnread > 0 && (
                      <span className="absolute right-0 top-0 h-2.5 w-2.5 rounded-full bg-ink ring-2 ring-white" />
                    )}
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="end"
                  sideOffset={10}
                  transition={MENU_TRANSITION}
                  className={cn(MENU_CARD, "w-[300px] origin-top-right")}
                >
                  {aulaVisible ? (
                    <>
                      <DropdownMenuItem
                        onSelect={() => {
                          rememberAulaReturn();
                          crossfadeTo(() => router.push(aulaHref));
                        }}
                        className={cn(MENU_ITEM, "font-medium")}
                      >
                        <IconSchool aria-hidden size={22} stroke={1.6} className="flex-none text-ink" />
                        <span>Reglo Aula</span>
                      </DropdownMenuItem>
                      <DropdownMenuSeparator className={MENU_SEPARATOR} />
                    </>
                  ) : null}
                  <DropdownMenuItem onClick={() => openSection("?tab=settings")} className={MENU_ITEM}>
                    <LineIcon name="sliders" size={22} />
                    <span>Impostazioni dell&apos;account</span>
                  </DropdownMenuItem>
                  {affiliateReduced ? (
                    <LockedMenuItem feature="utenti" icon={<LineIcon name="people" size={22} />} />
                  ) : (
                    <DropdownMenuItem onClick={() => openSection("/utenti")} className={MENU_ITEM}>
                      <LineIcon name="people" size={22} />
                      <span>Utenti</span>
                    </DropdownMenuItem>
                  )}
                  {/* "Chiave di accesso" esiste solo nella vista ridotta: la
                      funzione non c'è ancora nell'app, nel prototipo è una
                      voce bloccata e Tiziano ha chiesto di tenerla (25/09). */}
                  {affiliateReduced ? (
                    <LockedMenuItem feature="chiave" icon={<IconKey aria-hidden size={22} stroke={1.6} />} />
                  ) : null}
                  {!secretaryOnly &&
                    (affiliateReduced ? (
                      <LockedMenuItem feature="oreGuida" icon={<LineIcon name="clock" size={22} />} />
                    ) : (
                      <DropdownMenuItem onClick={() => openSection("/ore-guida")} className={MENU_ITEM}>
                        <LineIcon name="clock" size={22} />
                        <span>Ore guida</span>
                      </DropdownMenuItem>
                    ))}
                  {!secretaryOnly &&
                    (affiliateReduced ? (
                      <LockedMenuItem feature="comunicato" icon={<LineIcon name="bell" size={22} />} />
                    ) : (
                      <DropdownMenuItem onClick={() => setComunicatoOpen(true)} className={MENU_ITEM}>
                        <LineIcon name="bell" size={22} />
                        <span>Invia comunicato</span>
                      </DropdownMenuItem>
                    ))}
                  <DropdownMenuItem onClick={() => openSection("/assistenza")} className={MENU_ITEM}>
                    <LineIcon name="chatDots" size={22} />
                    <span className="flex-1 text-left">Centro assistenza</span>
                    {supportUnread > 0 && (
                      <span className="text-t-meta tabular-nums text-ink">
                        {supportUnread > 9 ? "9+" : supportUnread} da leggere
                      </span>
                    )}
                  </DropdownMenuItem>
                  {affiliateReduced ? (
                    <LockedMenuItem feature="feedback" icon={<IconStar aria-hidden size={22} stroke={1.6} />} />
                  ) : (
                    <DropdownMenuItem onClick={() => setFeedbackOpen(true)} className={MENU_ITEM}>
                      <IconStar aria-hidden size={22} stroke={1.6} className="flex-none text-ink" />
                      <span>Lascia un feedback</span>
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuSeparator className={MENU_SEPARATOR} />
                  {/*
                    Teaser di chiusura del menu. **Sono due, e si scambiano.**

                    Nel prototipo il referral sta in `sc-if oreUnlocked` e il
                    boost in `sc-if menuLocked`: chi Reglo non ce l'ha non vede
                    "guadagna il 10%" — che presuppone di essere già cliente —
                    ma l'invito a scoprire cosa si sta perdendo. Sostituirlo per
                    tutti toglierebbe il referral alle autoscuole clienti, che
                    nel prototipo lo tengono.
                  */}
                  {affiliateReduced ? (
                    <a
                      href={ATTIVA_REGLO_URL}
                      target="_blank"
                      rel="noreferrer"
                      className="flex cursor-pointer items-center justify-between gap-3.5 px-[18px] py-3 text-left transition-colors duration-200 ease-v2 hover:bg-tile"
                    >
                      <div className="min-w-0 flex-1 text-left">
                        <div className="text-t-row text-ink">Dai un boost all&apos;autoscuola!</div>
                        <div className="mt-0.5 text-[13px] leading-[18px] text-ink-2">
                          Agenda che si riempie da sola, zero telefonate. Guarda cosa ti stai perdendo.
                        </div>
                      </div>
                      <Image
                        src="/images/menu/dai-un-boost.png"
                        alt=""
                        width={64}
                        height={64}
                        className="size-16 shrink-0 self-center object-contain"
                      />
                    </a>
                  ) : (
                    <div className="flex cursor-default items-center justify-between gap-3 px-[18px] py-3 text-left">
                      <div className="min-w-0 flex-1 text-left">
                        <div className="text-t-row text-ink">Inizia a guadagnare</div>
                        <div className="mt-0.5 text-[13px] leading-[18px] text-ink-2">
                          Fai conoscere Reglo ad un&apos;altra autoscuola e ricevi il 10%.
                        </div>
                      </div>
                      <Image
                        src="/images/menu/inizia-guadagnare.png"
                        alt=""
                        width={64}
                        height={64}
                        className="size-16 shrink-0 object-contain"
                      />
                    </div>
                  )}
                  {/* Novità: elenco delle ultime uscite, la più recente in nero. */}
                  {SHOW_NOVITA && (
                    <>
                      <DropdownMenuSeparator className={MENU_SEPARATOR} />
                      <div className={MENU_TITLE}>Novità</div>
                      {NOVITA_ENTRIES.map((item) => (
                        <DropdownMenuItem
                          key={item.key}
                          onClick={() =>
                            item.key === "agenda-pausa" ? setAgendaNewsView("splash") : setNovitaEntry(item.key)
                          }
                          className={cn(MENU_ITEM, "h-auto min-h-10 py-2 text-[14px] leading-[18px]", !item.latest && "text-ink-2")}
                        >
                          <span className="text-left">{item.title}</span>
                        </DropdownMenuItem>
                      ))}
                    </>
                  )}
                  <DropdownMenuSeparator className={MENU_SEPARATOR} />
                  <DropdownMenuItem onClick={() => signOutUser()} className={MENU_ITEM}>
                    <LineIcon name="logout" size={22} />
                    <span>Esci</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
          </div>
        </div>
      </header>

      {/* Main content */}
      <main
        ref={mainRef}
        style={pendingSection && !covered ? { opacity: 0, transition: `opacity ${SECTION_OUT_MS}ms cubic-bezier(0.2, 0, 0, 1)` } : undefined}
        className={cn(
          "mx-auto flex w-full min-w-0 flex-1 flex-col gap-6 px-4 pt-5 pb-[calc(88px+env(safe-area-inset-bottom))] md:pt-6 md:pb-10 lg:gap-8 lg:px-10 lg:pt-8 lg:pb-12",
          // 13 = quanto la barra secondaria sporge dalla fascia nel flusso; 28 sotto il filo
          secondary && !pendingSection && "md:pt-[41px] lg:pt-[41px]",
          isWideLayout ? "max-w-[1920px]" : "max-w-[1440px]",
        )}
      >
        <StudentNameOrderProvider>{children}</StudentNameOrderProvider>
      </main>

      {cover ? (
        <div
          aria-hidden
          data-testid="settings-cover"
          className="fixed inset-0 z-[25] animate-[v2-reveal_110ms_cubic-bezier(0.2,0,0,1)_both]"
        >
          <div
            style={{
              opacity: cover.leaving ? 0 : 1,
              transition: `opacity ${COVER_OUT_MS}ms cubic-bezier(0.25,0.1,0.25,1)`,
              pointerEvents: cover.leaving ? "none" : undefined,
            }}
          >
            <SettingsPageSkeleton pane={cover.pane} />
          </div>
        </div>
      ) : null}

      {/* Tab bar in basso sotto md (design-system §8b) */}
      {shellActive && <AutoscuoleNav variant="bottom" hidden={secondary} />}

      {/* Dialog dal menu hamburger */}
      <NovitaDialog entry={novitaEntry} onClose={() => setNovitaEntry(null)} />
      <AgendaPauseNewsDialog
        open={agendaNewsView !== null}
        startWith={agendaNewsView ?? "splash"}
        onClose={closeAgendaNews}
      />
      <ComunicatoDialog open={comunicatoOpen} onOpenChange={setComunicatoOpen} />
      <FeedbackDialog open={feedbackOpen} onOpenChange={setFeedbackOpen} />
      {asksExistingStudents ? (
        <ExistingStudentsDialog
          open={existingStudentsOpen && !existingStudentsDone}
          onOpenChange={closeExistingStudents}
          onChosen={() => {
            setExistingStudentsDone(true);
            setExistingStudentsOpen(false);
          }}
        />
      ) : null}
    </div>
  );
}
