"use client";

import React from "react";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { useLocale } from "next-intl";
import { useAtomValue } from "jotai";

import { companyAtom } from "@/atoms/company.store";
import {
  isAffiliateWithoutReglo,
  isConsortium,
  isConsorzioAffiliate,
  isGestionaleEnabled,
  isSecretaryOnly,
} from "@/lib/services";
import { LockedSection, LOCKED_SECTIONS } from "./locked/LockedSection";
import { AffiliateAgendaPage } from "./locked/AffiliateAgendaPage";
import { AllieviLockedCard } from "./locked/SectionLockedCards";
import { AgendaSkeleton } from "@/components/agenda-v3/AgendaSkeleton";
import { prefetchAgenda } from "@/components/agenda-v3/agenda-cache";
import { prefetchStudents } from "@/components/students-v2/students-cache";
import { SettingsPageSkeleton } from "./settings-v2/PaneSkeleton";
import { SkList, SkText } from "@/components/ui/skeleton-v2";
import { StudentsPageSkeleton } from "@/components/students-v2/views";
import { SeduteEsamePage } from "./portale/SeduteEsamePage";

/** Pagine di prima e del consorzio, mentre arriva il codice: titolo e lo skeleton di tutte le liste. */
function PageSkeleton() {
  return (
    <div aria-busy className="page-in-shell">
      <SkText w={180} line={38} h={24} />
      <SkList className="!mt-[calc(var(--sp-controls)-var(--row-inset))]" n={8} />
    </div>
  );
}

const AutoscuoleStudentsPage = dynamic(
  () =>
    import("./AutoscuoleStudentsPage").then((module) => ({
      default: module.AutoscuoleStudentsPage,
    })),
  { loading: () => <PageSkeleton /> },
);
const AutoscuoleAgendaPage = dynamic(
  () =>
    import("./AutoscuoleAgendaPage").then((module) => ({
      default: module.AutoscuoleAgendaPage,
    })),
  { loading: () => <PageSkeleton /> },
);
// Agenda v3 (piano plans/ui/002-agenda-v3.md): la predefinita per le autoscuole.
// Consorzi e affiliate col selettore «Consorzio» restano sull'Agenda di prima
// (colonne per veicolo, guide delle affiliate); `?v3=0` la riapre a chiunque.
const AgendaV3Page = dynamic(
  () => import("@/components/agenda-v3/AgendaV3Page").then((module) => ({ default: module.AgendaV3Page })),
  // lo skeleton compare subito, con la stessa impalcatura della griglia
  { ssr: false, loading: () => <AgendaSkeleton /> },
);
// Allievi v2 (piano plans/ui/003-allievi-v2.md): la predefinita, con lo stesso
// interruttore dell'Agenda v3 (Tiziano, 20/12/2026). Consorzi e consorziate con Reglo restano
// sulla pagina di prima; le consorziate senza Reglo hanno la vista ridotta v2;
// `?v2=0` riapre la vecchia a chiunque. La scheda allievo
// (`?student=`, `&pane=` per Guide, Fascicolo e Quiz) è nuova; `?new=1` apre il
// foglio «Nuovo allievo» (fase 6).
const StudentsV2Page = dynamic(
  () => import("@/components/students-v2/StudentsV2Page").then((module) => ({ default: module.StudentsV2Page })),
  { ssr: false, loading: () => <StudentsPageSkeleton /> },
);
const AutoscuoleResourcesPage = dynamic(
  () =>
    import("./AutoscuoleResourcesPage").then((module) => ({
      default: module.AutoscuoleResourcesPage,
    })),
  { loading: () => <SettingsPageSkeleton /> },
);
const ConsorzioSchoolsPage = dynamic(
  () =>
    import("../Consorzio/ConsorzioSchoolsPage").then((module) => ({
      default: module.ConsorzioSchoolsPage,
    })),
  { loading: () => <PageSkeleton /> },
);
const ConsorzioBillingPage = dynamic(
  () =>
    import("../Consorzio/ConsorzioBillingPage").then((module) => ({
      default: module.ConsorzioBillingPage,
    })),
  { loading: () => <PageSkeleton /> },
);

// Redesign 2026-07: la Dashboard è stata ritirata — l'Agenda è la landing
// (nessun ?tab). Configurazione/Pagamenti vivono nel menu hamburger della
// shell. Il tab "Rinnovi" (teaser) è stato tolto: ?tab=rinnovi dei vecchi
// link torna all'Agenda.
type AutoscuoleTabKey =
  | "students"
  | "agenda"
  | "settings"
  | "scuole"
  | "fatturazione"
  | "sedute";

const TAB_KEYS: AutoscuoleTabKey[] = [
  "students",
  "agenda",
  "settings",
  "scuole",
  "fatturazione",
  "sedute",
];

// Tab esclusive di una modalità: "scuole"/"fatturazione" esistono solo per il
// consorzio; allievi/segretaria non esistono per il consorzio.
const CONSORTIUM_ONLY_TABS: AutoscuoleTabKey[] = ["scuole", "fatturazione"];
const AUTOSCUOLA_ONLY_TABS: AutoscuoleTabKey[] = ["students", "sedute"];

/**
 * REG-780: la vecchia pagina «Pagamenti» (Stripe, prezzi, tabella in euro) è
 * ritirata. Chi arriva da un vecchio link `?tab=payments` finisce su
 * Impostazioni → Prenotazioni e allievi → Crediti e annullamenti.
 */
const PAYMENTS_REDIRECT = "?tab=settings&pane=bookings&sub=crediti";

function normalizeTab(value: string | null): AutoscuoleTabKey {
  if (!value) return "agenda";
  if (value === "disponibilita") return "settings";
  return (TAB_KEYS as string[]).includes(value) ? (value as AutoscuoleTabKey) : "agenda";
}

export function AutoscuoleTabsPage() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const locale = useLocale();
  const company = useAtomValue(companyAtom);
  const secretaryOnly = isSecretaryOnly(company?.services ?? null);
  const consortium = isConsortium(company?.services ?? null);
  // Consorziata senza Reglo: le sezioni non comprate mostrano la card del
  // lucchetto invece del contenuto (REG-429). L'Agenda è l'eccezione: in scope
  // Consorzio serve a mandare richieste di guida, ed è roba da **titolare** —
  // gli altri membri vedono la card. Il server lo ripete comunque
  // (`requireAffiliateOwner`): questo qui è solo l'interfaccia.
  const affiliateReduced = isAffiliateWithoutReglo(company?.services ?? null);
  const affiliateOwner = affiliateReduced && company?.role === "admin";
  // Consorziata che Reglo **ce l'ha** (Fase 8): l'app è quella di sempre, in
  // più ha lo scope Consorzio per chiedere guide. Il segmented vive nella
  // toolbar dell'agenda vera, lo stato qui: le due viste sono componenti
  // diversi e devono condividerlo.
  const affiliateWithReglo =
    !affiliateReduced &&
    isConsorzioAffiliate(company?.services ?? null) &&
    company?.role === "admin";
  const [agendaScope, setAgendaScope] = React.useState<"consorzio" | "autoscuola">(
    "autoscuola",
  );

  const initialTab = React.useMemo(
    () => normalizeTab(searchParams.get("tab")),
    [searchParams],
  );
  const [activeTab, setActiveTab] = React.useState<AutoscuoleTabKey>(initialTab);

  // Agenda v3: i dati partono al primo disegno del guscio, in parallelo al
  // codice dell'Agenda (prima partivano solo dopo, e in coda alle server action).
  const agendaV3 =
    !consortium && !affiliateWithReglo && !affiliateReduced && searchParams.get("v3") !== "0";
  if (agendaV3 && activeTab === "agenda") prefetchAgenda();
  // stesso interruttore dell'Agenda v3: predefinita, `?v2=0` torna alla pagina di prima
  const studentsV2 =
    !consortium &&
    !affiliateWithReglo &&
    !affiliateReduced &&
    searchParams.get("v2") !== "0";
  // consorziata senza Reglo: la lista nuova in vista ridotta, predefinita anche
  // lei (Tiziano, 20/12/2026); `?v2=0` riapre la pagina di prima
  const affiliateV2 = affiliateReduced && searchParams.get("v2") !== "0";
  if ((studentsV2 || affiliateV2) && activeTab === "students") {
    prefetchStudents(company?.id, studentsV2 && isGestionaleEnabled(company?.services ?? null), affiliateV2);
  }

  React.useEffect(() => {
    const tab = normalizeTab(searchParams.get("tab"));
    setActiveTab(tab);
  }, [searchParams]);

  // ?tab= sconosciuto (es. "rinnovi" da un vecchio link): pulisce l'URL così
  // la nav evidenzia l'Agenda, che è quella mostrata.
  React.useEffect(() => {
    const raw = searchParams.get("tab");
    if (raw === "payments") {
      router.replace(`/${locale}/user/autoscuole${PAYMENTS_REDIRECT}`);
    } else if (raw && raw !== "disponibilita" && !(TAB_KEYS as string[]).includes(raw)) {
      router.replace(`/${locale}/user/autoscuole`);
    }
  }, [searchParams, router, locale]);

  // La card degli Allievi si vede una volta per visita: dopo "Prova" si resta
  // sulle anagrafiche finché si cambia tab.
  const [allieviProvato, setAllieviProvato] = React.useState(false);
  React.useEffect(() => {
    if (activeTab !== "students") setAllieviProvato(false);
  }, [activeTab]);


  // Modalità "solo Segretaria": le tab dell'autoscuola (agenda/allievi/…) non
  // esistono — reindirizza alla pagina Segretaria. Le Impostazioni restano
  // accessibili (mostreranno solo il pane Segretaria).
  React.useEffect(() => {
    if (secretaryOnly && activeTab !== "settings") {
      router.replace(`/${locale}/user/autoscuole/voice`);
    }
  }, [secretaryOnly, activeTab, router, locale]);

  // Le tab valgono solo nella modalità giusta: fuori modalità → Agenda.
  React.useEffect(() => {
    const wrongMode = consortium
      ? AUTOSCUOLA_ONLY_TABS.includes(activeTab)
      : CONSORTIUM_ONLY_TABS.includes(activeTab);
    if (wrongMode) {
      router.replace(`/${locale}/user/autoscuole?tab=agenda`);
    }
  }, [consortium, activeTab, router, locale]);

  React.useEffect(() => {
    const preloaders: Record<AutoscuoleTabKey, Array<() => Promise<unknown>>> = {
      students: [() => import("./AutoscuoleAgendaPage")],
      agenda: [
        () => import("./AutoscuoleStudentsPage"),
        () => import("./AutoscuoleResourcesPage"),
      ],
      settings: [() => import("./AutoscuoleAgendaPage")],
      scuole: [() => import("./AutoscuoleAgendaPage")],
      fatturazione: [() => import("./AutoscuoleAgendaPage")],
      sedute: [() => import("./AutoscuoleAgendaPage")],
    };

    const runPrefetch = () => {
      const next = preloaders[activeTab] ?? [];
      next.forEach((loader) => {
        loader().catch(() => undefined);
      });
    };

    if (typeof window === "undefined") return;
    const w = window as Window & {
      requestIdleCallback?: (callback: () => void) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof w.requestIdleCallback === "function") {
      const id = w.requestIdleCallback(runPrefetch);
      return () => {
        if (typeof w.cancelIdleCallback === "function") {
          w.cancelIdleCallback(id);
        }
      };
    }

    const timeout = window.setTimeout(runPrefetch, 250);
    return () => window.clearTimeout(timeout);
  }, [activeTab]);

  // Modalità "solo Segretaria": tutto ciò che non è "settings" reindirizza a
  // /voice (effetto sopra) — mostra un placeholder mentre avviene.
  if (secretaryOnly && activeTab !== "settings") {
    return <PageSkeleton />;
  }

  return (
    <div className="w-full">
      {activeTab === "students" ? (
        affiliateReduced ? (
          // Come nel prototipo: sotto c'è la pagina Allievi VERA (in modalità
          // ridotta, allievi del consorzio taggati con questa scuola), sfocata,
          // e sopra la card. "Prova" toglie la card e la pagina si usa davvero
          // — senza un allievo in elenco non si può chiedere una guida.
          <div className="relative">
            <div
              className={allieviProvato ? undefined : "pointer-events-none select-none blur-[3px]"}
              aria-hidden={allieviProvato ? undefined : true}
            >
              {affiliateV2 ? <StudentsV2Page affiliate /> : <AutoscuoleStudentsPage tabs={null} affiliate />}
            </div>
            {!allieviProvato && (
              <div className="fixed inset-x-0 bottom-0 top-[84px] z-30 overflow-y-auto px-4 py-6">
                <AllieviLockedCard onProva={() => setAllieviProvato(true)} />
              </div>
            )}
          </div>
        ) : studentsV2 ? (
          <StudentsV2Page />
        ) : (
          <AutoscuoleStudentsPage tabs={null} />
        )
      ) : null}
      {activeTab === "agenda" ? (
        affiliateReduced ? (
          affiliateOwner ? (
            <AffiliateAgendaPage />
          ) : (
            <LockedSection {...LOCKED_SECTIONS.agenda} preview="agenda" />
          )
        ) : affiliateWithReglo && agendaScope === "consorzio" ? (
          <AffiliateAgendaPage scope={agendaScope} onScope={setAgendaScope} />
        ) : !consortium && !affiliateWithReglo && searchParams.get("v3") !== "0" ? (
          <AgendaV3Page />
        ) : (
          <AutoscuoleAgendaPage
            tabs={null}
            consorzioScope={
              affiliateWithReglo
                ? { value: agendaScope, onChange: setAgendaScope }
                : undefined
            }
          />
        )
      ) : null}
      {activeTab === "settings" ? <AutoscuoleResourcesPage tabs={null} /> : null}
      {activeTab === "scuole" && consortium ? <ConsorzioSchoolsPage /> : null}
      {activeTab === "fatturazione" && consortium ? <ConsorzioBillingPage /> : null}
      {activeTab === "sedute" ? <SeduteEsamePage /> : null}
    </div>
  );
}
