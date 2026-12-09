/**
 * REG-861 — firma del genitore dal link: 🟡 per la segreteria finché non la guarda.
 */
import { evaluateDossier } from "@/lib/autoscuole/student-checks";

const base = { birthDate: "2010-05-01", licenseCategory: "A1" };
const guardianItem = (signatureReviewed?: boolean) =>
  evaluateDossier({ ...base, guardian: { status: "completed", signatureReviewed } }, { today: "2026-12-09" }).items.find(
    (i) => i.key === "guardian",
  );

it("firmato dal link e non ancora guardato: da guardare", () => {
  expect(guardianItem(false)?.findings.map((f) => [f.code, f.severity])).toEqual([["guardian_signature_review", "review"]]);
});

it("guardato dalla segreteria (o firmato prima di REG-861): niente", () => {
  expect(guardianItem(true)?.findings).toEqual([]);
  expect(guardianItem(undefined)?.findings).toEqual([]);
});
