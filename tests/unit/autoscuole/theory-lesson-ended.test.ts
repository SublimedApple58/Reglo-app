import { theoryLessonEnded } from "@/lib/autoscuole/theory-lesson-ended";

const now = new Date("2026-12-29T12:00:00Z");

describe("theoryLessonEnded", () => {
  it("lezione futura o in corso dall'agenda: non è passata", () => {
    expect(theoryLessonEnded({ endsAt: "2026-12-29T12:30:00Z" }, now)).toBe(false);
  });
  it("fine del blocco passata, mai aperta in Aula: è passata", () => {
    expect(theoryLessonEnded({ endsAt: "2026-12-29T11:00:00Z" }, now)).toBe(true);
  });
  it("aperta in Aula e non chiusa: in corso anche oltre la fine prevista", () => {
    expect(theoryLessonEnded({ endsAt: "2026-12-29T11:00:00Z", aulaStartedAt: "2026-12-29T10:00:00Z" }, now)).toBe(false);
  });
  it("chiusa in Aula: passata anche se la fine del blocco è dopo", () => {
    expect(
      theoryLessonEnded(
        { endsAt: "2026-12-29T13:00:00Z", aulaStartedAt: "2026-12-29T10:00:00Z", aulaEndedAt: "2026-12-29T11:50:00Z" },
        now,
      ),
    ).toBe(true);
  });
});
