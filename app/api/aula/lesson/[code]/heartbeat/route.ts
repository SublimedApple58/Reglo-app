import { lessonRoute, readJson } from "@/lib/aula/lesson-http";
import { heartbeatSchema } from "@/lib/aula/lesson-schemas";
import { heartbeat } from "@/lib/aula/lesson-session";

// Lezioni v2: Battito della console (secondi per capitolo, allungamento, avviso del conflitto).
export async function POST(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return lessonRoute(async (teacher) =>
    heartbeat(teacher, code.toUpperCase(), await readJson(request, heartbeatSchema), new Date()),
  );
}
