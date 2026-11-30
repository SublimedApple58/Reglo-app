"use client";

import React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTransition } from "react";
import { LogOut } from "lucide-react";

import { RegloMark } from "@/components/ui/reglo-mark";
import {
  backofficeSignOut,
  getBackofficeWhoAmI,
} from "@/lib/actions/backoffice-access.actions";
import { getBackofficeSupportUnreadTotal } from "@/lib/actions/support.actions";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { href: "/backoffice", label: "Autoscuole" },
  { href: "/backoffice/kpi", label: "KPI" },
  // «Finanza» (REG-413) e «Round» sono spente, non cancellate: niente voce qui
  // e i loro layout rimandano alla home del backoffice (`SECTION_OFF`). Codice,
  // azioni e dati restano: per riaccenderle rimetti le due voci e spegni il flag.
  { href: "/backoffice/support", label: "Assistenza" },
  { href: "/backoffice/feedback", label: "Feedback" },
] as const;

export function BackofficeHeader() {
  const router = useRouter();
  const pathname = usePathname();
  const [isPending, startTransition] = useTransition();
  const [supportUnread, setSupportUnread] = React.useState(0);
  const [whoAmI, setWhoAmI] = React.useState<Awaited<ReturnType<typeof getBackofficeWhoAmI>>>(null);

  React.useEffect(() => {
    void getBackofficeWhoAmI().then(setWhoAmI);
  }, []);

  React.useEffect(() => {
    let active = true;
    const load = async () => {
      const res = await getBackofficeSupportUnreadTotal();
      if (active && res.success && res.data) setSupportUnread(res.data.unread);
    };
    void load();
    const interval = setInterval(() => void load(), 30_000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [pathname]);

  const handleLogout = () => {
    startTransition(async () => {
      await backofficeSignOut();
      router.push("/backoffice-sign-in");
      router.refresh();
    });
  };

  const isActive = (href: string) => {
    const current = pathname?.replace(/^\/[a-z]{2}(?=\/)/, "") ?? "";
    if (href === "/backoffice") return current === "/backoffice";
    return current.startsWith(href);
  };

  return (
    <header className="sticky top-0 z-30 border-b border-border/60 bg-white/90 backdrop-blur-md">
      {/* Sotto md: riga 1 marchio + esci, riga 2 menu a tutta larghezza che
          scorre (design-system §8b). */}
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-2 px-4 md:h-16 md:flex-nowrap lg:px-6">
        {/* Brand */}
        <div className="flex h-14 shrink-0 items-center gap-3 md:h-auto">
          <RegloMark size={32} />
          {/* Sul telefono resta solo il simbolo: lo spazio serve al menu. */}
          <div className="hidden items-center gap-2.5 lg:flex">
            <span className="text-sm font-semibold text-foreground">
              Reglo Autoscuole
            </span>
            <span className="rounded-full bg-[#f2f2f2] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-[#444444]">
              Admin
            </span>
          </div>
        </div>

        {/* Nav */}
        <nav className="order-last -mx-4 flex w-[calc(100%+2rem)] min-w-0 items-center gap-1 overflow-x-auto px-3 pb-2 [scrollbar-width:none] md:order-none md:mx-0 md:w-auto md:px-0 md:pb-0">
          {NAV_ITEMS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex min-h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition-colors md:min-h-0",
                isActive(item.href)
                  ? "bg-gray-100 text-foreground"
                  : "text-muted-foreground hover:bg-gray-50 hover:text-foreground",
              )}
            >
              {item.label}
              {item.href === "/backoffice/support" && supportUnread > 0 && (
                <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-[#c13515] px-1.5 text-[11px] font-bold text-white">
                  {supportUnread > 99 ? "99+" : supportUnread}
                </span>
              )}
            </Link>
          ))}
        </nav>

        {/* Chi è dentro + logout */}
        <div className="flex shrink-0 items-center gap-1">
          {whoAmI ? (
            <span
              title={whoAmI.email}
              className="hidden items-center gap-2 rounded-full py-1 pl-1 pr-3 text-sm text-[#222222] md:flex"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#111111] text-[11px] font-semibold text-white">
                {whoAmI.kind === "personal"
                  ? whoAmI.name
                      .split(" ")
                      .map((part) => part[0])
                      .slice(0, 2)
                      .join("")
                      .toUpperCase()
                  : "R"}
              </span>
              {whoAmI.kind === "personal" ? whoAmI.name.split(" ")[0] : "Accesso condiviso"}
            </span>
          ) : null}
          <button
            type="button"
            onClick={handleLogout}
            disabled={isPending}
            className="flex min-h-11 cursor-pointer items-center gap-2 rounded-full px-3 py-2 text-sm text-muted-foreground md:min-h-0 transition-colors hover:bg-gray-100 hover:text-foreground"
          >
            <LogOut className="h-4 w-4" />
            <span className="hidden sm:inline">Esci</span>
          </button>
        </div>
      </div>
    </header>
  );
}
