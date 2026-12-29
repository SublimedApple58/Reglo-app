import { lessonRoute, readJson } from "@/lib/aula/lesson-http";
import { startNowSchema } from "@/lib/aula/lesson-schemas";
import { currentLesson, startLessonNow } from "@/lib/aula/lesson-session";
import { mark } from "@/lib/aula/step-timing";

// Lezioni v2: «Avvia una lezione» fuori agenda, con la fine prevista scelta nel foglio.
export async function POST(request: Request) {
  // Risponde anche con la lezione già pronta (29/12/2026): Aula apre la sala d'attesa senza rileggerla.
  const tabId = new URL(request.url).searchParams.get("tabId") ?? undefined;
  return lessonRoute(
    async (teacher) => {
      const now = new Date();
      const res = await startLessonNow(teacher, await readJson(request, startNowSchema), now);
      const lesson = await currentLesson(teacher, now, tabId).catch(() => null);
      mark("snapshot");
      return { ...res, lesson };
    },
    { log: "start-now" },
  );
}
