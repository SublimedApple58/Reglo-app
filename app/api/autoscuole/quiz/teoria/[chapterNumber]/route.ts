import { NextResponse } from "next/server";
import { getTheoryChapter } from "@/lib/actions/autoscuole-quiz.actions";
import { actionHttpStatus } from "@/lib/autoscuole/access";
import { parseChapterNumber } from "@/lib/autoscuole/quiz-theory-resolve";

/** REG-978: lezione di un argomento (introduzione + temi). */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ chapterNumber: string }> },
) {
  const n = parseChapterNumber((await params).chapterNumber);
  if (n === null) return NextResponse.json({ success: false, message: "Non trovato." }, { status: 404 });
  const res = await getTheoryChapter(n);
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}
