import { NextResponse } from "next/server";

import { getAutoscuolaSettings } from "@/lib/actions/autoscuole-settings.actions";
import { getVoiceCallbackTasks } from "@/lib/actions/autoscuole.actions";

/**
 * Tutto quello che serve alla pagina Segretaria in una GET sola (stato della
 * linea e chiamate da richiamare), letto in parallelo. I permessi li controllano
 * le due letture.
 */
export async function GET() {
  const [settings, tasks] = await Promise.all([getAutoscuolaSettings(), getVoiceCallbackTasks("pending")]);
  if (!settings.success || !settings.data) {
    return NextResponse.json({ success: false, message: settings.message ?? "Segretaria non disponibile." }, { status: 403 });
  }
  return NextResponse.json(
    {
      success: true,
      data: {
        featureEnabled: Boolean(settings.data.voiceFeatureEnabled),
        lineOn: Boolean(settings.data.voiceAssistantEnabled),
        // per «Attiva linea» dalla pagina: numero pronto e a chi passare le chiamate
        lineReady: settings.data.voiceProvisioningStatus === "ready" && Boolean(settings.data.voiceLineRef),
        phoneNumber: settings.data.voiceDisplayNumber ?? null,
        handoffPhone: settings.data.voiceHandoffPhone ?? null,
        tasks: tasks.success ? (tasks.data ?? []) : [],
      },
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
