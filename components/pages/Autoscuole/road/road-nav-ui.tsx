"use client";

import * as React from "react";
import Link from "next/link";

import { cn } from "@/lib/utils";
import { UnderlineTabs } from "@/components/ui/underline-tabs";
import { IcoPrev } from "@/components/agenda-v3/kit";
import { plainClick, useRoad } from "./road-frame";

/**
 * REG-716: il ritorno delle pagine figlie di Road, al posto del breadcrumb.
 * Dice dove si torna («‹ Storico», «‹ Giulia Longo»). Se la pagina prima nella
 * cronologia è proprio `href` ci si torna con la cronologia; altrimenti è un
 * link normale.
 */
export function RoadBackLink({ href, label, className }: { href: string; label: string; className?: string }) {
  const { goBack } = useRoad();
  return (
    <Link
      href={href}
      data-testid="road-back"
      onClick={(e) => {
        if (!plainClick(e)) return;
        e.preventDefault();
        goBack(href);
      }}
      className={cn(
        "-ml-2.5 inline-flex h-11 min-w-0 items-center gap-1 rounded-[var(--radius)] pl-1.5 pr-3 text-[16px] font-medium text-ink transition-colors duration-200 hover:bg-[#f7f7f7]",
        className,
      )}
    >
      <IcoPrev size={20} />
      <span className="truncate">{label}</span>
    </Link>
  );
}

/**
 * Le schede di Road: le capsule uniche della web app. Il clic le accende
 * subito, l'indirizzo cambia dietro; restano link veri (nuova scheda compresa).
 */
export function RoadTabs<T extends string>({
  items,
  value,
  hrefFor,
  className,
}: {
  items: Array<{ value: T; label: string }>;
  value: T;
  hrefFor: (v: T) => string;
  className?: string;
}) {
  const { go } = useRoad();
  return (
    <UnderlineTabs
      ariaLabel="Sezioni di Road"
      testId="road-tabs"
      className={cn("-mx-4 px-4 lg:mx-0 lg:px-0 [&>a]:px-[15px]", className)}
      items={items.map((it) => ({ key: it.value, label: it.label, href: hrefFor(it.value), testId: `road-tab-${it.value}` }))}
      value={value}
      onChange={(v, e) => {
        if (!e || !plainClick(e)) return;
        e.preventDefault();
        go(hrefFor(v));
      }}
    />
  );
}
