"use client";

/**
 * Gli skeleton TOTALI delle Impostazioni (regola dei caricamenti, 23/12/2026):
 * uno per riquadro, disegnati con le righe vere (`SettingRow`) e i testi
 * trasparenti, così all'arrivo dei dati non si sposta niente. Il titolo del
 * riquadro è già vero: è la voce appena toccata.
 */

import * as React from "react";
import { useSearchParams } from "next/navigation";

import { SettingRow } from "@/components/pages/Autoscuole/settings-v2/atoms";
import { SkBlock, SkCircle, SkGhost, useSkSync } from "@/components/ui/skeleton-v2";
import { useShape } from "@/lib/ui/shape-memory";
import { cn } from "@/lib/utils";

type Control = "btn" | "toggle" | "seg" | "step" | "none";
type RowShape = [title: string, sub: string, control: Control];
type Section = { title?: string; sub?: string; action?: boolean; rows: RowShape[] };

function Ctl({ kind }: { kind: Control }) {
  if (kind === "none") return null;
  if (kind === "toggle") return <SkBlock className="h-8 w-12 shrink-0 !rounded-full" />;
  if (kind === "seg") return <SkBlock className="h-10 w-[170px] shrink-0 !rounded-full" />;
  if (kind === "step") return <SkBlock className="h-9 w-[210px] shrink-0 !rounded-full" />;
  return <SkBlock className="h-10 w-[88px] shrink-0 !rounded-[12px]" />;
}

const G = ({ children }: { children: React.ReactNode }) => <SkGhost className="align-top">{children}</SkGhost>;

function Head({ title, sub, action }: { title: string; sub?: string; action?: boolean }) {
  return (
    <div className="mb-2 flex items-end justify-between gap-4">
      <div className="min-w-0">
        <div className="text-[22px] font-semibold leading-[26px] tracking-[-0.4px]">
          <G>{title}</G>
        </div>
        {sub ? (
          <div className="mt-1 text-[14px] leading-5">
            <G>{sub}</G>
          </div>
        ) : null}
      </div>
      {action ? <SkBlock className="h-10 w-[148px] shrink-0 !rounded-[12px]" /> : null}
    </div>
  );
}

const Rows = ({ rows }: { rows: RowShape[] }) =>
  rows.map(([title, sub, control], i) => <SettingRow key={i} title={<G>{title}</G>} sub={<G>{sub}</G>} right={<Ctl kind={control} />} />);

function Sections({ list }: { list: Section[] }) {
  return list.map((s, i) => (
    <section key={i} className={i ? "mt-12" : undefined}>
      {s.title ? <Head title={s.title} sub={s.sub} action={s.action} /> : null}
      <Rows rows={s.rows} />
    </section>
  ));
}

const Pills = ({ widths, className }: { widths: number[]; className?: string }) => (
  <div className={cn("flex gap-2 overflow-hidden", className)}>
    {widths.map((w, i) => (
      <SkBlock key={i} className="h-10 shrink-0 !rounded-full" style={{ width: w }} />
    ))}
  </div>
);

const BOOKINGS: Section[] = [
  {
    title: "Prenotazione",
    rows: [
      ["Le guide si contano", "Ogni guida conta una, che duri mezz'ora o due ore", "seg"],
      ["Prenotazione degli allievi dall'app", "Attiva: gli allievi prenotano quando vogliono", "btn"],
      ["Anche gli istruttori prenotano dall'app", "Fissano le guide degli allievi dal telefono.", "toggle"],
      ["Modalità degli istruttori", "Manuale con il motore degli annullamenti", "btn"],
    ],
  },
  { title: "Calendario", rows: [["Settimane prenotabili", "Quante settimane gli allievi vedono e prenotano in app.", "step"]] },
];

const REMINDERS: Section[] = [
  {
    title: "Promemoria",
    rows: [
      ["Prima della guida", "60 minuti prima · app", "btn"],
      ["La mattina della guida", "08:00 · app", "btn"],
      ["Il giorno prima", "19:00 · app", "btn"],
    ],
  },
  {
    title: "Avvisi sulle guide",
    rows: [
      ["Guida fissata", "App", "btn"],
      ["Guida annullata", "App", "btn"],
    ],
  },
];

const ASPETTO: Section[] = [
  {
    title: "Agenda",
    rows: [
      ["Colore delle guide", "Per durata della guida. Esami e gruppi hanno il loro colore.", "btn"],
      ["Guide con mezzi automatici", "Tengono il loro colore e hanno in più un bordo.", "toggle"],
      ["Guide annullate non ancora sostituite", "Restano in agenda come blocco rigato", "toggle"],
      ["Veicolo nei blocchi", "Sotto il nome dell'allievo il mezzo della guida", "toggle"],
    ],
  },
  { title: "Allievi", rows: [["Come si scrive il nome", "Vale in agenda, nella lista Allievi e nelle schede", "seg"]] },
];

const VOICE: Section[] = [
  {
    title: "Linea",
    rows: [
      ["Linea attiva", "Risponde alle chiamate al posto tuo", "toggle"],
      ["Numero di trasferimento", "+39 000 000 0000", "btn"],
      ["Orari di ufficio", "Lun – Ven · 09:00 – 19:00", "btn"],
    ],
  },
  {
    title: "Cosa può fare",
    rows: [
      ["Rispondere alle domande", "Orari, prezzi e documenti", "toggle"],
      ["Dare informazioni sulle lezioni", "Solo a chi chiama dal suo numero", "toggle"],
    ],
  },
];

const ROAD: Section[] = [
  {
    title: "Il giro",
    rows: [
      ["Proponi il giro della prossima guida", "Prima di partire l'istruttore vede le tappe consigliate", "toggle"],
      ["Avvisi delle tappe", "Poco prima di ogni tappa un avviso sullo schermo", "toggle"],
    ],
  },
  { title: "Guide partite in anticipo", rows: [["Quando finiscono", "Orari reali: partita alle 8:45 e terminata alle 9:50", "btn"]] },
];

function BusinessShape() {
  return (
    <div>
      <SkCircle size={132} className="mb-10" />
      {["Titolare", "Autoscuola", "Numero di telefono", "Indirizzo email"].map((label, i) => (
        <div key={label} className="flex items-start justify-between border-b border-[#ebebeb] py-6">
          <div className="min-w-0">
            <p className="text-base">
              <G>{label}</G>
            </p>
            <p className="mt-1 text-sm">
              <G>Nome Cognome</G>
            </p>
            {i > 1 ? (
              <p className="mt-1 text-sm leading-[1.45]">
                <G>Qui ti chiamano allievi e interessati.</G>
              </p>
            ) : null}
          </div>
          {i < 3 ? <SkBlock className="h-10 w-[88px] shrink-0 !rounded-[12px]" /> : null}
        </div>
      ))}
    </div>
  );
}

function LocationsShape() {
  return (
    <div className="mt-2">
      <Head title="Sede principale" />
      <SkBlock className="mt-4 aspect-[3/2] w-full !rounded-card sm:aspect-auto sm:h-[300px]" />
      <div className="mt-3 flex gap-4">
        <SkBlock className="h-10 w-[99px] !rounded-[12px]" />
        <SkBlock className="h-10 w-[84px] !rounded-[12px]" />
      </div>
      <div className="mt-6 [&>*:first-child]:pt-0">
        <Rows
          rows={[
            ["Indirizzo", "Sede principale · Via, numero, città", "btn"],
            ["Patenti", "B", "btn"],
          ]}
        />
      </div>
      <div className="mt-12">
        <Head title="Altri luoghi" sub="Dove le guide possono partire" action />
      </div>
    </div>
  );
}

function EvaluationShape() {
  return (
    <div className="mt-2">
      <Rows rows={[["Pagellino", "A fine guida l'istruttore valuta le voci che la guida ha toccato.", "toggle"]]} />
      <div className="mt-12">
        <Head title="Voci" sub="Trascina per cambiare l'ordine." action />
        {["Controllo del veicolo", "Sicurezza e precedenze", "Osservazione", "Manovre e parcheggio"].map((v) => (
          <div key={v} className="flex items-center gap-4 py-4 pl-9">
            <span>
              <span className="block text-[16px] leading-5">
                <G>{v}</G>
              </span>
              <span className="mt-0.5 block text-[14px] leading-[18px]">
                <G>5 stelline</G>
              </span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function SalaQuizShape() {
  return (
    <div>
      <SkBlock className="mt-2 h-[88px] !rounded-card max-sm:h-[144px]" />
      <div className="mt-12">
        <Head title="Postazioni" action />
        <Rows rows={[["Postazione 1", "5 quiz in 7 giorni", "btn"]]} />
      </div>
      <div className="mt-12">
        <Head title="Schede" />
        <Rows rows={[["Schede della sala", "Per chi si allena senza profilo", "btn"]]} />
      </div>
    </div>
  );
}

/** Riga con l'icona a linea (`ListRow`): Abbonamento, Contratto e fattura. */
function IconRow({ title, sub, btn }: { title: string; sub: string; btn?: boolean }) {
  return (
    <div className="flex min-h-[72px] items-center gap-[13px] py-4">
      <SkBlock className="size-6 !rounded-[6px]" />
      <span className="min-w-0 flex-1">
        <span className="block text-[16px] leading-5">
          <G>{title}</G>
        </span>
        <span className="mt-0.5 block text-[14px] leading-[18px]">
          <G>{sub}</G>
        </span>
      </span>
      {btn ? <Ctl kind="btn" /> : null}
    </div>
  );
}

const Wk = ["Lunedì", "Martedì", "Mercoledì", "Giovedì", "Venerdì"];

/** Istruttori e Veicoli: testata, striscia se l'ultima volta c'era, elenco a sinistra e scheda a destra. */
function MasterDetail({ kind }: { kind: "instructors" | "vehicles" }) {
  const shape = useShape(kind, { lead: false, n: 6 });
  const people = kind === "instructors";
  const thumb = people ? <SkCircle size={48} /> : <SkBlock className="h-12 w-16 shrink-0 !rounded-[10px]" />;
  return (
    <div>
      <div className="mb-6 flex min-h-12 items-center justify-between gap-4">
        <h2 className="text-[32px] font-semibold leading-9 tracking-[-0.6px] text-ink">{people ? "Istruttori" : "Veicoli"}</h2>
        <div className="flex items-center gap-3">
          {people ? <SkCircle size={40} /> : null}
          <SkBlock className="h-12 w-[190px] !rounded-[12px] max-sm:w-[128px]" />
        </div>
      </div>
      {shape.lead ? <SkBlock className="mb-8 h-[168px] !rounded-card max-sm:h-[192px] lg:h-20" /> : null}
      <div className="lg:grid lg:grid-cols-[320px_minmax(0,1fr)] lg:items-start lg:gap-12">
        <div className="grid grid-cols-1 gap-x-10 md:grid-cols-2 lg:grid-cols-1">
          {Array.from({ length: Math.min(Math.max(shape.n, 1), 9) }, (_, i) => (
            <div key={i} className="flex min-h-[76px] items-center gap-4 py-3.5">
              {thumb}
              <span className="min-w-0 flex-1">
                <span className="block text-[16px] leading-5">
                  <G>{["Nome Cognome", "Nome e Cognome", "Nome Lungo"][i % 3]}</G>
                </span>
                <span className="mt-0.5 block text-[14px] leading-[18px]">
                  <G>Lun–Ven · 08:00–13:00</G>
                </span>
              </span>
            </div>
          ))}
        </div>
        <div className="hidden min-w-0 lg:block">
          <div className="mb-8 flex items-center gap-6">
            {people ? <SkCircle size={72} /> : <SkBlock className="h-[84px] w-[112px] shrink-0" />}
            <div className="min-w-0">
              <div className="text-[32px] font-semibold leading-9 tracking-[-0.6px]">
                <G>Nome Cognome</G>
              </div>
              <div className="mt-1.5 text-[16px]">
                <G>nome.cognome@mail.it</G>
              </div>
            </div>
          </div>
          <Pills widths={people ? [105, 78, 63, 146, 75] : [105, 78]} className="mb-2" />
          {people ? (
            <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4 pb-6 pt-8">
              <div className="w-full max-w-[420px]">
                <div className="text-[16px] leading-5">
                  <G>Chi decide gli orari</G>
                </div>
                <div className="mt-1 text-[14px] leading-[18px]">
                  <G>Con «A pubblicazione» l&apos;istruttore pubblica gli orari</G>
                  <br />
                  <G>settimana per settimana</G>
                </div>
              </div>
              <SkBlock className="h-10 w-[256px] shrink-0 !rounded-full" />
            </div>
          ) : (
            <div className="pt-8" />
          )}
          <Head title="Settimana tipo" sub="Gli orari che si ripetono ogni settimana." />
          {Wk.map((d) => (
            <div key={d} className="grid grid-cols-[132px_1fr] gap-4 border-b border-[#ebebeb] py-4 text-[16px] leading-[48px]">
              <span>
                <G>{d}</G>
              </span>
              <span>
                <G>08:00 – 13:00</G>
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function PaneSkeleton({ pane }: { pane: string }) {
  const sync = useSkSync();
  const body = () => {
    switch (pane) {
      case "instructors":
      case "vehicles":
        return <MasterDetail kind={pane} />;
      case "business":
        return <BusinessShape />;
      case "locations":
        return <LocationsShape />;
      case "bookings":
        return (
          <>
            <Pills widths={[81, 65, 67, 82, 145]} className="mb-8" />
            <Sections list={BOOKINGS} />
          </>
        );
      case "reminders":
        return (
          <>
            <Pills widths={[60, 77, 77, 90]} className="mb-8" />
            <Sections list={REMINDERS} />
          </>
        );
      case "policy":
        return <Rows rows={[["Regole per tipo di guida", "Spenta: ogni tipo si prenota a ogni ora e nessuno è obbligatorio.", "toggle"]]} />;
      case "evaluation":
        return <EvaluationShape />;
      case "road":
        return <Sections list={ROAD} />;
      case "salaQuiz":
        return <SalaQuizShape />;
      case "aspetto":
        return (
          <div className="mt-2">
            <Sections list={ASPETTO} />
          </div>
        );
      case "profilo":
        return (
          <>
            <IconRow title="Foto profilo" sub="La vedono allievi e istruttori" />
            <IconRow title="Nome" sub="Nome Cognome" />
            <IconRow title="Email" sub="nome@mail.it" />
          </>
        );
      case "abbonamento":
        return <IconRow title="Il tuo piano" sub="Si rinnova il 1 gennaio" btn />;
      case "documenti":
        return (
          <>
            <IconRow title="Contratto di servizio Reglo" sub="1 gennaio · 120 KB" />
            <div className="mt-10 text-[18px] font-semibold leading-6">
              <G>Fatture</G>
            </div>
            <IconRow title="Fattura di gennaio" sub="1 gennaio · 120 KB" />
          </>
        );
      default:
        return <Sections list={VOICE} />;
    }
  };
  return (
    <div style={sync} data-testid="settings-pane-skeleton">
      {body()}
    </div>
  );
}

/** Tutta la pagina mentre arriva il suo codice: navigazione a sinistra e riquadro chiesto dall'indirizzo. */
export function SettingsPageSkeleton() {
  const pane = useSearchParams().get("pane") ?? "profilo";
  const sync = useSkSync();
  const wide = pane === "instructors" || pane === "vehicles";
  return (
    <div style={sync} aria-busy className="fixed inset-x-0 bottom-0 top-16 z-20 flex flex-col overflow-hidden bg-white md:top-[84px] lg:flex-row">
      <Pills widths={[110, 170, 120]} className="px-4 pt-3 lg:hidden" />
      <div className="hidden shrink-0 border-r border-[#ebebeb] px-10 py-12 lg:block lg:w-[360px]">
        <h1 className="mb-2 text-[32px] font-semibold leading-[38px] tracking-[-0.6px] text-ink">Impostazioni</h1>
        {[3, 6, 3].map((n, g) => (
          <div key={g} className="mt-8">
            <div className="text-[18px] font-semibold leading-6">
              <G>Guide e allievi</G>
            </div>
            {Array.from({ length: n }, (_, i) => (
              <div key={i} className="flex min-h-[57px] items-center gap-[13px]">
                <SkBlock className="size-6 !rounded-[6px]" />
                <span className="text-[16px] leading-5">
                  <G>{i % 2 ? "Informazioni aziendali" : "Sede e luoghi"}</G>
                </span>
              </div>
            ))}
          </div>
        ))}
      </div>
      <div className="min-w-0 flex-1 overflow-hidden">
        <div className={cn("mx-auto w-full px-6 py-8 lg:px-8 lg:py-12", wide ? "max-w-[1120px]" : "max-w-[860px]")}>
          {wide ? null : (
            <div className="mb-10 text-[32px] font-semibold leading-9 tracking-[-0.6px]">
              <G>Titolo riquadro</G>
            </div>
          )}
          <PaneSkeleton pane={pane} />
        </div>
      </div>
    </div>
  );
}
