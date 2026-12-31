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
import { createPortal } from "react-dom";
import { usePathname, useRouter } from "next/navigation";

import { Btn, Sheet, styles as kit } from "@/components/agenda-v3/kit";
import { SkBar } from "@/components/ui/skeleton-v2";
import { DataList, DataRow } from "@/components/ui/v2/data";
import { IcoChevR } from "@/components/pages/Autoscuole/instructors-v2/shared";
import type { PortalePreview, PreviewIssue } from "@/lib/portale/preview";
import type { PortalePreviewWithSubmission } from "@/lib/portale/submit/state";
import { cn } from "@/lib/utils";

import { aggiornaPraticaDalPortale, usePortaleVista } from "./portale-vista";
import p from "./pratica.module.css";

type Previews = PortalePreviewWithSubmission[];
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

  // Mentre un invio o una verifica aspettano nella coda la pratica si rilegge in silenzio, ogni 30 s e
  // solo finché il foglio è aperto: il lavoro lo fa il worker, la pagina legge soltanto lo stato
  // (regola fissa di Tiziano, 29/12: la coda non fa mai aspettare).
  const [verifying, setVerifying] = React.useState<string | null>(null);
  const busy = Boolean(data?.some((d) => d.submission?.status === "pending")) || verifying !== null;
  React.useEffect(() => {
    if (!busy) return;
    let live = true;
    const t = window.setInterval(() => {
      void loadPratica(studentId, true).then((x) => {
        if (!live) return;
        setData(x);
        if (verifying && x?.every((d) => d.submission?.id !== verifying || d.submission.status !== "unknown")) setVerifying(null);
      });
    }, 30_000);
    return () => {
      live = false;
      window.clearInterval(t);
    };
  }, [busy, studentId, verifying]);
  const refresh = React.useCallback(() => loadPratica(studentId, true).then((x) => setData(x)), [studentId]);
  // REG-882 piano 023: quando il Portale ha letto la pratica e «Aggiorna dal Portale» (stessa cache della scheda)
  const { vista } = usePortaleVista(studentId, true);
  const [reading, setReading] = React.useState(false);
  const aggiorna = async () => {
    if (!vista?.praticaId || reading) return;
    setReading(true);
    await aggiornaPraticaDalPortale(studentId, vista.praticaId);
    setReading(false);
    void refresh();
  };
  const lettura = vista?.lettura ?? null;
  const inLettura = reading || lettura?.stato === "in-corso";
  const headText = !lettura
    ? null
    : inLettura
      ? "In lettura, puoi chiudere"
      : lettura.stato === "letta"
        ? `Letta ${lettura.letta}`
        : lettura.stato === "mai"
          ? "Mai letta dal Portale"
          : lettura.stato === "non-riuscita"
            ? "Lettura non riuscita: ci pensa Reglo"
            : lettura.stato === "credenziali"
              ? "Il Portale non accetta le credenziali"
              : null;
  const showBtn = Boolean(lettura && vista?.praticaId && (inLettura || lettura.puoAggiornare));
  const hasHead = Boolean(headText || showBtn);
  const head = (
    <div className={cn(hasHead && p.head)}>
      <h3 className={p.title}>Pratica sul Portale</h3>
      {hasHead ? (
        <div className={p.headSide}>
          {headText ? <span key={headText} className={p.headText}>{headText}</span> : null}
          {showBtn ? (
            <Btn loading={inLettura} disabled={inLettura} onClick={() => void aggiorna()}>
              Aggiorna dal Portale
            </Btn>
          ) : null}
        </div>
      ) : null}
    </div>
  );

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
        <div className={cn(hasHead && p.head)}>
          <SkBar w={200} h={22} />
        </div>
        <div className={p.card} style={{ cursor: "default", marginTop: hasHead ? 0 : 16 }}>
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
  // Protagonista: la prossima pratica da fare; inviata la prima, passa alla successiva.
  const lead = data.find((d) => !d.sent && !d.waiting) ?? data.find((d) => !d.sent) ?? data[0];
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
      {head}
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
        <span className={p.cardChev}>
          <IcoChevR size={18} />
        </span>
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

      <PraticaSheet
        data={shown}
        studentId={studentId}
        open={openKind !== null}
        onClose={() => setOpenKind(null)}
        onRefresh={refresh}
        verifying={verifying}
        onVerify={(id) => setVerifying(id)}
        onFix={(key) => {
          const go = fix(key);
          if (!go) return;
          setOpenKind(null);
          go();
        }}
        onSettings={() => goPane("portale")}
      />
    </section>
  );
}

const SUB_STATUS: Record<string, string> = {
  pending: "In attesa, ci pensa Reglo",
  unknown: "Invio da verificare",
  rejected: "Da correggere",
  stopped: "Accesso al Portale fermo",
};

/** Una frase sola: fatta, in attesa del passo prima, pronta, o quanti dati mancano. */
function statusOf(d: PortalePreviewWithSubmission) {
  if (d.sent) return d.sent.label;
  const sub = d.submission?.status
    ? d.submission.status === "pending" && d.submission.coda?.riga.tipo === "in-corso"
      ? "Invio in corso, ci pensa Reglo"
      : SUB_STATUS[d.submission.status]
    : null;
  if (sub) return sub;
  if (d.waiting) return d.waiting;
  const n = d.issues.filter((i) => i.blocking).length;
  if (d.ready || n === 0) return "Pronta per il Portale";
  return n === 1 ? "Manca un dato per inviarla" : `Mancano ${n} dati per inviarla`;
}

type View = "form" | "running" | "receipt" | "fix" | "verify" | "blocked";

function viewOf(d: PortalePreviewWithSubmission): View {
  switch (d.submission?.status) {
    case "pending":
      return "running";
    case "sent":
      return "receipt";
    case "rejected":
      return "fix";
    case "unknown":
      return "verify";
    case "stopped":
      return "blocked";
    default:
      return "form";
  }
}

const KIND_OBJECT: Record<PortalePreview["kind"], string> = {
  exam_request: "la richiesta d'esame",
  driving_lessons: "le esercitazioni di guida",
  exam_booking: "la prenotazione dell'esame",
};
const RECEIPT_TITLE: Record<PortalePreview["kind"], string> = {
  exam_request: "Richiesta inviata",
  driving_lessons: "Guide registrate",
  exam_booking: "Esame prenotato",
};

const Check = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M5 12l5 5 9-10" />
  </svg>
);

function PraticaSheet({
  data,
  studentId,
  open,
  onClose,
  onRefresh,
  verifying,
  onVerify,
  onFix,
  onSettings,
}: {
  data: PortalePreviewWithSubmission;
  studentId: string;
  open: boolean;
  onClose: () => void;
  onRefresh: () => Promise<unknown>;
  verifying: string | null;
  onVerify: (id: string) => void;
  onFix: (key: string | undefined) => void;
  onSettings: () => void;
}) {
  const view = viewOf(data);
  const sub = data.submission;
  const [confirm, setConfirm] = React.useState(false);
  const [sending, setSending] = React.useState(false);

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
  }, [open, data.kind, view]);

  const send = async () => {
    setSending(true);
    const r = await fetch(`/api/students/${studentId}/portale-pratica/invio`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind: data.kind }),
    }).catch(() => null);
    await onRefresh();
    setSending(false);
    setConfirm(false);
    if (!r?.ok) return;
  };
  const coda = sub?.coda?.riga ?? null;
  const [annulling, setAnnulling] = React.useState(false);
  const annulla = async () => {
    if (!sub?.coda) return;
    setAnnulling(true);
    await fetch(`/api/autoscuole/portale/operazioni/${sub.coda.id}/annulla`, { method: "POST" }).catch(() => null);
    await onRefresh();
    setAnnulling(false);
  };
  const verify = async () => {
    if (!sub) return;
    onVerify(sub.id);
    await fetch(`/api/students/${studentId}/portale-pratica/verifica`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id: sub.id }),
    }).catch(() => null);
  };

  const footer = (() => {
    // Piano 018 fase 5: l'invio aspetta nella coda del Portale. Una riga, nessun allarme; nera con UNA
    // azione solo se c'è qualcosa da fare (credenziali).
    if (view === "running" && coda?.tipo === "azione")
      return (
        <>
          <p className={p.footLead} data-testid="portale-coda-riga">
            {coda.testo}
          </p>
          <Btn variant="primary" size="lg" onClick={onSettings}>
            {coda.cta.label}
          </Btn>
        </>
      );
    if (view === "running" && coda?.tipo === "calma")
      return (
        <>
          <p data-testid="portale-coda-riga">{coda.testo}</p>
          {coda.annullabile ? (
            <Btn variant="secondary" size="lg" loading={annulling} onClick={annulla} data-testid="portale-coda-annulla">
              Annulla l&apos;invio
            </Btn>
          ) : null}
        </>
      );
    if (view === "running")
      return (
        <>
          <p data-testid="portale-coda-riga">Ci pensa Reglo: puoi chiudere.</p>
          <Btn variant="secondary" size="lg" onClick={onClose}>
            Chiudi
          </Btn>
        </>
      );
    if (view === "receipt")
      return (
        <>
          <p>{data.kind === "exam_request" ? "Il foglio rosa arriva dal Portale: lo leggiamo noi e lo trovi qui." : "Lo stato arriva dal Portale: lo leggiamo noi e lo trovi qui."}</p>
          <Btn variant="primary" size="lg" onClick={onClose}>
            Fatto
          </Btn>
        </>
      );
    if (view === "fix")
      return (
        <>
          <p>Corretto il dato, la pratica torna pronta.</p>
          <Btn variant="primary" size="lg" onClick={() => onFix(sub?.field?.fix ?? sub?.field?.key)}>
            Apri il fascicolo
          </Btn>
        </>
      );
    if (view === "verify" && verifying === sub?.id)
      return (
        <>
          <p data-testid="portale-verifica-chiesta">Verifica chiesta: ci pensa Reglo, puoi chiudere.</p>
          <Btn variant="secondary" size="lg" onClick={onClose}>
            Chiudi
          </Btn>
        </>
      );
    if (view === "verify")
      return (
        <>
          <p>Nessun nuovo invio finché non è chiaro.</p>
          <Btn variant="primary" size="lg" onClick={verify}>
            Cerca sul Portale
          </Btn>
        </>
      );
    if (view === "blocked")
      return (
        <>
          <p>Le altre pratiche aspettano lo stesso accesso.</p>
          <Btn variant="primary" size="lg" onClick={onSettings}>
            Apri le impostazioni
          </Btn>
        </>
      );
    return (
      <>
        {data.send.enabled && data.sendLine ? (
          <p>
            <b className={p.footLead}>{data.sendLine.lead}</b>
            {data.sendLine.rest}
          </p>
        ) : (
          <p>{data.send.reason}</p>
        )}
        <Btn variant="primary" size="lg" disabled={!data.send.enabled} onClick={() => setConfirm(true)} data-testid="portale-pratica-send">
          Invia al Portale
        </Btn>
      </>
    );
  })();

  return (
    <>
      <Sheet
        open={open}
        onClose={onClose}
        wide
        fit
        footer={
          <div key={view} className={cn(p.foot, p.swap)}>
            {footer}
          </div>
        }
      >
        <div ref={body} data-testid="portale-pratica-sheet" data-kind={data.kind} data-view={view}>
          <div key={`${data.kind}:${view}`} className={p.sheetBody}>
            {view === "form" && <FormView data={data} />}
            {view === "running" && sub && <RunningView sub={sub} attesa={coda?.tipo === "calma" || coda?.tipo === "azione"} />}
            {view === "receipt" && sub && <ReceiptView data={data} sub={sub} studentId={studentId} />}
            {view === "fix" && sub && <FixView sub={sub} />}
            {view === "verify" && sub && <VerifyView data={data} sub={sub} />}
            {view === "blocked" && sub && <BlockedView data={data} sub={sub} />}
          </div>
        </div>
      </Sheet>
      <ConfirmDialog
        open={open && confirm}
        title={`Inviare ${KIND_OBJECT[data.kind]}${data.studentName ? ` di ${data.studentName}` : ""}?`}
        cost={data.kind === "exam_request" && data.sendLine?.lead.includes("€") ? data.sendLine.lead.replace("Parte ora e scala ", "") : null}
        sending={sending}
        onCancel={() => setConfirm(false)}
        onSend={send}
      />
    </>
  );
}

function FormView({ data }: { data: PortalePreviewWithSubmission }) {
  return (
    <>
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
          {/* regole UI v2: i dati del modulo sono righe a colonna singola (etichetta, valore a destra), mai caselle a griglia */}
          <DataList>
            {g.fields.map((f) => {
              const missing = f.state === "missing" || f.state === "invalid";
              return (
                <DataRow key={f.key} testId={`portale-campo-${f.key}`} title={f.label} sub={f.note ?? undefined} value={f.value ?? "Manca"} strong={missing} />
              );
            })}
          </DataList>
        </section>
      ))}
    </>
  );
}

type Sub = NonNullable<PortalePreviewWithSubmission["submission"]>;

function RunningView({ sub, attesa }: { sub: Sub; attesa: boolean }) {
  const done = sub.steps.filter((s) => s.at).length;
  const current = sub.steps.findIndex((s) => !s.at);
  return (
    <>
      <div className={p.sheetHead}>
        <h2>{attesa ? "Invio in attesa" : "Invio in corso"}</h2>
        <p>Puoi chiudere: l&apos;invio continua e il risultato arriva nel fascicolo.</p>
      </div>
      <div className={p.progress} aria-hidden>
        <i style={{ transform: `scaleX(${Math.max(0.08, (done + 0.5) / sub.steps.length)})` }} />
      </div>
      <div className={p.steps}>
        {sub.steps.map((s, i) => (
          <div key={s.key} className={cn(p.step, (attesa ? i >= current : i > current) && current >= 0 && p.stepWait)}>
            <span className={p.stepGlyph}>
              {s.at ? <Check /> : i === current && !attesa ? <span className={p.ring} /> : <i className={p.dot} />}
            </span>
            {s.label}
            <span>{s.at ?? ""}</span>
          </div>
        ))}
      </div>
    </>
  );
}

const romeDateTime = (iso: string) => {
  const f = new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(iso));
  const g = Object.fromEntries(f.map((x) => [x.type, x.value]));
  return { date: `${g.day}/${g.month}/${g.year}`, time: `${g.hour}:${g.minute}` };
};

function ReceiptView({ data, sub, studentId }: { data: PortalePreviewWithSubmission; sub: Sub; studentId: string }) {
  const at = romeDateTime(sub.finishedAt ?? sub.startedAt);
  return (
    <>
      <div className={p.hero}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={data.icon} alt="" />
        <div className={p.sheetHead}>
          <h2>{RECEIPT_TITLE[data.kind]}</h2>
          <p>
            Il Portale l&apos;ha accettata alle {at.time} del {at.date}.
          </p>
        </div>
      </div>
      <div className={p.kv}>
        {sub.marcaOperativa && <Row k="Marca operativa" v={sub.marcaOperativa} />}
        {sub.protocollo && <Row k="Protocollo" v={sub.protocollo} />}
        {sub.portaleStatusLabel && <Row k="Stato sul Portale" v={sub.portaleStatusLabel} />}
        {sub.paid && <Row k="Pagata" v={sub.paid} />}
        {sub.confirmedByName && <Row k="Inviata da" v={sub.confirmedByName} />}
        {sub.hasReceipt && (
          <a className={cn(p.kvRow, p.kvLink)} href={`/api/students/${studentId}/portale-pratica/ricevuta?id=${sub.id}`} target="_blank" rel="noreferrer">
            <span>Ricevuta del Portale</span>
            <IcoChevR size={16} />
          </a>
        )}
      </div>
    </>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className={p.kvRow}>
      <span>{k}</span>
      <span>{v}</span>
    </div>
  );
}

function Msg({ label, text }: { label: string; text: string }) {
  return (
    <div className={p.msg}>
      <small>{label}</small>
      <p>{text}</p>
    </div>
  );
}

function FixView({ sub }: { sub: Sub }) {
  return (
    <>
      <div className={p.sheetHead}>
        <h2>Da correggere</h2>
        <p>Il Portale non ha accettato la richiesta. Non è partito nessun pagamento.</p>
      </div>
      {sub.meaning && <Msg label="Cosa significa" text={sub.meaning} />}
      {sub.portaleText && <Msg label="Testo del Portale" text={sub.portaleText.replace(/^([A-Z]{2}\d{3,5})\s*-\s*/, "$1 — ")} />}
      {sub.field && (
        <section className={p.group}>
          <h3>Campo da correggere</h3>
          <DataList>
            <DataRow title={sub.field.label} sub={sub.field.note ?? undefined} value={sub.field.value ?? "Manca"} strong />
          </DataList>
        </section>
      )}
    </>
  );
}

function VerifyView({ data, sub }: { data: PortalePreviewWithSubmission; sub: Sub }) {
  const at = romeDateTime(sub.startedAt);
  const last = [...sub.steps].reverse().find((s) => s.at);
  const seen = last ? sub.steps[sub.steps.indexOf(last) + 1] ?? last : null;
  return (
    <>
      <div className={p.sheetHead}>
        <h2>Invio da verificare</h2>
        <p>Non sappiamo se la richiesta è arrivata. Per non pagarla due volte, Reglo non la rimanda da sola.</p>
      </div>
      <div className={p.kv}>
        <Row k="Inviata" v={`${at.date} alle ${at.time}`} />
        {seen && <Row k="Ultimo passo visto" v={seen.key === "confirm" ? "Conferma" : seen.label} />}
        {data.kind === "exam_request" && sub.paid && <Row k="Pagamento" v="Forse scalato" />}
      </div>
      <Msg label="Cosa facciamo" text="Cerchiamo la richiesta sul Portale per codice fiscale. Se c'è la colleghiamo, se non c'è la pratica torna pronta." />
    </>
  );
}

function BlockedView({ data, sub }: { data: PortalePreviewWithSubmission; sub: Sub }) {
  return (
    <>
      <div className={p.sheetHead}>
        <h2>Accesso al Portale fermo</h2>
        <p>{sub.meaning} Ci siamo fermati al primo errore per non bloccare l&apos;utenza.</p>
      </div>
      {sub.todo && <Msg label="Cosa fare" text={sub.todo} />}
      <div className={p.kv}>
        <Row k={data.title} v="Non inviata" />
      </div>
    </>
  );
}

function ConfirmDialog({
  open,
  title,
  cost,
  sending,
  onCancel,
  onSend,
}: {
  open: boolean;
  title: string;
  cost: string | null;
  sending: boolean;
  onCancel: () => void;
  onSend: () => void;
}) {
  const [host, setHost] = React.useState<HTMLElement | null>(null);
  React.useEffect(() => setHost(document.body), []);
  // Esc chiude il dialog, non il foglio sotto.
  React.useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      if (!sending) onCancel();
    };
    window.addEventListener("keydown", h, true);
    return () => window.removeEventListener("keydown", h, true);
  }, [open, sending, onCancel]);
  if (!host) return null;
  return createPortal(
    <div className={cn(kit.layer, p.dlgLayer, open && p.dlgOpen)} aria-hidden={!open}>
      <div className={p.dlgScrim} onClick={() => !sending && onCancel()} />
      <div role="alertdialog" aria-modal="true" aria-label={title} className={p.dlg}>
        <h4>{title}</h4>
        <ul>
          <li>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
              <path d="M5 12h14M13 6l6 6-6 6" />
            </svg>
            Reglo entra sul Portale e compila la richiesta con questi dati.
          </li>
          <li>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
              <circle cx="12" cy="12" r="9" />
              <path d="M12 7v5l3 2" />
            </svg>
            Prima di confermare ricontrolla che il Portale mostri gli stessi valori.
          </li>
          <li>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
              <path d="M12 3v12M7 10l5 5 5-5M5 21h14" />
            </svg>
            {cost ? `Scala ${cost} dal credito. Da Reglo non si annulla.` : "Da Reglo non si annulla."}
          </li>
        </ul>
        <div className={p.dlgActs}>
          <Btn variant="secondary" size="lg" className={p.dlgCancel} onClick={onCancel} disabled={sending}>
            Annulla
          </Btn>
          <Btn variant="primary" size="lg" loading={sending} onClick={onSend} data-testid="portale-pratica-confirm">
            Invia
          </Btn>
        </div>
      </div>
    </div>,
    host,
  );
}
