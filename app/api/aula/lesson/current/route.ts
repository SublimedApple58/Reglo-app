import { lessonRoute } from "@/lib/aula/lesson-http";
import { currentLesson } from "@/lib/aula/lesson-session";

// Lezioni v2: la lezione aperta del docente, per riprendere dopo un refresh (`?tabId=` dice di chi è la console).
export async function GET(request: Request) {
  const tabId = new URL(request.url).searchParams.get("tabId") ?? undefined;
  return lessonRoute((teacher) => currentLesson(teacher, new Date(), tabId));
}
