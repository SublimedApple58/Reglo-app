import { getTheoryOverview } from "@/lib/actions/autoscuole-quiz.actions";
import { actionHttpStatus } from "@/lib/autoscuole/access";
import { jsonWithEtag } from "@/lib/http/etag-json";

/** REG-978: argomenti con i temi di teoria visibili all'autoscuola. Piano 010: ETag/304. */
export async function GET(request: Request) {
  const res = await getTheoryOverview();
  return jsonWithEtag(request, res, actionHttpStatus(res));
}
