import { lessonRoute, readJson } from "@/lib/aula/lesson-http";
import { startAgendaSchema } from "@/lib/aula/lesson-schemas";
import { startAgendaLesson } from "@/lib/aula/lesson-session";

// Lezioni v2: «Avvia lezione» su una lezione dell'agenda.
export async function POST(request: Request) {
  return lessonRoute(async (teacher) => startAgendaLesson(teacher, await readJson(request, startAgendaSchema), new Date()), { log: "start" });
}
