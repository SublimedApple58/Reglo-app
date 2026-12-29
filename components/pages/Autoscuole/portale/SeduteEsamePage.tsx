"use client";

import * as React from "react";
import Image from "next/image";

import { Button } from "@/components/ui/button";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { SkBar, SkBlock, SkeletonSwap } from "@/components/ui/skeleton-v2";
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
 * a destra il giorno scelto con l'unica card in evidenza e le righe delle
 * sedute. Di base solo sedute con posti liberi; filtri per tipo d'esame.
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

let cache: SeduteData | null = null;

/** Mette in coda una lettura sul worker; `null` = niente coda (worker assente, o lettura troppo ravvicinata). */
async function accodaLettura(): Promise<string | null> {
  const res = await fetch("/api/autoscuole/portale/aggiorna", { method: "POST", cache: "no-store" });
  if (!res.ok) throw new Error("aggiorna");
  const j = (await res.json()) as { data: { coda: boolean; id?: string } };
  return j.data.coda && j.data.id ? j.data.id : null;
}

/**
 * Stato della lettura in coda: `true` = finita (bene o no), `false` = ancora in coda o in corso.
 * Solo lettura dello stato: la lettura la fa il worker, anche se questa pagina si chiude.
 */
async function letturaFinita(id: string) {
  const res = await fetch(`/api/autoscuole/portale/aggiorna/${id}`, { cache: "no-store" });
  if (!res.ok) return true;
  const j = (await res.json()) as { data: { finito: boolean } };
  return j.data.finito;
}
/** Ogni quanto si guarda se la lettura chiesta è arrivata (solo mentre la pagina è aperta). */
const GUARDA_OGNI_MS = 30_000;

const load = () =>
  fetch("/api/autoscuole/portale/sedute", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
    .then((j: { data: SeduteData }) => (cache = j.data));

/** Quando cambia la chiave, sfuma solo questo pezzo (240 ms in tutto), senza spostamenti né rimontaggi. */
function Fade({ swapKey, children, className }: { swapKey: string; children: React.ReactNode; className?: string }) {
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

function Pill({ on, children, onClick }: { on: boolean; children: React.ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "reglo-focus-ring inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-[var(--radius)] border px-4 text-[14px] transition-colors duration-200",
        on ? "border-[#222] bg-[#222] font-medium text-white" : "border-[#dddddd] bg-white text-[#222] hover:border-[#222]",
      )}
    >
      {children}
    </button>
  );
}

const Check = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden>
    <path d="M5 12l5 5 9-10" />
  </svg>
);
const Chevron = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#b0b0b0" strokeWidth="2" aria-hidden>
    <path d="M9 6l6 6-6 6" />
  </svg>
);
const Arrow = ({ dir }: { dir: "prev" | "next" }) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden>
    <path d={dir === "prev" ? "M15 6l-6 6 6 6" : "M9 6l6 6-6 6"} />
  </svg>
);
const Refresh = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden>
    <path d="M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6" />
  </svg>
);

const ROW = "grid grid-cols-[1fr_auto_16px] items-center gap-5 border-b border-[#ebebeb] px-4 py-[18px] md:-mx-4";

function SedutaRow({ s }: { s: SedutaView }) {
  return (
    <div className={ROW}>
      <div className="min-w-0">
        <div className="text-[16px] text-[#222]">{s.exam}</div>
        <div className="mt-[3px] truncate text-[14px] text-[#6a6a6a]">{s.where}</div>
      </div>
      <div className="text-right">
        <div className="text-[16px] font-semibold text-[#222]">{s.free > 0 ? posti(s.free) : "Nessun posto libero"}</div>
        <div className="mt-[3px] text-[14px] text-[#6a6a6a]">su {s.schoolSeats} per l&apos;autoscuola</div>
      </div>
      <Chevron />
    </div>
  );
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
  const arrow = "reglo-focus-ring grid size-8 place-items-center rounded-full text-[#222] transition-colors duration-200 hover:bg-[#f7f7f7]";
  return (
    <div>
      <div className="relative mb-4 flex h-5 items-center justify-center">
        <button type="button" aria-label="Mese precedente" className={cn(arrow, "absolute -top-1.5 left-0")} onClick={() => onMonth(-1)}>
          <Arrow dir="prev" />
        </button>
        {days ? (
          <span className="text-[16px] font-semibold text-[#222]">
            {MO[month.getMonth()][0].toUpperCase() + MO[month.getMonth()].slice(1)} {month.getFullYear()}
          </span>
        ) : (
          <SkBar w={110} h={16} />
        )}
        <button type="button" aria-label="Mese successivo" className={cn(arrow, "absolute -top-1.5 right-0")} onClick={() => onMonth(1)}>
          <Arrow dir="next" />
        </button>
      </div>
      <div className="grid grid-cols-7 text-center">
        {DOW.map((d) => (
          <span key={d} className="pb-2 text-[12px] text-[#6a6a6a]">
            {d}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-7 text-center">
        {Array.from({ length: lead }, (_, i) => (
          <div key={`v${i}`} className="h-[66px]" />
        ))}
        {Array.from({ length: count }, (_, i) => {
          const d = i + 1;
          const iso = toIso(new Date(month.getFullYear(), month.getMonth(), d));
          if (!days)
            return (
              <div key={iso} className="relative flex h-[66px] justify-center">
                <SkBar w={22} h={14} className="absolute top-4" />
                <SkBar w={34} h={10} className="absolute bottom-1.5" />
              </div>
            );
          const list = days.get(iso);
          const free = list?.reduce((x, s) => x + s.free, 0) ?? 0;
          const clickable = Boolean(list) && (free > 0 || !soloLiberi);
          const isSel = iso === selected;
          return (
            <div key={iso} className="relative flex h-[66px] justify-center">
              <button
                type="button"
                disabled={!clickable}
                onClick={() => onSelect(iso)}
                aria-pressed={isSel}
                aria-label={`${dayShort(iso)}${list ? `, ${free ? posti(free) : "nessun posto libero"}` : ""}`}
                className={cn(
                  "reglo-focus-ring absolute top-0.5 grid size-[42px] place-items-center rounded-full text-[14px] transition-colors duration-200",
                  isSel && "bg-[#222] font-medium text-white",
                  !isSel && clickable && "font-medium text-[#222] hover:shadow-[inset_0_0_0_1px_#222]",
                  !list && "font-normal text-[#c8c8c8]",
                  list && !free && !isSel && "font-normal text-[#b0b0b0] line-through",
                )}
              >
                {d}
              </button>
              {list && free > 0 ? (
                <small className="absolute bottom-1 text-[11px] text-[#6a6a6a]">{free === 1 ? "1 posto" : `${free} posti`}</small>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function DaySkeleton() {
  return (
    <div>
      <SkBar w={260} h={26} />
      <div className="mt-5 grid grid-cols-[1fr_auto] items-center gap-6 rounded-[var(--radius)] border border-black/[0.04] px-7 py-6 shadow-[0_6px_16px_rgba(0,0,0,0.12)]">
        <div>
          <SkBar w={220} h={40} />
          <SkBar w={320} h={14} className="mt-2.5" />
        </div>
        <SkBlock className="size-[84px] rounded-2xl" />
      </div>
      <SkBar w={120} h={18} className="mb-1 mt-8" />
      {[230, 200, 250].map((w) => (
        <div key={w} className={ROW}>
          <div>
            <SkBar w={w} h={16} />
            <SkBar w={w + 30} h={13} className="mt-2" />
          </div>
          <div className="flex flex-col items-end">
            <SkBar w={110} h={16} />
            <SkBar w={120} h={13} className="mt-2" />
          </div>
          <Chevron />
        </div>
      ))}
    </div>
  );
}

function Day({ iso, list, soloLiberi }: { iso: string; list: SedutaView[]; soloLiberi: boolean }) {
  const shown = soloLiberi ? list.filter((s) => s.free > 0) : list;
  const free = list.reduce((x, s) => x + s.free, 0);
  const withFree = list.filter((s) => s.free > 0);
  const deadline = withFree.map((s) => s.deadline).filter((d): d is string => Boolean(d)).sort()[0] ?? null;
  return (
    <div>
      <h2 className="text-[22px] font-semibold text-[#222]">{dayTitle(iso)}</h2>
      <div className="mt-5 grid grid-cols-[1fr_auto] items-center gap-6 rounded-[var(--radius)] border border-black/[0.04] px-7 py-6 shadow-[0_6px_16px_rgba(0,0,0,0.12)]">
        <div>
          <div className="text-[32px] font-semibold leading-[40px] tracking-[-0.01em] text-[#222] md:text-[40px] md:leading-[44px]">
            {free > 0 ? posti(free) : "Nessun posto libero"}
          </div>
          <div className="mt-1 text-[14px] text-[#6a6a6a]">
            {free > 0
              ? `per l'autoscuola in ${withFree.length === 1 ? "1 seduta" : `${withFree.length} sedute`}${deadline ? ` · prenoti entro ${dayShort(deadline)}` : ""}`
              : "per l'autoscuola in questo giorno"}
          </div>
        </div>
        <Image src="/images/3d/esame-3d.png" alt="" width={84} height={84} className="size-[84px] object-contain" />
      </div>
      <h3 className="mb-1 mt-8 text-[18px] font-semibold text-[#222]">Sedute del giorno</h3>
      {shown.map((s) => (
        <SedutaRow key={s.id} s={s} />
      ))}
    </div>
  );
}

export function SeduteEsamePage() {
  const [data, setData] = React.useState<SeduteData | null>(cache);
  const [refreshing, setRefreshing] = React.useState(false);
  const [filtro, setFiltro] = React.useState<SeduteFiltro>({ soloLiberi: true, tipo: "tutti" });
  const [selected, setSelected] = React.useState<string | null>(null);
  const [month, setMonth] = React.useState<Date | null>(null);

  React.useEffect(() => {
    if (!cache) load().then(setData).catch(() => setData({ readAt: null, sedute: [] }));
  }, []);

  const byType = React.useMemo(() => (data ? filtraSedute(data.sedute, { soloLiberi: false, tipo: filtro.tipo }) : []), [data, filtro.tipo]);
  const days = React.useMemo(() => (data ? perGiorno(byType) : null), [data, byType]);

  // Giorno e mese iniziali: il primo giorno con posti liberi.
  React.useEffect(() => {
    if (!data) return;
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
  const ready = data !== null;
  const empty = ready && data.sedute.length === 0;

  const toast = useFeedbackToast();
  const alive = React.useRef(true);
  React.useEffect(() => () => void (alive.current = false), []);

  // Regola fissa (Tiziano, 29/12): la coda non fa MAI aspettare. Con il worker la lettura va in coda,
  // il bottone torna subito normale e una riga calma dice che i dati arrivano da soli; la pagina guarda
  // lo stato ogni 30 s solo finché resta aperta (chiuderla non ferma niente). Senza worker si rilegge
  // l'ultima lettura salvata.
  const [chiesta, setChiesta] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!chiesta) return;
    const t = setInterval(async () => {
      try {
        if (!(await letturaFinita(chiesta))) return;
        const d = await load();
        if (alive.current) {
          setData(d);
          setChiesta(null);
        }
      } catch {
        /* si riguarda al giro dopo */
      }
    }, GUARDA_OGNI_MS);
    return () => clearInterval(t);
  }, [chiesta]);

  const refresh = async () => {
    setRefreshing(true);
    try {
      const id = await accodaLettura();
      if (id) setChiesta(id);
      else if (alive.current) setData(await load());
    } catch {
      toast.error({ description: "Il Portale non è raggiungibile ora." });
    } finally {
      if (alive.current) setRefreshing(false);
    }
  };

  const dayList = selected && days ? (days.get(selected) ?? []) : [];

  const title = <h1 className="text-[28px] font-semibold tracking-[-0.01em] text-[#222] md:text-[32px]">Sedute d&apos;esame</h1>;

  // Skeleton TOTALE (regola della web app): tutto ciò che dipende dai dati, filtri compresi,
  // è fantasma finché non arrivano; poi entra tutto con una sola dissolvenza.
  const skeleton = (
    <div>
      <div className="flex items-end justify-between gap-4 pt-6 md:pt-3">
        {title}
        <SkBlock className="h-12 w-[210px]" />
      </div>
      <div className="mt-6 flex items-center gap-2 pb-1">
        <SkBlock className="h-10 w-[153px]" />
        <span className="mx-2 h-6 w-px flex-none bg-[#dddddd]" />
        <SkBlock className="h-10 w-[122px]" />
        <span className="h-10 w-[71px] rounded-[var(--radius)] border border-[#ebebeb]" />
        <span className="h-10 w-[72px] rounded-[var(--radius)] border border-[#ebebeb]" />
      </div>
      <div className="mt-8 grid grid-cols-1 gap-10 md:grid-cols-[400px_1fr] md:gap-16">
        <Calendar month={shownMonth} onMonth={() => undefined} days={null} selected={null} soloLiberi onSelect={() => undefined} />
        <DaySkeleton />
      </div>
    </div>
  );

  return (
    <div className="mx-auto w-full max-w-[1120px] px-4 pb-16 md:px-10">
      <SkeletonSwap ready={ready} skeleton={skeleton} className="min-h-[760px]">
        {ready ? (
          <div>
            <div className="flex items-end justify-between gap-4 pt-6 md:pt-3">
              {title}
              <Button variant="brand" onClick={refresh} loading={refreshing} disabled={Boolean(chiesta)} className="min-w-0">
                <Refresh />
                Aggiorna dal Portale
              </Button>
            </div>
            {chiesta ? (
              <p className="mt-2 text-[14px] leading-5 text-[#6a6a6a]" data-testid="sedute-aggiornamento-chiesto">
                Aggiornamento chiesto: i dati arrivano qui da soli, puoi chiudere.
              </p>
            ) : null}

            <div className="mt-6 flex items-center gap-2 overflow-x-auto pb-1">
              <Pill on={filtro.soloLiberi} onClick={() => setFiltro((f) => ({ ...f, soloLiberi: !f.soloLiberi }))}>
                {filtro.soloLiberi ? <Check /> : null}
                Con posti liberi
              </Pill>
              <span className="mx-2 h-6 w-px flex-none bg-[#dddddd]" />
              <Pill on={filtro.tipo === "tutti"} onClick={() => setFiltro((f) => ({ ...f, tipo: "tutti" }))}>
                Tutti gli esami
              </Pill>
              <Pill on={filtro.tipo === "driving"} onClick={() => setFiltro((f) => ({ ...f, tipo: "driving" }))}>
                Guida
              </Pill>
              <Pill on={filtro.tipo === "theory"} onClick={() => setFiltro((f) => ({ ...f, tipo: "theory" }))}>
                Teoria
              </Pill>
            </div>

            {empty ? (
              <div className="mx-auto mt-20 flex max-w-[420px] flex-col items-center text-center">
                <Image src="/images/3d/esame-3d.png" alt="" width={96} height={96} className="size-24 object-contain" />
                <h2 className="mt-5 text-[22px] font-semibold text-[#222]">Ancora nessuna seduta</h2>
                <p className="mt-2 text-[16px] text-[#6a6a6a]">Le sedute arrivano con la prossima lettura del Portale.</p>
              </div>
            ) : (
              <div className="mt-8 grid grid-cols-1 gap-10 md:grid-cols-[400px_1fr] md:gap-16">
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
        ) : null}
      </SkeletonSwap>
    </div>
  );
}
