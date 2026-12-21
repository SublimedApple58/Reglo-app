"use client";

/**
 * Allievi v2, tab Fascicolo: «Pratica sul Portale» (REG-882, piano 014).
 *
 * Una card con la richiesta d'esame (porta al foglio rosa) e, sotto, in righe
 * calme, ciò che manca per inviarla (controllo «pronto per il Portale»). La card
 * apre l'anteprima: gli stessi campi della pratica sul Portale, già compilati
 * con i dati del fascicolo, ciò che manca col bordo nero. «Invia al Portale»
 * resta spento e dice perché: in questo lotto non parte nessun invio.
 *
 * Dati da una GET avviata all'apertura della scheda (`loadPratica`, in cache per
 * allievo) e riletta in silenzio quando il fascicolo cambia.
 */

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";

import { Btn, Sheet } from "@/components/agenda-v3/kit";
import { SkBar } from "@/components/ui/skeleton-v2";
import type { ExamIssue, ExamRequestPreview } from "@/lib/portale/exam-request/build";
import { cn } from "@/lib/utils";

import p from "./pratica.module.css";

const cache = new Map<string, { data?: ExamRequestPreview | null; inflight?: Promise<ExamRequestPreview | null> }>();

export function loadPratica(studentId: string, force = false) {
  const e = cache.get(studentId) ?? {};
  cache.set(studentId, e);
  if (e.inflight && !force) return e.inflight;
  e.inflight = fetch(`/api/students/${studentId}/portale-pratica`, { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : null))
    .then((r: { pratica?: ExamRequestPreview | null } | null) => (e.data = r?.pratica ?? null))
    .catch(() => (e.data = null))
    .finally(() => {
      e.inflight = undefined;
    });
  return e.inflight;
}

const OWNER_LABEL: Record<ExamIssue["owner"], string> = {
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
  const [data, setData] = React.useState<ExamRequestPreview | null | undefined>(() => cache.get(studentId)?.data);
  const [open, setOpen] = React.useState(false);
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

  const goSettings = () => {
    const locale = pathname?.split("/")[1] || "it";
    router.push(`/${locale}/user/autoscuole?tab=settings&pane=portale&sub=codici`);
  };
  const fix = (key: string | undefined) => {
    if (!key) return undefined;
    if (key === "settings") return goSettings;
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

  const blocking = data.issues.filter((i) => i.blocking);
  const warnings = data.issues.filter((i) => !i.blocking);
  const pct = data.total ? Math.round((data.filled / data.total) * 100) : 0;
  const status = data.sent
    ? `Inviata · marca operativa ${data.sent.marcaOperativa}`
    : data.ready
      ? "Pronta per il Portale"
      : blocking.length === 1
        ? "Manca un dato per inviarla"
        : `Mancano ${blocking.length} dati per inviarla`;

  return (
    <section className={p.section} data-testid="portale-pratica">
      <h3 className={p.title}>Pratica sul Portale</h3>
      <div
        role="button"
        tabIndex={0}
        className={p.card}
        onClick={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setOpen(true);
          }
        }}
        data-testid="portale-pratica-card"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/3d/esame-3d.png" alt="" />
        <div className={p.cardText}>
          <b>Richiesta d&apos;esame · Patente {data.category || "—"}</b>
          <span>
            {status}
            {data.sent ? "" : ` · ${data.filled} campi su ${data.total}`}
          </span>
          {!data.sent && (
            <div className={p.meter} aria-hidden>
              <i style={{ width: `${pct}%` }} />
            </div>
          )}
        </div>
        <Btn variant="secondary" tabIndex={-1}>
          Vedi la pratica
        </Btn>
      </div>

      {data.issues.length > 0 && (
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

      <PraticaSheet data={data} open={open} onClose={() => setOpen(false)} />
    </section>
  );
}

function PraticaSheet({ data, open, onClose }: { data: ExamRequestPreview; open: boolean; onClose: () => void }) {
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
      <div data-testid="portale-pratica-sheet">
        <div className={p.sheetHead}>
          <h2>Richiesta d&apos;esame</h2>
          <p>
            Patente {data.category || "—"} ·{" "}
            {data.variant === "medical_online" ? "con il certificato medico online" : "senza certificato medico online"}
            {" · "}
            {data.filled} campi su {data.total}
          </p>
        </div>
        {data.groups.map((g) => (
          <section key={g.key} className={p.group}>
            <h3>{g.title}</h3>
            {g.note && <p>{g.note}</p>}
            <div className={p.grid}>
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
