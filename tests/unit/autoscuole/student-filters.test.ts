import {
  EMPTY_STUDENT_FILTERS,
  parseStudentFilters,
  pruneStudentAttributeFilters,
  studentFiltersKey,
} from "@/lib/autoscuole/student-filters";

const students = [
  { licenseCategory: "B", transmission: "manual" },
  { licenseCategory: "A2", transmission: null },
  { licenseCategory: null, transmission: "automatic" },
];

describe("studentFiltersKey (REG-841)", () => {
  it("è per autoscuola", () => {
    expect(studentFiltersKey("c1")).toBe("reglo-students-filters:c1");
    expect(studentFiltersKey("c1")).not.toBe(studentFiltersKey("c2"));
  });
});

describe("parseStudentFilters", () => {
  it("vuoto o malformato = nessun filtro", () => {
    expect(parseStudentFilters(null)).toEqual(EMPTY_STUDENT_FILTERS);
    expect(parseStudentFilters("{not json")).toEqual(EMPTY_STUDENT_FILTERS);
    expect(parseStudentFilters("null")).toEqual(EMPTY_STUDENT_FILTERS);
    expect(parseStudentFilters('"B"')).toEqual(EMPTY_STUDENT_FILTERS);
  });

  it("tiene solo stringhe", () => {
    expect(
      parseStudentFilters(
        JSON.stringify({ license: ["B", 3, null], transmission: "manual", location: ["l1"] }),
      ),
    ).toEqual({ license: ["B"], transmission: [], location: ["l1"], instructor: [] });
  });
});

describe("pruneStudentAttributeFilters", () => {
  it("toglie patente e cambio che nessun allievo ha", () => {
    const out = pruneStudentAttributeFilters(
      { license: ["C", "B"], transmission: ["automatic", "x"], location: ["l1"], instructor: ["i1"] },
      students,
    );
    expect(out).toEqual({
      license: ["B"],
      transmission: ["automatic"],
      location: ["l1"],
      instructor: ["i1"],
    });
  });

  it("il caso del bug: un filtro patente finto non resta acceso", () => {
    const out = pruneStudentAttributeFilters(
      { ...EMPTY_STUDENT_FILTERS, license: ["ZZ"] },
      students,
    );
    expect(out.license).toEqual([]);
  });

  it("senza allievi toglie tutti i valori di patente e cambio", () => {
    const out = pruneStudentAttributeFilters(
      { ...EMPTY_STUDENT_FILTERS, license: ["B"], transmission: ["manual"] },
      [],
    );
    expect(out.license).toEqual([]);
    expect(out.transmission).toEqual([]);
  });

  it("se non cambia niente restituisce lo stesso oggetto", () => {
    const f = { ...EMPTY_STUDENT_FILTERS, license: ["B", "A2"], transmission: ["manual"] };
    expect(pruneStudentAttributeFilters(f, students)).toBe(f);
  });
});
