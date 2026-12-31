"use client";

import * as React from "react";

import { SegmentedControl } from "@/components/ui/segmented-control";
import { SkBar, SkBlock, SkGhost, SkList } from "@/components/ui/skeleton-v2";
import { DataList, DataRow, DataSection } from "@/components/ui/v2/data";
import { EmptyState } from "@/components/ui/v2/empty-state";
import { Icon3D } from "@/components/ui/v2/icon-3d";
import { Surface } from "@/components/ui/v2/surface";
import { ToggleGlyph } from "@/components/ui/v2/toggle";
import {
  filtraSedute,
  giornoIniziale,
  perGiorno,
  posti,
  type SedutaView,
  type SeduteData,
  type SeduteFiltro,
} from "@/lib/portale/reading/sedute-view";
import { cn } from "@/lib/utils";

/**
 * REG-882 — «Sedute d'esame» (tavola B approvata da Tiziano il 23/12):
 * calendario del mese con i posti liberi per l'autoscuola sotto ogni giorno,
 * a destra il giorno scelto con l'unica protagonista (`Surface hero`) e le
 * sedute in `DataList` (regole UI web v2 del 31/12: niente righe fatte a mano,
 * niente freccia su righe che non si aprono). Di base solo sedute con posti
 * liberi; segmentato per il tipo d'esame.
 * Dati: GET `/api/autoscuole/portale/sedute` (ultima lettura del Portale).
 */

const WD = ["domenica", "lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato"];
const MO = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
const DOW = ["lu", "ma", "me", "gi", "ve", "sa", "do"];
const FADE_MS = 240;

const fromIso = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const toIso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const dayTitle = (iso: string) => {
  const d = fromIso(iso);
  const w = WD[d.getDay()];
  return `${w[0].toUpperCase()}${w.slice(1)} ${d.getDate()} ${MO[d.getMonth()]}`;
};
const dayShort = (iso: string) => {
  const d = fromIso(iso);
  return `${WD[d.getDay()]} ${d.getDate()} ${MO[d.getMonth()]}`;
};

/** Quando cambia la chiave, sfuma solo questo pezzo (240 ms in tutto), senza spostamenti né rimontaggi. */
export function Fade({ swapKey, children, className }: { swapKey: string; children: React.ReactNode; className?: string }) {
  const [current, setCurrent] = React.useState(swapKey);
  const [visible, setVisible] = React.useState(true);
  const frozen = React.useRef(children);
  if (swapKey === current) frozen.current = children;
  React.useEffect(() => {
    if (swapKey === current) return;
    setVisible(false);
    const t = window.setTimeout(() => {
      setCurrent(swapKey);
      setVisible(true);
    }, FADE_MS / 2);
    return () => window.clearTimeout(t);
  }, [swapKey, current]);
  return (
    <div className={className} style={{ opacity: visible ? 1 : 0, transition: `opacity ${FADE_MS / 2}ms cubic-bezier(0.2,0,0,1)` }}>
      {swapKey === current ? children : frozen.current}
    </div>
  );
}

const Arrow = ({ dir }: { dir: "prev" | "next" }) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden>
    <path d={dir === "prev" ? "M15 6l-6 6 6 6" : "M9 6l6 6-6 6"} />
  </svg>
);
export const Refresh = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden>
    <path d="M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6" />
  </svg>
);

/** Una seduta: esame e luogo a sinistra, i posti liberi a destra (nero: è il dato da cui si sceglie). */
function SedutaRow({ s }: { s: SedutaView }) {
  return <DataRow title={s.exam} sub={`${s.where} · ${s.schoolSeats} per l'autoscuola`} value={s.free > 0 ? posti(s.free) : "Nessun posto libero"} strong={s.free > 0} />;
}

function Calendar({
  month,
  onMonth,
  days,
  selected,
  soloLiberi,
  onSelect,
}: {
  month: Date;
  onMonth: (delta: number) => void;
  days: Map<string, SedutaView[]> | null;
  selected: string | null;
  soloLiberi: boolean;
  onSelect: (iso: string) => void;
}) {
  const lead = (month.getDay() + 6) % 7;
  const count = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  // freccia nuda 44 (tondo `tile` solo al passaggio), come le X e le frecce v2
  const arrow = "reglo-focus-ring grid size-11 place-items-center rounded-full text-ink transition-colors duration-200 ease-v2 hover:bg-tile";
  return (
    <div>
      <div className="relative mb-3 flex h-11 items-center justify-center">
        <button type="button" aria-label="Mese precedente" className={cn(arrow, "absolute left-0 top-0")} onClick={() => onMonth(-1)}>
          <Arrow dir="prev" />
        </button>
        <span className="text-[16px] font-semibold leading-5 text-ink">
          {days ? (
            `${MO[month.getMonth()][0].toUpperCase() + MO[month.getMonth()].slice(1)} ${month.getFullYear()}`
          ) : (
            <SkGhost>Gennaio 2027</SkGhost>
          )}
        </span>
        <button type="button" aria-label="Mese successivo" className={cn(arrow, "absolute right-0 top-0")} onClick={() => onMonth(1)}>
          <Arrow dir="next" />
        </button>
      </div>
      <div className="grid grid-cols-7 text-center">
        {DOW.map((d) => (
          <span key={d} className="pb-1 text-[14px] leading-5 text-ink-2">
            {d}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-7 text-center">
        {Array.from({ length: lead }, (_, i) => (
          <div key={`v${i}`} className="h-[62px]" />
        ))}
        {Array.from({ length: count }, (_, i) => {
          const d = i + 1;
          const iso = toIso(new Date(month.getFullYear(), month.getMonth(), d));
          if (!days)
            return (
              <div key={iso} className="relative flex h-[62px] justify-center">
                <SkBar w={22} h={14} className="absolute top-3" />
                <SkBar w={40} h={12} className="absolute bottom-1" />
              </div>
            );
          const list = days.get(iso);
          const free = list?.reduce((x, s) => x + s.free, 0) ?? 0;
          const clickable = Boolean(list) && (free > 0 || !soloLiberi);
          const isSel = iso === selected;
          return (
            <div key={iso} className="relative flex h-[62px] justify-center">
              <button
                type="button"
                disabled={!clickable}
                onClick={() => onSelect(iso)}
                aria-pressed={isSel}
                aria-label={`${dayShort(iso)}${list ? `, ${free ? posti(free) : "nessun posto libero"}` : ""}`}
                className={cn(
                  "reglo-focus-ring absolute top-0 grid size-10 place-items-center rounded-full text-[15px] transition-colors duration-200 ease-v2",
                  isSel && "bg-ink font-semibold text-white",
                  !isSel && clickable && "font-semibold text-ink hover:shadow-[inset_0_0_0_1px_#222222]",
                  !list && "text-ink-off",
                  list && !free && !isSel && "text-ink-off line-through",
                )}
              >
                {d}
              </button>
              {list && free > 0 ? <small className="absolute bottom-0.5 text-[14px] leading-[18px] tabular-nums text-ink-2">{free === 1 ? "1 posto" : `${free} posti`}</small> : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** La protagonista del giorno: i posti liberi per l'autoscuola, grandi, e l'icona 3D. Senza CTA: non c'è un'azione vera. */
function DayHero({ free, line, art }: { free: React.ReactNode; line: React.ReactNode; art?: React.ReactNode }) {
  return (
    <Surface tone="hero" className="flex items-center gap-6">
      <div className="min-w-0 flex-1">
        <div className="text-[32px] font-semibold leading-10 tracking-[-0.4px] text-ink">{free}</div>
        <div className="mt-1 text-[14px] leading-5 text-ink-2">{line}</div>
      </div>
      {art ?? <Icon3D name="calendario" size={72} />}
    </Surface>
  );
}

function DaySkeleton() {
  return (
    <div className="flex flex-col gap-6">
      <h2 className="text-[22px] font-semibold leading-7">
        <SkGhost>Martedì 5 gennaio</SkGhost>
      </h2>
      <DayHero art={<SkBlock className="size-[72px] flex-none rounded-[16px]" />} free={<SkGhost>5 posti liberi</SkGhost>} line={<SkGhost>per l&apos;autoscuola in 1 seduta · prenoti entro venerdì 1</SkGhost>} />
      <section className="v2-section">
        <div className="flex min-h-6 items-center text-[18px] leading-6">
          <SkGhost>Sedute del giorno</SkGhost>
        </div>
        <SkList n={2} face="none" value shape="portale-sedute" />
      </section>
    </div>
  );
}

function Day({ iso, list, soloLiberi }: { iso: string; list: SedutaView[]; soloLiberi: boolean }) {
  const shown = soloLiberi ? list.filter((s) => s.free > 0) : list;
  const free = list.reduce((x, s) => x + s.free, 0);
  const withFree = list.filter((s) => s.free > 0);
  const deadline = withFree.map((s) => s.deadline).filter((d): d is string => Boolean(d)).sort()[0] ?? null;
  return (
    <div className="flex flex-col gap-6">
      <h2 className="text-[22px] font-semibold leading-7 text-ink">{dayTitle(iso)}</h2>
      <DayHero
        free={free > 0 ? posti(free) : "Nessun posto libero"}
        line={
          free > 0
            ? `per l'autoscuola in ${withFree.length === 1 ? "1 seduta" : `${withFree.length} sedute`}${deadline ? ` · prenoti entro ${dayShort(deadline)}` : ""}`
            : "per l'autoscuola in questo giorno"
        }
      />
      <DataSection title="Sedute del giorno">
        <DataList shape="portale-sedute">
          {shown.map((s) => (
            <SedutaRow key={s.id} s={s} />
          ))}
        </DataList>
      </DataSection>
    </div>
  );
}

const FILTRI = "mt-6 flex flex-col gap-3 md:flex-row md:items-center md:justify-between";
const CORPO = "mt-8 grid grid-cols-1 gap-10 md:grid-cols-[380px_1fr] md:gap-16";

/** Lo scheletro del corpo della vista (filtri e calendario), sotto la testata comune della pagina Portale. */
export function SeduteScheletro() {
  const m = new Date();
  return (
    <div>
      <div className={FILTRI}>
        <SkBlock className="h-10 w-full rounded-full md:w-[310px]" />
        <div className="flex min-h-11 items-center justify-between gap-3 text-[14px] md:justify-start">
          <SkGhost>Solo con posti liberi</SkGhost>
          <SkBlock className="h-8 w-12 rounded-full" />
        </div>
      </div>
      <div className={CORPO}>
        <Calendar month={new Date(m.getFullYear(), m.getMonth(), 1)} onMonth={() => undefined} days={null} selected={null} soloLiberi onSelect={() => undefined} />
        <DaySkeleton />
      </div>
    </div>
  );
}

/**
 * Il corpo di «Sedute d'esame» (piano 021: la testata con titolo, stato della lettura e «Aggiorna dal Portale»
 * sta in `PortalePage`, comune alle tre viste): filtri, calendario e giorno scelto.
 */
export function SeduteVista({ data }: { data: SeduteData }) {
  const [filtro, setFiltro] = React.useState<SeduteFiltro>({ soloLiberi: true, tipo: "tutti" });
  const [selected, setSelected] = React.useState<string | null>(null);
  const [month, setMonth] = React.useState<Date | null>(null);

  const byType = React.useMemo(() => filtraSedute(data.sedute, { soloLiberi: false, tipo: filtro.tipo }), [data, filtro.tipo]);
  const days = React.useMemo(() => perGiorno(byType), [byType]);

  // Giorno e mese iniziali: il primo giorno con posti liberi.
  React.useEffect(() => {
    const visible = filtraSedute(data.sedute, filtro);
    if (selected && visible.some((s) => s.date === selected)) return;
    const first = giornoIniziale(visible.length ? visible : byType, toIso(new Date()));
    setSelected(first);
    if (first && !month) {
      const d = fromIso(first);
      setMonth(new Date(d.getFullYear(), d.getMonth(), 1));
    }
  }, [data, filtro, byType, selected, month]);

  const shownMonth = month ?? new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  const empty = data.sedute.length === 0;
  const dayList = selected ? (days.get(selected) ?? []) : [];

  return (
    <div>
      {/* Filtro del tipo d'esame = segmentato (pill per navigare, segmentato per filtrare); «Solo con posti liberi» è un interruttore a parte. */}
      <div className={FILTRI}>
        <SegmentedControl
          className="w-full md:w-auto"
          value={filtro.tipo}
          onChange={(tipo) => setFiltro((f) => ({ ...f, tipo }))}
          options={[
            { value: "tutti", label: "Tutti gli esami" },
            { value: "driving", label: "Guida" },
            { value: "theory", label: "Teoria" },
          ]}
        />
        <button
          type="button"
          role="switch"
          aria-checked={filtro.soloLiberi}
          onClick={() => setFiltro((f) => ({ ...f, soloLiberi: !f.soloLiberi }))}
          className="reglo-focus-ring flex min-h-11 items-center justify-between gap-3 rounded-[var(--radius)] text-[14px] text-ink md:justify-start"
          data-testid="sedute-solo-liberi"
        >
          Solo con posti liberi
          <ToggleGlyph checked={filtro.soloLiberi} />
        </button>
      </div>

      {empty ? (
        <VuotoPortale titolo="Ancora nessuna seduta" testo="Le sedute arrivano con la prossima lettura del Portale." />
      ) : (
        <div className={CORPO}>
          <Calendar
            month={shownMonth}
            onMonth={(delta) => setMonth(new Date(shownMonth.getFullYear(), shownMonth.getMonth() + delta, 1))}
            days={days}
            selected={selected}
            soloLiberi={filtro.soloLiberi}
            onSelect={setSelected}
          />
          {selected ? (
            <Fade swapKey={`${selected}|${filtro.tipo}|${filtro.soloLiberi}`}>
              <Day iso={selected} list={dayList} soloLiberi={filtro.soloLiberi} />
            </Fade>
          ) : (
            <div />
          )}
        </div>
      )}
    </div>
  );
}

/** Stato vuoto comune alle viste del Portale = `EmptyState` v2 col timbro (l'icona della sezione). */
export function VuotoPortale({ titolo, testo }: { titolo: string; testo: string }) {
  return <EmptyState icon="timbro" title={titolo} text={testo} className="mt-12" />;
}
