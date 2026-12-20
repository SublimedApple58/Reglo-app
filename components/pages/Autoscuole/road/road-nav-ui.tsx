"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { cn } from "@/lib/utils";
import { UnderlineTabs } from "@/components/ui/underline-tabs";
import { IcoPrev } from "@/components/agenda-v3/kit";
import { canGoBackTo } from "./road-nav";

/**
 * REG-716: il ritorno delle pagine figlie di Road, al posto del breadcrumb.
 * Dice dove si torna («‹ Storico», «‹ Giulia Longo»). Se la pagina prima nella
 * cronologia è proprio `href`, torna con `router.back()` (scroll e lista come
 * li avevi lasciati); altrimenti è un link normale.
 * UI v2: freccia nuda col tondo grigio solo al passaggio, testo 16 regolare.
 */
export function RoadBackLink({ href, label, className }: { href: string; label: string; className?: string }) {
  const router = useRouter();
  return (
    <Link
      href={href}
      data-testid="road-back"
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        if (canGoBackTo(href)) {
          e.preventDefault();
          router.back();
        }
      }}
      className={cn(
        "-ml-3 inline-flex h-11 max-w-full items-center gap-1 rounded-[var(--radius)] pl-2 pr-3 text-[16px] font-medium text-[#222222] transition-colors duration-200 hover:bg-[#f7f7f7]",
        className,
      )}
    >
      <IcoPrev size={20} />
      <span className="truncate">{label}</span>
    </Link>
  );
}

/**
 * Schede di sezione: la tab bar unica della web app (REG-778), nella misura
 * grande delle sezioni v2 (16 px, come Allievi e Impostazioni). A 390 px
 * scorre a filo schermo e tiene in vista la voce attiva. Sempre montata nello
 * stesso punto: cambia solo la linea sotto la scheda.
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
  return (
    <UnderlineTabs
      ariaLabel="Sezioni di Road"
      testId="road-tabs"
      size="lg"
      className={cn("-mx-4 px-4 sm:mx-0 sm:px-0", className)}
      items={items.map((it) => ({
        key: it.value,
        label: it.label,
        href: hrefFor(it.value),
        testId: `road-tab-${it.value}`,
      }))}
      value={value}
    />
  );
}
