import {
  resolveUnpaidAutoBlock,
  readAutoBlockSettings,
  isLessonUnpaid,
  type MemberBlockState,
} from "@/lib/autoscuole/unpaid-auto-block";

const ON = { enabled: true, threshold: 3 };
const OFF = { enabled: false, threshold: 3 };

const unblocked: MemberBlockState = {
  bookingBlocked: false,
  bookingBlockReason: null,
  unpaidBlockClearedAtCount: null,
  unpaidBlockClearedAtMinutes: null,
};
const autoBlocked: MemberBlockState = {
  bookingBlocked: true,
  bookingBlockReason: "unpaid_threshold",
  unpaidBlockClearedAtCount: null,
  unpaidBlockClearedAtMinutes: null,
};
const manualBlocked: MemberBlockState = {
  bookingBlocked: true,
  bookingBlockReason: "manual",
  unpaidBlockClearedAtCount: null,
  unpaidBlockClearedAtMinutes: null,
};
const legacyBlocked: MemberBlockState = {
  bookingBlocked: true,
  bookingBlockReason: null,
  unpaidBlockClearedAtCount: null,
  unpaidBlockClearedAtMinutes: null,
};

describe("resolveUnpaidAutoBlock", () => {
  it("auto-blocks when debt reaches the threshold", () => {
    expect(resolveUnpaidAutoBlock(unblocked, 3, ON)).toEqual({
      changed: true,
      bookingBlocked: true,
      bookingBlockReason: "unpaid_threshold",
      unpaidBlockClearedAtCount: null,
      unpaidBlockClearedAtMinutes: null,
    });
  });

  it("does not block below the threshold", () => {
    expect(resolveUnpaidAutoBlock(unblocked, 2, ON)).toEqual({ changed: false });
  });

  it("auto-unblocks its own block when debt drops below the threshold", () => {
    expect(resolveUnpaidAutoBlock(autoBlocked, 2, ON)).toEqual({
      changed: true,
      bookingBlocked: false,
      bookingBlockReason: null,
      unpaidBlockClearedAtCount: null,
      unpaidBlockClearedAtMinutes: null,
    });
  });

  it("keeps its own block while still over the threshold", () => {
    expect(resolveUnpaidAutoBlock(autoBlocked, 4, ON)).toEqual({ changed: false });
  });

  it("never touches a manual owner block", () => {
    expect(resolveUnpaidAutoBlock(manualBlocked, 99, ON)).toEqual({ changed: false });
    expect(resolveUnpaidAutoBlock(manualBlocked, 0, ON)).toEqual({ changed: false });
    expect(resolveUnpaidAutoBlock(manualBlocked, 0, OFF)).toEqual({ changed: false });
  });

  it("treats a legacy block (blocked, no reason) as manual", () => {
    expect(resolveUnpaidAutoBlock(legacyBlocked, 99, ON)).toEqual({ changed: false });
    expect(resolveUnpaidAutoBlock(legacyBlocked, 0, ON)).toEqual({ changed: false });
  });

  describe("owner dismissed an auto-block (watermark)", () => {
    // Owner manually unblocked at debt = 5 (threshold 3).
    const dismissed: MemberBlockState = {
      bookingBlocked: false,
      bookingBlockReason: null,
      unpaidBlockClearedAtCount: 5,
      unpaidBlockClearedAtMinutes: null,
    };

    it("does NOT re-block for the same residual debt", () => {
      expect(resolveUnpaidAutoBlock(dismissed, 5, ON)).toEqual({ changed: false });
      expect(resolveUnpaidAutoBlock(dismissed, 4, ON)).toEqual({ changed: false });
    });

    it("re-blocks when the debt increases beyond the dismissed level", () => {
      expect(resolveUnpaidAutoBlock(dismissed, 6, ON)).toEqual({
        changed: true,
        bookingBlocked: true,
        bookingBlockReason: "unpaid_threshold",
        unpaidBlockClearedAtCount: null,
        unpaidBlockClearedAtMinutes: null,
      });
    });

    it("clears the stale watermark once the debt drops below the threshold", () => {
      expect(resolveUnpaidAutoBlock(dismissed, 2, ON)).toEqual({
        changed: true,
        bookingBlocked: false,
        bookingBlockReason: null,
        unpaidBlockClearedAtCount: null,
        unpaidBlockClearedAtMinutes: null,
      });
    });

    it("re-blocks on a fresh crossing after the debt dipped below and climbed back", () => {
      // After the dip cleared the watermark, state is a plain `unblocked`.
      expect(resolveUnpaidAutoBlock(unblocked, 3, ON)).toEqual({
        changed: true,
        bookingBlocked: true,
        bookingBlockReason: "unpaid_threshold",
        unpaidBlockClearedAtCount: null,
        unpaidBlockClearedAtMinutes: null,
      });
    });
  });

  describe("feature disabled", () => {
    it("releases an existing auto-block", () => {
      expect(resolveUnpaidAutoBlock(autoBlocked, 9, OFF)).toEqual({
        changed: true,
        bookingBlocked: false,
        bookingBlockReason: null,
        unpaidBlockClearedAtCount: null,
        unpaidBlockClearedAtMinutes: null,
      });
    });

    it("clears a leftover watermark on an unblocked student", () => {
      expect(
        resolveUnpaidAutoBlock(
          { bookingBlocked: false, bookingBlockReason: null, unpaidBlockClearedAtCount: 5, unpaidBlockClearedAtMinutes: null },
          9,
          OFF,
        ),
      ).toEqual({
        changed: true,
        bookingBlocked: false,
        bookingBlockReason: null,
        unpaidBlockClearedAtCount: null,
        unpaidBlockClearedAtMinutes: null,
      });
    });

    it("does nothing for a clean unblocked student", () => {
      expect(resolveUnpaidAutoBlock(unblocked, 9, OFF)).toEqual({ changed: false });
    });
  });
});

describe("readAutoBlockSettings", () => {
  it("defaults to disabled/threshold 3 when limits are empty", () => {
    const empty = { enabled: false, unit: "lessons", threshold: 3, thresholdMinutes: 180 };
    expect(readAutoBlockSettings({})).toEqual(empty);
    expect(readAutoBlockSettings(null)).toEqual(empty);
  });

  it("reads stored values", () => {
    expect(
      readAutoBlockSettings({ autoBookingBlockEnabled: true, autoBookingBlockThreshold: 5 }),
    ).toEqual({ enabled: true, unit: "lessons", threshold: 5, thresholdMinutes: 300 });
  });

  it("falls back to the default threshold for invalid values", () => {
    expect(
      readAutoBlockSettings({ autoBookingBlockEnabled: true, autoBookingBlockThreshold: 0 }),
    ).toEqual({ enabled: true, unit: "lessons", threshold: 3, thresholdMinutes: 180 });
  });

  it("REG-840: reads the single unit and the threshold in minutes", () => {
    expect(
      readAutoBlockSettings({
        autoBookingBlockEnabled: true,
        autoBookingBlockThreshold: 4,
        autoBookingBlockThresholdMinutes: 150,
        lessonCreditUnit: "minutes",
      }),
    ).toEqual({ enabled: true, unit: "minutes", threshold: 4, thresholdMinutes: 150 });
    // Minuti fuori scala → guide × 60.
    expect(
      readAutoBlockSettings({ autoBookingBlockEnabled: true, autoBookingBlockThreshold: 2, autoBookingBlockThresholdMinutes: 10 })
        .thresholdMinutes,
    ).toBe(120);
  });
});

describe("REG-840: blocco a tempo", () => {
  const TIME = { enabled: true, unit: "minutes" as const, threshold: 3, thresholdMinutes: 180 };
  const BLOCK = {
    changed: true,
    bookingBlocked: true,
    bookingBlockReason: "unpaid_threshold",
    unpaidBlockClearedAtCount: null,
    unpaidBlockClearedAtMinutes: null,
  };

  it("blocks when the minutes reach the threshold, whatever the count", () => {
    expect(resolveUnpaidAutoBlock(unblocked, { count: 2, minutes: 180 }, TIME)).toEqual(BLOCK);
    expect(resolveUnpaidAutoBlock(unblocked, { count: 5, minutes: 150 }, TIME)).toEqual({ changed: false });
  });

  it("a guide il conteggio resta quello di sempre, i minuti non contano", () => {
    expect(resolveUnpaidAutoBlock(unblocked, { count: 3, minutes: 90 }, ON)).toEqual(BLOCK);
    expect(resolveUnpaidAutoBlock(unblocked, { count: 2, minutes: 600 }, ON)).toEqual({ changed: false });
  });

  it("respects a manual unlock in minutes until the debt grows", () => {
    const unlocked: MemberBlockState = { ...unblocked, unpaidBlockClearedAtCount: 3, unpaidBlockClearedAtMinutes: 240 };
    expect(resolveUnpaidAutoBlock(unlocked, { count: 4, minutes: 240 }, TIME)).toEqual({ changed: false });
    expect(resolveUnpaidAutoBlock(unlocked, { count: 4, minutes: 270 }, TIME)).toEqual(BLOCK);
  });

  it("switching unit does not re-block a student unlocked by hand", () => {
    const unlocked: MemberBlockState = { ...unblocked, unpaidBlockClearedAtCount: 3, unpaidBlockClearedAtMinutes: 240 };
    expect(resolveUnpaidAutoBlock(unlocked, { count: 3, minutes: 240 }, ON)).toEqual({ changed: false });
    expect(resolveUnpaidAutoBlock(unlocked, { count: 3, minutes: 240 }, TIME)).toEqual({ changed: false });
  });

  it("old unlock with only the count: a tempo vale quello finché manca il valore in minuti", () => {
    const legacyUnlock: MemberBlockState = { ...unblocked, unpaidBlockClearedAtCount: 3, unpaidBlockClearedAtMinutes: null };
    expect(resolveUnpaidAutoBlock(legacyUnlock, { count: 3, minutes: 400 }, TIME)).toEqual({ changed: false });
    expect(resolveUnpaidAutoBlock(legacyUnlock, { count: 4, minutes: 400 }, TIME)).toEqual(BLOCK);
  });

  it("dropping below the threshold clears both watermarks", () => {
    const unlocked: MemberBlockState = { ...unblocked, unpaidBlockClearedAtCount: 3, unpaidBlockClearedAtMinutes: 240 };
    expect(resolveUnpaidAutoBlock(unlocked, { count: 1, minutes: 60 }, TIME)).toEqual({
      changed: true,
      bookingBlocked: false,
      bookingBlockReason: null,
      unpaidBlockClearedAtCount: null,
      unpaidBlockClearedAtMinutes: null,
    });
  });
});

describe("isLessonUnpaid", () => {
  it("counts a completed lesson in manual mode", () => {
    expect(isLessonUnpaid({ status: "completed", cancellationKind: null }, true)).toBe(true);
  });

  it("does not count a completed lesson outside manual mode", () => {
    expect(isLessonUnpaid({ status: "completed", cancellationKind: null }, false)).toBe(false);
  });

  it("excludes paid or credit-covered lessons", () => {
    expect(isLessonUnpaid({ status: "completed", manualPaymentStatus: "paid", cancellationKind: null }, true)).toBe(false);
    expect(isLessonUnpaid({ status: "completed", creditApplied: true, cancellationKind: null }, true)).toBe(false);
  });

  it("counts a charged late cancellation still unpaid", () => {
    expect(
      isLessonUnpaid(
        {
          status: "cancelled",
          lateCancellationAction: "charged",
          manualPaymentStatus: "unpaid",
          cancellationKind: null,
        },
        false,
      ),
    ).toBe(true);
  });
});

describe("allievo esente dal blocco per pagamenti (Robatto, 31/12/2026)", () => {
  const exempt = (state: MemberBlockState): MemberBlockState => ({ ...state, unpaidAutoBlockExempt: true });

  it("non blocca mai l'esente, per quanto alto sia il debito", () => {
    expect(resolveUnpaidAutoBlock(exempt(unblocked), 3, ON)).toEqual({ changed: false });
    expect(resolveUnpaidAutoBlock(exempt(unblocked), 40, ON)).toEqual({ changed: false });
  });

  it("non blocca l'esente neanche a tempo", () => {
    const minutesOn = { enabled: true, unit: "minutes" as const, threshold: 3, thresholdMinutes: 180 };
    expect(resolveUnpaidAutoBlock(exempt(unblocked), { count: 10, minutes: 600 }, minutesOn)).toEqual({ changed: false });
  });

  it("scioglie subito un blocco per debito già in corso", () => {
    expect(resolveUnpaidAutoBlock(exempt(autoBlocked), 5, ON)).toEqual({
      changed: true,
      bookingBlocked: false,
      bookingBlockReason: null,
      unpaidBlockClearedAtCount: null,
      unpaidBlockClearedAtMinutes: null,
    });
  });

  it("ripulisce un vecchio watermark di sblocco", () => {
    const dismissed = exempt({ ...unblocked, unpaidBlockClearedAtCount: 4, unpaidBlockClearedAtMinutes: 240 });
    expect(resolveUnpaidAutoBlock(dismissed, 6, ON)).toEqual({
      changed: true,
      bookingBlocked: false,
      bookingBlockReason: null,
      unpaidBlockClearedAtCount: null,
      unpaidBlockClearedAtMinutes: null,
    });
  });

  it("non tocca il blocco manuale del titolare (né quello legacy)", () => {
    expect(resolveUnpaidAutoBlock(exempt(manualBlocked), 5, ON)).toEqual({ changed: false });
    expect(resolveUnpaidAutoBlock(exempt(legacyBlocked), 5, ON)).toEqual({ changed: false });
  });

  it("tolta l'esenzione, l'allievo sopra soglia torna bloccato", () => {
    expect(resolveUnpaidAutoBlock({ ...unblocked, unpaidAutoBlockExempt: false }, 5, ON)).toMatchObject({
      changed: true,
      bookingBlocked: true,
      bookingBlockReason: "unpaid_threshold",
    });
  });

  it("gli altri allievi restano sotto la regola dell'autoscuola", () => {
    expect(resolveUnpaidAutoBlock(unblocked, 3, ON)).toMatchObject({ changed: true, bookingBlocked: true });
  });
});
