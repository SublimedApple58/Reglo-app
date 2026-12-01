import { getAutoscuolaPaymentsOverviewAction } from "@/lib/actions/autoscuole.actions";
import { withPerfJson } from "@/lib/perf";
import { actionHttpStatus } from "@/lib/autoscuole/access";

export async function GET() {
  return withPerfJson("/api/autoscuole/payments/overview", async ({ measure }) => {
    const res = await measure("action", () => getAutoscuolaPaymentsOverviewAction());
    return {
      status: actionHttpStatus(res),
      body: res,
    };
  });
}
