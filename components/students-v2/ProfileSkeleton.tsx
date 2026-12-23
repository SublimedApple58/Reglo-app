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
  place: boolean;
  tabs: Array<{ key: string; label: string }>;
  tab: string;
  hours: string;
  hero: boolean;
  due: number;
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
              <SkGhost>Non è mai entrato nell&apos;app</SkGhost>
              {x.welcome && (
                <span className={p.factLink} style={{ textDecoration: "none" }}>
                  <SkGhost>Invia il benvenuto su WhatsApp</SkGhost>
                </span>
              )}
            </span>
          </div>
          {x.place && <Fact>Sede dell&apos;autoscuola</Fact>}
        </div>
      </aside>

      <div className={p.main}>
        <div className={cn(p.nav, "flex min-h-11 items-center gap-x-8 overflow-hidden pb-2.5 text-[16px] leading-5 shadow-[inset_0_-1px_0_#ebebeb]")}>
          {x.tabs.map((k) => (
            <SkGhost key={k.key}>{k.label}</SkGhost>
          ))}
        </div>
        {x.tab === "guide" ? <GuidesSkeleton studentId={x.studentId} /> : x.tab === "fascicolo" ? <FascicoloSkeleton /> : x.tab === "quiz" ? <QuizSkeleton /> : <OverviewSkeleton shape={x} />}
      </div>
    </div>
  );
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

const COLS = [88, 140, "20%", undefined, 170] as const;

/** Quante card c'erano sopra la lista all'ultima visita (pagellino, «Dove sbaglia»): lo skeleton le rifà uguali. */
type GuideBlocks = { levels: number; spots: number };
const BLOCKS_KEY = "reglo:allievo-guide-blocks";
const readBlocks = (): Record<string, GuideBlocks> => {
  try {
    return JSON.parse(window.localStorage.getItem(BLOCKS_KEY) ?? "{}") as Record<string, GuideBlocks>;
  } catch {
    return {};
  }
};
export function rememberGuideBlocks(studentId: string, b: GuideBlocks) {
  try {
    const { [studentId]: old, ...rest } = readBlocks();
    if (old?.levels === b.levels && old?.spots === b.spots) return;
    // gli ultimi 200 allievi bastano
    window.localStorage.setItem(BLOCKS_KEY, JSON.stringify(Object.fromEntries([...Object.entries(rest).slice(-199), [studentId, b]])));
  } catch {
    // senza memoria lo skeleton mostra solo la lista
  }
}

export function GuidesSkeleton({ studentId }: { studentId: string }) {
  const desktop = useIsDesktop();
  const [mem] = React.useState<GuideBlocks>(() => (typeof window === "undefined" ? undefined : readBlocks()[studentId]) ?? { levels: 0, spots: 0 });
  const above = mem.levels > 0 || mem.spots > 0;
  return (
    <>
      {mem.levels > 0 && (
        <section className={t.block}>
          <Figures
            big="3,4"
            label="Pagellino, media su 5"
            rows={[
              ["Voci che vanno bene", "3 di 5"],
              ["Ultimo voto", "14 dic"],
            ]}
          />
          <CardsSkeleton title="Voce per voce" n={mem.levels} />
        </section>
      )}
      {mem.spots > 0 && (
        <section className={t.block}>
          <CardsSkeleton title="Dove sbaglia" n={mem.spots} photo first={!mem.levels} />
        </section>
      )}
      <div className={cn(t.blockHead, t.listHead)} style={above ? undefined : { marginTop: 0 }}>
        <h3 className={t.qzTitle}>
          <SkGhost>Tutte le guide</SkGhost>
        </h3>
        <span className="flex gap-2">
          {[86, 112, 84].map((w, i) => (
            <SkBlock key={i} className="h-10" style={{ width: w, borderRadius: 20 }} />
          ))}
        </span>
      </div>
      {desktop ? (
        <table className="mt-4 w-full table-fixed border-collapse text-left">
          <colgroup>
            {COLS.map((w, i) => (
              <col key={i} style={{ width: w }} />
            ))}
          </colgroup>
          <thead>
            <tr className="border-b border-[#ebebeb] text-[14px] leading-[18px]">
              {["Giorno", "Orario", "Istruttore", "Veicolo", "Stato"].map((k, i) => (
                <th key={k} className={cn("py-3 font-normal", i === 4 ? "text-right" : "pr-4")}>
                  <SkGhost>{k}</SkGhost>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <th colSpan={5} className="pb-2 pt-8 text-[18px] font-semibold leading-6 tracking-[-0.2px]">
                <SkGhost>Dicembre</SkGhost>
              </th>
            </tr>
            {Array.from({ length: 7 }, (_, r) => (
              <tr key={r} className="border-b border-[#ebebeb] text-[16px] leading-5">
                {["Mer 30", "10:00 – 11:00", "Nome Cognome", "Fiat Panda", "Da pagare"].map((k, i) => (
                  <td key={k} className={cn("py-4", i === 4 ? "text-right" : "pr-4")}>
                    <SkGhost>{k}</SkGhost>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <>
          <p className={t.month}>
            <SkGhost>Dicembre</SkGhost>
          </p>
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className={t.lesson} style={{ cursor: "default" }}>
              <SkBlock className={t.day} />
              <span>
                <SkGhost>10:00 · 60 min</SkGhost>
                <br />
                <SkGhost>con Nome Cognome</SkGhost>
              </span>
              <SkGhost>Presente</SkGhost>
            </div>
          ))}
        </>
      )}
    </>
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
            <SkGhost>Quando dai il via entra nell&apos;app e carica quello che manca</SkGhost>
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
