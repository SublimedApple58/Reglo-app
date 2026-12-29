import { lessonRoute, readJson } from "@/lib/aula/lesson-http";
import { endsAtSchema } from "@/lib/aula/lesson-schemas";
import { lessonEndsAtRange, patchLessonEndsAt } from "@/lib/aula/lesson-session";

// Lezioni v2: Il docente cambia la fine dal countdown.
export async function PATCH(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return lessonRoute(async (teacher) =>
    patchLessonEndsAt(teacher, code.toUpperCase(), await readJson(request, endsAtSchema), new Date()),
  );
}

// I limiti veri del campo «Fino alle…», letti quando il docente apre il countdown.
export async function GET(_request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return lessonRoute((teacher) => lessonEndsAtRange(teacher, code.toUpperCase(), new Date()));
}
