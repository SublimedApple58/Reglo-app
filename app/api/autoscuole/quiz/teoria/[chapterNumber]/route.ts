import { NextResponse } from "next/server";
import { getTheoryChapter } from "@/lib/actions/autoscuole-quiz.actions";
import { actionHttpStatus } from "@/lib/autoscuole/access";
import { parseChapterNumber } from "@/lib/autoscuole/quiz-theory-resolve";
import { jsonWithEtag } from "@/lib/http/etag-json";

/** REG-978: lezione di un argomento (introduzione + temi). Piano 010: ETag/304. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ chapterNumber: string }> },
) {
  const n = parseChapterNumber((await params).chapterNumber);
  if (n === null) return NextResponse.json({ success: false, message: "Non trovato." }, { status: 404 });
  const res = await getTheoryChapter(n);
  return jsonWithEtag(request, res, actionHttpStatus(res));
}
