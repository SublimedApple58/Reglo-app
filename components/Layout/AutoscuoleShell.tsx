"use client";

import React from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { useLocale } from "next-intl";
import { useAtomValue, useSetAtom } from "jotai";
import { Plus, Check, Menu } from "lucide-react";

// Icone del menu hamburger 1:1 dal proto (user-menu-dropdown)
import {
  BellProtoIcon,
  ClockProtoIcon,
  KeyProtoIcon,
  GearProtoIcon,
  HelpCircleProtoIcon,
  LogoutProtoIcon,
  StarProtoIcon,
  UserProtoIcon,
  UsersProtoIcon,
} from "@/components/ui/proto-icons";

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
import { enterSpace, prefetchFull, spaceArrived } from "@/components/Layout/space-transition";
import { LoadingDots } from "@/components/ui/loading-dots";
import { ATTIVA_REGLO_URL } from "@/components/pages/Autoscuole/locked/locked-features";
import { LockedMenuItem } from "@/components/pages/Autoscuole/locked/LockedMenuItem";
import { cn } from "@/lib/utils";
import { StudentNameOrderProvider } from "@/components/pages/Autoscuole/student-name-order-context";

// Sezione "Novità" del menu utente (riattivata 2026-07-21).
const SHOW_NOVITA = true;

// Annuncio "Richieste agenda in pausa": compare una volta al primo accesso web
// (titolari/segretarie). Bumpando questa chiave si ri-mostra a tutti.
const AGENDA_PAUSE_NEWS_KEY = "reglo-news-seen:agenda-pausa-2026-07";

function companyInitials(name: string | null | undefined) {
  const trimmed = (name ?? "").trim();
  if (!trimmed) return "R";
  const words = trimmed.split(/\s+/).filter(Boolean);
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[words.length - 1][0]).toUpperCase();
}

export function AutoscuoleShell({ children }: { children: React.ReactNode }) {
  const company = useAtomValue(companyAtom);
  const companyList = useAtomValue(companyListAtom);
  const setCompanyRefresh = useSetAtom(companyRefreshAtom);
  const session = useAtomValue(userSessionAtom);
  const router = useRouter();
  const pathname = usePathname();
  const toast = useFeedbackToast();
  const searchParams = useSearchParams();
  // L'agenda è la landing (nessun ?tab) oltre che ?tab=agenda.
  const tabParam = searchParams.get("tab");
  const isAgenda = tabParam === "agenda" || (tabParam === null && /\/user\/autoscuole\/?$/.test(pathname ?? ""));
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

  const initials = companyInitials(company?.name);

  // Reglo Aula: spazio a parte (non una tab), dal menu. Stesso gate delle
  // azioni (`lib/aula/access.ts`): `aulaEnabled` + titolare/istruttore.
  const locale = useLocale();
  const aulaHref = `/${locale}/aula`;
  const aulaRole = company?.autoscuolaRole ?? null;
  const aulaVisible =
    !affiliateReduced &&
    isAulaEnabled(company?.services ?? null) &&
    (isOwner(aulaRole) || isInstructor(aulaRole));
  const menuButtonRef = React.useRef<HTMLButtonElement>(null);
  // «Reglo Aula» toccata: puntini sulla voce finché Aula non è tutta pronta.
  const [aulaLoading, setAulaLoading] = React.useState(false);
  // Di ritorno da Aula: a pagina piena il pannello si richiude nel menu.
  React.useEffect(() => {
    void spaceArrived(menuButtonRef.current);
  }, []);

  return (
    <div className="flex min-h-screen flex-col bg-white">
      {/* Top nav 84px — logo sx, tri-tab centrale, avatar + hamburger dx */}
      <header className="sticky top-0 z-30 h-16 w-full border-b border-border bg-[#f7f7f7] md:h-[84px]">
        <div className="mx-auto grid h-full max-w-[1440px] grid-cols-[1fr_auto] items-stretch px-4 md:grid-cols-[1fr_auto_1fr] lg:px-10">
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
          </div>

          {/* Tab centrali */}
          <div className="hidden items-stretch justify-center overflow-x-auto [scrollbar-width:none] md:flex">
            {shellActive && <AutoscuoleNav />}
          </div>

          {/* Avatar sede + hamburger */}
          <div className="flex items-center justify-end gap-2.5">
            {/* Campanella notifiche titolare (annullamenti allievi) */}
            {shellActive && <OwnerNotificationsBell />}
            {/* Avatar → switcher autoscuola */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="flex h-[38px] w-[38px] shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-full bg-navy-900 transition-opacity hover:opacity-90"
                >
                  {company?.logoUrl ? (
                    <Image
                      src={company.logoUrl}
                      alt={company.name ?? "Autoscuola"}
                      width={38}
                      height={38}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <span className="text-sm font-bold tracking-[-0.5px] text-white">{initials}</span>
                  )}
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                sideOffset={10}
                className="w-72 rounded-2xl border-border p-4 text-center shadow-dropdown"
              >
                <div className="mx-auto mb-2.5 flex h-16 w-16 items-center justify-center overflow-hidden rounded-full bg-navy-900">
                  {company?.logoUrl ? (
                    <Image
                      src={company.logoUrl}
                      alt={company.name ?? "Autoscuola"}
                      width={64}
                      height={64}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <span className="text-xl font-bold tracking-[-0.5px] text-white">{initials}</span>
                  )}
                </div>
                <div className="mb-3 text-[17px] font-semibold text-foreground">
                  {company?.name ?? "Reglo"}
                </div>
                <div className="-mx-2 mb-3 border-t border-[#ededed]" />
                <div className="mb-2 text-left text-[11px] font-semibold uppercase tracking-[0.4px] text-[#929292]">
                  Le tue autoscuole
                </div>
                <div className="flex flex-col gap-1">
                  {companyList.map((entry) => (
                    <DropdownMenuItem
                      key={entry.id}
                      onClick={() => handleCompanySwitch(entry.id)}
                      className="cursor-pointer gap-3 rounded-xl p-2"
                    >
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-navy-900">
                        {entry.logoUrl ? (
                          <Image
                            src={entry.logoUrl}
                            alt={entry.name}
                            width={36}
                            height={36}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <span className="text-xs font-bold text-white">
                            {companyInitials(entry.name)}
                          </span>
                        )}
                      </div>
                      <span className="flex-1 truncate text-left text-sm font-medium">
                        {entry.name}
                      </span>
                      {entry.id === company?.id && <Check className="h-4 w-4 text-foreground" />}
                    </DropdownMenuItem>
                  ))}
                  <DropdownMenuItem
                    className="cursor-pointer gap-3 rounded-xl p-2"
                    onClick={() => router.push("/select-company")}
                  >
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-dashed border-[#c1c1c1] bg-white">
                      <Plus className="h-4 w-4 text-foreground" />
                    </div>
                    <span className="flex-1 truncate text-left text-sm font-medium text-muted-foreground">
                      Nuova autoscuola
                    </span>
                  </DropdownMenuItem>
                </div>
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Hamburger → menu sezioni secondarie.

                `modal={false}` non è un dettaglio: da modale, Radix mette
                `pointer-events: none` sul body e lascia vivo solo il proprio
                contenuto. I pannelli delle voci bloccate stanno in un portal
                FUORI dal menu, quindi non ricevevano né hover né click — il CTA
                "Attiva Reglo" era irraggiungibile (segnalato da Tiziano,
                REG-429). */}
            {session ? (
              <DropdownMenu
                modal={false}
                onOpenChange={(open) => {
                  if (open && aulaVisible) prefetchFull(router, aulaHref);
                }}
              >
                <DropdownMenuTrigger asChild>
                  <button
                    ref={menuButtonRef}
                    type="button"
                    className="relative flex h-[38px] w-[38px] shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#f0f0f0] transition-colors hover:bg-[#e6e6e6]"
                    aria-label="Menu"
                  >
                    <Menu className="h-[17px] w-[17px] text-foreground" strokeWidth={1.9} />
                    {supportUnread > 0 && (
                      <span className="absolute -right-px -top-px h-2.5 w-2.5 rounded-full border-2 border-white bg-[#c13515]" />
                    )}
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="end"
                  sideOffset={10}
                  className="w-72 rounded-2xl border-border p-2 shadow-dropdown"
                >
                  {aulaVisible ? (
                    <>
                      <DropdownMenuItem
                        onSelect={(e) => {
                          // Il menu resta aperto coi puntini sulla voce mentre Aula si carica.
                          e.preventDefault();
                          if (aulaLoading) return;
                          setAulaLoading(true);
                          void enterSpace(e.currentTarget as Element, () => router.push(aulaHref));
                        }}
                        className="relative cursor-pointer rounded-xl px-3 py-2"
                      >
                        {/* Al tocco il contenuto sfuma via e i puntini entrano al
                            centro (150 ms): la voce non cambia misura. */}
                        <span
                          className={cn(
                            "flex items-center gap-3 transition-opacity duration-150 ease-out",
                            aulaLoading && "opacity-0",
                          )}
                        >
                          <Image
                            src="/images/nav/aula-3d.png"
                            alt=""
                            width={28}
                            height={28}
                            className="-my-0.5 block h-7 w-7 object-contain"
                          />
                          <span className="text-[15px] font-medium">Reglo Aula</span>
                        </span>
                        {aulaLoading ? (
                          <span className="pointer-events-none absolute inset-0 grid place-items-center text-foreground animate-[fade-in-150_150ms_ease-out_both]">
                            <LoadingDots />
                          </span>
                        ) : null}
                      </DropdownMenuItem>
                      <DropdownMenuSeparator className="my-2 bg-[#ededed]" />
                    </>
                  ) : null}
                  <DropdownMenuItem
                    onClick={() => router.push("/user/autoscuole/area-personale")}
                    className="cursor-pointer gap-3 rounded-xl px-3 py-2.5"
                  >
                    <UserProtoIcon className="h-[18px] w-[18px]" strokeWidth={1.8} />
                    <span className="text-[15px] font-medium">Area personale</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => router.push("/user/autoscuole?tab=settings")}
                    className="cursor-pointer gap-3 rounded-xl px-3 py-2.5"
                  >
                    <GearProtoIcon className="h-[18px] w-[18px]" strokeWidth={1.8} />
                    <span className="text-[15px] font-medium">Impostazioni dell&apos;account</span>
                  </DropdownMenuItem>
                  {affiliateReduced ? (
                    <LockedMenuItem
                      feature="utenti"
                      icon={<UsersProtoIcon className="h-[18px] w-[18px]" strokeWidth={1.8} />}
                    />
                  ) : (
                    <DropdownMenuItem
                      onClick={() => router.push("/admin/users")}
                      className="cursor-pointer gap-3 rounded-xl px-3 py-2.5"
                    >
                      <UsersProtoIcon className="h-[18px] w-[18px]" strokeWidth={1.8} />
                      <span className="text-[15px] font-medium">Utenti</span>
                    </DropdownMenuItem>
                  )}
                  {/* "Chiave di accesso" esiste solo nella vista ridotta: la
                      funzione non c'è ancora nell'app, nel prototipo è una
                      voce bloccata e Tiziano ha chiesto di tenerla (25/09). */}
                  {affiliateReduced ? (
                    <LockedMenuItem
                      feature="chiave"
                      icon={<KeyProtoIcon className="h-[18px] w-[18px]" strokeWidth={1.8} />}
                    />
                  ) : null}
                  {!secretaryOnly &&
                    (affiliateReduced ? (
                      <LockedMenuItem
                        feature="oreGuida"
                        icon={<ClockProtoIcon className="h-[18px] w-[18px]" strokeWidth={1.8} />}
                      />
                    ) : (
                      <DropdownMenuItem
                        onClick={() => router.push("/user/autoscuole/ore-guida")}
                        className="cursor-pointer gap-3 rounded-xl px-3 py-2.5"
                      >
                        <ClockProtoIcon className="h-[18px] w-[18px]" strokeWidth={1.8} />
                        <span className="text-[15px] font-medium">Ore guida</span>
                      </DropdownMenuItem>
                    ))}
                  {!secretaryOnly &&
                    (affiliateReduced ? (
                      <LockedMenuItem
                        feature="comunicato"
                        icon={<BellProtoIcon className="h-[18px] w-[18px]" strokeWidth={1.8} />}
                      />
                    ) : (
                      <DropdownMenuItem
                        onClick={() => setComunicatoOpen(true)}
                        className="cursor-pointer gap-3 rounded-xl px-3 py-2.5"
                      >
                        <BellProtoIcon className="h-[18px] w-[18px]" strokeWidth={1.8} />
                        <span className="text-[15px] font-medium">Invia comunicato</span>
                      </DropdownMenuItem>
                    ))}
                  <DropdownMenuItem
                    onClick={() => router.push("/user/autoscuole/assistenza")}
                    className="cursor-pointer gap-3 rounded-xl px-3 py-2.5"
                  >
                    <HelpCircleProtoIcon className="h-[18px] w-[18px]" />
                    <span className="text-[15px] font-medium">Centro assistenza</span>
                    {supportUnread > 0 && (
                      <span className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-[#c13515] px-1.5 text-[11px] font-bold text-white">
                        {supportUnread > 9 ? "9+" : supportUnread}
                      </span>
                    )}
                  </DropdownMenuItem>
                  {affiliateReduced ? (
                    <LockedMenuItem
                      feature="feedback"
                      icon={<StarProtoIcon className="h-[18px] w-[18px]" strokeWidth={1.8} />}
                    />
                  ) : (
                    <DropdownMenuItem
                      onClick={() => setFeedbackOpen(true)}
                      className="cursor-pointer gap-3 rounded-xl px-3 py-2.5"
                    >
                      <StarProtoIcon className="h-[18px] w-[18px]" strokeWidth={1.8} />
                      <span className="text-[15px] font-medium">Lascia un feedback</span>
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuSeparator className="my-2 bg-[#ededed]" />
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
                      className="flex cursor-pointer items-center justify-between gap-3.5 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-[#f7f7f7]"
                    >
                      <div className="min-w-0 flex-1 text-left">
                        <div className="mb-1 whitespace-nowrap text-[15px] font-bold text-foreground">
                          Dai un boost all&apos;autoscuola!
                        </div>
                        <div className="text-[12.5px] font-medium leading-[1.45] text-[#6a6a6a]">
                          Agenda che si riempie da sola, zero telefonate. Guarda cosa ti stai
                          perdendo.
                        </div>
                      </div>
                      <Image
                        src="/images/menu/dai-un-boost.png"
                        alt=""
                        width={72}
                        height={72}
                        className="h-[72px] w-[72px] shrink-0 self-center object-contain"
                      />
                    </a>
                  ) : (
                    <div className="flex cursor-default items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left">
                      <div className="min-w-0 flex-1 text-left">
                        <div className="mb-0.5 text-[15px] font-bold text-foreground">
                          Inizia a guadagnare
                        </div>
                        <div className="text-[12.5px] font-medium leading-snug text-[#6a6a6a]">
                          Fai conoscere Reglo ad un&apos;altra autoscuola e ricevi il 10%.
                        </div>
                      </div>
                      <Image
                        src="/images/menu/inizia-guadagnare.png"
                        alt=""
                        width={64}
                        height={64}
                        className="h-16 w-16 shrink-0 object-contain"
                      />
                    </div>
                  )}
                  {/* Novità: timeline changelog — nascosta temporaneamente (2026-07-12,
                      richiesta utente); per riattivarla rimetti SHOW_NOVITA a true. */}
                  {SHOW_NOVITA && (
                  <>
                  <DropdownMenuSeparator className="my-2 bg-[#ededed]" />
                  <div className="px-3 pb-1 pt-1.5">
                    <div className="mb-2.5 text-left text-[13px] font-semibold tracking-[0.2px] text-[#929292]">
                      Novità
                    </div>
                    <div className="relative flex flex-col">
                      <div className="absolute bottom-[15px] left-[6px] top-[15px] w-0 border-l-[1.5px] border-dotted border-[#d4d4d4]" />
                      {NOVITA_ENTRIES.map((item) => (
                        <DropdownMenuItem
                          key={item.key}
                          onClick={() =>
                            item.key === "agenda-pausa"
                              ? setAgendaNewsView("splash")
                              : setNovitaEntry(item.key)
                          }
                          className="-mx-1.5 flex cursor-pointer items-start gap-3 rounded-[9px] px-1.5 py-[7px]"
                        >
                          <span
                            className={cn(
                              "relative z-[1] mt-0.5 h-[13px] w-[13px] shrink-0 rounded-full border-2",
                              item.latest
                                ? "border-navy-900 bg-[#f0f0f0]"
                                : "border-[#c4c4c4] bg-white",
                            )}
                          />
                          <span className="text-left text-[14px] font-semibold leading-tight text-foreground">
                            {item.title}
                          </span>
                        </DropdownMenuItem>
                      ))}
                    </div>
                  </div>
                  </>
                  )}
                  <DropdownMenuSeparator className="my-2 bg-[#ededed]" />
                  <DropdownMenuItem
                    onClick={() => signOutUser()}
                    className="cursor-pointer gap-3 rounded-xl px-3 py-2.5"
                  >
                    <LogoutProtoIcon className="h-[18px] w-[18px]" strokeWidth={1.8} />
                    <span className="text-[15px] font-medium">Esci</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
          </div>
        </div>
      </header>

      {/* Main content */}
      <main className={`mx-auto flex w-full min-w-0 flex-1 flex-col gap-6 px-4 pt-5 pb-[calc(88px+env(safe-area-inset-bottom))] md:pt-6 md:pb-10 lg:gap-8 lg:px-10 lg:pt-8 lg:pb-12 ${isWideLayout ? "max-w-[1920px]" : "max-w-[1440px]"}`}>
        <StudentNameOrderProvider>{children}</StudentNameOrderProvider>
      </main>

      {/* Tab bar in basso sotto md (design-system §8b) */}
      {shellActive && <AutoscuoleNav variant="bottom" />}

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
