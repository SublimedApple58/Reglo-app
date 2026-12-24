"use client";

/**
 * «Cancellazioni tardive» nel pannello unico dell'Agenda (Tiziano, 24/12/2026:
 * si gestiscono dove si gestiscono le guide, non più in Allievi). Elenco «Da
 * decidere» e «Decise»; un tocco apre il racconto della guida con UNA CTA
 * primaria («Addebita»). I blocchi in griglia non cambiano.
 */

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";

import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { DataBody, DataList, DataRow, DataSection } from "@/components/ui/v2/data";
import { resolveLateCancellation } from "@/lib/actions/autoscuole.actions";
import { formatStoredName, type StudentNameOrder } from "@/lib/autoscuole/student-name-order";

import { Btn, Face, Row, Rows, SidePanel, styles as s } from "./kit";
import { Back, DAY_LONG, hhmm, MON_SHORT, typeLabel, type PanelContent } from "./panel-kit";

export type LateCancellation = {
  id: string;
  kind: "late_cancellation" | "no_show";
  startsAt: string;
  cancelledAt: string | null;
  createdAt: string;
  timeDeltaMinutes: number | null;
  penaltyCutoffHours: number;
  studentName: string | null;
  studentId: string;
  instructorName: string | null;
  lessonType: string;
  durationMinutes: number;
  studentLateCancellationsCount: number;
  creditApplied: boolean;
};

export type DecidedLate = {
  id: string;
  kind: "late_cancellation" | "no_show";
  startsAt: string;
  studentId: string;
  studentName: string | null;
  action: "charged" | "dismissed";
  creditRefunded: boolean;
};

export type LateData = { pending: LateCancellation[]; decided: DecidedLate[] };

/* ── dati ─────────────────────────────────────────────────────────────── */

const ENDPOINT = "/api/autoscuole/late-cancellations";
const REFRESH_MS = 60_000;
/** Tornando in Agenda l'icona c'è già, col numero di prima, mentre si rilegge. */
let cached: { companyId: string; data: LateData | null } | null = null;

export function useLateData(companyId: string | null) {
  const [data, setData] = React.useState<LateData | null>(() => (cached && cached.companyId === companyId ? cached.data : null));
  const company = React.useRef(companyId);
  company.current = companyId;
  const reload = React.useCallback(async () => {
    const asked = company.current;
    const res = await fetch(ENDPOINT, { cache: "no-store" }).catch(() => null);
    // rete giù: resta quello che c'è; 403 = non decide lui, l'entrata non compare
    if (!asked || !res || (!res.ok && res.status !== 403)) return;
    const body = res.ok ? await res.json().catch(() => null) : null;
    if (asked !== company.current) return;
    const next = body?.success ? (body.data as LateData) : null;
    cached = { companyId: asked, data: next };
    setData((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
  }, []);
  React.useEffect(() => {
    if (!companyId) return;
    void reload();
    const visible = () => document.visibilityState === "visible" && void reload();
    document.addEventListener("visibilitychange", visible);
    const t = window.setInterval(visible, REFRESH_MS);
    return () => {
      document.removeEventListener("visibilitychange", visible);
      window.clearInterval(t);
    };
  }, [companyId, reload]);
  return { data, reload };
}

/* ── parole ───────────────────────────────────────────────────────────── */

const span = (minutes: number) => {
  const m = Math.abs(minutes);
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h > 0) return r ? `${h} h ${r} min` : `${h} h`;
  return `${r} min`;
};
/** Il preavviso dato, corto, per la riga. */
export const noticeShort = (c: LateCancellation) => {
  if (c.kind === "no_show") return "Nessun preavviso, assente";
  if (c.timeDeltaMinutes == null) return "Annullata in ritardo";
  if (c.timeDeltaMinutes <= 0) return "Nessun preavviso, annullata dopo l'inizio";
  // in elenco bastano le ore: i minuti stanno nel dettaglio
  return `Annullata ${span(c.timeDeltaMinutes >= 60 ? Math.floor(c.timeDeltaMinutes / 60) * 60 : c.timeDeltaMinutes)} prima`;
};
export const when = (iso: string) => {
  const d = new Date(iso);
  return `${DAY_LONG[d.getDay()].slice(0, 3)} ${d.getDate()} ${MON_SHORT[d.getMonth()]}, ${hhmm(d)}`;
};
const outcome = (c: DecidedLate) => (c.creditRefunded ? "Credito restituito" : c.action === "charged" ? "Addebitata" : "Non addebitata");
const lessonType = (type: string) =>
  type === "esame" ? "Esame" : type === "group_lesson" || type === "group" ? "Guida di gruppo" : type === "guida" ? "Guida" : typeLabel([type]);

/* ── pannello ─────────────────────────────────────────────────────────── */

export type LateCtx = {
  data: LateData | null;
  /** La guida aperta; `null` = l'elenco. */
  id: string | null;
  nameOrder: StudentNameOrder;
  onOpen: (id: string | null) => void;
  /** Aperta da sola (campanella, scheda allievo): niente «Indietro» verso l'elenco. */
  solo?: boolean;
  /** Già nella scheda di quell'allievo: il nome non porta da nessuna parte. */
  inProfile?: boolean;
  /** Dopo una decisione: elenco e settimana si rileggono. */
  onDecided: () => Promise<void> | void;
};

export function useLate(c: LateCtx | null): PanelContent | null {
  const toast = useFeedbackToast();
  const router = useRouter();
  const pathname = usePathname();
  const [busy, setBusy] = React.useState<null | "charge" | "dismiss">(null);
  if (!c?.data) return null;
  const { data, nameOrder } = c;
  const nameOf = (n: string | null) => (n ? formatStoredName(n, nameOrder) : "Allievo sconosciuto");
  const openStudent = (id: string) => router.push(`${pathname}?tab=students&student=${id}&pane=lessons`);
  const open = c.id ? data.pending.find((x) => x.id === c.id) ?? null : null;

  if (open) {
    const name = nameOf(open.studentName);
    const noShow = open.kind === "no_show";
    const notice =
      noShow
        ? "Nessuno"
        : open.timeDeltaMinutes == null
          ? null
          : open.timeDeltaMinutes <= 0
            ? `Nessuno: annullata ${span(open.timeDeltaMinutes)} dopo l'inizio`
            : `${span(open.timeDeltaMinutes)} (minimo ${open.penaltyCutoffHours} h)`;
    const count = open.studentLateCancellationsCount;
    const decide = async (action: "charge" | "dismiss") => {
      setBusy(action);
      const res = await resolveLateCancellation({ appointmentId: open.id, action }).catch(() => ({ success: false as const, message: undefined }));
      if (!res.success) {
        setBusy(null);
        toast.error({ description: res.message ?? "Non è andata. Riprova." });
        return;
      }
      // la guida esce da «Da decidere» e il pannello torna da solo all'elenco
      await c.onDecided();
      setBusy(null);
      toast.success({ description: res.message ?? "Fatto." });
    };
    // guida passata registrata a posteriori: «Prenotata il» viene dopo, e va detto
    const bookedAfter = new Date(open.createdAt) > new Date(open.startsAt);
    return {
      key: `late:${open.id}`,
      body: (
        <>
          {c.solo ? null : <Back onClick={() => c.onOpen(null)} />}
          <h2 className={s.ptitle}>{noShow ? "Assenza senza disdetta" : "Cancellazione tardiva"}</h2>
          <div className={s.sec}>
            <Rows>
              <Row k="Allievo" face={{ name }} onClick={c.inProfile ? undefined : () => openStudent(open.studentId)}>
                {name}
              </Row>
              {/* il preavviso si legge in ordine di tempo: prenotata, prevista, annullata */}
              <Row k="Prenotata il" sub={bookedAfter ? "Registrata dopo la guida" : undefined}>
                {when(open.createdAt)}
              </Row>
              <Row k="Guida prevista" sub={`${open.durationMinutes} min`}>
                {when(open.startsAt)}
              </Row>
              <Row k="Annullata il">{noShow || !open.cancelledAt ? "Non annullata, assente" : when(open.cancelledAt)}</Row>
              {notice ? <Row k="Preavviso">{notice}</Row> : null}
              <Row k="Tipo">{lessonType(open.lessonType)}</Row>
              {open.instructorName ? <Row k="Istruttore">{open.instructorName}</Row> : null}
              <Row k="Ultime 4 settimane">{count <= 1 ? "È la prima" : `${count} tra tardive e assenze`}</Row>
              <Row k="Pagamento" wrap>
                {open.creditApplied ? "Coperta da un credito guida: puoi trattenerlo o restituirlo" : "Se la addebiti resta da pagare nella scheda dell'allievo"}
              </Row>
            </Rows>
          </div>
        </>
      ),
      footer: (
        <div className={s.footRow}>
          <Btn variant="secondary" size="lg" style={{ flex: 1 }} loading={busy === "dismiss"} disabled={busy === "charge"} onClick={() => void decide("dismiss")}>
            {open.creditApplied ? "Restituisci" : "Non addebitare"}
          </Btn>
          <Btn variant="primary" size="lg" style={{ flex: 1 }} loading={busy === "charge"} disabled={busy === "dismiss"} onClick={() => void decide("charge")}>
            {open.creditApplied ? "Trattieni" : "Addebita"}
          </Btn>
        </div>
      ),
    };
  }

  const { pending, decided } = data;
  return {
    key: "late",
    body: (
      <>
        <h2 className={s.ptitle}>Cancellazioni tardive</h2>
        {!pending.length && !decided.length ? (
          <p className={s.psub}>Nessuna da decidere.</p>
        ) : (
          <DataBody>
            <DataSection title="Da decidere" n={pending.length}>
              <DataList shape="tardive" data-testid="late-pending">
                {pending.map((x) => (
                  <DataRow
                    key={x.id}
                    face={<Face name={nameOf(x.studentName)} userId={x.studentId} size={48} />}
                    title={nameOf(x.studentName)}
                    sub={
                      <>
                        Guida {when(x.startsAt).toLowerCase()}
                        <br />
                        {noticeShort(x)}
                      </>
                    }
                    wrap
                    chevron
                    onClick={() => c.onOpen(x.id)}
                  />
                ))}
              </DataList>
            </DataSection>
            <DataSection title="Decise" n={decided.length}>
              <DataList>
                {decided.map((x) => (
                  <DataRow
                    key={x.id}
                    face={<Face name={nameOf(x.studentName)} userId={x.studentId} size={48} />}
                    title={nameOf(x.studentName)}
                    sub={`${when(x.startsAt)} · ${outcome(x).toLowerCase()}`}
                    wrap
                    onClick={() => openStudent(x.studentId)}
                  />
                ))}
              </DataList>
            </DataSection>
          </DataBody>
        )}
      </>
    ),
  };
}

/** La sola decisione, nel pannello laterale, sopra la pagina in cui si è. */
export function LateDecisionPanel({ data, id, nameOrder, onClose, onDecided }: { data: LateData | null; id: string | null; nameOrder: StudentNameOrder; onClose: () => void; onDecided: () => Promise<void> | void }) {
  const found = Boolean(id && data?.pending.some((x) => x.id === id));
  const content = useLate(found ? { data, id, nameOrder, solo: true, onOpen: onClose, onDecided } : null);
  // decisa (o già decisa altrove): esce dalla coda e il pannello si chiude
  React.useEffect(() => {
    if (id && data && !found) onClose();
  }, [id, data, found, onClose]);
  return (
    <SidePanel open={content !== null} onClose={onClose} contentKey={content?.key ?? "none"} footer={content?.footer}>
      {content?.body}
    </SidePanel>
  );
}
