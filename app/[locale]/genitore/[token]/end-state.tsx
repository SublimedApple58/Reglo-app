import { Icon3D } from "@/components/ui/v2/icon-3d";
import { FadeStyles } from "./parts";

/**
 * REG-861 — stati finali senza passi, composti accanto a g04 (centrati, senza
 * CTA): link non valido, allievo diventato maggiorenne. Firma fatta = g04.
 */
export function EndState({
  state,
  school,
  student,
  parent,
  complete,
}: {
  state: "invalid" | "adult" | "completed";
  school: string | null;
  student: string | null;
  parent?: string | null;
  /** Solo per `completed`: il fascicolo dell'allievo è completo (g04 piena) o manca ancora qualcosa. */
  complete?: boolean;
}) {
  if (state === "completed") {
    return <DoneState school={school} student={student} parent={parent ?? null} complete={Boolean(complete)} />;
  }
  const text =
    state === "invalid"
      ? { title: "Link non valido", sub: "Forse è scaduto. Chiedi di mandartene uno nuovo." }
      : state === "adult"
        ? {
            title: "La tua firma non serve più",
            sub: `${student ?? "Tuo figlio"} ha compiuto 18 anni: ora l'iscrizione la firma direttamente. Puoi chiudere questa pagina.`,
          }
        : { title: "", sub: "" };
  return (
    <main className="flex min-h-svh flex-col bg-white text-[#222222] antialiased">
      <FadeStyles />
      <header className="mx-auto flex h-16 w-full max-w-[480px] flex-none items-center gap-[10px] px-5 text-[16px] font-semibold">
        {school ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/settings/sede-autoscuola.png" alt="" className="size-[34px] object-contain" />
            <span className="truncate">{school}</span>
          </>
        ) : null}
      </header>
      <section
        className="guardian-fade mx-auto flex w-full max-w-[480px] flex-1 flex-col items-center justify-center px-[30px] pb-20 text-center"
        data-testid={`guardian-end-${state}`}
      >
        <Icon3D name={state === "adult" ? "torta" : "busta"} size={96} className="mb-6" />
        <h1 className="text-[28px] font-semibold leading-[34px] tracking-[-0.6px] text-[#222222]">{text.title}</h1>
        <p className="mt-2 text-[16px] font-normal leading-[22px] text-[#6a6a6a]">{text.sub}</p>
      </section>
    </main>
  );
}

/**
 * g04 — fatto. «Il fascicolo di Sara è completo» solo quando lo è davvero
 * (voci fatte o in verifica dalla segreteria); altrimenti «La tua parte è fatta».
 */
export function DoneState({
  school,
  student,
  parent,
  complete,
}: {
  school: string | null;
  student: string | null;
  parent: string | null;
  complete: boolean;
}) {
  return (
    <main className="flex min-h-svh flex-col bg-white text-[#222222] antialiased">
      <FadeStyles />
      <header className="mx-auto flex h-16 w-full max-w-[480px] flex-none items-center gap-[10px] px-5 text-[16px] font-semibold">
        {school ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/settings/sede-autoscuola.png" alt="" className="size-[34px] object-contain" />
            <span className="truncate">{school}</span>
          </>
        ) : null}
      </header>
      <section
        className="guardian-fade mx-auto flex w-full max-w-[480px] flex-1 flex-col items-center justify-center px-[30px] pb-20 text-center"
        data-testid={complete ? "guardian-done-complete" : "guardian-done-partial"}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/settings/notifica-inviata.png" alt="" className="size-24 object-contain" />
        <h1 className="mt-[18px] text-[28px] font-semibold leading-[34px] tracking-[-0.6px] text-[#222222]">
          {parent ? `Grazie, ${parent}` : "Grazie"}
        </h1>
        <p className="mt-2 text-[16px] font-normal leading-[22px] text-[#6a6a6a]">
          {complete
            ? `Il fascicolo di ${student ?? "tuo figlio"} è completo ed è arrivato all'autoscuola. Puoi chiudere questa pagina.`
            : "La tua parte è fatta. Puoi chiudere questa pagina."}
        </p>
      </section>
    </main>
  );
}
