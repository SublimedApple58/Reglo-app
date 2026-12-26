import type { StudentDocumentItem } from "@/lib/autoscuole/documents/service";
import { redoReasonsFor } from "@/lib/autoscuole/fascicolo/redo";
import { buildStaffFascicolo, type StaffFascicoloInput } from "@/lib/autoscuole/fascicolo/staff-view";
import { buildFascicoloTodo, expiryLabel, type FascicoloTodoStudent } from "@/lib/autoscuole/fascicolo/todo";
import { personalDataView, type PersonalDataRow } from "@/lib/autoscuole/personal-data";
import { buildAppDossier } from "@/lib/autoscuole/student-checks/app-dossier";

const TODAY = "2026-12-10";

// Luca Rossi, nato a Roma il 3/9/2004: codice fiscale coerente.
const LUCA: PersonalDataRow = {
  id: "stu-1",
  name: "Luca Rossi",
  birthDate: new Date("2004-09-03T00:00:00Z"),
  firstName: "Luca",
  lastName: "Rossi",
  taxCode: "RSSLCU04P03H501F",
  sex: "M",
  birthMunicipalityCode: "H501",
  birthProvince: "RM",
  birthCountry: null,
  birthForeignPlace: null,
  citizenship: "ITA",
  residenceProvince: "RM",
  residenceMunicipalityCode: "H501",
  residenceStreetType: "Via",
  residenceStreet: "Appia Nuova",
  residenceNumber: "231",
  residencePostalCode: "00183",
  personalDataConfirmedAt: null,
  personalDataConfirmedById: null,
};

const doc = (
  key: string,
  kind: string,
  status: StudentDocumentItem["status"],
  over: Partial<NonNullable<StudentDocumentItem["document"]>> = {},
): StudentDocumentItem => ({
  requirement: { key, kind, holder: "student", label: key, required: true, twoSided: true } as StudentDocumentItem["requirement"],
  status,
  document:
    status === "missing"
      ? null
      : {
          id: `doc-${key}`,
          documentType: kind === "identity" ? "identity_card" : null,
          number: "CA12345AB",
          issuer: null,
          issuedAt: null,
          expiresAt: "2032-09-03",
          confirmedAt: status === "ok" ? "2026-12-09T10:00:00.000Z" : null,
          readAt: null,
          readData: null,
          front: "https://example.test/front.jpg",
          back: null,
          ...over,
        },
});

/** Un fascicolo completo e tutto confermato; ogni test cambia solo quello che serve. */
function input(over: Partial<StaffFascicoloInput> = {}, row: PersonalDataRow = LUCA): StaffFascicoloInput {
  const partial: Omit<StaffFascicoloInput, "dossier"> = {
    student: { id: row.id, name: `${row.firstName} ${row.lastName}`, firstName: row.firstName, phase: "PRATICA" },
    personal: personalDataView(row, TODAY),
    personalConfirmedBySchool: false,
    documents: [doc("identity", "identity", "ok"), doc("health_card", "health_card", "ok")],
    medical: {
      caseId: "case-1",
      protocol: "2026/51977",
      visitAt: "2026-12-05",
      doctorType: "monocratic",
      expiresAt: "2027-03-05",
      restrictionCodes: [],
      historyVerifiedAt: "2026-12-09",
      historyVerifiedBy: "Anna",
    },
    photo: { url: null, present: true, verifiedAt: "2026-12-09", verifiedBy: "Anna" },
    signature: { url: null, present: true },
    contract: { signedAt: "2026-12-08", docs: [{ title: "Contratto", body: "…" }] },
    guardian: null,
    today: TODAY,
    ...over,
  };
  const photoVerified = Boolean(partial.photo.verifiedAt);
  const dossier =
    over.dossier ??
    buildAppDossier({
      dossier: {
        firstName: row.firstName,
        lastName: row.lastName,
        taxCode: row.taxCode,
        sex: row.sex === "M" || row.sex === "F" ? row.sex : null,
        birthDate: row.birthDate?.toISOString().slice(0, 10),
        birthMunicipalityCode: row.birthMunicipalityCode,
        citizenship: row.citizenship,
        residenceProvince: row.residenceProvince,
        residenceMunicipalityCode: row.residenceMunicipalityCode,
        residenceStreetType: row.residenceStreetType,
        residenceStreet: row.residenceStreet,
        residenceNumber: row.residenceNumber,
        residencePostalCode: row.residencePostalCode,
        identityDocument: partial.documents.find((d) => d.requirement.key === "identity")?.document
          ? { number: "CA12345AB", expiresAt: "2032-09-03" }
          : null,
        medical: partial.medical
          ? { protocol: partial.medical.protocol, visitAt: partial.medical.visitAt, doctorType: partial.medical.doctorType, expiresAt: partial.medical.expiresAt }
          : null,
        licenseCategory: "B",
      },
      hasPhoto: partial.photo.present,
      hasSignature: partial.signature.present,
      displayName: partial.student.name,
      contractSigned: Boolean(partial.contract.signedAt || partial.contract.onPaper),
      pendingReview: { photo_signature: partial.photo.present && !photoVerified },
      redos: partial.redos,
      today: TODAY,
    });
  return { ...partial, dossier };
}

describe("fascicolo per la segreteria (REG-865)", () => {
  it("REG-872: minorenne già iscritto, genitore firmato su carta → riga a posto, niente «In attesa»", () => {
    const base = input({ guardianOnPaper: true });
    const done = { key: "guardian", title: "Firma del genitore", state: "done", detail: null, value: null, fields: [], issues: [], redo: [] };
    const view = buildStaffFascicolo({ ...base, dossier: { ...base.dossier, items: [...base.dossier.items, done] } as typeof base.dossier });
    const guardian = view.sections.signatures.find((r) => r.id === "guardian");
    expect(guardian).toMatchObject({ label: "Genitore", value: null, strong: false });
    expect(guardian?.description).toBe("Firmato su carta, prima del gestionale");
    expect(view.missing).toEqual([]);
  });

  it("REG-872: già iscritto, contratto firmato su carta → riga a posto, niente «Da firmare»", () => {
    const view = buildStaffFascicolo(input({ contract: { signedAt: null, onPaper: true, docs: [] } }));
    const contract = view.sections.signatures.find((r) => r.id === "contract");
    expect(contract).toMatchObject({ value: null, strong: false });
    expect(contract?.description).toBe("Firmato su carta, prima del gestionale");
    expect(view.missing).toEqual([]);
    expect(view.lead).toMatchObject({ kind: "complete" });
  });

  it("tutto a posto: «Fascicolo completo», niente da confermare", () => {
    const view = buildStaffFascicolo(input());
    expect(view.lead).toMatchObject({ kind: "complete", title: "Fascicolo completo" });
    expect(view.reviews).toEqual([]);
    expect(view.missing).toEqual([]);
    expect(view.reviewSummary).toBeNull();
    expect(view.sections.documents.map((r) => r.id)).toEqual(["identity", "health_card", "medical", "photo"]);
    // Righe a posto: niente in nero.
    expect([...view.sections.data, ...view.sections.documents, ...view.sections.signatures].some((r) => r.strong)).toBe(false);
  });

  it("codice fiscale che non torna col luogo: un dato da confermare sulla tessera", () => {
    // Stesso allievo, ma nel codice c'è Milano (F205) invece di Roma.
    const view = buildStaffFascicolo(input({}, { ...LUCA, taxCode: "RSSLCU04P03F205I" }));
    expect(view.lead).toMatchObject({ kind: "review", title: "Un dato da confermare", cta: "Conferma la tessera", entry: "health_card" });
    expect(view.sections.data.find((r) => r.id === "birth")).toMatchObject({ value: "Da confermare", strong: true });
    const entry = view.entries.health_card;
    expect(entry.review).toBe("todo");
    expect(entry.fields.find((f) => f.attention)?.key).toBe("birthPlace");
    expect(entry.action).toEqual({ kind: "document", requirement: "health_card", withPersonalData: true });
  });

  it("confermato dalla segreteria: il 🟡 non c'è più", () => {
    const row = { ...LUCA, taxCode: "RSSLCU04P03F205I" };
    const view = buildStaffFascicolo(input({ personalConfirmedBySchool: true }, row));
    expect(view.reviews).not.toContain("health_card");
    expect(view.sections.data.find((r) => r.id === "birth")?.value).toBe("Confermato");
  });

  it("foto da verificare: una voce da confermare, come il certificato", () => {
    const view = buildStaffFascicolo(input({ photo: { url: null, present: true, verifiedAt: null, verifiedBy: null } }));
    expect(view.reviews).toEqual(["photo"]);
    expect(view.lead).toMatchObject({ kind: "review", title: "Foto da confermare", cta: "Conferma la foto" });
    expect(view.sections.documents.find((r) => r.id === "photo")).toMatchObject({ value: "Da confermare", strong: true });
    expect(view.entries.photo.action).toEqual({ kind: "photo" });
  });

  it("più voci: prima quelle da confermare, in ordine", () => {
    const view = buildStaffFascicolo(
      input({
        documents: [doc("identity", "identity", "review"), doc("health_card", "health_card", "ok")],
        photo: { url: null, present: true, verifiedAt: null, verifiedBy: null },
      }),
    );
    expect(view.reviews).toEqual(["identity", "photo"]);
    expect(view.lead).toMatchObject({ kind: "review", title: "2 voci da confermare", entry: "identity" });
    // più voci: la CTA porta alla tab Fascicolo, dove stanno tutte in «Richieste» (Tiziano, 26/12)
    expect(view.lead).toMatchObject({ cta: "Vai al fascicolo" });
    expect(view.reviewSummary).toBe("Documento d'identità e foto da confermare");
  });

  describe("già iscritto «non disturbarli» con richieste (piano 012)", () => {
    const LONE: PersonalDataRow = { ...LUCA, taxCode: null, birthMunicipalityCode: null, birthProvince: null };
    const photoAsked = {
      target: "photo" as const,
      kind: "redo" as const,
      state: "resubmitted" as const,
      reasons: [],
      note: null,
      message: "Foto da rifare.",
      requestedAt: new Date("2026-12-09T08:00:00Z"),
      requestedById: "staff-1",
      requestedBy: "Marta",
    };
    const view = buildStaffFascicolo(
      input(
        {
          student: { id: "stu-1", name: "Luca Rossi", firstName: "Luca", phase: "PRATICA", dossier: { active: false, toggle: true, activatedOn: null, activatedBy: null } },
          documents: [doc("identity", "identity", "missing"), doc("health_card", "health_card", "ok")],
          medical: null,
          photo: { url: "https://example.test/p.jpg", present: true, verifiedAt: null, verifiedBy: null },
          signature: { url: null, present: false },
          contract: { signedAt: null, docs: [] },
          redos: [photoAsked],
        },
        LONE,
      ),
    );

    it("la richiesta apre la sua voce e la protagonista la fa confermare", () => {
      expect(view.scope).toBe("requests");
      // la tab mostra in «Richieste» anche la voce della protagonista: niente filtro sul doppione
      expect(view.requests.map((r) => r.entry)).toContain(view.lead.kind === "review" ? view.lead.entry : "");
      expect(view.requests).toEqual([expect.objectContaining({ target: "photo", state: "resubmitted", entry: "photo" })]);
      expect(view.lead).toMatchObject({ kind: "review", cta: "Conferma la foto", entry: "photo" });
    });

    it("niente «Manca» su ciò che non è stato chiesto: resta ciò che ha, senza allarmi", () => {
      const all = [...view.sections.data, ...view.sections.documents, ...view.sections.signatures];
      expect(all.map((r) => r.value)).not.toContain("Manca");
      expect(all.map((r) => r.id)).not.toContain("taxCode");
      expect(all.map((r) => r.id)).not.toContain("identity");
      expect(all.map((r) => r.id)).not.toContain("contract");
      // la data di nascita c'è, il luogo no: riga tenuta, senza valore
      expect(view.sections.data.find((r) => r.id === "birth")).toMatchObject({ value: null });
      // la foto richiesta resta, da confermare (la firma mancante non è un allarme)
      expect(view.sections.documents.find((r) => r.id === "photo")).toMatchObject({ value: "Da confermare", strong: true });
      expect(view.sections.documents.find((r) => r.id === "health_card")).toBeTruthy();
    });

    it("solo alcune voci chieste: allAsked falso", () => {
      expect(view.allAsked).toBe(false);
    });

    it("chiesto tutto con «Chiedi altro»: allAsked, la tab si vede intera", () => {
      const ask = (target: "photo" | "signature" | "identity" | "health_card") => ({ ...photoAsked, target, state: "open" as const, kind: "missing" as const });
      const all = buildStaffFascicolo(
        input(
          {
            student: { id: "stu-1", name: "Luca Rossi", firstName: "Luca", phase: "PRATICA", dossier: { active: false, toggle: true, activatedOn: null, activatedBy: null } },
            documents: [doc("identity", "identity", "missing"), doc("health_card", "health_card", "ok")],
            medical: null,
            photo: { url: "https://example.test/p.jpg", present: true, verifiedAt: null, verifiedBy: null },
            signature: { url: null, present: false },
            contract: { signedAt: null, docs: [] },
            redos: [photoAsked, ask("signature"), ask("identity"), ask("health_card")],
          },
          LONE,
        ),
      );
      expect(all.scope).toBe("requests");
      expect(all.allAsked).toBe(true);
    });

    describe("voci composte e voci confermate (fix 26/12)", () => {
      const existing = { id: "stu-1", name: "Serena Ruggiero", firstName: "Serena", phase: "PRATICA" as const, dossier: { active: false, toggle: true, activatedOn: null, activatedBy: null } };
      const base = {
        student: existing,
        documents: [doc("identity", "identity", "missing"), doc("health_card", "health_card", "ok")],
        medical: null,
        contract: { signedAt: null, docs: [] },
      };
      const signatureAsked = { ...photoAsked, target: "signature" as const, kind: "missing" as const, state: "open" as const, message: "Firma da caricare.", requestedAt: new Date("2026-12-09T08:01:00Z") };

      it("foto e firma chieste, foto rifatta e firma che manca: una riga «Foto e firma», in attesa della firma", () => {
        const v = buildStaffFascicolo(
          input(
            {
              ...base,
              photo: { url: "https://example.test/p.jpg", present: true, verifiedAt: null, verifiedBy: null },
              signature: { url: null, present: false },
              redos: [photoAsked, signatureAsked],
            },
            LONE,
          ),
        );
        expect(v.requests).toHaveLength(1);
        expect(v.requests[0]).toMatchObject({ target: "photo", name: "Foto e firma", state: "open", strong: false, entry: "photo", parts: ["photo", "signature"] });
        expect(v.requests[0].value).toMatch(/^Firma da caricare · /);
        // con la firma chiesta che manca la riga non dice «Da confermare» pieno
        expect(v.sections.documents.find((r) => r.id === "photo")?.value).not.toBe("Da confermare");
      });

      it("firma arrivata, foto da confermare: «Foto e firma · Da confermare» e la card dice lo stesso nome", () => {
        const v = buildStaffFascicolo(
          input(
            {
              ...base,
              photo: { url: "https://example.test/p.jpg", present: true, verifiedAt: null, verifiedBy: null },
              signature: { url: "https://example.test/s.png", present: true },
              redos: [photoAsked],
              answeredRedos: [{ target: "signature", requestedAt: new Date("2026-12-09T08:01:00Z"), confirmed: false }],
            },
            LONE,
          ),
        );
        expect(v.requests).toEqual([expect.objectContaining({ name: "Foto e firma", value: "Da confermare", strong: true, state: "resubmitted" })]);
        expect(v.lead).toMatchObject({ kind: "review", title: "Foto e firma da confermare" });
      });

      it("confermate: la voce resta nel fascicolo, «Confermate», cliccabile; niente «Fascicolo non attivo»", () => {
        const v = buildStaffFascicolo(
          input(
            {
              ...base,
              photo: { url: "https://example.test/p.jpg", present: true, verifiedAt: "2026-12-10", verifiedBy: "Marta" },
              signature: { url: "https://example.test/s.png", present: true },
              redos: [],
              answeredRedos: [
                { target: "photo", requestedAt: new Date("2026-12-09T08:00:00Z"), confirmed: true },
                { target: "signature", requestedAt: new Date("2026-12-09T08:01:00Z"), confirmed: false },
              ],
            },
            LONE,
          ),
        );
        expect(v.scope).toBe("requests");
        expect(v.lead.kind).not.toBe("off");
        expect(v.requests).toEqual([expect.objectContaining({ name: "Foto e firma", value: "Confermate", state: "done", entry: "photo" })]);
        // niente di vivo da ritirare, ma si può ancora chiedere altro
        expect(v.activation.canDeactivate).toBe(false);
        expect(v.activation.canActivate).toBe(true);
      });

      it("una voce sola confermata: genere giusto", () => {
        const v = buildStaffFascicolo(
          input(
            {
              ...base,
              documents: [doc("identity", "identity", "ok"), doc("health_card", "health_card", "ok")],
              photo: { url: null, present: false, verifiedAt: null, verifiedBy: null },
              signature: { url: null, present: false },
              redos: [],
              answeredRedos: [{ target: "identity", requestedAt: new Date("2026-12-09T08:00:00Z"), confirmed: true }],
            },
            LONE,
          ),
        );
        expect(v.requests).toEqual([expect.objectContaining({ name: "Documento d'identità", value: "Confermato" })]);
      });

      it("mai chiesto niente: «Fascicolo non attivo» con una frase senza maschile fisso", () => {
        const v = buildStaffFascicolo(
          input(
            {
              ...base,
              photo: { url: null, present: false, verifiedAt: null, verifiedBy: null },
              signature: { url: null, present: false },
              redos: [],
            },
            LONE,
          ),
        );
        expect(v.scope).toBe("off");
        expect(v.lead).toMatchObject({ kind: "off", title: "Fascicolo non attivo" });
        expect(v.lead.text).not.toMatch(/iscritto|gli chiede/);
        expect(v.lead.text).toContain("Serena");
      });
    });

    it("fascicolo attivo: foto da confermare e firma che manca → «Manca la firma», non «Da confermare» pieno", () => {
      const v = buildStaffFascicolo(
        input({
          photo: { url: "https://example.test/p.jpg", present: true, verifiedAt: null, verifiedBy: null },
          signature: { url: null, present: false },
        }),
      );
      expect(v.sections.documents.find((r) => r.id === "photo")).toMatchObject({ value: "Manca la firma", description: "Foto da confermare" });
    });

    it("documento a due facce con solo il fronte → «Manca il retro»; il passaporto non ha retro", () => {
      const v = buildStaffFascicolo(
        input({ documents: [doc("identity", "identity", "review", { hasFront: true, hasBack: false }), doc("health_card", "health_card", "ok")] }),
      );
      expect(v.sections.documents.find((r) => r.id === "identity")).toMatchObject({ value: "Manca il retro" });
      const passport = buildStaffFascicolo(
        input({ documents: [doc("identity", "identity", "review", { documentType: "passport", hasFront: true, hasBack: false }), doc("health_card", "health_card", "ok")] }),
      );
      expect(passport.sections.documents.find((r) => r.id === "identity")).toMatchObject({ value: "Da confermare" });
    });

    it("col fascicolo attivato tutto resta come prima", () => {
      const full = buildStaffFascicolo(
        input(
          { documents: [doc("identity", "identity", "missing"), doc("health_card", "health_card", "ok")], contract: { signedAt: null, docs: [] } },
          LONE,
        ),
      );
      expect(full.scope).toBe("full");
      expect(full.sections.data.find((r) => r.id === "taxCode")).toMatchObject({ value: "Manca" });
      expect(full.sections.documents.find((r) => r.id === "identity")).toMatchObject({ value: "Manca" });
    });
  });

  describe("carica e sostituisci (REG-965)", () => {
    it("documento che manca: la voce si apre lo stesso, con fronte e retro da caricare", () => {
      const view = buildStaffFascicolo(
        input({ documents: [doc("identity", "identity", "missing"), doc("health_card", "health_card", "ok")] }),
      );
      expect(view.entries.identity).toMatchObject({
        review: "none",
        action: { kind: "document", requirement: "identity", withPersonalData: false },
        redoOptions: [],
        uploads: [
          { slot: "front", label: "Fronte", cta: "Carica il fronte", url: null },
          { slot: "back", label: "Retro", cta: "Carica il retro", url: null },
        ],
      });
      // La riga dice «Manca» e porta alla voce.
      expect(view.sections.documents.find((r) => r.id === "identity")).toMatchObject({ value: "Manca", entry: "identity" });
      expect(view.reviews).toEqual([]);
    });

    it("tessera che manca: niente da confermare finché non c'è", () => {
      const view = buildStaffFascicolo(
        input({ documents: [doc("identity", "identity", "ok"), doc("health_card", "health_card", "missing")] }),
      );
      expect(view.entries.health_card.review).toBe("none");
      expect(view.reviews).not.toContain("health_card");
    });

    it("foto e firma: la voce c'è sempre, e dice chi le ha caricate", () => {
      const none = buildStaffFascicolo(
        input({ photo: { url: null, present: false, verifiedAt: null, verifiedBy: null }, signature: { url: null, present: false } }),
      );
      expect(none.entries.photo.uploads.map((u) => [u.slot, u.cta])).toEqual([
        ["photo", "Carica la foto"],
        ["signature", "Carica la firma"],
      ]);
      expect(none.entries.photo.action).toBeNull();

      const bySchool = buildStaffFascicolo(
        input({
          photo: { url: "p", present: true, verifiedAt: "2026-12-10", verifiedBy: "Anna", bySchool: true },
          signature: { url: "s", present: true, bySchool: true },
        }),
      );
      expect(bySchool.entries.photo.fields.map((f) => f.text)).toEqual(["Caricata dalla segreteria", "Caricata dalla segreteria"]);
    });

    it("anagrafica e residenza: finestre di soli dati, aperte dalle righe", () => {
      const view = buildStaffFascicolo(input());
      expect(view.entries.personal).toMatchObject({ title: "Dati anagrafici", media: { kind: "none" }, action: { kind: "personal" }, uploads: [] });
      expect(view.entries.personal.fields.map((f) => [f.key, f.kind])).toEqual([
        ["firstName", "text"],
        ["lastName", "text"],
        ["sex", "choice"],
        ["birthDate", "date"],
        ["birthPlace", "place"],
        ["taxCode", "text"],
        ["citizenship", "country"],
      ]);
      expect(view.entries.residence.fields.map((f) => f.key)).toEqual([
        "residenceMunicipality",
        "residenceStreetType",
        "residenceStreet",
        "residenceNumber",
        "residencePostalCode",
      ]);
      const rowEntry = (id: string) => view.sections.data.find((r) => r.id === id)?.entry;
      expect([rowEntry("name"), rowEntry("taxCode"), rowEntry("birth"), rowEntry("residence")]).toEqual([
        "personal",
        "personal",
        "personal",
        "residence",
      ]);
      // Niente da «rifare» sui dati: si correggono e basta.
      expect(view.entries.personal.redoOptions).toEqual([]);
    });

    it("certificato che manca: la voce si apre, con il medico da scegliere e la ricevuta da caricare", () => {
      const base = input();
      const view = buildStaffFascicolo({
        ...base,
        medical: { ...base.medical!, protocol: null, visitAt: null, doctorType: null, expiresAt: null, historyVerifiedAt: null, historyVerifiedBy: null },
        documents: [...base.documents.filter((d) => d.requirement.key !== "medical_receipt"), doc("medical_receipt", "medical_receipt", "missing")],
      });
      expect(view.entries.medical).toMatchObject({ review: "none", action: { kind: "medical", receipt: false }, redoOptions: [] });
      expect(view.entries.medical.fields.find((f) => f.key === "doctorType")).toMatchObject({
        kind: "choice",
        value: null,
        options: [
          { value: "monocratic", label: "Medico" },
          { value: "commission", label: "Commissione medica" },
        ],
      });
      expect(view.entries.medical.uploads).toEqual([{ slot: "front", label: "Ricevuta", cta: "Carica la ricevuta", url: null }]);
    });

    it("tutto a posto solo senza voci da confermare, mancanti o rimandate", () => {
      expect(buildStaffFascicolo(input()).ready).toBe(true);
      expect(
        buildStaffFascicolo(input({ photo: { url: null, present: true, verifiedAt: null, verifiedBy: null } })).ready,
      ).toBe(false);
    });
  });

  describe("via all'account (REG-866)", () => {
    it("in attesa e completo: manca solo il via", () => {
      const base = input();
      const view = buildStaffFascicolo({ ...base, student: { ...base.student, phase: "AWAITING" } });
      expect(view.lead).toEqual({
        kind: "go",
        complete: true,
        title: "Fascicolo completo",
        text: "Dati e documenti controllati. Manca solo il tuo via.",
      });
    });

    it("in attesa con qualcosa che manca: il via si dà lo stesso e dice cosa manca (REG-981)", () => {
      const base = input({ medical: null, contract: { signedAt: null, docs: [] } });
      const view = buildStaffFascicolo({ ...base, student: { ...base.student, phase: "AWAITING" } });
      expect(view.lead).toMatchObject({ kind: "go", complete: false, title: "Luca aspetta il tuo via" });
      expect(view.lead.text).toBe("Mancano: certificato medico, contratto e privacy. Con il via entra nell'app e li carica da lì.");
      expect(view.ready).toBe(false);
    });

    it("prima si conferma, poi si dà il via: con una voce da confermare la card è quella", () => {
      const base = input({ photo: { url: null, present: true, verifiedAt: null, verifiedBy: null } });
      const view = buildStaffFascicolo({ ...base, student: { ...base.student, phase: "AWAITING" } });
      expect(view.lead.kind).toBe("review");
    });
  });

  describe("«Chiedi di rifare»", () => {
    const redo = {
      target: "photo" as const,
      reasons: redoReasonsFor("photo").slice(0, 1),
      note: null,
      message: "Foto da rifare: il viso non si vede bene.",
      requestedAt: new Date("2026-12-10T08:00:00Z"),
      requestedById: "staff-1",
      requestedBy: "Anna",
    };

    it("ogni voce dice cosa si può rimandare, con i motivi adatti", () => {
      const view = buildStaffFascicolo(input());
      expect(view.entries.photo.redoOptions.map((o) => o.target)).toEqual(["photo", "signature"]);
      expect(view.entries.identity.redoOptions[0].reasons).toEqual(redoReasonsFor("identity"));
      expect(view.entries.medical.redoOptions.map((o) => o.target)).toEqual(["medical_certificate"]);
      // Il contratto è firmato o no: non si rimanda.
      expect(view.entries.contract.redoOptions).toEqual([]);
    });

    it("rimandata: si vede subito quando e perché, e che si aspetta l'allievo", () => {
      const view = buildStaffFascicolo(input({ redos: [{ ...redo, state: "open" }] }));
      // Né «Manca» né «Da confermare»: uno stato suo.
      expect(view.sections.documents.find((r) => r.id === "photo")).toMatchObject({
        description: "Chiesto di rifare il 10 dicembre. Foto da rifare: il viso non si vede bene.",
        value: "In attesa di Luca",
        strong: false,
        sentBack: true,
      });
      expect(view.lead).toEqual({
        kind: "waiting",
        title: "In attesa di Luca",
        text: "Chiesto il 10 dicembre. Foto da rifare: il viso non si vede bene.",
      });
      expect(view.sentBack).toEqual([
        { target: "photo", message: "Foto da rifare: il viso non si vede bene.", requestedOn: "10 dicembre", requestedDay: "2026-12-10" },
      ]);
      expect(view.reviews).toEqual([]);
    });

    it("rimandata e manca dell'altro: prima il rimandato con il motivo, poi cosa manca", () => {
      const view = buildStaffFascicolo(input({ medical: null, redos: [{ ...redo, state: "open" }] }));
      expect(view.lead).toMatchObject({ kind: "waiting", title: "In attesa di Luca" });
      expect(view.lead.text).toBe("Chiesto il 10 dicembre. Foto da rifare: il viso non si vede bene. Manca anche: certificato medico.");
      expect(view.sections.documents.find((r) => r.id === "medical")).toMatchObject({ value: "Manca", strong: false });
      expect(view.sections.documents.find((r) => r.id === "medical")?.sentBack).toBeUndefined();
    });

    it("rimandata: niente da confermare, il via si dà lo stesso (REG-981)", () => {
      const base = input({ redos: [{ ...redo, state: "open" }] });
      const view = buildStaffFascicolo({ ...base, student: { ...base.student, phase: "AWAITING" } });
      expect(view.reviews).toEqual([]);
      expect(view.entries.photo).toMatchObject({ review: "none", action: null });
      expect(view.entries.photo.redo).toEqual([
        { target: "photo", kind: "redo", message: "Foto da rifare: il viso non si vede bene.", requestedOn: "10 dicembre", requestedBy: "Anna" },
      ]);
      // «Dai il via» avvisa: non è più un fascicolo completo.
      expect(view.lead).toMatchObject({ kind: "go", complete: false });
      expect(view.lead.text).toBe("Chiesto il 10 dicembre. Foto da rifare: il viso non si vede bene. Con il via entra nell'app e completa il fascicolo da lì.");
      expect(view.ready).toBe(false);
    });

    it("rifatta dall'allievo: torna da confermare anche se era già confermata", () => {
      const view = buildStaffFascicolo(
        input({
          documents: [doc("identity", "identity", "ok"), doc("health_card", "health_card", "ok")],
          redos: [{ ...redo, target: "identity", state: "resubmitted" }],
        }),
      );
      expect(view.reviews).toEqual(["identity"]);
      expect(view.entries.identity.review).toBe("todo");
      expect(view.sections.documents.find((r) => r.id === "identity")).toMatchObject({ value: "Da confermare", strong: true });
    });
  });
});

describe("«Da fare oggi» (REG-868)", () => {
  const student = (over: Partial<FascicoloTodoStudent>, viewInput: StaffFascicoloInput = input()): FascicoloTodoStudent => ({
    view: buildStaffFascicolo(viewInput),
    firstName: "Luca",
    lastName: "Rossi",
    pinkSheetExpiresAt: null,
    medicalExpiresAt: null,
    documents: [],
    ...over,
  });
  const now = new Date("2026-12-10T09:00:00Z");
  const awaiting = (base = input()) => ({ ...base, student: { ...base.student, phase: "AWAITING" } });

  it("scadenze: in nero ciò che stringe", () => {
    expect(expiryLabel("2026-12-04", TODAY, true)).toEqual({ when: "Scaduta", strong: true });
    expect(expiryLabel("2026-12-04", TODAY, false)).toEqual({ when: "Scaduto", strong: true });
    expect(expiryLabel("2026-12-10", TODAY, false)).toEqual({ when: "Oggi", strong: true });
    expect(expiryLabel("2026-12-19", TODAY, false)).toEqual({ when: "Tra 9 giorni", strong: true });
    // A cavallo d'anno, ma vicina: l'anno non serve.
    expect(expiryLabel("2027-01-20", TODAY, false)).toEqual({ when: "20 gennaio", strong: false });
  });

  it("tre gruppi: da dare il via, da guardare, in scadenza", () => {
    const todo = buildFascicoloTodo(
      [
        student({}, awaiting()),
        student({}, input({ photo: { url: null, present: true, verifiedAt: null, verifiedBy: null } })),
        student({ medicalExpiresAt: "2026-12-19" }),
        student({ pinkSheetExpiresAt: "2027-01-20", medicalExpiresAt: "2026-12-12" }),
        student({ documents: [{ kind: "identity", documentType: "identity_card", expiresAt: "2026-12-04" }] }),
      ],
      now,
    );
    expect(todo.ready).toHaveLength(1);
    expect(todo.toReview).toEqual([expect.objectContaining({ reason: "Foto da confermare" })]);
    expect(todo.expiring.map((e) => [e.what, e.when, e.strong])).toEqual([
      ["Carta d'identità", "Scaduta", true],
      ["Certificato medico", "Tra 9 giorni", true],
      // Con il foglio rosa già segnato il certificato non è più una cosa da fare.
      ["Foglio rosa", "20 gennaio", false],
    ]);
    expect(todo.count).toBe(5);
  });

  it("chi aspetta il via ma ha qualcosa da confermare sta in «Da guardare», non fra i completi", () => {
    const todo = buildFascicoloTodo(
      [student({}, awaiting(input({ photo: { url: null, present: true, verifiedAt: null, verifiedBy: null } })))],
      now,
    );
    expect(todo.ready).toEqual([]);
    expect(todo.toReview).toHaveLength(1);
  });

  it("rimandate all'allievo: sezione a parte, fuori dal numero delle cose da fare", () => {
    const redo = {
      target: "photo" as const,
      state: "open" as const,
      reasons: redoReasonsFor("photo").slice(0, 1),
      note: null,
      message: "Foto da rifare: il viso non si vede bene.",
      requestedAt: new Date("2026-12-07T08:00:00Z"),
      requestedById: "staff-1",
      requestedBy: "Anna",
    };
    const todo = buildFascicoloTodo([student({}, awaiting(input({ redos: [redo] })))], now);
    expect(todo.sentBack).toEqual([
      expect.objectContaining({ what: "Foto da rifare: il viso non si vede bene.", since: "Da 3 giorni" }),
    ]);
    // Non è fra i completi, non è da guardare, e non fa numero.
    expect(todo.ready).toEqual([]);
    expect(todo.toReview).toEqual([]);
    expect(todo.count).toBe(0);
  });

  it("scadenze lontane o vecchie non sono «oggi»", () => {
    const todo = buildFascicoloTodo(
      [
        student({ medicalExpiresAt: "2027-03-05" }),
        student({ documents: [{ kind: "identity", documentType: "passport", expiresAt: "2026-06-01" }] }),
      ],
      now,
    );
    expect(todo.expiring).toEqual([]);
    expect(todo.count).toBe(0);
  });
});

describe("REG-981: togliere il via", () => {
  const redo = {
    target: "photo" as const,
    state: "open" as const,
    reasons: redoReasonsFor("photo").slice(0, 1),
    note: null,
    message: "Foto da rifare: il viso non si vede bene.",
    requestedAt: new Date("2026-12-07T08:00:00Z"),
    requestedById: "staff-1",
    requestedBy: "Anna",
  };
  const revoked = { on: "2026-12-17", by: "Giulia", note: "Rimanda la foto." };

  it("«Blocca app» solo a chi ha il via e qualcosa di rimandato o che manca, non a fascicolo completo", () => {
    const complete = input();
    expect(buildStaffFascicolo({ ...complete, student: { ...complete.student, canRevoke: true } }).canRevoke).toBe(false);
    const sentBack = input({ redos: [redo] });
    const view = buildStaffFascicolo({ ...sentBack, student: { ...sentBack.student, canRevoke: true } });
    expect(view.awaitingGo).toBe(false);
    expect(view.canRevoke).toBe(true);
    expect(view.revoked).toBeNull();
    const missing = input({ medical: null });
    expect(buildStaffFascicolo({ ...missing, student: { ...missing.student, canRevoke: true } }).canRevoke).toBe(true);
  });

  it("app bloccata: «App bloccata da Giulia · 17 dicembre», con la nota", () => {
    const base = input({ redos: [redo], today: "2026-12-17" });
    const view = buildStaffFascicolo({ ...base, student: { ...base.student, awaitingGo: true, revoked } });
    expect(view.revokedLine).toBe("App bloccata da Giulia · 17 dicembre");
    const nobody = buildStaffFascicolo({ ...base, student: { ...base.student, awaitingGo: true, revoked: { ...revoked, by: null } } });
    expect(nobody.revokedLine).toBe("App bloccata il 17 dicembre");
  });

  it("il via a fascicolo incompleto: «Dai il via» acceso e il dialog dice cosa manca", () => {
    const base = input({ medical: null });
    const view = buildStaffFascicolo({ ...base, student: { ...base.student, awaitingGo: true } });
    expect(view.lead).toMatchObject({ kind: "go", complete: false });
    expect(view.lead.text).toBe("Manca: certificato medico. Con il via entra nell'app e completa il fascicolo da lì.");
    expect(view.goNote).toMatch(/^Il fascicolo non è completo: manca .+, da caricare dall'app\.$/);
    expect(buildStaffFascicolo({ ...input(), student: { ...input().student, awaitingGo: true } }).goNote).toBeNull();
  });

  it("senza il segnale del server (es. già iscritto con «Lasciali come sono») non si propone", () => {
    expect(buildStaffFascicolo(input()).canRevoke).toBe(false);
  });

  it("chi aspetta il via non ha niente da togliere; se gli è stato tolto si sa quando, chi e perché", () => {
    const base = input({ redos: [redo] });
    const view = buildStaffFascicolo({ ...base, student: { ...base.student, awaitingGo: true, canRevoke: true, revoked } });
    expect(view.canRevoke).toBe(false);
    expect(view.revoked).toEqual(revoked);
  });

  it("la revoca si legge solo finché il via non torna", () => {
    const base = input();
    expect(buildStaffFascicolo({ ...base, student: { ...base.student, revoked } }).revoked).toBeNull();
  });

  it("«Da fare oggi»: le righe in attesa dell'allievo dicono se il via si può togliere", () => {
    const base = input({ redos: [redo] });
    const inside = buildStaffFascicolo({ ...base, student: { ...base.student, canRevoke: true } });
    const waiting = buildStaffFascicolo({ ...base, student: { ...base.student, awaitingGo: true } });
    const todo = buildFascicoloTodo(
      [
        { view: inside, firstName: "Luca", lastName: "Rossi", pinkSheetExpiresAt: null, medicalExpiresAt: null, documents: [] },
        { view: { ...waiting, studentId: "other" }, firstName: "Sara", lastName: "Bianchi", pinkSheetExpiresAt: null, medicalExpiresAt: null, documents: [] },
      ],
      new Date("2026-12-10T09:00:00Z"),
    );
    expect(Object.fromEntries(todo.sentBack.map((row) => [row.firstName, row.canRevoke]))).toEqual({
      Luca: true,
      Sara: false,
    });
  });
});
