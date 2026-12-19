import { getTheoryOverviewForApp } from "@/lib/actions/autoscuole-quiz.actions";
import { actionHttpStatus } from "@/lib/autoscuole/access";
import { jsonWithEtag } from "@/lib/http/etag-json";

/** REG-978: argomenti con i temi di teoria visibili all'autoscuola. Piano 010 (solo app): con progressi e miniatura per tema, ETag/304. */
export async function GET(request: Request) {
  const res = await getTheoryOverviewForApp();
  return jsonWithEtag(request, res, actionHttpStatus(res));
}
