import "server-only";

import { prisma } from "@/db/prisma";
import { redoRowSelect } from "@/lib/autoscuole/student-checks/load-app-dossier";

import { isLiveRedo } from "./redo";
import { redoContentOf } from "./redo-content";
import { fetchFascicoloRows, type FascicoloCompany } from "./staff-rows";

/**
 * Ritira le richieste ANCORA VIVE (aperte, o rifatte e da confermare) di un
 * allievo, tutte o solo di alcune voci. Quelle a cui l'allievo ha già risposto
 * e che si sono chiuse col contenuto (confermate, firma fatta) non si toccano:
 * per un già iscritto restano nel fascicolo come «Confermata» (Tiziano,
 * 26/12/2026). Prima si chiudevano tutte le righe con `closedAt` vuoto e le
 * voci confermate sparivano.
 */
export async function withdrawLiveRedos(input: {
  company: FascicoloCompany;
  studentId: string;
  targets?: readonly string[];
  now?: Date;
}): Promise<number> {
  const companyId = input.company.id;
  const rows = await prisma.autoscuolaDossierRedo.findMany({
    where: {
      companyId,
      studentId: input.studentId,
      closedAt: null,
      ...(input.targets ? { target: { in: [...input.targets] } } : {}),
    },
    select: { id: true, ...redoRowSelect },
  });
  if (!rows.length) return 0;

  const bundle = await fetchFascicoloRows(input.company, [input.studentId]);
  const student = bundle.students.get(input.studentId);
  // Senza le righe dell'allievo non si sa cosa è confermato: si ritira tutto, come prima.
  const contentOf = student
    ? redoContentOf({
        studentId: input.studentId,
        user: student.user,
        documents: student.documents.filter((d) => d.holder === "student"),
        currentCase: student.currentCase,
      })
    : () => null;
  const live = rows.filter((row) => isLiveRedo(row, contentOf)).map((row) => row.id);
  if (!live.length) return 0;
  const res = await prisma.autoscuolaDossierRedo.updateMany({
    where: { id: { in: live }, closedAt: null },
    data: { closedAt: input.now ?? new Date() },
  });
  return res.count;
}
