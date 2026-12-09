/**
 * SMS veri con Telnyx (REG-860, poi il codice di firma di REG-859).
 *
 * Il mittente è un **nome** («Reglo»), non un numero: i nostri numeri Telnyx
 * sono fissi italiani e non possono mandare SMS, e in Italia Telnyx non vende
 * cellulari. Un nome mittente in Italia funziona solo se è registrato presso
 * AGCOM (Telnyx lo fa per noi dopo la verifica dell'account). Finché la
 * variabile `TELNYX_SMS_SENDER` non c'è, l'invio è spento e chi chiama lo deve
 * dire all'utente: mai dire «mandato» quando non è partito niente.
 *
 * Variabili:
 * - `TELNYX_SMS_SENDER`: il nome mittente registrato (es. `Reglo`, max 11 caratteri);
 * - `TELNYX_SMS_MESSAGING_PROFILE_ID`: il profilo con il nome mittente
 *   (se manca si usa `TELNYX_MESSAGING_PROFILE_ID`).
 *
 * Su staging (`externalSendsDisabled()`) non parte niente e il risultato è
 * `skipped`: il flusso si prova lo stesso.
 */
import { externalSendsDisabled } from "@/lib/app-env";

export type SmsResult =
  | { status: "sent"; id: string | null }
  | { status: "skipped"; reason: "external_sends_disabled" }
  | { status: "unavailable"; reason: "sender_missing" }
  | { status: "failed"; error: string };

export function smsSenderConfig(env: NodeJS.ProcessEnv = process.env) {
  const sender = env.TELNYX_SMS_SENDER?.trim() || null;
  const profileId = env.TELNYX_SMS_MESSAGING_PROFILE_ID?.trim() || env.TELNYX_MESSAGING_PROFILE_ID?.trim() || null;
  const apiKey = env.TELNYX_API_KEY?.trim() || null;
  return sender && profileId && apiKey ? { sender, profileId, apiKey } : null;
}

export async function sendSms(
  input: { to: string; text: string },
  deps: { fetchImpl?: typeof fetch; env?: NodeJS.ProcessEnv; disabled?: boolean } = {},
): Promise<SmsResult> {
  if (deps.disabled ?? externalSendsDisabled()) return { status: "skipped", reason: "external_sends_disabled" };
  const config = smsSenderConfig(deps.env);
  if (!config) return { status: "unavailable", reason: "sender_missing" };

  const fetchImpl = deps.fetchImpl ?? fetch;
  try {
    const res = await fetchImpl("https://api.telnyx.com/v2/messages", {
      method: "POST",
      headers: { Authorization: `Bearer ${config.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: config.sender,
        to: input.to,
        text: input.text,
        messaging_profile_id: config.profileId,
        type: "SMS",
      }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      console.error(`[sms] invio fallito (${res.status}):`, body.slice(0, 500));
      return { status: "failed", error: `telnyx_${res.status}` };
    }
    const json = (await res.json().catch(() => null)) as { data?: { id?: string } } | null;
    return { status: "sent", id: json?.data?.id ?? null };
  } catch (error) {
    console.error("[sms] invio fallito:", error);
    return { status: "failed", error: "network" };
  }
}
