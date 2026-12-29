import { lessonRoute } from "@/lib/aula/lesson-http";
import { aulaLessonHome } from "@/lib/aula/lesson-session";

// Lezioni v2: la card protagonista di Aula (lezione aperta, o quella dell'agenda da avviare). `?tabId=` per la console.
export async function GET(request: Request) {
  const tabId = new URL(request.url).searchParams.get("tabId") ?? undefined;
  return lessonRoute((teacher) => aulaLessonHome(teacher, new Date(), tabId));
}
