import { lessonRoute, readJson } from "@/lib/aula/lesson-http";
import { endsAtSchema } from "@/lib/aula/lesson-schemas";
import { patchLessonEndsAt } from "@/lib/aula/lesson-session";

// Lezioni v2: Il docente cambia la fine dal countdown.
export async function PATCH(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return lessonRoute(async (teacher) =>
    patchLessonEndsAt(teacher, code.toUpperCase(), await readJson(request, endsAtSchema), new Date()),
  );
}
