import { NextResponse } from "next/server";
import { getTheoryTopic } from "@/lib/actions/autoscuole-quiz.actions";
import { actionHttpStatus } from "@/lib/autoscuole/access";
import { parseChapterNumber, parseTopicSlug } from "@/lib/autoscuole/quiz-theory-resolve";
import { jsonWithEtag } from "@/lib/http/etag-json";

/** REG-978: un tema (blocchi, fonti, tema prima e dopo). Piano 010: ETag/304. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ chapterNumber: string; slug: string }> },
) {
  const p = await params;
  const n = parseChapterNumber(p.chapterNumber);
  const slug = parseTopicSlug(p.slug);
  if (n === null || slug === null) {
    return NextResponse.json({ success: false, message: "Non trovato." }, { status: 404 });
  }
  const res = await getTheoryTopic(n, slug);
  return jsonWithEtag(request, res, actionHttpStatus(res));
}
