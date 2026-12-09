import { NextResponse } from "next/server";

import { GUARDIAN_PHOTO_MAX_BYTES } from "@/lib/autoscuole/enrollment/guardian-page";
import { uploadGuardianPhoto } from "@/lib/autoscuole/enrollment/guardian-page-service";

import { openGuardianLink } from "../../guard";

/**
 * REG-861 — una foto del documento del genitore (fronte o retro). Il browser la
 * riduce prima (lato lungo 2000 px, JPEG), poi arriva qui come corpo grezzo e
 * il server la scrive su R2, nella cartella privata del fascicolo dell'allievo.
 * Restituisce la chiave (da mandare con il documento) e un URL breve per vederla.
 */
export const dynamic = "force-dynamic";

const TYPES = ["image/jpeg", "image/png"] as const;
type PhotoType = (typeof TYPES)[number];

type Params = { params: Promise<{ token: string }> };

export async function POST(request: Request, { params }: Params) {
  const open = await openGuardianLink((await params).token);
  if (open.denied) return open.denied;
  const type = (request.headers.get("content-type") ?? "").split(";")[0].trim();
  if (!(TYPES as readonly string[]).includes(type)) {
    return NextResponse.json({ error: "Usa una foto JPEG o PNG." }, { status: 415 });
  }
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > GUARDIAN_PHOTO_MAX_BYTES) {
    return NextResponse.json({ error: "La foto è troppo grande." }, { status: 413 });
  }
  const body = new Uint8Array(await request.arrayBuffer());
  if (body.byteLength === 0 || body.byteLength > GUARDIAN_PHOTO_MAX_BYTES) {
    return NextResponse.json({ error: "La foto è troppo grande." }, { status: 413 });
  }
  // Il contenuto deve essere davvero l'immagine dichiarata, non solo l'intestazione.
  const jpeg = body[0] === 0xff && body[1] === 0xd8 && body[2] === 0xff;
  const png = body[0] === 0x89 && body[1] === 0x50 && body[2] === 0x4e && body[3] === 0x47;
  if ((type === "image/jpeg" && !jpeg) || (type === "image/png" && !png)) {
    return NextResponse.json({ error: "Usa una foto JPEG o PNG." }, { status: 415 });
  }
  const saved = await uploadGuardianPhoto(open.link.guardian, body, type as PhotoType);
  return NextResponse.json(saved, { headers: { "Cache-Control": "no-store" } });
}
