/**
 * `loadAppDossier` (REG-862): il fascicolo dell'app legge tutte le voci che
 * hanno già i dati sul server — anagrafica, documento, foto e firma,
 * certificato medico e anamnestico, genitore, contratto e consensi.
 */
jest.mock("@/db/prisma", () => ({ prisma: {} }));

import { loadAppDossier } from "@/lib/autoscuole/student-checks/load-app-dossier";

const NOW = new Date("2026-12-09T10:00:00.000Z");

type Rows = {
  user?: Record<string, unknown>;
  caseRow?: Record<string, unknown> | null;
  documents?: Record<string, unknown>[];
  guardian?: Record<string, unknown> | null;
  templates?: Record<string, unknown>[];
  signatures?: Record<string, unknown>[];
  consents?: Record<string, unknown>[];
  member?: Record<string, unknown> | null;
};

const adultUser = {
  name: "Sara Mancini",
  birthDate: new Date("2000-03-15T00:00:00.000Z"),
  image: null,
  signatureKey: null,
  firstName: null,
  lastName: null,
  taxCode: null,
  sex: null,
  birthMunicipalityCode: null,
  birthCountry: null,
  citizenship: null,
  residenceProvince: null,
  residenceMunicipalityCode: null,
  residenceStreetType: null,
  residenceStreet: null,
  residenceNumber: null,
  residencePostalCode: null,
};

const db = (r: Rows) =>
  ({
    user: { findUnique: async () => ({ ...adultUser, ...(r.user ?? {}) }) },
    autoscuolaCase: { findFirst: async () => r.caseRow ?? null },
    autoscuolaDocument: { findMany: async () => r.documents ?? [] },
    autoscuolaStudentGuardian: { findUnique: async () => r.guardian ?? null },
    autoscuolaContractTemplate: { findMany: async () => r.templates ?? [] },
    autoscuolaSignature: { findMany: async () => r.signatures ?? [] },
    autoscuolaStudentConsent: { findMany: async () => r.consents ?? [] },
    companyMember: { findUnique: async () => r.member ?? null },
  }) as never;

const load = async (r: Rows) => {
  const d = await loadAppDossier({ companyId: "c1", studentId: "u1", licenseCategory: "B" }, db(r), NOW);
  return Object.fromEntries(d.items.map((i) => [i.key, i]));
};

it("senza dati: tutto da fare, contratto «Da firmare»", async () => {
  const items = await load({ templates: [{ kind: "contract", version: 1, publishedAt: NOW }] });
  expect(Object.values(items).every((i) => i.state === "todo")).toBe(true);
  expect(items.contract.value).toBe("Da firmare");
});

it("anagrafica, residenza, foto e firma", async () => {
  const items = await load({
    user: {
      firstName: "Sara",
      lastName: "Mancini",
      taxCode: "MNCSRA00C55F205F",
      sex: "F",
      birthMunicipalityCode: "F205",
      citizenship: "ITA",
      residenceProvince: "MI",
      residenceMunicipalityCode: "F205",
      residenceStreetType: "Via",
      residenceStreet: "Roma",
      residenceNumber: "12",
      residencePostalCode: "20121",
      image: "https://x/p.jpg",
      signatureKey: "sig.png",
    },
  });
  expect(items.tax_code.state).toBe("done");
  expect(items.personal_data).toMatchObject({ state: "done", detail: "Sara Mancini · 15 marzo 2000" });
  expect(items.residence).toMatchObject({ state: "done", detail: "Via Roma 12, Milano (MI)" });
  // La foto è la fototessera: «In verifica» finché la segreteria non la guarda (flusso unico, 10/12).
  expect(items.photo_signature).toMatchObject({ state: "review", value: "In verifica" });
});

it("foto: verificata fatta, cambiata torna in verifica, da rifare torna da fare", async () => {
  const user = { image: "users/u1/photo-a.jpg", signatureKey: "sig.png" };
  const state = async (member: Record<string, unknown> | null) => (await load({ user, member })).photo_signature;
  expect((await state({ photoVerifiedKey: "users/u1/photo-a.jpg", photoRedoKey: null })).state).toBe("done");
  // La spunta era per un'altra immagine: l'allievo ha cambiato foto.
  expect((await state({ photoVerifiedKey: "users/u1/photo-vecchia.jpg", photoRedoKey: null })).state).toBe("review");
  const redo = await state({ photoVerifiedKey: null, photoRedoKey: "users/u1/photo-a.jpg" });
  expect(redo.state).toBe("todo");
  expect(redo.issues).toEqual([expect.objectContaining({ code: "photo_redo", field: "photo" })]);
  // Rifatta: la richiesta era per l'immagine di prima.
  expect((await state({ photoVerifiedKey: null, photoRedoKey: "users/u1/photo-vecchia.jpg" })).state).toBe("review");
  // Senza firma resta da fare anche con la foto verificata.
  const noSign = (await load({ user: { ...user, signatureKey: null }, member: { photoVerifiedKey: user.image, photoRedoKey: null } })).photo_signature;
  expect(noSign.state).toBe("todo");
});

it("documento d'identità: confermato fatto, non confermato in verifica", async () => {
  const doc = {
    kind: "identity",
    documentType: "identity_card",
    number: "CA12345AB",
    expiresAt: new Date("2031-04-12T00:00:00.000Z"),
    updatedAt: NOW,
  };
  let items = await load({ documents: [{ ...doc, confirmedAt: NOW }] });
  expect(items.identity_document).toMatchObject({ state: "done", detail: "Carta d'identità · scade nel 2031" });
  items = await load({ documents: [{ ...doc, confirmedAt: null }] });
  expect(items.identity_document).toMatchObject({ state: "review", value: "In verifica" });
});

it("certificato medico: anamnestico da verificare = in verifica, verificato = fatto", async () => {
  const caseRow = {
    medicalProtocol: "ABC123",
    medicalVisitAt: new Date("2026-12-01T10:00:00.000Z"),
    medicalDoctorType: "monocratic",
    medicalExpiresAt: new Date("2027-03-01T10:00:00.000Z"),
    medicalHistoryVerifiedAt: null,
  };
  let items = await load({ caseRow });
  expect(items.medical_certificate).toMatchObject({ state: "review", value: "In verifica" });
  items = await load({ caseRow: { ...caseRow, medicalHistoryVerifiedAt: NOW } });
  expect(items.medical_certificate.state).toBe("done");
});

it("genitore del minorenne: invitato «In attesa», completo fatto", async () => {
  const minor = { birthDate: new Date("2010-04-12T00:00:00.000Z") };
  let items = await load({ user: minor, guardian: { status: "invited", firstName: "Marco" } });
  expect(items.guardian).toMatchObject({ state: "waiting", value: "In attesa", detail: "In attesa della firma di Marco" });
  items = await load({ user: minor, guardian: { status: "completed", firstName: "Marco" } });
  expect(items.guardian.state).toBe("done");
});

it("contratto e consensi: fatto solo con contratto e informativa in vigore firmati e privacy data", async () => {
  const templates = [
    { kind: "contract", version: 2, publishedAt: NOW },
    { kind: "privacy", version: 1, publishedAt: NOW },
  ];
  const signed = [
    { subject: "contract", templateVersion: 2, signerType: "student" },
    { subject: "privacy", templateVersion: 1, signerType: "student" },
  ];
  const privacy = [{ kind: "privacy", granted: true, policyVersion: 1, createdAt: NOW }];
  expect((await load({ templates, signatures: signed, consents: privacy })).contract.state).toBe("done");
  // Contratto firmato in una versione vecchia.
  expect(
    (await load({ templates, signatures: [{ subject: "contract", templateVersion: 1, signerType: "student" }, signed[1]], consents: privacy }))
      .contract.state,
  ).toBe("todo");
  // Privacy non data.
  expect((await load({ templates, signatures: signed, consents: [] })).contract.state).toBe("todo");
  // REG-858: la firma del genitore non vale come quella dell'allievo (ha la sua voce).
  const byGuardian = signed.map((x) => ({ ...x, signerType: "guardian", reviewedAt: NOW }));
  expect((await load({ templates, signatures: byGuardian, consents: privacy })).contract.state).toBe("todo");
  // Nessun contratto dell'autoscuola: valgono i testi base di Reglo (10/12), mai «In preparazione».
  const baseSigned = [
    { subject: "contract", templateId: null, templateVersion: 1, signerType: "student" },
    { subject: "privacy", templateId: null, templateVersion: 1, signerType: "student" },
  ];
  expect((await load({ consents: privacy })).contract.state).toBe("todo");
  expect((await load({ signatures: baseSigned, consents: privacy })).contract.state).toBe("done");
  // Una firma di un testo dell'autoscuola non vale per il testo base…
  const ownSigned = baseSigned.map((x) => ({ ...x, templateId: "t-own", templateVersion: 3 }));
  expect((await load({ signatures: ownSigned, consents: privacy })).contract.state).toBe("todo");
  // …e quando l'autoscuola pubblica il suo, la firma del base non basta più.
  const ownTemplates = [
    { id: "t-c", kind: "contract", version: 1, publishedAt: NOW },
    { id: "t-p", kind: "privacy", version: 1, publishedAt: NOW },
  ];
  expect((await load({ templates: ownTemplates, signatures: baseSigned, consents: privacy })).contract.state).toBe("todo");
  expect((await load({ templates: ownTemplates, signatures: ownSigned, consents: privacy })).contract.state).toBe("done");
});
