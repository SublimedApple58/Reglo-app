import { lessonRoute, readJson } from "@/lib/aula/lesson-http";
import { chapterSchema } from "@/lib/aula/lesson-schemas";
import { signalLessonChapter } from "@/lib/aula/lesson-session";

// Lezioni v2: Segnale del capitolo aperto o presentato (argomento live).
export async function POST(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return lessonRoute(async (teacher) =>
    signalLessonChapter(teacher, code.toUpperCase(), await readJson(request, chapterSchema), new Date()),
  );
}
