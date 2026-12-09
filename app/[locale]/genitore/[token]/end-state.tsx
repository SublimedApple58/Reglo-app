import { FadeStyles } from "./parts";

/**
 * REG-861 — stati finali senza passi, composti accanto a g04 (centrati, senza
 * CTA): link non valido, allievo diventato maggiorenne, firma già fatta. La
 * pagina «Fatto» vera (g04) arriva con il passo della firma.
 */
export function EndState({
  state,
  school,
  student,
}: {
  state: "invalid" | "adult" | "completed";
  school: string | null;
  student: string | null;
}) {
  const text =
    state === "invalid"
      ? { title: "Link non valido", sub: "Forse è scaduto. Chiedi di mandartene uno nuovo." }
      : state === "adult"
        ? {
            title: "La tua firma non serve più",
            sub: `${student ?? "Tuo figlio"} ha compiuto 18 anni: ora l'iscrizione la firma direttamente. Puoi chiudere questa pagina.`,
          }
        : { title: "Hai già firmato", sub: "Non serve altro. Puoi chiudere questa pagina." };
  return (
    <main className="flex min-h-svh flex-col bg-white text-[#222222] antialiased">
      <FadeStyles />
      <header className="mx-auto flex h-16 w-full max-w-[480px] flex-none items-center gap-[10px] px-5 text-[15px] font-semibold">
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
        <h1 className="text-[28px] font-semibold leading-[34px] tracking-[-0.6px] text-[#111111]">{text.title}</h1>
        <p className="mt-2 text-[15.5px] font-medium leading-[22px] text-[#6a6a6a]">{text.sub}</p>
      </section>
    </main>
  );
}
