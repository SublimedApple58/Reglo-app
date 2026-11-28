import {
  preLoginAvailability,
  signupLicenseChoice,
  signupStartsInDrivingPhase,
} from "@/lib/autoscuole/signup-flow";
import { firstAccessCompleteSchema, studentRegisterSchema } from "@/lib/validators";

const theory = { phasesEnabled: ["TEORIA", "PRATICA"], quizSeats: 2 };

describe("signupStartsInDrivingPhase", () => {
  it("senza la fase Teoria si parte dalle guide", () => {
    expect(signupStartsInDrivingPhase({})).toBe(true);
    expect(signupStartsInDrivingPhase(null)).toBe(true);
    expect(signupStartsInDrivingPhase({ phasesEnabled: ["PRATICA"], signupStartPhase: "AWAITING" })).toBe(true);
  });

  it("con la Teoria conta l'impostazione dell'autoscuola", () => {
    expect(signupStartsInDrivingPhase({ ...theory, signupStartPhase: "PRATICA" })).toBe(true);
    expect(signupStartsInDrivingPhase({ ...theory, signupStartPhase: "TEORIA" })).toBe(false);
    expect(signupStartsInDrivingPhase({ ...theory, signupStartPhase: "AWAITING" })).toBe(false);
    expect(signupStartsInDrivingPhase(theory)).toBe(false);
  });

  it("i posti quiz finiti non portano mai alle guide", () => {
    expect(signupStartsInDrivingPhase({ ...theory, quizSeats: 0, signupStartPhase: "TEORIA" })).toBe(false);
  });
});

describe("preLoginAvailability", () => {
  it("porta fasce, regole e la guida più breve", () => {
    const payload = preLoginAvailability(true, 60);
    expect(payload.required).toBe(true);
    expect(payload.bands.map((b) => b.key)).toEqual(["morning", "afternoon", "evening"]);
    expect(payload.rules.minDurationMinutes).toBe(60);
    expect(payload.rules.stepMinutes).toBe(30);
  });
});

describe("signupLicenseChoice", () => {
  it("vale solo se l'autoscuola lascia la scelta", () => {
    expect(signupLicenseChoice({}, { licenseCategory: "A1", transmission: "automatic" })).toEqual({
      licenseCategory: "A1",
      transmission: "automatic",
    });
    expect(signupLicenseChoice({ licensePathMode: "fixed_default" }, { licenseCategory: "A1" })).toBeNull();
  });

  it("senza categoria, o con una che l'allievo non può scegliere, non scrive niente", () => {
    expect(signupLicenseChoice({}, {})).toBeNull();
    expect(signupLicenseChoice({}, { licenseCategory: "C" })).toBeNull();
    expect(signupLicenseChoice({}, { licenseCategory: "" })).toBeNull();
  });

  it("cambio mancante o sconosciuto = manuale", () => {
    expect(signupLicenseChoice({}, { licenseCategory: "B" })?.transmission).toBe("manual");
    expect(signupLicenseChoice({}, { licenseCategory: "B", transmission: "cvt" })?.transmission).toBe("manual");
  });
});

describe("studentRegisterSchema (REG-819, retrocompatibile)", () => {
  const old = {
    name: "Sara Conti",
    email: "sara@example.com",
    password: "segreta1",
    confirmPassword: "segreta1",
    schoolCode: "70A0AE",
    phone: "+393471234567",
  };

  it("accetta il corpo delle app già installate", () => {
    const parsed = studentRegisterSchema.safeParse({ ...old, whatsappConsent: true });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.birthDate).toBeUndefined();
      expect(parsed.data.availability).toBeUndefined();
    }
  });

  it("accetta i campi del percorso unico", () => {
    const parsed = studentRegisterSchema.safeParse({
      ...old,
      birthDate: "2007-03-14",
      licenseCategory: "B",
      transmission: "manual",
      availability: { ranges: { "1": [{ startMinutes: 900, endMinutes: 1020 }] } },
    });
    expect(parsed.success).toBe(true);
  });

  it("rifiuta una data di nascita impossibile, con un messaggio in italiano", () => {
    const parsed = studentRegisterSchema.safeParse({ ...old, birthDate: "2024-01-01" });
    expect(parsed.success).toBe(false);
    if (!parsed.success) expect(parsed.error.issues[0]?.message).toBe("Controlla la data di nascita");
  });

  it("«Configura in seguito» è un booleano facoltativo", () => {
    expect(studentRegisterSchema.safeParse({ ...old, availabilityLater: true }).success).toBe(true);
  });
});

describe("firstAccessCompleteSchema (REG-819)", () => {
  const base = {
    activationToken: "abcdefghijkl",
    firstName: "Giulia",
    lastName: "Rossi",
    email: "giulia@example.com",
    password: "segreta1",
    birthDate: "2007-03-14",
  };

  it("resta valido senza il campo nuovo e lo accetta quando c'è", () => {
    expect(firstAccessCompleteSchema.safeParse(base).success).toBe(true);
    expect(firstAccessCompleteSchema.safeParse({ ...base, availabilityLater: true }).success).toBe(true);
  });
});
