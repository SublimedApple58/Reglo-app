import { addRomeDays, romeClock, romeDayRange } from "@/lib/autoscuole/rome-day";
import {
  channelsStillToSend,
  dayAheadTexts,
  romeTimeLabel,
} from "@/lib/autoscuole/day-ahead-reminder";
import {
  effectiveMessageChannels,
  whatsappTemplateReady,
} from "@/lib/autoscuole/message-channels";

describe("REG-1003 giorno di Roma", () => {
  it("d'inverno la giornata va da mezzanotte a mezzanotte (+01:00)", () => {
    const { start, end } = romeDayRange("2026-12-28");
    expect(start.toISOString()).toBe("2026-12-27T23:00:00.000Z");
    expect(end.toISOString()).toBe("2026-12-28T23:00:00.000Z");
  });

  it("d'estate +02:00", () => {
    expect(romeDayRange("2026-07-10").start.toISOString()).toBe("2026-07-09T22:00:00.000Z");
  });

  it("nei giorni del cambio d'ora la giornata dura 23 o 25 ore", () => {
    const spring = romeDayRange("2026-03-29");
    expect(spring.start.toISOString()).toBe("2026-03-28T23:00:00.000Z");
    expect((spring.end.getTime() - spring.start.getTime()) / 3600000).toBe(23);
    const autumn = romeDayRange("2026-10-25");
    expect((autumn.end.getTime() - autumn.start.getTime()) / 3600000).toBe(25);
  });

  it("ora e data di Roma, anche a cavallo della mezzanotte UTC", () => {
    expect(romeClock(new Date("2026-12-26T23:30:00Z"))).toEqual({ date: "2026-12-27", time: "00:30" });
    expect(addRomeDays("2026-12-31", 2)).toBe("2027-01-02");
  });
});

describe("REG-1003 testi", () => {
  const startsAt = new Date("2026-12-28T09:00:00Z"); // lunedì 28 dicembre, 10:00 a Roma

  it("l'ora è solo l'ora (prima usciva «alle gio 24 dic, 12:30»)", () => {
    expect(romeTimeLabel(startsAt)).toBe("10:00");
  });

  it("due giorni prima: «dopodomani» solo nel titolo, nel testo giorno e data", () => {
    const t = dayAheadTexts({ daysAhead: 2, isExam: false, startsAt, durationMinutes: 60 });
    expect(t.title).toBe("Guida dopodomani");
    expect(t.body).toBe("Promemoria: lunedì 28 dicembre hai una guida alle 10:00. Durata 60 minuti.");
    expect(t.body).not.toMatch(/dopodomani/);
  });

  it("esame due giorni prima: niente orario", () => {
    const t = dayAheadTexts({ daysAhead: 2, isExam: true, startsAt, durationMinutes: 60 });
    expect(t.title).toBe("Esame dopodomani");
    expect(t.body).not.toMatch(/10:00/);
  });

  it("il giorno prima resta com'era, con l'ora giusta", () => {
    const t = dayAheadTexts({ daysAhead: 1, isExam: false, startsAt, durationMinutes: 30 });
    expect(t.body).toBe("Promemoria: domani hai una guida alle 10:00. Durata 30 minuti.");
  });
});

describe("REG-1003 doppi invii e impostazioni", () => {
  it("un canale già consegnato per quella guida non riparte", () => {
    const sent = new Set(["a1:push"]);
    expect(channelsStillToSend(["push", "email"], "a1", sent)).toEqual(["email"]);
    expect(channelsStillToSend(["push"], "a2", sent)).toEqual(["push"]);
  });

  it("spento di default, acceso dal suo interruttore", () => {
    expect(effectiveMessageChannels({}, "two_days_before_reminder_student")).toEqual([]);
    expect(
      effectiveMessageChannels(
        { studentReminderTwoDaysBeforeEnabled: true },
        "two_days_before_reminder_student",
      ),
    ).toEqual(["push"]);
  });

  it("WhatsApp proponibile: riusa il modello approvato «prima della guida»", () => {
    expect(whatsappTemplateReady("two_days_before_reminder_student")).toBe(
      whatsappTemplateReady("appointment_reminder_student"),
    );
    expect(whatsappTemplateReady("two_days_before_reminder_student")).toBe(true);
  });
});

describe("REG-1005 promemoria dell'esame di teoria", () => {
  const at = new Date("2027-01-12T08:30:00.000Z");
  it("dice «esame di teoria», mai guida", () => {
    for (const daysAhead of [1, 2] as const) {
      const t = dayAheadTexts({ daysAhead, isExam: true, theory: true, startsAt: at, durationMinutes: 30 });
      expect(t.body).toContain("l'esame di teoria");
      expect(`${t.title} ${t.body} ${t.subject}`).not.toMatch(/guida/i);
    }
  });
  it("l'esame di guida resta com'era", () => {
    const t = dayAheadTexts({ daysAhead: 1, isExam: true, startsAt: at, durationMinutes: 60 });
    expect(t.body).toContain("l'esame di guida");
  });
});
