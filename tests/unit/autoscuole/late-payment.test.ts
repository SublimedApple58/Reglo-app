/** @jest-environment node */
import { LATE_PAY, latePaymentOf } from "@/lib/autoscuole/late-payment";
import { isLessonUnpaid } from "@/lib/autoscuole/lesson-unpaid";

const base = { creditApplied: false, paymentRequired: false, manualPaymentStatus: null, cardTaken: false };

it.each([
  ["credito", { creditApplied: true, paymentRequired: true }, "credit"],
  ["carta, non ancora prelevata", { paymentRequired: true }, "card"],
  ["carta, già prelevata", { paymentRequired: true, cardTaken: true }, "card_paid"],
  ["guida di gruppo, si incassa a mano", { paymentRequired: true, manualPaymentStatus: "unpaid" }, "manual"],
  ["pagamenti automatici accesi, guida nata senza carta", {}, "manual"],
])("chi incassa la tardiva: %s", (_n, over, want) => {
  expect(latePaymentOf({ ...base, ...over })).toBe(want);
});

it("«Segna da pagare» finisce davvero fra le guide da pagare; già prelevata = nessun «Non far pagare»", () => {
  expect(LATE_PAY.manual.yes).toBe("Segna da pagare");
  expect(LATE_PAY.card.yes).not.toBe("Segna da pagare");
  expect(LATE_PAY.card_paid.no).toBeUndefined();
  expect(
    isLessonUnpaid({ status: "cancelled", lateCancellationAction: "charged", manualPaymentStatus: "unpaid", cancellationKind: "manual_cancel", creditApplied: false }, false),
  ).toBe(true);
});
