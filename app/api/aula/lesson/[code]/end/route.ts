import { lessonRoute } from "@/lib/aula/lesson-http";
import { terminateLesson } from "@/lib/aula/lesson-session";

// Lezioni v2: «Termina lezione», con il riepilogo per «Lezione finita».
export async function POST(_request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return lessonRoute((teacher) => terminateLesson(teacher, code.toUpperCase(), new Date()));
}
