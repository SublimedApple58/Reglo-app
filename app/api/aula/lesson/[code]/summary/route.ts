import { lessonRoute } from "@/lib/aula/lesson-http";
import { lessonSummary } from "@/lib/aula/lesson-session";

/** «Lezione finita» dopo un refresh: il riepilogo della lezione chiusa (lo stato resta 2 h). */
export async function GET(_request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return lessonRoute((teacher) => lessonSummary(teacher, code.toUpperCase(), new Date()));
}
