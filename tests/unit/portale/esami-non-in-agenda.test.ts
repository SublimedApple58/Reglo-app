import { esamiNonInAgenda } from "@/lib/portale/reading/esami-non-in-agenda";

const seduta = (data: string, esame: string, marche: string[], x: Partial<{ fascia: string; desc: string }> = {}) => ({
  data,
  limitePrenotazione: "",
  esame,
  fascia: x.fascia ?? "M",
  ufficio: "TO",
  localita: "TO01",
  descrizioneLocalita: x.desc ?? "MOTORIZZAZIONE DI TORINO",
  nostri: marche.map((m) => ({ marcaOperativa: m, turno: "1" })),
});
const pratiche = [
  { studentId: "s1", marcaOperativa: "MO1" },
  { studentId: "s2", marcaOperativa: " mo2 " },
  { studentId: "s3", marcaOperativa: "MO3" },
  { studentId: "s4", marcaOperativa: null },
];

describe("esamiNonInAgenda (piano 023, fase 3)", () => {
  it("abbina per Marca Operativa, toglie chi ha già l'esame dello stesso tipo quel giorno, salta le marche sconosciute", () => {
    const r = esamiNonInAgenda({
      letture: [{ valore: { sedute: [seduta("14/01/2027", "GUIDA", ["MO1", "MO2", "MO3", "SCONOSCIUTA"])] }, lettoAt: "2026-12-31T09:00:00Z" }],
      pratiche,
      esamiInAgenda: [
        { studentId: "s3", kind: "driving", day: "2027-01-14" },
        { studentId: "s1", kind: "theory", day: "2027-01-14" }, // altro tipo: non conta
      ],
      oggi: "2026-12-31",
    });
    expect(r).toEqual([{ id: "2027-01-14|driving|TO|TO01|M", kind: "driving", date: "2027-01-14", where: "Motorizzazione di Torino", studentIds: ["s1", "s2"] }]);
  });

  it("sedute passate, senza nostri abbinati o tutte già in agenda non si propongono; ordine per giorno", () => {
    const r = esamiNonInAgenda({
      letture: [
        {
          valore: { sedute: [seduta("20/01/2027", "QUIZ", ["MO2"]), seduta("30/12/2026", "GUIDA", ["MO1"]), seduta("15/01/2027", "GUIDA", []), seduta("16/01/2027", "GUIDA", ["MO3"])] },
          lettoAt: "2026-12-31T09:00:00Z",
        },
      ],
      pratiche,
      esamiInAgenda: [{ studentId: "s3", kind: "driving", day: "2027-01-16" }],
      oggi: "2026-12-31",
    });
    expect(r.map((x) => [x.date, x.kind, x.studentIds])).toEqual([["2027-01-20", "theory", ["s2"]]]);
  });

  it("la stessa seduta letta due volte tiene la lettura più recente; valori rotti ignorati", () => {
    const r = esamiNonInAgenda({
      letture: [
        { valore: { sedute: [seduta("14/01/2027", "GUIDA", ["MO1"])] }, lettoAt: "2026-12-30T09:00:00Z" },
        { valore: { sedute: [seduta("14/01/2027", "GUIDA", ["MO2"]), null, { data: "x" }] }, lettoAt: "2026-12-31T09:00:00Z" },
        { valore: [1, 2], lettoAt: "2026-12-31T10:00:00Z" },
        { valore: null, lettoAt: "2026-12-31T10:00:00Z" },
      ],
      pratiche,
      esamiInAgenda: [],
      oggi: "2026-12-31",
    });
    expect(r.map((x) => x.studentIds)).toEqual([["s2"]]);
  });
});
