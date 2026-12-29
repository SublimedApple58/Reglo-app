import { lessonRoute, readJson } from "@/lib/aula/lesson-http";
import { startNowSchema } from "@/lib/aula/lesson-schemas";
import { startLessonNow } from "@/lib/aula/lesson-session";

// Lezioni v2: «Avvia una lezione» fuori agenda, con la fine prevista scelta nel foglio.
export async function POST(request: Request) {
  return lessonRoute(async (teacher) => startLessonNow(teacher, await readJson(request, startNowSchema), new Date()), { log: "start-now" });
}
