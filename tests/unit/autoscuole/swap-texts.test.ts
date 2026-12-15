import {
  formatSwapWhen,
  SWAP_ERRORS,
  swapAcceptedPushText,
  swapInstructorPushText,
  swapOfferPushText,
  swapWeeklyLimitText,
} from "@/lib/autoscuole/swap-texts";

// Mercoledì 16 dicembre 2026, 16:00 a Roma (UTC+1).
const startsAt = new Date("2026-12-16T15:00:00Z");

describe("swap texts (Passaguida)", () => {
  it("writes the date like the other app rows", () => {
    expect(formatSwapWhen(startsAt)).toBe("mer 16 dic · 16:00");
  });

  it("uses the Rome time zone, also in summer", () => {
    expect(formatSwapWhen(new Date("2026-07-01T07:30:00Z"))).toBe("mer 01 lug · 09:30");
  });

  it("builds the swap_offer push", () => {
    expect(swapOfferPushText("Aurora Costa", startsAt)).toEqual({
      title: "Aurora Costa lascia una guida",
      body: "mer 16 dic · 16:00. Apri Passaguida per prenderla.",
    });
  });

  it("builds the swap_accepted push", () => {
    expect(swapAcceptedPushText("Davide Rossi", startsAt)).toEqual({
      title: "Davide Rossi ha preso la tua guida",
      body: "mer 16 dic · 16:00. Ora la guida è sua.",
    });
  });

  it("builds the instructor push", () => {
    expect(swapInstructorPushText("Davide Rossi", "Aurora Costa", startsAt)).toEqual({
      title: "Davide Rossi ha preso la guida di Aurora Costa",
      body: "mer 16 dic · 16:00. Aurora Costa l'ha ceduta in Passaguida.",
    });
  });

  it("never says «scambio» or «sostituto» to the student", () => {
    const texts = [
      ...Object.values(SWAP_ERRORS),
      swapWeeklyLimitText("2 guide", "2 guide"),
      ...Object.values(swapOfferPushText("A", startsAt)),
      ...Object.values(swapAcceptedPushText("B", startsAt)),
    ];
    for (const text of texts) {
      expect(text).not.toMatch(/scambi|sostitu/i);
    }
  });
});
