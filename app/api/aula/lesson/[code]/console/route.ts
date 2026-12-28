import { lessonRoute, readJson } from "@/lib/aula/lesson-http";
import { consoleSchema } from "@/lib/aula/lesson-schemas";
import { takeLessonConsole } from "@/lib/aula/lesson-session";

// Lezioni v2: «Continua qui», questa scheda prende la guida della lezione.
export async function POST(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return lessonRoute(async (teacher) => {
    const { tabId } = await readJson(request, consoleSchema);
    return takeLessonConsole(teacher, code.toUpperCase(), tabId, new Date());
  });
}
