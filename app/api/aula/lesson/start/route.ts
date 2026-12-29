import { lessonRoute, readJson } from "@/lib/aula/lesson-http";
import { startAgendaSchema } from "@/lib/aula/lesson-schemas";
import { currentLesson, startAgendaLesson } from "@/lib/aula/lesson-session";
import { mark } from "@/lib/aula/step-timing";

// Lezioni v2: «Avvia lezione» su una lezione dell'agenda.
export async function POST(request: Request) {
  // Risponde anche con la lezione già pronta (29/12/2026): Aula apre la sala d'attesa senza rileggerla.
  const tabId = new URL(request.url).searchParams.get("tabId") ?? undefined;
  return lessonRoute(
    async (teacher) => {
      const now = new Date();
      const res = await startAgendaLesson(teacher, await readJson(request, startAgendaSchema), now);
      const lesson = await currentLesson(teacher, now, tabId).catch(() => null);
      mark("snapshot");
      return { ...res, lesson };
    },
    { log: "start" },
  );
}
