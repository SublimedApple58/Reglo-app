"use client";

import { avatarTone } from "@/lib/ui/avatar-tone";
import React from "react";
import { useRouter } from "next/navigation";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LoadingDots } from "@/components/ui/loading-dots";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { createCompanyForUser, setActiveCompany } from "@/lib/actions/company.actions";
import { ChevronRight, Plus } from "lucide-react";

type CompanyOption = {
  id: string;
  name: string;
  role: "admin" | "member";
  logoUrl: string | null;
  plan: string;
};

type CompanySelectPageProps = {
  companies: CompanyOption[];
  activeCompanyId: string | null;
  locale: string;
};

function initialsOf(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "R";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[words.length - 1][0]).toUpperCase();
}

export function CompanySelectPage({
  companies,
  activeCompanyId,
  locale,
}: CompanySelectPageProps): React.ReactElement {
  const router = useRouter();
  const toast = useFeedbackToast();
  const [creating, setCreating] = React.useState(false);
  const [createOpen, setCreateOpen] = React.useState(false);
  const [companyName, setCompanyName] = React.useState("");
  const [pending, setPending] = React.useState<string | null>(null);

  const handleSelect = async (companyId: string) => {
    if (companyId === activeCompanyId) {
      router.push(`/${locale}/user/autoscuole`);
      return;
    }
    setPending(companyId);
    const res = await setActiveCompany({ companyId });
    if (!res.success) {
      setPending(null);
      toast.error({ description: res.message ?? "Impossibile selezionare l'autoscuola." });
      return;
    }
    router.push(`/${locale}/user/autoscuole`);
  };

  const handleCreate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = companyName.trim();
    if (!name) {
      toast.error({ description: "Inserisci un nome per l'autoscuola." });
      return;
    }
    setCreating(true);
    const res = await createCompanyForUser({ name });
    if (!res.success) {
      toast.error({ description: res.message ?? "Creazione autoscuola non riuscita." });
      setCreating(false);
      return;
    }
    setCreating(false);
    setCreateOpen(false);
    setCompanyName("");
    router.push(`/${locale}/user/autoscuole`);
  };

  return (
    <div className="mx-auto flex min-h-[70vh] w-full max-w-[560px] flex-col px-4 py-10 md:py-16">
      <h1 className="text-[26px] font-semibold leading-tight text-[#222222] md:text-[32px]">
        Scegli l&apos;autoscuola
      </h1>
      <p className="mt-2 text-[16px] text-[#6a6a6a]">
        Puoi cambiarla quando vuoi dal menu in alto.
      </p>

      <div className="mt-8 flex flex-col">
        {companies.map((company) => (
          <button
            key={company.id}
            type="button"
            disabled={pending !== null}
            onClick={() => handleSelect(company.id)}
            className="-mx-3 flex min-h-[72px] items-center gap-4 rounded-xl px-3 text-left transition-colors duration-200 hover:bg-[#F7F7F7] disabled:cursor-default"
          >
            <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full" style={company.logoUrl ? undefined : { background: avatarTone(company.name).bg, color: avatarTone(company.name).fg }}>
              {company.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={company.logoUrl} alt="" className="h-full w-full object-cover" />
              ) : (
                <span className="text-[15px] font-medium">{initialsOf(company.name)}</span>
              )}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[16px] text-[#222222]">{company.name}</span>
              <span className="block text-[14px] text-[#6a6a6a]">
                {company.id === activeCompanyId ? "Aperta ora" : company.role === "admin" ? "Titolare" : "Membro"}
              </span>
            </span>
            {pending === company.id ? (
              <LoadingDots className="text-[#222222]" />
            ) : (
              <ChevronRight className="h-5 w-5 shrink-0 text-[#222222]" strokeWidth={1.5} />
            )}
          </button>
        ))}

        <div className="my-2 h-px bg-[#EBEBEB]" />

        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="-mx-3 flex min-h-[72px] items-center gap-4 rounded-xl px-3 text-left transition-colors duration-200 hover:bg-[#F7F7F7]"
        >
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-[#DDDDDD] bg-white">
            <Plus className="h-5 w-5 text-[#222222]" strokeWidth={1.5} />
          </span>
          <span className="flex-1 text-[16px] text-[#222222]">Nuova autoscuola</span>
          <ChevronRight className="h-5 w-5 shrink-0 text-[#222222]" strokeWidth={1.5} />
        </button>
      </div>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Nuova autoscuola</DialogTitle>
            <DialogDescription className="sr-only">
              Dai un nome alla nuova autoscuola.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreate} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="company-name">Nome autoscuola</Label>
              <Input
                id="company-name"
                value={companyName}
                onChange={(event) => setCompanyName(event.target.value)}
                placeholder="Es. Autoscuola Roma Centro"
              />
            </div>
            <DialogFooter>
              <Button type="submit" loading={creating}>
                Crea autoscuola
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
