import { DataBody } from "@/components/ui/v2/data";
import { SkBlock, SkCircle, SkList, SkTable } from "@/components/ui/skeleton-v2";

/** Lo skeleton totale di Utenti: testata, comandi e tabella con le misure vere (righe sul telefono). */
export default function AdminUsersLoading() {
  return (
    <div className="w-full" aria-busy>
      <div className="page-in-shell page-list">
        <div className="flex min-h-12 items-center gap-3 max-sm:flex-wrap max-sm:gap-2">
          <h1 className="mr-auto whitespace-nowrap text-[32px] font-semibold leading-[38px] tracking-[-0.6px] text-ink">Utenti</h1>
          <span aria-hidden className="order-2 hidden basis-full max-sm:block" />
          <SkCircle size={44} className="max-sm:order-3" />
          <SkCircle size={44} className="max-sm:order-4" />
          <SkCircle size={44} className="max-sm:order-5" />
          <SkCircle size={48} />
          <SkBlock className="h-12 w-[148px]" />
        </div>
        <DataBody>
          <SkTable
            shape="utenti"
            className="max-lg:hidden"
            rows={10}
            cols={[{ label: "Utente", width: "50%" }, { label: "Ruolo", width: "22%" }, { label: "Patente" }]}
          />
          <SkList shape="utenti" n={8} className="lg:hidden" />
        </DataBody>
      </div>
    </div>
  );
}
