import { NextResponse } from "next/server";
import { getTheoryChapterBundle } from "@/lib/actions/autoscuole-quiz.actions";
import { actionHttpStatus } from "@/lib/autoscuole/access";
import { parseChapterNumber } from "@/lib/autoscuole/quiz-theory-resolve";
import { jsonWithEtag } from "@/lib/http/etag-json";

/**
 * Piano 010: un argomento intero in una chiamata, con la pagina di ogni tema
 * (per l'app: prefetch, skeleton, lettura offline). ETag/304.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ chapterNumber: string }> },
) {
  const n = parseChapterNumber((await params).chapterNumber);
  if (n === null) return NextResponse.json({ success: false, message: "Non trovato." }, { status: 404 });
  const res = await getTheoryChapterBundle(n);
  return jsonWithEtag(request, res, actionHttpStatus(res));
}
