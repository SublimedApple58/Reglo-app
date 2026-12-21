"use client";

/**
 * Allievi v2, tab Fascicolo: «Pratica sul Portale» (REG-882, piano 014).
 *
 * Tre pratiche: richiesta d'esame (porta al foglio rosa), esercitazioni di
 * guida (solo B), prenotazione dell'esame. Una sola è protagonista: quella a
 * cui tocca adesso, in card con sotto le righe di ciò che manca. Le altre
 * scendono a righe calme. Ognuna apre la sua anteprima: i campi come andranno
 * sul Portale, già compilati, ciò che manca col bordo nero. «Invia al Portale»
 * resta spento e dice perché: in questo lotto non parte nessun invio.
 *
 * Dati da una GET avviata all'apertura della scheda (`loadPratica`, in cache per
 * allievo) e riletta in silenzio quando il fascicolo cambia.
 */

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";

import { Btn, Sheet } from "@/components/agenda-v3/kit";
import { SkBar } from "@/components/ui/skeleton-v2";
import { IcoChevR } from "@/components/pages/Autoscuole/instructors-v2/shared";
import type { PortalePreview, PreviewIssue } from "@/lib/portale/preview";
import { cn } from "@/lib/utils";

import p from "./pratica.module.css";

type Previews = PortalePreview[];
const cache = new Map<string, { data?: Previews | null; inflight?: Promise<Previews | null> }>();

export function loadPratica(studentId: string, force = false) {
  const e = cache.get(studentId) ?? {};
  cache.set(studentId, e);
  if (e.inflight && !force) return e.inflight;
  e.inflight = fetch(`/api/students/${studentId}/portale-pratica`, { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : null))
    .then((r: { previews?: Previews | null } | null) => (e.data = r?.previews?.length ? r.previews : null))
    .catch(() => (e.data = null))
    .finally(() => {
      e.inflight = undefined;
    });
  return e.inflight;
}

const OWNER_LABEL: Record<PreviewIssue["owner"], string> = {
  student: "Dal fascicolo",
  office: "Segreteria",
  owner: "Impostazioni",
};

export function PortalePratica({
  studentId,
  reloadKey,
  onOpenEntry,
  entryKeys,
}: {
  studentId: string;
  reloadKey: unknown;
  /** Apre la voce del fascicolo (`personal`, `residence`, `medical`…). */
  onOpenEntry: (key: string) => void;
  /** Voci del fascicolo che esistono: una riga si apre solo se la sua voce c'è. */
  entryKeys: string[];
}) {
  const [data, setData] = React.useState<Previews | null | undefined>(() => cache.get(studentId)?.data);
  // Il foglio resta montato: si cambia solo cosa mostra.
  const [openKind, setOpenKind] = React.useState<PortalePreview["kind"] | null>(null);
  const [shownKind, setShownKind] = React.useState<PortalePreview["kind"]>("exam_request");
  const first = React.useRef(true);
  const router = useRouter();
  const pathname = usePathname();

  React.useEffect(() => {
    let live = true;
    void loadPratica(studentId, !first.current).then((x) => live && setData(x));
    first.current = false;
    return () => {
      live = false;
    };
  }, [studentId, reloadKey]);

  const goPane = (pane: string) => {
    const locale = pathname?.split("/")[1] || "it";
    router.push(`/${locale}/user/autoscuole?tab=settings&pane=${pane}`);
  };
  const fix = (key: string | undefined) => {
    if (!key) return undefined;
    if (key === "settings") return () => goPane("portale&sub=codici");
    if (key === "instructors" || key === "vehicles") return () => goPane(key);
    if (entryKeys.includes(key)) return () => onOpenEntry(key);
    return undefined;
  };

  if (data === undefined) {
    return (
      <section className={p.section} aria-hidden>
        <SkBar w={200} h={22} />
        <div className={p.card} style={{ cursor: "default", marginTop: 16 }}>
          <SkBar w={56} h={56} />
          <div className={p.cardText}>
            <SkBar w={220} h={16} />
            <div style={{ marginTop: 8 }}>
              <SkBar w={160} h={12} />
            </div>
          </div>
        </div>
      </section>
    );
  }
  // Nessuna pratica aperta (allievo senza percorso): la sezione non c'è.
  if (data === null) return null;

  // Protagonista: la prima pratica non ancora fatta e già a questo passo.
  const lead = data.find((d) => !d.sent && !d.waiting) ?? data[0];
  const rest = data.filter((d) => d !== lead);
  const show = (kind: PortalePreview["kind"]) => {
    setShownKind(kind);
    setOpenKind(kind);
  };
  const shown = data.find((d) => d.kind === shownKind) ?? lead;

  const blocking = lead.issues.filter((i) => i.blocking);
  const warnings = lead.issues.filter((i) => !i.blocking);
  const pct = lead.total ? Math.round((lead.filled / lead.total) * 100) : 0;

  return (
    <section className={p.section} data-testid="portale-pratica">
      <h3 className={p.title}>Pratica sul Portale</h3>
      <div
        role="button"
        tabIndex={0}
        className={p.card}
        onClick={() => show(lead.kind)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            show(lead.kind);
          }
        }}
        data-testid="portale-pratica-card"
        data-kind={lead.kind}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={lead.icon} alt="" />
        <div className={p.cardText}>
          <b>{lead.cardTitle}</b>
          <span>
            {statusOf(lead)}
            {lead.sent || lead.waiting ? "" : ` · ${lead.filled} campi su ${lead.total}`}
          </span>
          {!lead.sent && !lead.waiting && (
            <div className={p.meter} aria-hidden>
              <i style={{ width: `${pct}%` }} />
            </div>
          )}
        </div>
        <Btn variant="secondary" tabIndex={-1}>
          Vedi la pratica
        </Btn>
      </div>

      {lead.issues.length > 0 && (
        <div className={p.checks} data-testid="portale-pratica-checks">
          {[...blocking, ...warnings].map((i) => {
            const onClick = fix(i.fix);
            return (
              <button
                key={i.key}
                type="button"
                className={cn(p.check, !onClick && p.checkStatic)}
                onClick={onClick}
                tabIndex={onClick ? 0 : -1}
              >
                <span className={cn(!i.blocking && p.soft)}>{i.text}</span>
                <span>{OWNER_LABEL[i.owner]}</span>
              </button>
            );
          })}
        </div>
      )}

      {rest.length > 0 && (
        <div className={p.more} data-testid="portale-pratica-more">
          {rest.map((d) => (
            <button key={d.kind} type="button" className={p.row} onClick={() => show(d.kind)} data-testid={`portale-pratica-row-${d.kind}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={d.icon} alt="" />
              <div>
                <b>{d.cardTitle}</b>
                <span>{statusOf(d)}</span>
              </div>
              <IcoChevR size={18} />
            </button>
          ))}
        </div>
      )}

      <PraticaSheet data={shown} open={openKind !== null} onClose={() => setOpenKind(null)} />
    </section>
  );
}

/** Una frase sola: fatta, in attesa del passo prima, pronta, o quanti dati mancano. */
function statusOf(d: PortalePreview) {
  if (d.sent) return d.sent.label;
  if (d.waiting) return d.waiting;
  const n = d.issues.filter((i) => i.blocking).length;
  if (d.ready || n === 0) return "Pronta per il Portale";
  return n === 1 ? "Manca un dato per inviarla" : `Mancano ${n} dati per inviarla`;
}

function PraticaSheet({ data, open, onClose }: { data: PortalePreview; open: boolean; onClose: () => void }) {
  // Il foglio è uno per tutte le pratiche: a ogni apertura si riparte dall'alto.
  const body = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    if (!open) return;
    for (let el = body.current?.parentElement; el; el = el.parentElement) {
      if (el.scrollHeight > el.clientHeight + 1 && getComputedStyle(el).overflowY !== "visible") {
        el.scrollTop = 0;
        break;
      }
    }
  }, [open, data.kind]);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      wide
      footer={
        <div className={p.foot}>
          <p>{data.send.reason}</p>
          <Btn variant="primary" size="lg" disabled data-testid="portale-pratica-send">
            Invia al Portale
          </Btn>
        </div>
      }
    >
      <div ref={body} data-testid="portale-pratica-sheet" data-kind={data.kind} className={p.sheetBody}>
        <div className={p.sheetHead}>
          <h2>{data.title}</h2>
          <p>
            {data.subtitle} · {data.filled} campi su {data.total}
          </p>
        </div>
        {data.groups.map((g) => (
          <section key={g.key} className={p.group}>
            <h3>{g.title}</h3>
            {g.note && <p>{g.note}</p>}
            <div className={cn(p.grid, g.key.startsWith("lesson:") && p.grid3)}>
              {g.fields.map((f) => {
                const missing = f.state === "missing" || f.state === "invalid";
                return (
                  <div key={f.key} className={cn(p.field, missing && p.fieldMissing)} data-state={f.state}>
                    <small>{f.label}</small>
                    <b>{f.value ?? "Manca"}</b>
                    {f.note && <span className={p.fieldNote}>{f.note}</span>}
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </Sheet>
  );
}
