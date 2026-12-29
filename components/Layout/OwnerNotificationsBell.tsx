"use client";

import { avatarTone } from "@/lib/ui/avatar-tone";
import React from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useLocale } from "next-intl";
import * as Popover from "@radix-ui/react-popover";
import { Check, CheckCheck, Clock, Trash, X } from "lucide-react";

import { useFeedbackToast } from "@/components/ui/feedback-toast";

type NotificationItem = {
  id: string;
  kind: string;
  studentName: string | null;
  startsAt: string | null;
  instructorName: string | null;
  lessonType: string | null;
  meta: Record<string, unknown> | null;
  read: boolean;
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

function initialsOf(name: string | null): string {
  const t = (name ?? "").trim();
  if (!t) return "·";
  const w = t.split(/\s+/).filter(Boolean);
  return ((w[0]?.[0] ?? "") + (w[1]?.[0] ?? "")).toUpperCase() || "·";
}

export function OwnerNotificationsBell() {
  const toast = useFeedbackToast();
  const router = useRouter();
  const locale = useLocale();
  const [items, setItems] = React.useState<NotificationItem[]>([]);
  const [unread, setUnread] = React.useState(0);
  const [open, setOpen] = React.useState(false);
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
          if (top.kind === "portale_operazione" || top.kind === "portale_fatta") {
            // REG-882 piano 018: avvisi della coda del Portale (solo qui, mai mail o push).
            toast.info({
              title: top.kind === "portale_fatta" ? "Portale dell'Automobilista" : "Operazione in attesa",
              description: String(top.meta?.testo ?? ""),
            });
          } else if (top.kind === "consortium_guide_request") {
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

  if (hidden) return null;

  return (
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
          // come i tondi della testata di Airbnb: cerchio grigio chiaro da 40 px, icona a linea da 18,
          // e il numero in un tondo nero sul bordo, con l'anello bianco che lo stacca
          className="relative flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#F2F2F2] transition-colors hover:bg-[#EBEBEB] active:scale-[0.96]"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#222222" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 8 2.5 8h-17S6 15 6 9M10 20a2 2 0 0 0 4 0" />
          </svg>
          {unread > 0 && (
            <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#222222] px-1.5 text-[11px] font-semibold leading-none text-white ring-2 ring-white">
              {unread > 9 ? "9+" : unread}
            </span>
          )}
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={10}
          className="z-50 w-[400px] overflow-hidden rounded-xl bg-white shadow-dropdown"
        >
          <div className="flex items-center justify-between px-5 pb-3.5 pt-4">
            <span className="text-[18px] font-semibold tracking-[-0.3px] text-foreground">
              Notifiche
            </span>
            {items.length > 0 && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={markAllRead}
                  disabled={unread === 0}
                  title="Segna tutte come lette"
                  aria-label="Segna tutte come lette"
                  className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-[#222222] transition-colors hover:bg-[#F7F7F7] disabled:cursor-default disabled:opacity-30 disabled:hover:bg-transparent"
                >
                  <CheckCheck className="h-[17px] w-[17px]" strokeWidth={2} />
                </button>
                <button
                  type="button"
                  onClick={deleteAll}
                  title="Cancella tutte"
                  aria-label="Cancella tutte"
                  className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-[#222222] transition-colors hover:bg-[#F7F7F7]"
                >
                  <Trash className="h-[14px] w-[14px]" strokeWidth={2} />
                </button>
              </div>
            )}
          </div>

          {items.length === 0 ? (
            <div className="px-5 pb-10 pt-6 text-center">
              <Image
                src="/images/menu/bell-3d.png"
                alt=""
                width={46}
                height={46}
                className="mx-auto mb-3 block h-[46px] w-[46px] object-contain opacity-45 grayscale"
              />
              <p className="text-[16px] font-semibold text-foreground">Nessuna notifica</p>
              <p className="mt-1 text-[14px] font-normal text-[#6a6a6a]">
                Ti avvisiamo qui quando un allievo annulla una guida.
              </p>
            </div>
          ) : (
            <div className="max-h-[420px] overflow-y-auto pb-1.5">
              {items.map((n) => {
                // Kind consorzio: "Richiesta guida" clickabile → agenda col
                // ghost sullo slot richiesto (primo click-through della bell).
                if (n.kind === "consortium_guide_request") {
                  const requestId =
                    typeof n.meta?.requestId === "string" ? n.meta.requestId : null;
                  const schoolName =
                    typeof n.meta?.schoolName === "string" ? n.meta.schoolName : null;
                  return (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => {
                        if (!requestId) return;
                        setOpen(false);
                        router.push(
                          `/${locale}/user/autoscuole?tab=agenda&guideRequestId=${requestId}`,
                        );
                      }}
                      className="relative flex w-full cursor-pointer items-center gap-3.5 px-5 py-3 text-left transition-colors hover:bg-[#f7f7f7]"
                    >
                      <span className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-full bg-[#F2F2F2] text-[#222222]">
                        <Clock className="h-[19px] w-[19px]" strokeWidth={2} />
                      </span>
                      <div className="min-w-0 flex-1 pr-4">
                        <p className="text-[15px] leading-[1.4] text-foreground">
                          <span className="font-semibold">Richiesta guida</span>
                          {n.studentName ? ` · ${n.studentName}` : ""}
                        </p>
                        <p className="mt-0.5 truncate text-[14px] font-normal text-[#6a6a6a]">
                          {[schoolName, formatGuida(n.startsAt)].filter(Boolean).join(" · ")}
                        </p>
                      </div>
                      {!n.read && (
                        <span className="h-2 w-2 shrink-0 rounded-full bg-brand-edge" />
                      )}
                    </button>
                  );
                }
                // Il consorzio ha proposto un altro orario (REG-429 Fase 9):
                // riga cliccabile come la richiesta, ma dal lato autoscuola →
                // l'agenda apre il dialogo "accetta / rifiuta l'orario".
                if (n.kind === "consortium_guide_proposed") {
                  const requestId =
                    typeof n.meta?.requestId === "string" ? n.meta.requestId : null;
                  const consorzioName =
                    typeof n.meta?.schoolName === "string" ? n.meta.schoolName : null;
                  return (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => {
                        if (!requestId) return;
                        setOpen(false);
                        router.push(
                          `/${locale}/user/autoscuole?tab=agenda&guideRequestId=${requestId}`,
                        );
                      }}
                      className="relative flex w-full cursor-pointer items-center gap-3.5 px-5 py-3 text-left transition-colors hover:bg-[#f7f7f7]"
                    >
                      <span className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-full bg-[#F2F2F2] text-[#222222]">
                        <Clock className="h-[19px] w-[19px]" strokeWidth={2} />
                      </span>
                      <div className="min-w-0 flex-1 pr-4">
                        <p className="text-[15px] leading-[1.4] text-foreground">
                          <span className="font-semibold">Nuovo orario proposto</span>
                          {n.studentName ? ` · ${n.studentName}` : ""}
                        </p>
                        <p className="mt-0.5 truncate text-[14px] font-normal text-[#6a6a6a]">
                          {[consorzioName, formatGuida(n.startsAt)].filter(Boolean).join(" · ")}
                        </p>
                      </div>
                      {!n.read && (
                        <span className="h-2 w-2 shrink-0 rounded-full bg-brand-edge" />
                      )}
                    </button>
                  );
                }
                // Kind consorzio risolti: la richiesta accettata/rifiutata resta
                // in inbox come esito, con icona verde/rossa (prototipo).
                if (
                  n.kind === "consortium_guide_accepted" ||
                  n.kind === "consortium_guide_rejected"
                ) {
                  const accepted = n.kind === "consortium_guide_accepted";
                  const schoolName =
                    typeof n.meta?.schoolName === "string" ? n.meta.schoolName : null;
                  return (
                    <div key={n.id} className="relative flex items-center gap-3.5 px-5 py-3">
                      <span
                        className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-full"
                        style={{ background: "#F2F2F2", color: "#222222" }}
                      >
                        {accepted ? (
                          <Check className="h-[19px] w-[19px]" strokeWidth={2.2} />
                        ) : (
                          <X className="h-[18px] w-[18px]" strokeWidth={2.2} />
                        )}
                      </span>
                      <div className="min-w-0 flex-1 pr-4">
                        <p className="text-[15px] leading-[1.4] text-foreground">
                          <span className="font-semibold">
                            {accepted ? "Guida accettata" : "Guida rifiutata"}
                          </span>
                          {n.studentName ? ` · ${n.studentName}` : ""}
                        </p>
                        <p className="mt-0.5 truncate text-[14px] font-normal text-[#6a6a6a]">
                          {[schoolName, formatGuida(n.startsAt)].filter(Boolean).join(" · ")}
                        </p>
                      </div>
                      {!n.read && (
                        <span className="h-2 w-2 shrink-0 rounded-full bg-brand-edge" />
                      )}
                    </div>
                  );
                }
                // REG-882 (piano 018 §5): avvisi della coda del Portale. Testo già pronto dal worker;
                // il tocco porta alla pratica dell'allievo o a Impostazioni › Portale.
                if (n.kind === "portale_operazione" || n.kind === "portale_fatta") {
                  const testo = typeof n.meta?.testo === "string" ? n.meta.testo : "";
                  const href = typeof n.meta?.href === "string" && n.meta.href.startsWith("?") ? n.meta.href : null;
                  return (
                    <button
                      key={n.id}
                      type="button"
                      data-testid="bell-portale"
                      onClick={() => {
                        if (!href) return;
                        setOpen(false);
                        router.push(`/${locale}/user/autoscuole${href}`);
                      }}
                      className="relative flex w-full cursor-pointer items-center gap-3.5 px-5 py-3 text-left transition-colors hover:bg-[#f7f7f7]"
                    >
                      <span className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-full bg-[#f2f2f2]">
                        <Image src="/images/3d/cartellina.png" alt="" width={28} height={28} loading="eager" className="size-7 object-contain" />
                      </span>
                      <div className="min-w-0 flex-1 pr-4">
                        <p className="text-[15px] leading-[1.4] text-foreground">{testo}</p>
                        <p className="mt-0.5 text-[14px] font-normal text-[#6a6a6a]">{relativeTime(n.createdAt)}</p>
                      </div>
                      {!n.read && <span className="h-2 w-2 shrink-0 rounded-full bg-brand-edge" />}
                    </button>
                  );
                }
                // Risposta su WhatsApp (REG-500). Ramo esplicito: senza, il
                // fallback qui sotto la mostrerebbe come "ha annullato una guida".
                if (n.kind === "whatsapp_reply") {
                  const text = typeof n.meta?.text === "string" ? n.meta.text : "";
                  return (
                    <div key={n.id} className="relative flex items-center gap-3.5 px-5 py-3">
                      <span className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-full text-[14px] font-medium" style={{ background: avatarTone(n.studentName).bg, color: avatarTone(n.studentName).fg }}>
                        {initialsOf(n.studentName)}
                      </span>
                      <div className="min-w-0 flex-1 pr-4">
                        <p className="text-[15px] leading-[1.4] text-foreground">
                          <span className="font-semibold">
                            {n.studentName ?? "Un allievo"}
                          </span>{" "}
                          ha risposto su WhatsApp
                        </p>
                        <p className="mt-0.5 truncate text-[14px] font-normal text-[#6a6a6a]">
                          {text ? `“${text}”` : relativeTime(n.createdAt)}
                        </p>
                      </div>
                      {!n.read && (
                        <span className="h-2 w-2 shrink-0 rounded-full bg-brand-edge" />
                      )}
                    </div>
                  );
                }
                return (
                  <div key={n.id} className="relative flex items-center gap-3.5 px-5 py-3">
                    <span className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-full text-[14px] font-medium" style={{ background: avatarTone(n.studentName).bg, color: avatarTone(n.studentName).fg }}>
                      {initialsOf(n.studentName)}
                    </span>
                    <div className="min-w-0 flex-1 pr-4">
                      <p className="text-[15px] leading-[1.4] text-foreground">
                        <span className="font-semibold">
                          {n.studentName ?? "Un allievo"}
                        </span>{" "}
                        ha annullato una guida
                      </p>
                      <p className="mt-0.5 text-[14px] font-normal text-[#6a6a6a]">
                        {formatGuida(n.startsAt)} · {relativeTime(n.createdAt)}
                      </p>
                    </div>
                    {!n.read && (
                      <span className="h-2 w-2 shrink-0 rounded-full bg-brand-edge" />
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
