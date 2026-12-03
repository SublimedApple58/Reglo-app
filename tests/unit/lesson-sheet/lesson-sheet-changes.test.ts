jest.mock("next/server", () => ({ after: jest.fn() }));
jest.mock("@/db/prisma", () => ({ prisma: {} }));
jest.mock("@/lib/service-access", () => ({ requireServiceAccess: jest.fn() }));
jest.mock("@/lib/autoscuole/notify", () => ({ notifyAutoscuolaUser: jest.fn() }));
jest.mock("@/lib/actions/autoscuole.actions", () => ({
  setManualPaymentStatus: jest.fn(),
  updateAutoscuolaAppointmentDetails: jest.fn(),
  updateAutoscuolaAppointmentStatus: jest.fn(),
}));

import { lessonSheetChanges } from "@/lib/autoscuole/lesson-sheet-save";

const lesson = { status: "completed", notes: null, types: ["urbano"], type: "urbano", manualPaymentStatus: "unpaid" };

describe("lessonSheetChanges (REG-830)", () => {
  it("niente di diverso = niente da salvare", () => {
    expect(
      lessonSheetChanges(lesson, { status: "checked_in", notes: "", lessonTypes: ["urbano"], manualPaymentStatus: "unpaid" }),
    ).toEqual([]);
  });

  it("una guida completata conta come presente", () => {
    expect(lessonSheetChanges(lesson, { status: "no_show" })).toEqual(["presence"]);
    expect(lessonSheetChanges({ ...lesson, status: "no_show" }, { status: "checked_in" })).toEqual(["presence"]);
  });

  it("presenza, pagamento, nota e tipo insieme", () => {
    expect(
      lessonSheetChanges(lesson, {
        status: "no_show",
        manualPaymentStatus: "paid",
        notes: "Da rivedere le rotonde",
        lessonTypes: ["urbano", "notturna"],
      }),
    ).toEqual(["presence", "payment", "notes", "types"]);
  });

  it("il pagellino mandato si salva sempre (anche vuoto: è come si azzera)", () => {
    expect(lessonSheetChanges(lesson, { evaluations: [] })).toEqual(["evaluation"]);
  });

  it("i tipi non dipendono dall'ordine", () => {
    expect(
      lessonSheetChanges({ ...lesson, types: ["urbano", "notturna"] }, { lessonTypes: ["Notturna", "urbano"] }),
    ).toEqual([]);
  });
});
