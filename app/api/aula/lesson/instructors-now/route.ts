import { lessonRoute } from "@/lib/aula/lesson-http";
import { instructorsNow } from "@/lib/aula/lesson-session";

// Lezioni v2: chi è disponibile adesso e fino a quando, per il foglio «Chi fa la lezione?».
export async function GET() {
  return lessonRoute((teacher) => instructorsNow(teacher, new Date()));
}
