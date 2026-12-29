import { countsInTotal } from "@/lib/autoscuole/lesson-totals";

test("«Tutte» = fatte e in programma, senza annullate né assenti", () => {
  for (const s of ["completed", "checked_in", "scheduled", "confirmed", "pending_review", "proposal", "consortium_pending"]) expect(countsInTotal(s)).toBe(true);
  for (const s of ["cancelled", "CANCELLED ", "no_show", "consortium_cancelled", "consortium_rejected"]) expect(countsInTotal(s)).toBe(false);
});
