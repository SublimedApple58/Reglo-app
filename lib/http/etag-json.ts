import { createHash } from "node:crypto";
import { NextResponse } from "next/server";

/**
 * Piano 010 — risposta JSON con ETag per l'app: se l'app manda
 * `If-None-Match` con l'ETag che ha già, risponde 304 senza corpo.
 * `private, no-cache`: l'app (e la cache HTTP di iOS) rivalida sempre, così i
 * progressi non restano vecchi dopo un quiz; il 304 costa quasi niente.
 */
export function jsonWithEtag(request: Request, payload: unknown, status = 200): NextResponse {
  const body = JSON.stringify(payload);
  const headers: Record<string, string> = {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "private, no-cache",
    vary: "authorization, x-reglo-company-id",
  };
  if (status !== 200) return new NextResponse(body, { status, headers });
  const etag = `W/"${createHash("sha1").update(body).digest("base64url")}"`;
  headers.etag = etag;
  const sent = request.headers.get("if-none-match");
  if (sent && sent.split(",").some((t) => t.trim() === etag || t.trim() === "*")) {
    return new NextResponse(null, { status: 304, headers });
  }
  return new NextResponse(body, { status, headers });
}
