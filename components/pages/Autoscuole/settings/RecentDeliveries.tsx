"use client";

import * as React from "react";

import { getRecentDeliveriesAction } from "@/lib/actions/autoscuole-settings.actions";
import type { RecentDelivery } from "@/lib/autoscuole/recent-deliveries";
import { SecondaryButton } from "@/components/pages/Autoscuole/instructors-v2/shared";
import { FADE } from "@/components/pages/Autoscuole/settings-v2/atoms";
import { SkBar } from "@/components/ui/skeleton-v2";

/**
 * «Ultimi invii» (REG-500): cosa è partito davvero, e su quale canale.
 *
 * Esiste perché il fallimento era muto: per mesi i WhatsApp non partivano e
 * nessuno lo sapeva. Qui l'autoscuola vede l'esito di ogni messaggio — e, se
 * non è arrivato, il perché detto in parole sue.
 *
 * v2 (piano 004 fase 9, tavola 13): data, nome con il tipo sotto, canale a
 * destra; «Non arrivato» in nero col motivo sotto. «Vedi tutti» è un bottone
 * secondario sotto la lista.
 */

const COLLAPSED = 5;
const CHANNEL_LABEL = { push: "App", whatsapp: "WhatsApp", email: "Email" } as const;
const ROW = "grid grid-cols-[56px_minmax(0,1fr)_auto] items-start gap-4 border-b border-[#ebebeb] py-4 sm:grid-cols-[72px_minmax(0,1fr)_auto]";

const timeLabel = (iso: string) => {
  const date = new Date(iso);
  const today = new Date();
  const sameDay = date.toDateString() === today.toDateString();
  return sameDay
    ? date.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Rome" })
    : date.toLocaleDateString("it-IT", { day: "numeric", month: "short", timeZone: "Europe/Rome" });
};

/** «Email», «App · email», «App · WhatsApp · email». */
const channelsLabel = (channels: RecentDelivery["channels"]) =>
  channels
    .map((key, i) => (i === 0 || key === "whatsapp" ? CHANNEL_LABEL[key] : CHANNEL_LABEL[key].toLowerCase()))
    .join(" · ");

export function RecentDeliveries() {
  const [items, setItems] = React.useState<RecentDelivery[] | null>(null);
  const [expanded, setExpanded] = React.useState(false);

  React.useEffect(() => {
    let alive = true;
    void getRecentDeliveriesAction(20).then((res) => {
      if (alive) setItems(res.success ? res.data : []);
    });
    return () => {
      alive = false;
    };
  }, []);

  if (items === null) {
    return (
      <div data-testid="recent-deliveries" aria-busy>
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className={ROW}>
            <SkBar w={40} h={12} className="mt-1" />
            <div>
              <SkBar w="40%" h={14} className="mt-0.5" />
              <SkBar w="28%" h={12} className="mt-2" />
            </div>
            <SkBar w={48} h={12} className="mt-1" />
          </div>
        ))}
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div data-testid="recent-deliveries" className={FADE}>
        <p className="py-6 text-[16px] text-[#6a6a6a]">Ancora nessun invio.</p>
      </div>
    );
  }

  const visible = expanded ? items : items.slice(0, COLLAPSED);
  return (
    <div data-testid="recent-deliveries" className={FADE}>
      {visible.map((item, index) => (
        <div key={`${item.at}-${index}`} className={ROW}>
          <span className="text-[14px] leading-5 tabular-nums text-[#6a6a6a]">{timeLabel(item.at)}</span>
          <div className="min-w-0 text-[16px] leading-5 text-[#222222]">
            <span className="block truncate">{item.studentName ?? "Allievo"}</span>
            <span className="mt-0.5 block truncate text-[14px] leading-[18px] text-[#6a6a6a]">{item.label}</span>
          </div>
          {item.channels.length ? (
            <span className="whitespace-nowrap text-right text-[14px] leading-5 text-[#6a6a6a]">
              {channelsLabel(item.channels)}
            </span>
          ) : (
            <div className="text-right text-[14px] leading-5">
              <span className="block whitespace-nowrap font-semibold text-[#222222]">Non arrivato</span>
              {item.reason ? (
                <span className="mt-0.5 block text-[#6a6a6a]">
                  {item.reason.charAt(0).toUpperCase() + item.reason.slice(1)}
                </span>
              ) : null}
            </div>
          )}
        </div>
      ))}
      {items.length > COLLAPSED ? (
        <div className="mt-6">
          <SecondaryButton onClick={() => setExpanded((prev) => !prev)}>
            {expanded ? "Mostra meno" : "Vedi tutti"}
          </SecondaryButton>
        </div>
      ) : null}
    </div>
  );
}
