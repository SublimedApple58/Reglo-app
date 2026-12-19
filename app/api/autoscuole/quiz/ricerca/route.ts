import { getQuizSearchPack } from "@/lib/actions/autoscuole-quiz.actions";
import { actionHttpStatus } from "@/lib/autoscuole/access";
import { APP_BLOCKED_CODE } from "@/lib/autoscuole/fascicolo/app-block";
import { jsonWithEtag } from "@/lib/http/etag-json";

/**
 * Piano mobile 027: il pacchetto della ricerca della teoria (domande non
 * ritirate, figure, spiegazioni in testo semplice), uguale per tutti gli
 * allievi dell'autoscuola. ETag/304: l'app lo riscarica solo se cambia.
 * Stessa busta `{ success, data }` delle altre rotte. App bloccata dalla
 * segreteria → 403 `APP_BLOCKED`.
 */
export async function GET(request: Request) {
  const res = await getQuizSearchPack();
  const status = !res.success && "code" in res && res.code === APP_BLOCKED_CODE ? 403 : actionHttpStatus(res);
  return jsonWithEtag(request, res, status);
}
