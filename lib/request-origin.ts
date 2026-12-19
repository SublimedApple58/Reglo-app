import { headers } from "next/headers";
import { SERVER_URL } from "@/lib/constants";

/**
 * Piano 010 — origine pubblica della richiesta in corso (es. https://app.reglo.it),
 * per rendere assoluti gli indirizzi relativi che l'app non saprebbe risolvere.
 * Fuori da una richiesta (script, test) ripiega su SERVER_URL.
 */
export async function requestOrigin(): Promise<string> {
  try {
    const h = await headers();
    const host = h.get("x-forwarded-host") ?? h.get("host");
    if (!host) return SERVER_URL;
    const proto = h.get("x-forwarded-proto") ?? (/^(localhost|127\.|\[::1\])/.test(host) ? "http" : "https");
    return `${proto.split(",")[0].trim()}://${host.split(",")[0].trim()}`;
  } catch {
    return SERVER_URL;
  }
}
