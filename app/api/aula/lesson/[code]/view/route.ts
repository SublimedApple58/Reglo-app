import { lessonRoute, readJson } from "@/lib/aula/lesson-http";
import { viewSchema } from "@/lib/aula/lesson-schemas";
import { setLessonView } from "@/lib/aula/lesson-session";

// Lezioni v2: Dove si trova la console, per riprendere dopo un refresh.
export async function PUT(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return lessonRoute(async (teacher) =>
    setLessonView(teacher, code.toUpperCase(), await readJson(request, viewSchema), new Date()),
  );
}
