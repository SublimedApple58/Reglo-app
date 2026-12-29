import "server-only";

import { createPrivateKey, createSign } from "crypto";
import http2 from "http2";
import { pushSendsDisabled } from "@/lib/app-env";

/**
 * Push di aggiornamento delle Live Activity iOS, direttamente ad APNs (le push Expo non le coprono).
 *
 * **Spento finché non ci sono tutte e due le cose:**
 * - l'interruttore `LIVE_ACTIVITY_PUSH_ENABLED=1`;
 * - la chiave APNs dell'account Apple: `APNS_KEY_P8` (il contenuto del file .p8, anche in base64),
 *   `APNS_KEY_ID`, `APNS_TEAM_ID`.
 * Facoltativi: `APNS_BUNDLE_ID` (default il bundle dell'app), `APNS_ENV=sandbox` per le build di sviluppo.
 * Spento o su staging, l'invio scrive solo una riga di log (prova a secco). La chiave non finisce mai nei log.
 */

const DEFAULT_BUNDLE_ID = "com.tiziano.developer.reglo-mobile";
const JWT_TTL_MS = 50 * 60 * 1000; // Apple accetta il token per 60', lo si rinnova prima.

type ApnsConfig = { key: string; keyId: string; teamId: string; bundleId: string; host: string };

function readKey(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.includes("BEGIN PRIVATE KEY")) return trimmed.replace(/\\n/g, "\n");
  return Buffer.from(trimmed, "base64").toString("utf8");
}

export function apnsConfig(): ApnsConfig | null {
  const raw = process.env.APNS_KEY_P8;
  const keyId = process.env.APNS_KEY_ID?.trim();
  const teamId = process.env.APNS_TEAM_ID?.trim();
  if (!raw || !keyId || !teamId) return null;
  return {
    key: readKey(raw),
    keyId,
    teamId,
    bundleId: process.env.APNS_BUNDLE_ID?.trim() || DEFAULT_BUNDLE_ID,
    host: process.env.APNS_ENV === "sandbox" ? "https://api.sandbox.push.apple.com" : "https://api.push.apple.com",
  };
}

/** Acceso solo con l'interruttore e la chiave (anche su staging, dal 29/12); spento da DISABLE_EXTERNAL_SENDS=1. */
export function liveActivityPushEnabled(): boolean {
  return process.env.LIVE_ACTIVITY_PUSH_ENABLED === "1" && apnsConfig() !== null && !pushSendsDisabled();
}

let cachedJwt: { token: string; at: number; keyId: string } | null = null;

function providerToken(cfg: ApnsConfig, now: number): string {
  if (cachedJwt && cachedJwt.keyId === cfg.keyId && now - cachedJwt.at < JWT_TTL_MS) return cachedJwt.token;
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const unsigned = `${b64({ alg: "ES256", kid: cfg.keyId })}.${b64({ iss: cfg.teamId, iat: Math.floor(now / 1000) })}`;
  const signature = createSign("SHA256")
    .update(unsigned)
    .sign({ key: createPrivateKey(cfg.key), dsaEncoding: "ieee-p1363" })
    .toString("base64url");
  cachedJwt = { token: `${unsigned}.${signature}`, at: now, keyId: cfg.keyId };
  return cachedJwt.token;
}

export type LiveActivityEvent = "update" | "end";

export type LiveActivityPush = {
  token: string;
  event: LiveActivityEvent;
  contentState: Record<string, unknown>;
  /** Per «end»: quando il sistema toglie la Live Activity dalla schermata bloccata (secondi). */
  dismissalDate?: number;
  /** Un avviso visibile (es. «Il quiz sta iniziando»): apre l'isola per un attimo. */
  alert?: { title: string; body: string };
};

export type LiveActivitySendResult = { sent: number; failed: number; invalidTokens: string[]; dryRun: boolean };

/** Invia gli aggiornamenti; con l'invio spento li scrive solo nei log, senza token né contenuti personali. */
export async function sendLiveActivityPushes(pushes: LiveActivityPush[]): Promise<LiveActivitySendResult> {
  if (!pushes.length) return { sent: 0, failed: 0, invalidTokens: [], dryRun: false };
  const cfg = apnsConfig();
  if (!liveActivityPushEnabled() || !cfg) {
    console.info("[live-activity] invio spento (prova a secco)", {
      count: pushes.length,
      events: [...new Set(pushes.map((p) => p.event))],
      reason: !cfg ? "chiave APNs assente" : pushSendsDisabled() ? "DISABLE_EXTERNAL_SENDS" : "LIVE_ACTIVITY_PUSH_ENABLED spento",
    });
    return { sent: 0, failed: 0, invalidTokens: [], dryRun: true };
  }

  const now = Date.now();
  const jwt = providerToken(cfg, now);
  const session = http2.connect(cfg.host);
  const invalidTokens: string[] = [];
  let sent = 0;
  let failed = 0;
  try {
    await Promise.all(
      pushes.map(
        (p) =>
          new Promise<void>((resolve) => {
            const body = JSON.stringify({
              aps: {
                timestamp: Math.floor(now / 1000),
                event: p.event,
                "content-state": p.contentState,
                ...(p.dismissalDate ? { "dismissal-date": p.dismissalDate } : {}),
                ...(p.alert ? { alert: p.alert } : {}),
              },
            });
            const req = session.request({
              ":method": "POST",
              ":path": `/3/device/${p.token}`,
              authorization: `bearer ${jwt}`,
              "apns-topic": `${cfg.bundleId}.push-type.liveactivity`,
              "apns-push-type": "liveactivity",
              "apns-priority": p.alert ? "10" : "5",
              "content-type": "application/json",
            });
            let status = 0;
            let reply = "";
            req.on("response", (h) => (status = Number(h[":status"] ?? 0)));
            req.on("data", (chunk) => (reply += chunk));
            req.on("end", () => {
              if (status === 200) sent++;
              else {
                failed++;
                if (status === 410 || /BadDeviceToken|Unregistered/.test(reply)) invalidTokens.push(p.token);
              }
              resolve();
            });
            req.on("error", () => {
              failed++;
              resolve();
            });
            req.setTimeout(10_000, () => req.close());
            req.end(body);
          }),
      ),
    );
  } finally {
    session.close();
  }
  return { sent, failed, invalidTokens, dryRun: false };
}
