"use client";

/**
 * Allievi v2, scheda allievo: LO skeleton totale (Tiziano, 23/12/2026).
 *
 * Una sola impalcatura per tutta la pagina: testata, numeri, tab e contenuto
 * della tab aperta. Usa le classi vere e gli ossi `SkGhost` (un testo della
 * stessa lunghezza, trasparente, nella classe vera), così ogni pezzo sta già
 * dove arriverà il dato. Lo scambio lo fa `Reveal`, tutto insieme. Gli stessi
 * pezzi servono alle tab quando si cambia tab prima che i loro dati ci siano.
 */

import * as React from "react";
import { SkBlock, SkCircle, SkGhost, useSkSync } from "@/components/ui/skeleton-v2";
import { cn } from "@/lib/utils";
import { useIsDesktop } from "@/lib/ui/use-is-desktop";
import p from "./profile.module.css";
import t from "./tabs.module.css";

/** Quello che la lista sa già dell'allievo: basta per dare allo skeleton la forma giusta. */
export type ProfileShape = {
  studentId: string;
  name: string;
  license: string;
  flag: string | null;
  email: string | null;
  phone: string | null;
  welcome: boolean;
  app: string | null;
  place: boolean;
  tabs: Array<{ key: string; label: string }>;
  tab: string;
  hours: string;
  hero: boolean;
  due: number;
  /** Guide fatte: la lista le sa già. */
  done?: number;
  tiles: string[];
};

export function ProfileSkeleton({ shape: x, back }: { shape: ProfileShape; back: React.ReactNode }) {
  const sync = useSkSync();
  return (
    <div className={p.page} style={sync} aria-busy="true">
      <aside className={p.side}>
        {/* si torna indietro anche mentre carica */}
        <span className="pointer-events-auto">{back}</span>
        <div className={p.who}>
          <SkCircle size={96} />
          <div className={cn(p.name, p.nameFit)}>
            <SkGhost>{x.name || "Nome Cognome"}</SkGhost>
          </div>
          <div className={p.lic}>
            <SkGhost>{x.license}</SkGhost>
          </div>
          {x.flag && (
            <div className={p.flag}>
              <SkGhost>{x.flag}</SkGhost>
            </div>
          )}
        </div>
        <div className={p.facts}>
          <Fact>{x.email || "Nessuna email"}</Fact>
          <div className={p.fact}>
            <SkCircle size={22} />
            {x.phone ? (
              <span>
                <SkGhost>{x.phone}</SkGhost>
              </span>
            ) : (
              <span>
                <SkGhost>Nessun telefono</SkGhost>
                <span className={p.inline} style={{ color: "transparent" }}>
                  Aggiungi
                </span>
              </span>
            )}
          </div>
          <div className={p.fact}>
            <SkCircle size={22} />
            <span>
              <SkGhost>{x.app ?? "Non usa ancora l'app"}</SkGhost>
              {x.welcome && (
                <span className={cn(p.inline, p.invite)} style={{ color: "transparent" }}>
                  Invita su WhatsApp
                </span>
              )}
            </span>
          </div>
          {x.place && <Fact>Sede dell&apos;autoscuola</Fact>}
        </div>
      </aside>

      <div className={p.main}>
        <div className={cn(p.nav, "flex items-center gap-x-2 overflow-hidden py-0.5")}>
          {x.tabs.map((k) => (
            <SkPill key={k.key}>{k.label}</SkPill>
          ))}
        </div>
        {x.tab === "guide" ? <GuidesSkeleton studentId={x.studentId} done={x.done} /> : x.tab === "fascicolo" ? <FascicoloSkeleton /> : x.tab === "quiz" ? <QuizSkeleton /> : <OverviewSkeleton shape={x} />}
      </div>
    </div>
  );
}

/** Osso di una pill di navigazione: stessa misura, larghezza dall'etichetta. */
function SkPill({ children }: { children: React.ReactNode }) {
  return <span className="flex h-10 shrink-0 items-center whitespace-nowrap rounded-full bg-[#f2f2f2] px-4 text-[13px] font-medium text-transparent">{children}</span>;
}

function Fact({ children }: { children: React.ReactNode }) {
  return (
    <div className={p.fact}>
      <SkCircle size={22} />
      <span>
        <SkGhost>{children}</SkGhost>
      </span>
    </div>
  );
}

/** La testa coi numeri (Panoramica, Pagellino, Quiz): uno grande con la barra, due in riga. */
function Figures({ big, label, rows, className }: { big: string; label: string; rows: Array<[string, string]>; className?: string }) {
  return (
    <div className={cn(t.qzTop, className)}>
      <div className={t.qzHero}>
        <div className={t.qzHeroTop}>
          <b className={t.qzBig}>
            <SkGhost>{big}</SkGhost>
          </b>
          <span>
            <SkGhost>{label}</SkGhost>
          </span>
        </div>
        <span className={t.qzBar} style={{ background: "#f2f2f2" }} />
      </div>
      <div className={t.qzRows}>
        {rows.map(([k, v]) => (
          <div key={k} className={t.qzRow}>
            <span>
              <SkGhost>{k}</SkGhost>
            </span>
            <b>
              <SkGhost>{v}</SkGhost>
            </b>
          </div>
        ))}
      </div>
    </div>
  );
}

function DayRow() {
  return (
    <div className={p.nextRow} style={{ cursor: "default", background: "none" }}>
      <SkBlock className={p.nextDay} />
      <span className={p.nextTx}>
        <span>
          <SkGhost>Mercoledì 4 novembre</SkGhost>
        </span>
        <span>
          <SkGhost>10:00 · 60 min · con Nome Cognome</SkGhost>
        </span>
      </span>
    </div>
  );
}

function OverviewSkeleton({ shape: x }: { shape: ProfileShape }) {
  return (
    <>
      <Figures
        className={p.kpi}
        big={x.hours}
        label="Ore di guida"
        rows={[
          ["Guide in tutto", "10"],
          ["Fase", "Pratica"],
        ]}
      />
      {x.hero && (
        <div className={p.hero} style={{ boxShadow: "inset 0 0 0 1px #ebebeb" }}>
          <SkBlock className={p.heroArt} />
          <div className={p.heroTx}>
            <h3>
              <SkGhost>Pronto per l&apos;esame</SkGhost>
            </h3>
            <p>
              <SkGhost>Dal 11 settembre</SkGhost>
            </p>
          </div>
        </div>
      )}
      {x.due > 0 && (
        <section className={p.due}>
          <h2 className={p.nextTitle}>
            <SkGhost>Da pagare {x.due}</SkGhost>
          </h2>
          {Array.from({ length: Math.min(3, x.due) }, (_, i) => (
            <DayRow key={i} />
          ))}
          {x.due > 3 && <SkBlock className={cn(p.nextAll, "h-10 w-[132px]")} />}
        </section>
      )}
      <div className={p.tiles}>
        {x.tiles.map((k) => (
          <div key={k} className={p.tile} style={{ cursor: "default", pointerEvents: "none" }}>
            <SkBlock className={p.tileIc} />
            <h3>
              <SkGhost>{k}</SkGhost>
            </h3>
            <div className={p.tileSub}>
              <SkGhost>Un valore di esempio qui</SkGhost>
            </div>
            <span className={p.tileAct} style={{ color: "transparent" }}>
              Modifica
            </span>
          </div>
        ))}
      </div>
      <section className={p.next}>
        <h2 className={p.nextTitle}>
          <SkGhost>Prossime guide</SkGhost>
        </h2>
        <div className={p.nextEmpty}>
          <SkGhost>Nessuna guida in programma</SkGhost>
        </div>
      </section>
    </>
  );
}

function CardsSkeleton({ title, n, photo, first }: { title: string; n: number; photo?: boolean; first?: boolean }) {
  return (
    <>
      <div className={t.blockHead} style={first ? { marginTop: 0 } : undefined}>
        <h3 className={t.qzTitle}>
          <SkGhost>{title}</SkGhost>
        </h3>
        <SkBlock className="h-10 w-[118px]" />
      </div>
      <div className={t.qzGrid}>
        {Array.from({ length: n }, (_, i) => (
          <div key={i} className={t.qzCard}>
            {photo && <SkBlock className={t.qzPhoto} />}
            <div className={t.qzName}>
              <SkGhost>Una voce</SkGhost>
            </div>
            <div className={t.qzPct}>
              <SkGhost>{photo ? "2 volte" : "Da rifinire · 3 su 5"}</SkGhost>
            </div>
            {!photo && <span className={t.qzThin} style={{ background: "#f2f2f2" }} />}
          </div>
        ))}
      </div>
    </>
  );
}

/**
 * La forma della tab Guide: mesi e righe in vista, colonna «Tipo», filtri, e quante card ci sono sotto.
 * Dalle guide se la scheda le ha già, sennò dall'ultima visita, sennò dal numero di guide fatte.
 */
export type GuideShape = { months: Array<{ label: string; n: number }>; kind: boolean; road?: boolean; pills: string[]; more: boolean; levels: number; spots: number };
const SHAPE_KEY = "reglo:allievo-guide-forma";
const readShapes = (): Record<string, GuideShape> => {
  try {
    return JSON.parse(window.localStorage.getItem(SHAPE_KEY) ?? "{}") as Record<string, GuideShape>;
  } catch {
    return {};
  }
};
export function rememberGuideShape(studentId: string, shape: GuideShape) {
  try {
    const { [studentId]: old, ...rest } = readShapes();
    if (JSON.stringify(old) === JSON.stringify(shape)) return;
    // gli ultimi 200 allievi bastano
    window.localStorage.setItem(SHAPE_KEY, JSON.stringify(Object.fromEntries([...Object.entries(rest).slice(-199), [studentId, shape]])));
  } catch {
    // senza memoria lo skeleton usa il numero di guide fatte
  }
}

export function GuidesSkeleton({ studentId, shape, done }: { studentId: string; shape?: GuideShape | null; done?: number }) {
  const desktop = useIsDesktop();
  // la forma si decide una volta sola: lo skeleton non cambia sotto gli occhi mentre i dati arrivano
  const [x] = React.useState<GuideShape>(
    () =>
      shape ??
      (typeof window === "undefined" ? undefined : readShapes()[studentId]) ?? {
        months: [{ label: "Dicembre", n: Math.min(8, Math.max(1, done ?? 6)) }],
        kind: false,
        pills: ["Tutte 9", "Da pagare 7", "Fatte 7"],
        more: false,
        levels: 0,
        spots: 0,
      },
  );
  const cols: Array<[string, string, number | string | undefined]> = [
    ["Giorno", "Mer 30", 88],
    ["Orario", "10:00 – 11:00", 140],
    ["Istruttore", "Nome Cognome", "18%"],
    ["Veicolo", "Fiat Panda", x.kind ? "15%" : undefined],
    ...(x.kind ? ([["Tipo", "Parcheggio", undefined]] as Array<[string, string, undefined]>) : []),
    ...(x.road ? ([["Percorso", "", 96]] as Array<[string, string, number]>) : []),
    ["Stato", "Da pagare", 156],
  ];
  const end = cols.length - 1;
  return (
    <div className={t.pane}>
      <div className={cn(t.blockHead, t.listHead)}>
        <h3 className={t.qzTitle}>
          <SkGhost>Tutte le guide</SkGhost>
        </h3>
        {x.pills.length > 1 && (
          <span className="grid auto-cols-fr grid-flow-col rounded-full bg-[#f2f2f2] p-[2px]">
            {x.pills.map((k) => (
              <span key={k} className="flex h-9 items-center justify-center whitespace-nowrap px-4 text-[13px] text-transparent">
                {k}
              </span>
            ))}
          </span>
        )}
      </div>
      {desktop ? (
        <table className="mt-4 w-full table-fixed border-collapse text-left">
          <colgroup>
            {cols.map(([k, , w]) => (
              <col key={k} style={{ width: w }} />
            ))}
          </colgroup>
          <thead>
            <tr className="border-b border-[#ebebeb] text-[14px] leading-[18px]">
              {cols.map(([k], i) => (
                <th key={k} className={cn("py-3 font-normal", i === end ? "text-right" : "pr-4")}>
                  <SkGhost className="align-top">{k}</SkGhost>
                </th>
              ))}
            </tr>
          </thead>
          {x.months.map((m) => (
            <tbody key={m.label}>
              <tr>
                <th colSpan={cols.length} className="pb-2 pt-8 text-[18px] font-semibold leading-6 tracking-[-0.2px]">
                  <SkGhost className="align-top">{m.label}</SkGhost>
                </th>
              </tr>
              {Array.from({ length: m.n }, (_, r) => (
                <tr key={r} className={cn("border-b border-[#ebebeb] text-[16px] leading-5", x.road && "h-[76px]")}>
                  {cols.map(([k, v], i) => (
                    <td key={k} className={cn("py-4", i === end ? "text-right" : "pr-4")}>
                      {v ? <SkGhost className="align-top">{v}</SkGhost> : null}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      ) : (
        x.months.map((m) => (
          <section key={m.label}>
            <p className={t.month}>
              <SkGhost className="align-top">{m.label}</SkGhost>
            </p>
            {Array.from({ length: m.n }, (_, i) => (
              <div key={i} className={t.lesson} style={{ cursor: "default" }}>
                <SkBlock className={t.day} />
                <span style={{ minWidth: 0 }}>
                  <span className={t.when}>
                    <SkGhost className="align-top">10:00 – 11:00</SkGhost>
                  </span>
                  <span className={t.sub} style={{ display: "block" }}>
                    <SkGhost className="align-top">Nome Cognome</SkGhost>
                  </span>
                </span>
                <SkGhost>Presente</SkGhost>
              </div>
            ))}
          </section>
        ))
      )}
      {x.more && <SkBlock className="mt-6 h-10 w-[132px]" />}
      {x.levels > 0 && (
        <section className={cn(t.block, t.below)}>
          <Figures
            big="3,4"
            label="Pagellino, media su 5"
            rows={[
              ["Voci che vanno bene", "3 di 5"],
              ["Ultimo voto", "14 dic"],
            ]}
          />
          <CardsSkeleton title="Voce per voce" n={x.levels} />
        </section>
      )}
      {x.spots > 0 && (
        <section className={cn(t.block, t.below)}>
          <CardsSkeleton title="Dove sbaglia" n={x.spots} photo first />
        </section>
      )}
    </div>
  );
}

export function FascicoloSkeleton() {
  const cols: Array<[string, string[]]> = [
    ["Dati", ["Nome e cognome", "Codice fiscale", "Data e luogo di nascita", "Residenza"]],
    ["Documenti e firme", ["Documento d'identità", "Tessera sanitaria", "Certificato medico", "Foto e firma", "Contratto e privacy"]],
  ];
  return (
    <>
      <div className={t.hero} style={{ boxShadow: "inset 0 0 0 1px #ebebeb" }}>
        <div>
          <h3>
            <SkGhost>Aspetta il tuo via</SkGhost>
          </h3>
          <p>
            <SkGhost>6 cose da caricare dall&apos;app</SkGhost>
          </p>
        </div>
        <SkBlock className="h-12 w-[106px] flex-none" />
      </div>
      <div className={t.cols}>
        {cols.map(([title, rows]) => (
          <section key={title}>
            <h3 className={t.colTitle}>
              <SkGhost>{title}</SkGhost>
            </h3>
            {rows.map((r) => (
              <div key={r} className={cn(t.item, t.itemStatic)}>
                <span>
                  <SkGhost>{r}</SkGhost>
                </span>
                <span>
                  <SkGhost>Manca</SkGhost>
                </span>
              </div>
            ))}
          </section>
        ))}
      </div>
    </>
  );
}

function EmptySkeleton() {
  return (
    <div className="flex flex-col items-center gap-3 pt-10 text-center text-[16px] leading-6">
      <SkBlock className="size-[88px]" />
      <SkGhost>Senza licenza quiz</SkGhost>
      <SkGhost>Potrà esercitarsi dall&apos;app quando gliela assegni.</SkGhost>
    </div>
  );
}

export function QuizSkeleton({ seat = true }: { seat?: boolean }) {
  // senza licenza arriva lo stato vuoto: anche lo skeleton è quello
  if (!seat) return <EmptySkeleton />;
  return (
    <>
      <Figures
        big="00%"
        label="Preparazione alla teoria"
        rows={[
          ["Simulazioni d'esame", "0 · 0 passate"],
          ["Domande fatte", "0 di 7.139"],
        ]}
      />
      <h3 className={t.qzTitle}>
        <SkGhost>Da rivedere</SkGhost>
      </h3>
      <div className={t.qzGrid}>
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className={t.qzCard}>
            <SkBlock className={t.qzPhoto} />
            <div className={t.qzName}>
              <SkGhost>Segnali di pericolo</SkGhost>
            </div>
            <div className={t.qzPct}>
              <SkGhost>70% di risposte giuste</SkGhost>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
