"use client";

import React from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useLocale } from "next-intl";
import * as Popover from "@radix-ui/react-popover";
import { IconChecks } from "@tabler/icons-react";

import { useAtomValue } from "jotai";
import { LateDecisionPanel, useLateData } from "@/components/agenda-v3/LatePanel";
import { companyAtom } from "@/atoms/company.store";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { LineIcon } from "@/components/ui/line-icon";
import { NameAvatar } from "@/components/ui/name-avatar";
import { Reveal, SkGhost, SkList, useSkSync } from "@/components/ui/skeleton-v2";
import { DataList, DataRow } from "@/components/ui/v2/data";
import { LATE_NOTIFICATION_KIND, lateNoticeText, type LateNoticeMeta } from "@/lib/autoscuole/late-notices";
import { TODO_NOTIFICATION_KIND, todoNoticeText, type TodoNoticeMeta } from "@/lib/autoscuole/fascicolo/todo-notices";
import { cn } from "@/lib/utils";

type NotificationItem = {
  id: string;
  kind: string;
  studentName: string | null;
  startsAt: string | null;
  instructorName: string | null;
  lessonType: string | null;
  meta: Record<string, unknown> | null;
  read: boolean;
  /** «Da fare»: la cosa è stata fatta. */
  resolved?: boolean;
  studentId?: string | null;
  appointmentId?: string | null;
  createdAt: string;
};

const POLL_MS = 25_000;
const ENDPOINT = "/api/autoscuole/owner-notifications";

const dayFmt = new Intl.DateTimeFormat("it-IT", {
  weekday: "short",
  day: "numeric",
  month: "short",
});
const timeFmt = new Intl.DateTimeFormat("it-IT", {
  hour: "2-digit",
  minute: "2-digit",
});

/** "dom 20 lug, 15:00" for the cancelled guide. */
function formatGuida(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  return `${dayFmt.format(d)}, ${timeFmt.format(d)}`;
}

/** Compact relative time in Italian: "adesso", "3 ore fa", "ieri", "3 giorni fa". */
function relativeTime(iso: string): string {
  const then = new Date(iso).getTime();
  const mins = Math.round((Date.now() - then) / 60000);
  if (mins < 1) return "adesso";
  if (mins < 60) return `${mins} min fa`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} ${hours === 1 ? "ora" : "ore"} fa`;
  const days = Math.round(hours / 24);
  if (days === 1) return "ieri";
  return `${days} giorni fa`;
}

export function OwnerNotificationsBell() {
  const toast = useFeedbackToast();
  const router = useRouter();
  const locale = useLocale();
  const [items, setItems] = React.useState<NotificationItem[]>([]);
  const [unread, setUnread] = React.useState(0);
  const [open, setOpen] = React.useState(false);
  const [loaded, setLoaded] = React.useState(false);
  // Hidden for non-owners (endpoint replies 403) — the bell is titolare-only.
  const [hidden, setHidden] = React.useState(false);
  // Seen notification ids, to toast only genuinely new arrivals (skip first load).
  const seenRef = React.useRef<Set<string> | null>(null);

  const fetchNotifications = React.useCallback(async () => {
    try {
      const res = await fetch(ENDPOINT, { cache: "no-store" });
      if (res.status === 403) {
        setHidden(true);
        return;
      }
      const payload = await res.json().catch(() => null);
      if (!payload?.success || !payload.data) return;
      const next: NotificationItem[] = payload.data.items ?? [];
      setItems(next);
      setUnread(payload.data.unreadCount ?? 0);
      setLoaded(true);

      // Toast on new arrivals (only after the first successful load).
      if (seenRef.current === null) {
        seenRef.current = new Set(next.map((n) => n.id));
      } else {
        const fresh = next.filter(
          (n) => !n.read && !seenRef.current!.has(n.id),
        );
        for (const n of next) seenRef.current.add(n.id);
        if (fresh.length) {
          const top = fresh[0];
          if (top.kind === "consortium_guide_request") {
            toast.info({
              title: "Nuova richiesta guida",
              description: `${String(top.meta?.schoolName ?? "Un'autoscuola")} chiede una guida per ${top.studentName ?? "un allievo"} — ${formatGuida(top.startsAt)}`,
            });
          } else if (
            top.kind === "consortium_guide_proposed" ||
            top.kind === "consortium_guide_accepted" ||
            top.kind === "consortium_guide_rejected"
          ) {
            // Lato autoscuola: la risposta del consorzio (REG-429 Fase 9).
            // Senza questo ramo uscirebbe "ha annullato una guida".
            const esito =
              top.kind === "consortium_guide_proposed"
                ? "propone un altro orario"
                : top.kind === "consortium_guide_accepted"
                  ? "ha accettato la guida"
                  : "ha rifiutato la guida";
            toast.info({
              title: "Risposta del consorzio",
              description: `${String(top.meta?.schoolName ?? "Il consorzio")} ${esito} di ${top.studentName ?? "un allievo"} — ${formatGuida(top.startsAt)}`,
            });
          } else if (top.kind !== "student_cancellation") {
            // cose da fare e risposte WhatsApp: le stesse parole della riga
            const many = fresh.length > 1 && fresh.every((n) => n.kind === TODO_NOTIFICATION_KIND || n.kind === LATE_NOTIFICATION_KIND);
            const d = describe(top);
            toast.info(many ? { title: "Da fare", description: `${fresh.length} cose nuove da fare` } : { title: d.title, description: d.sub });
          } else {
            toast.info({
              title: "Nuovo annullamento",
              description: `${top.studentName ?? "Un allievo"} ha annullato la guida di ${formatGuida(top.startsAt)}`,
            });
          }
        }
      }
    } catch {
      // silent — non-blocking
    }
  }, [toast]);

  React.useEffect(() => {
    void fetchNotifications();
    const id = setInterval(() => void fetchNotifications(), POLL_MS);
    return () => clearInterval(id);
  }, [fetchNotifications]);

  const markAllRead = React.useCallback(async () => {
    if (unread === 0) return;
    // Optimistic: clear locally, then persist.
    setItems((prev) => prev.map((n) => ({ ...n, read: true })));
    setUnread(0);
    try {
      await fetch(ENDPOINT, { method: "POST" });
    } catch {
      void fetchNotifications();
    }
  }, [unread, fetchNotifications]);

  const deleteAll = React.useCallback(async () => {
    // Optimistic: clear locally + reset the seen-set so a later arrival re-toasts.
    setItems([]);
    setUnread(0);
    seenRef.current = new Set();
    try {
      await fetch(ENDPOINT, { method: "DELETE" });
    } catch {
      void fetchNotifications();
    }
  }, [fetchNotifications]);

  // tardive: la decisione si apre qui sopra; i dati partono con la campanella aperta
  const [deciding, setDeciding] = React.useState<string | null>(null);
  const companyId = useAtomValue(companyAtom)?.id ?? null;
  const { data: late, reload: reloadLate } = useLateData(open || deciding ? companyId : null);
  const closeLate = React.useCallback(() => setDeciding(null), []);
  const lateDecided = React.useCallback(async () => {
    const id = deciding;
    await reloadLate();
    setItems((prev) => prev.map((n) => (n.kind === LATE_NOTIFICATION_KIND && n.appointmentId === id ? { ...n, read: true, resolved: true } : n)));
    // il server chiude la riga subito dopo la risposta
    window.setTimeout(() => void fetchNotifications(), 1500);
  }, [deciding, reloadLate, fetchNotifications]);
  if (hidden) return null;

  const groups = groupByDay(items);

  return (
    <>
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        // Refetch all'apertura: senza, un'azione appena compiuta (es. accetta/
        // rifiuta richiesta consorzio) resterebbe stantia fino al poll dei 25s.
        if (next) void fetchNotifications();
      }}
    >
      <Popover.Trigger asChild>
        <button
          type="button"
          aria-label="Notifiche"
          // tondo della testata di Airbnb: 40 px grigio tenue, campanella a linea del mobile,
          // il numero in un tondo nero sul bordo con l'anello bianco che lo stacca
          className="relative flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full bg-fill text-ink transition-[background-color,transform] duration-200 ease-v2 hover:bg-fill-pressed active:scale-[0.96]"
        >
          <LineIcon name="bell" size={20} />
          {unread > 0 && (
            <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-ink px-1.5 text-[11px] font-semibold leading-none text-white ring-2 ring-white">
              {unread > 9 ? "9+" : unread}
            </span>
          )}
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={10}
          collisionPadding={16}
          className="v2-pop z-50 w-[min(420px,calc(100vw-32px))] overflow-hidden rounded-card bg-white shadow-[var(--shadow-float)]"
        >
          {/* Testata dell'inbox del mobile: titolo e, a destra, i comandi nudi */}
          <div className="flex h-[60px] items-center justify-between pl-6 pr-3">
            <span className="text-t-section text-ink">Notifiche</span>
            {items.length > 0 && (
              <div className="flex items-center">
                <button
                  type="button"
                  onClick={markAllRead}
                  disabled={unread === 0}
                  title="Segna tutte come lette"
                  aria-label="Segna tutte come lette"
                  className="flex size-10 cursor-pointer items-center justify-center rounded-full text-ink transition-[background-color,opacity] duration-200 ease-v2 hover:bg-tile disabled:cursor-default disabled:opacity-30 disabled:hover:bg-transparent"
                >
                  <IconChecks size={22} stroke={1.6} />
                </button>
                <button
                  type="button"
                  onClick={deleteAll}
                  title="Cancella tutte"
                  aria-label="Cancella tutte"
                  className="flex size-10 cursor-pointer items-center justify-center rounded-full text-ink transition-colors duration-200 ease-v2 hover:bg-tile"
                >
                  <LineIcon name="trash" size={20} />
                </button>
              </div>
            )}
          </div>

          <Reveal ready={loaded} skeleton={<InboxSkeleton />}>
            {items.length === 0 ? (
              <div className="flex flex-col items-center px-6 pb-12 pt-8 text-center">
                <Image
                  src="/images/settings/notifica-inviata.png"
                  alt=""
                  width={96}
                  height={96}
                  className="block size-24 object-contain"
                />
                <p className="mt-4 text-t-section text-ink">Nessuna notifica</p>
              </div>
            ) : (
              <div className="max-h-[480px] overflow-y-auto px-6 pb-4">
                {groups.map((g, gi) => (
                  <section key={g.key} className={gi === 0 ? "pt-1" : "pt-8"}>
                    <h3 className="mb-5 text-t-section text-ink">{g.title}</h3>
                    <DataList shape={gi === 0 ? "notifiche" : undefined}>
                    {g.items.map((n) => (
                      <NoticeRow
                        key={n.id}
                        n={n}
                        onOpen={(target) => {
                          setOpen(false);
                          if ("lateId" in target) {
                            // appena arrivata: la coda in memoria può non averla ancora
                            const { lateId } = target;
                            if (late?.pending.some((x) => x.id === lateId)) setDeciding(lateId);
                            else void reloadLate().then(() => setDeciding(lateId));
                            return;
                          }
                          // la richiesta apre lo slot; le altre notifiche con una guida aprono l'Agenda su quel giorno
                          router.push(
                            "href" in target
                              ? `/${locale}/user/autoscuole${target.href}`
                              : "studentId" in target
                              ? `/${locale}/user/autoscuole?tab=students&student=${target.studentId}&pane=${target.pane ?? "fascicolo"}`
                              : "requestId" in target
                              ? `/${locale}/user/autoscuole?tab=agenda&guideRequestId=${target.requestId}`
                              : `/${locale}/user/autoscuole?tab=agenda&date=${target.date}`,
                          );
                        }}
                      />
                    ))}
                    </DataList>
                  </section>
                ))}
              </div>
            )}
          </Reveal>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
    <LateDecisionPanel data={late} id={deciding} nameOrder="nome_cognome" onClose={closeLate} onDecided={lateDecided} />
    </>
  );
}

/** Stesse righe di `NoticeRow`: volto 48, titolo, riga grigia e ora. */
function InboxSkeleton() {
  return (
    <div style={useSkSync()} className="px-6 pb-4 pt-1">
      <div className="mb-5 text-t-section">
        <SkGhost className="align-top">Oggi</SkGhost>
      </div>
      <SkList shape="notifiche" n={3} value />
    </div>
  );
}

/* ── Giorni (come l'inbox del mobile) ── */

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

/** «Oggi», «Ieri», poi «Lunedì 26 ottobre». */
function dayLabel(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  if (dayKey(d) === dayKey(today)) return "Oggi";
  if (dayKey(d) === dayKey(yesterday)) return "Ieri";
  const label = d.toLocaleDateString("it-IT", {
    weekday: "long",
    day: "numeric",
    month: "long",
    ...(d.getFullYear() !== today.getFullYear() ? { year: "numeric" as const } : null),
  });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function groupByDay(list: NotificationItem[]) {
  const groups: { key: string; title: string; items: NotificationItem[] }[] = [];
  for (const item of list) {
    const key = dayKey(new Date(item.createdAt));
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.items.push(item);
    else groups.push({ key, title: dayLabel(item.createdAt), items: [item] });
  }
  return groups;
}

/** Testo di ogni tipo: chi (volto), titolo, riga grigia e, se si apre, la richiesta. */
function describe(n: NotificationItem): {
  person: string | null;
  title: string;
  sub: string;
  requestId: string | null;
} {
  const meta = n.meta ?? {};
  const school = typeof meta.schoolName === "string" ? meta.schoolName : null;
  const requestId = typeof meta.requestId === "string" ? meta.requestId : null;
  const who = n.studentName ? ` · ${n.studentName}` : "";
  const guide = formatGuida(n.startsAt);
  switch (n.kind) {
    // Tardiva da decidere: decisa, la riga resta e dice «Risolta».
    case LATE_NOTIFICATION_KIND: {
      const { title, sub } = lateNoticeText(n.studentName, n.startsAt, meta as LateNoticeMeta);
      return { person: n.studentName ?? "", title, sub: n.resolved ? "Risolta" : sub, requestId: null };
    }
    // Kind consorzio: la richiesta e il nuovo orario aprono l'agenda sullo slot.
    case "consortium_guide_request":
      return { person: null, title: `Richiesta guida${who}`, sub: [school, guide].filter(Boolean).join(" · "), requestId };
    case "consortium_guide_proposed":
      return { person: null, title: `Nuovo orario proposto${who}`, sub: [school, guide].filter(Boolean).join(" · "), requestId };
    case "consortium_guide_accepted":
      return { person: null, title: `Guida accettata${who}`, sub: [school, guide].filter(Boolean).join(" · "), requestId: null };
    case "consortium_guide_rejected":
      return { person: null, title: `Guida rifiutata${who}`, sub: [school, guide].filter(Boolean).join(" · "), requestId: null };
    // «Da fare» del Gestionale: fatta la cosa, la riga resta e dice «Risolta».
    case TODO_NOTIFICATION_KIND: {
      const { title, sub } = todoNoticeText(n.studentName, meta as TodoNoticeMeta);
      return { person: n.studentName ?? "", title, sub: n.resolved ? "Risolta" : sub, requestId: null };
    }
    // REG-882 (piano 018): avvisi della coda del Portale. Testo già pronto dal worker, niente volto.
    case "portale_operazione":
      return { person: null, title: "In attesa sul Portale", sub: typeof meta.testo === "string" ? meta.testo : "", requestId: null };
    case "portale_fatta":
      return { person: null, title: "Fatto sul Portale", sub: typeof meta.testo === "string" ? meta.testo : "", requestId: null };
    // Risposta su WhatsApp (REG-500): ramo esplicito, sennò sembrerebbe un annullamento.
    case "whatsapp_reply": {
      const text = typeof meta.text === "string" ? meta.text : "";
      return {
        person: n.studentName ?? "",
        title: `${n.studentName ?? "Un allievo"} ha risposto su WhatsApp`,
        sub: text ? `“${text}”` : relativeTime(n.createdAt),
        requestId: null,
      };
    }
    default:
      return {
        person: n.studentName ?? "",
        title: `${n.studentName ?? "Un allievo"} ha annullato una guida`,
        sub: guide,
        requestId: null,
      };
  }
}

/**
 * La riga di tutte le liste (`DataRow`): volto 48, titolo 600 finché è da leggere
 * (poi 400 grigio), riga grigia, ora a destra.
 */
type NoticeTarget = { lateId: string } | { requestId: string } | { date: string } | { studentId: string; pane?: "lessons" } | { href: string };

const isPortale = (kind: string) => kind === "portale_operazione" || kind === "portale_fatta";

function NoticeRow({ n, onOpen }: { n: NotificationItem; onOpen: (target: NoticeTarget) => void }) {
  const d = describe(n);
  const day = n.startsAt ? new Date(n.startsAt) : null;
  const portaleHref = typeof n.meta?.href === "string" && n.meta.href.startsWith("?") ? n.meta.href : null;
  const target: NoticeTarget | null = isPortale(n.kind)
    ? portaleHref ? { href: portaleHref } : null
    : n.kind === LATE_NOTIFICATION_KIND
    ? !n.resolved && n.appointmentId ? { lateId: n.appointmentId } : n.studentId ? { studentId: n.studentId, pane: "lessons" } : null
    : d.requestId
    ? { requestId: d.requestId }
    : n.kind === TODO_NOTIFICATION_KIND
      ? n.studentId ? { studentId: n.studentId } : null
    : day && !Number.isNaN(day.getTime())
      ? { date: `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}` }
      : null;
  return (
    <DataRow
      face={
        d.person !== null ? (
          <NameAvatar name={d.person || "·"} size={48} />
        ) : (
          // consorzio e Portale: niente volto, ma il testo parte alla stessa altezza delle altre righe
          <span className="grid size-12 shrink-0 place-items-center rounded-full bg-[#f2f2f2] text-ink">
            <LineIcon name={isPortale(n.kind) ? "document" : "car"} size={22} />
          </span>
        )
      }
      title={<span className={cn("transition-colors duration-300 ease-v2", n.read ? "text-ink-2" : "font-semibold text-ink")}>{d.title}</span>}
      sub={d.sub}
      wrap
      value={timeFmt.format(new Date(n.createdAt))}
      onClick={target ? () => onOpen(target) : undefined}
    />
  );
}
