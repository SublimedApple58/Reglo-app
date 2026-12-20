import { NextResponse } from "next/server";

import { listAffiliateStudents } from "@/lib/actions/affiliate.actions";
import { actionHttpStatus } from "@/lib/autoscuole/access";

/**
 * Allievi v2 — la lista della consorziata senza Reglo (vista ridotta, REG-429):
 * gli allievi del consorzio taggati con questa scuola, nella stessa forma della
 * GET `/bootstrap`. Tutto il resto (ex allievi, tardive, quiz, istruttori,
 * luoghi) il servizio spento non lo alimenta: torna vuoto e non si chiama.
 */
export async function GET() {
  const res = await listAffiliateStudents();
  if (!res.success) {
    return NextResponse.json({ success: false, message: res.message }, { status: actionHttpStatus(res) });
  }
  return NextResponse.json({
    success: true,
    data: {
      students: res.data.students,
      former: [],
      late: [],
      lateDecided: [],
      quiz: null,
      instructors: [],
      locations: [],
      payment: null,
      settings: null,
    },
  });
}
