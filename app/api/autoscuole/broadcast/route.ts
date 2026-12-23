import { NextResponse } from "next/server";
import { sendBroadcastPush } from "@/lib/actions/autoscuole.actions";
import { actionHttpStatus } from "@/lib/autoscuole/access";

const ROLES = ["OWNER", "INSTRUCTOR", "STUDENT"] as const;
type Role = (typeof ROLES)[number];

/**
 * App mobile del TITOLARE (piano mobile titolare/001 fase 4): «Invia comunicato», la stessa notifica push a tutti
 * (o a un ruolo) del `ComunicatoDialog` del web. Corpo: { title, body, role?: "OWNER"|"INSTRUCTOR"|"STUDENT"|null,
 * dryRun?: boolean }. Con `dryRun: true` conta solo i destinatari e non invia niente (l'app lo usa per mostrare
 * «Arriva a N persone»; serve anche alle prove). Permessi (solo titolare) dentro l'action.
 */
export async function POST(request: Request) {
  const raw = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const dryRun = raw.dryRun === true;
  const title = typeof raw.title === "string" ? raw.title.trim().slice(0, 80) : "";
  const body = typeof raw.body === "string" ? raw.body.trim().slice(0, 300) : "";
  const role = ROLES.includes(raw.role as Role) ? (raw.role as Role) : null;
  if (!dryRun && (!title || !body)) {
    return NextResponse.json({ success: false, message: "Titolo e messaggio sono obbligatori." }, { status: 400 });
  }
  const res = await sendBroadcastPush({ title, body, role, dryRun });
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}
