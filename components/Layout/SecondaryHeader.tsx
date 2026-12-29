import Image from "next/image";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Testata delle sezioni secondarie, 1:1 con le Impostazioni dell'account di
 * Airbnb (Tiziano, 23/12/2026): barra bianca a tutta larghezza alta 96 più il
 * filo #EBEBEB, simbolo a sinistra e «Fatto» a destra, a 80 dai bordi. Bottone
 * 94×40 #F2F2F2, testo 14; di nostro c'è solo il raggio.
 *
 * Il simbolo non è un link: si torna indietro solo con «Fatto». La monta
 * `AutoscuoleShell`, sopra la testata vera e fuori dal flusso, così al
 * passaggio niente si sposta. Le pagine partono da `--secondary-bar`.
 */
export function SecondaryHeader({ shown, onDone }: { shown: boolean; onDone: () => void }) {
  return (
    <div
      aria-hidden={!shown}
      inert={!shown}
      data-testid="secondary-header"
      className={cn(
        "absolute inset-x-0 top-0 z-10 flex h-[var(--secondary-bar)] items-center justify-between border-b border-[#ebebeb] bg-white px-[var(--page-gutter)] transition-opacity duration-200 ease-v2",
        shown ? "opacity-100" : "pointer-events-none opacity-0",
      )}
    >
      <Image
        src="/images/nav/logo-reglo-tight.png"
        alt="Reglo"
        width={32}
        height={32}
        className="block size-8 select-none object-contain"
      />
      <Button
        type="button"
        variant="secondary"
        size="sm"
        onClick={onDone}
        data-testid="section-done"
        className="min-w-[94px] px-7"
      >
        Fatto
      </Button>
    </div>
  );
}
