import { SkBlock, SkCircle, SkTable, SkText } from "@/components/ui/skeleton-v2";

/** Lo skeleton totale di Utenti: testata, comandi e tabella con le misure vere (righe sul telefono). */
export default function AdminUsersLoading() {
  return (
    <div className="w-full" aria-busy>
      <div className="page-in-shell">
        <div className="flex min-h-12 items-center gap-3 max-sm:flex-wrap max-sm:gap-2">
          <h1 className="mr-auto whitespace-nowrap text-[32px] font-semibold leading-[38px] tracking-[-0.6px] text-ink">Utenti</h1>
          <span aria-hidden className="order-2 hidden basis-full max-sm:block" />
          <SkCircle size={44} className="max-sm:order-3" />
          <SkBlock className="h-12 w-[139px] max-sm:order-4" />
          <SkBlock className="h-12 w-[96px] max-sm:order-5" />
          <SkBlock className="size-12" />
          <SkBlock className="h-12 w-[148px]" />
        </div>
        <SkTable className="mt-8 hidden lg:table" cols={["44%", "19%", "27%", "10%"]} rows={10} />
        <div className="mt-6 lg:hidden">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="flex min-h-[76px] items-center gap-4 py-3.5">
              <SkCircle size={48} />
              <span className="min-w-0 flex-1">
                <SkText w={i % 2 ? 132 : 164} line={20} h={13} />
                <SkText w={116} line={18} h={11} className="mt-0.5" />
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
