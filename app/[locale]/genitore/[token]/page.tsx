import type { Metadata } from "next";

import { prisma } from "@/db/prisma";
import { hashGuardianToken, isGuardianLinkValid } from "@/lib/autoscuole/enrollment";

/**
 * REG-860 — pagina aperta dal link dell'SMS del genitore. Provvisoria: dice solo
 * che la pagina arriva. Quella vera (dati, documento, firma con codice) è
 * REG-861 e prende il posto di questo file. Pubblica (niente login): la
 * protegge il token nell'URL, di cui il server tiene solo l'impronta.
 */
export const metadata: Metadata = {
  title: "Reglo",
  robots: { index: false, follow: false, nocache: true },
};
export const dynamic = "force-dynamic";

async function resolveLink(token: string) {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return null;
  const guardian = await prisma.autoscuolaStudentGuardian.findUnique({
    where: { linkTokenHash: hashGuardianToken(token) },
    select: {
      firstName: true,
      linkTokenHash: true,
      linkExpiresAt: true,
      student: { select: { firstName: true, name: true } },
      company: { select: { name: true } },
    },
  });
  if (!guardian || !isGuardianLinkValid(token, guardian)) return null;
  const student =
    guardian.student.firstName?.trim() ||
    (guardian.student.name && guardian.student.name !== "NO_NAME" ? guardian.student.name.split(" ")[0] : null);
  return { parent: guardian.firstName, student, school: guardian.company.name };
}

export default async function GuardianLinkPage({ params }: { params: Promise<{ locale: string; token: string }> }) {
  const { token } = await params;
  const link = await resolveLink(token);

  return (
    <main className="flex min-h-svh flex-col bg-white text-[#222222]">
      <header className="mx-auto flex h-16 w-full max-w-[480px] flex-none items-center px-5">
        {link ? <span className="text-[15px] font-semibold text-[#111111]">{link.school}</span> : null}
      </header>
      <section className="mx-auto w-full max-w-[480px] flex-1 px-5 pt-[26px]">
        {link ? (
          <>
            <h1 className="text-[28px] font-semibold leading-[34px] tracking-[-0.6px] text-[#111111]">Pagina in arrivo</h1>
            <p className="mt-2 text-[15.5px] font-medium leading-[22px] text-[#6a6a6a]">
              {link.parent ? `Ciao ${link.parent}, da qui` : "Da qui"} firmerai l&apos;iscrizione
              {link.student ? ` di ${link.student}` : ""}. Riapri questo link tra qualche giorno.
            </p>
          </>
        ) : (
          <>
            <h1 className="text-[28px] font-semibold leading-[34px] tracking-[-0.6px] text-[#111111]">
              Link non valido
            </h1>
            <p className="mt-2 text-[15.5px] font-medium leading-[22px] text-[#6a6a6a]">
              Forse è scaduto. Chiedi di mandartene uno nuovo.
            </p>
          </>
        )}
      </section>
    </main>
  );
}
