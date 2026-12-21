import { buildDrivingLessons, type DoneLesson } from "@/lib/portale/driving-lessons/build";
import { buildExamBooking } from "@/lib/portale/exam-booking/build";

const codes = { officeCode: "TO", operatorCode: "A123", ciaProvince: "TO", ciaCode: "X123", paymentMode: "decurtazione" as const };
const portale = { consent: true, configured: true, hasPin: false };
const luca = { name: "Luca De Santis", firstName: "Luca", lastName: "De Santis" };
const lesson = (id: string, kind: DoneLesson["kind"], over: Partial<DoneLesson> = {}): DoneLesson => ({
  id,
  kind,
  date: "2027-01-10",
  startTime: "09:00",
  minutes: 60,
  plate: "GA 123 BC",
  instructor: luca,
  ...over,
});

describe("esercitazioni di guida", () => {
  const base = {
    today: "2027-01-20",
    caseId: "c1",
    category: "B",
    marcaOperativa: "98TOA12345",
    pinkSheet: { issuedAt: "2027-01-02", expiresAt: "2028-01-02" },
    codes,
    portale,
  };

  it("prima del foglio rosa aspetta e non mostra righe", () => {
    const r = buildDrivingLessons({ ...base, pinkSheet: null, lessons: [] });
    expect(r.waiting).toBe("Si registrano dopo il foglio rosa");
    expect(r.issues).toEqual([]);
    expect(r.send.reason).toBe("Si attiva col foglio rosa.");
  });

  it("solo le ore obbligatorie, in ordine; ciò che resta da fare non blocca", () => {
    const lessons = [
      lesson("e1", "extraurbano"),
      lesson("e2", "extraurbano"),
      lesson("a1", "autostrada"),
      lesson("a2", "autostrada"),
    ];
    const r = buildDrivingLessons({ ...base, lessons });
    expect(r.cardTitle).toBe("Esercitazioni di guida · 3 su 6");
    expect(r.groups.map((g) => g.title)).toEqual(["Pratica", "Extraurbana · 1ª ora", "Extraurbana · 2ª ora", "Autostrada"]);
    expect(r.issues.map((i) => [i.text, i.blocking])).toEqual([
      ["Da fare: 2 guide extraurbane", false],
      ["Da fare: la guida notturna", false],
    ]);
    expect(r.ready).toBe(true);
    expect(r.groups[1].fields.find((f) => f.label === "Targa")?.value).toBe("GA123BC");
  });

  it("istruttore senza nome e cognome e durata fuori dal Portale bloccano, una riga per istruttore", () => {
    const anna = { name: "Anna Neri", firstName: null, lastName: null };
    const r = buildDrivingLessons({
      ...base,
      lessons: [lesson("e1", "extraurbano", { instructor: anna }), lesson("e2", "extraurbano", { instructor: anna, minutes: 45 })],
    });
    const blocking = r.issues.filter((i) => i.blocking).map((i) => [i.text, i.fix]);
    expect(blocking).toEqual([
      ["Mancano nome e cognome di Anna Neri", "instructors"],
      ["Durata: Il Portale accetta 30, 60, 90 o 120 minuti.", undefined],
    ]);
    expect(r.ready).toBe(false);
  });
});

describe("prenotazione dell'esame", () => {
  const base = {
    today: "2027-01-20",
    caseId: "c1",
    category: "B",
    student: { firstName: "Giulia", lastName: "Rossi", taxCode: "rssglu05a41l219x" },
    marcaOperativa: "98TOA12345",
    ministryStatus: "ATTIVO",
    pinkSheet: null,
    theoryExamAt: null,
    drivingExamAt: null,
    lessonsDone: { extraurbano: 0, autostrada: 0, notturna: 0 },
    offices: ["Motorizzazione Civile di Torino"],
    portale,
  };

  it("senza foglio rosa è la teoria; senza richiesta inviata aspetta", () => {
    const wait = buildExamBooking({ ...base, marcaOperativa: null, ministryStatus: null });
    expect(wait.cardTitle).toBe("Esame di teoria · Patente B");
    expect(wait.waiting).toBe("Si prenota dopo la richiesta d'esame");
    const ok = buildExamBooking(base);
    expect(ok.ready).toBe(true);
    expect(ok.groups[0].fields.find((f) => f.key === "place")?.value).toBe("Motorizzazione Civile di Torino");
  });

  it("richiesta da pagare blocca la teoria", () => {
    const r = buildExamBooking({ ...base, ministryStatus: "DA_PAGARE" });
    expect(r.issues[0]).toMatchObject({ text: "Stato della richiesta: Si prenota solo con la richiesta attiva.", blocking: true });
  });

  it("guida: mancano guide obbligatorie, prenotabile un mese dopo il foglio rosa", () => {
    const r = buildExamBooking({
      ...base,
      pinkSheet: { statino: "AB12CD", issuedAt: "2027-01-02", expiresAt: "2028-01-02" },
      lessonsDone: { extraurbano: 4, autostrada: 1, notturna: 0 },
    });
    expect(r.title).toBe("Prenotazione dell'esame di guida");
    expect(r.issues.map((i) => [i.text, i.blocking])).toEqual([
      ["Manca 1 guida obbligatoria", true],
      ["Prenotabile per sedute dal 02/02/2027", false],
    ]);
  });

  it("già prenotato", () => {
    const r = buildExamBooking({ ...base, theoryExamAt: "2027-02-03T08:30" });
    expect(r.sent?.label).toBe("Prenotato · 03/02/2027 alle 08:30");
    expect(r.send.reason).toBe("Esame già prenotato.");
  });
});
