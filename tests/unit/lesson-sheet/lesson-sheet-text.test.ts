import { lessonEditedText } from "@/lib/autoscuole/lesson-sheet-text";

// gio 5 nov 2026, 02:31 a Roma (01:31 UTC).
const startsAt = new Date("2026-11-05T01:31:00.000Z");
const base = { actorName: "Chiara Marino", studentName: "Aurora Costa", startsAt };

describe("lessonEditedText (REG-830)", () => {
  it("il titolo dice di chi è la guida", () => {
    expect(lessonEditedText({ ...base, fields: ["notes"], presence: null }).title).toBe(
      "Guida di Aurora Costa modificata",
    );
  });

  it("solo la presenza: dice presente o assente, col nome di battesimo", () => {
    expect(lessonEditedText({ ...base, fields: ["presence"], presence: "no_show" }).body).toBe(
      "Chiara Marino ha segnato Aurora assente alla guida di gio 5 nov, 02:31.",
    );
    expect(lessonEditedText({ ...base, fields: ["presence"], presence: "checked_in" }).body).toBe(
      "Chiara Marino ha segnato Aurora presente alla guida di gio 5 nov, 02:31.",
    );
  });

  it("solo il pagellino", () => {
    expect(lessonEditedText({ ...base, fields: ["evaluation"], presence: null }).body).toBe(
      "Chiara Marino ha compilato il pagellino della guida di gio 5 nov, 02:31.",
    );
  });

  it("più modifiche: un elenco solo, in ordine fisso", () => {
    expect(lessonEditedText({ ...base, fields: ["payment", "presence"], presence: "no_show" }).body).toBe(
      "Chiara Marino ha cambiato presenza e pagamento della guida di gio 5 nov, 02:31.",
    );
    expect(
      lessonEditedText({ ...base, fields: ["types", "notes", "presence"], presence: "checked_in" }).body,
    ).toBe("Chiara Marino ha cambiato presenza, nota e tipo di guida della guida di gio 5 nov, 02:31.");
  });

  it("REG-832: segnalazioni Road modificate da un collega", () => {
    expect(lessonEditedText({ ...base, fields: ["road"], presence: null }).body).toBe(
      "Chiara Marino ha modificato le segnalazioni della guida di gio 5 nov, 02:31.",
    );
  });
});
