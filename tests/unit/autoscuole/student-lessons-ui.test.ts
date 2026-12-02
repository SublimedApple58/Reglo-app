// `@/lib/utils` importa `query-string` (solo ESM): qui non serve.
jest.mock("query-string", () => ({}));

import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import {
  LessonFilters,
  LessonRow,
  groupByMonth,
} from "@/components/pages/Autoscuole/student-lessons-ui";

/** REG-823 — l'elenco guide dei drawer allievo (autoscuole, consorzio, ex allievi). */
describe("groupByMonth", () => {
  const year = new Date().getFullYear();
  const row = (iso: string) => ({ startsAt: iso });

  it("raggruppa per mese tenendo l'ordine ricevuto", () => {
    const groups = groupByMonth(
      [row(`${year}-12-02T10:00:00`), row(`${year}-12-01T09:00:00`), row(`${year}-11-30T10:00:00`)],
      (r) => r.startsAt,
    );
    expect(groups.map((g) => [g.label, g.rows.length])).toEqual([
      ["Dicembre", 2],
      ["Novembre", 1],
    ]);
  });

  it("scrive l'anno solo fuori dall'anno in corso", () => {
    const groups = groupByMonth([row(`${year - 1}-03-10T10:00:00`)], (r) => r.startsAt);
    expect(groups[0].label).toBe(`Marzo ${year - 1}`);
  });

  it("non unisce lo stesso mese di due anni diversi", () => {
    const groups = groupByMonth(
      [row(`${year}-01-10T10:00:00`), row(`${year - 1}-01-10T10:00:00`)],
      (r) => r.startsAt,
    );
    expect(groups).toHaveLength(2);
  });
});

describe("LessonRow", () => {
  const render = (props: Partial<React.ComponentProps<typeof LessonRow>>) =>
    renderToStaticMarkup(
      React.createElement(LessonRow, {
        startsAt: "2026-12-02T10:45:00",
        title: "10:45 – 11:45",
        testId: "row",
        ...props,
      }),
    );

  it("porta la data intera in data-date e a schermo solo il giorno", () => {
    const html = render({});
    expect(html).toContain('data-date="2026-12-02"');
    expect(html).toContain(">2</b>");
    expect(html).toContain(">mer<");
  });

  it("stato e pagamento sono testo: nero se c'è da incassare, grigio altrimenti", () => {
    const due = render({ statusTop: "Da pagare", statusBottom: "Presente" });
    expect(due).toMatch(/font-semibold text-\[#111111\][^>]*data-testid="lesson-status-top">Da pagare/);
    const paid = render({ statusTop: "Pagata", statusTopQuiet: true, statusBottom: "Presente" });
    expect(paid).toMatch(/font-medium text-\[#6a6a6a\][^>]*data-testid="lesson-status-top">Pagata/);
    expect(paid).not.toContain("rounded-full border");
  });

  it("senza contenuto non è un bottone; col contenuto si apre", () => {
    expect(render({})).not.toContain("lesson-row-toggle");
    const closed = render({ onToggle: () => undefined, children: () => "DENTRO" });
    expect(closed).toContain('aria-expanded="false"');
    expect(closed).not.toContain("DENTRO");
    const open = render({ onToggle: () => undefined, open: true, children: () => "DENTRO" });
    expect(open).toContain('aria-expanded="true"');
    expect(open).toContain("DENTRO");
  });

  it("l'azione rapida («Segna pagata») si vede solo a riga chiusa", () => {
    const action = React.createElement("button", null, "Segna pagata");
    expect(render({ action })).toContain("Segna pagata");
    expect(render({ action, open: true, onToggle: () => undefined, children: () => null })).not.toContain(
      "Segna pagata",
    );
  });

  it("una guida che non c'è stata ha l'orario barrato", () => {
    expect(render({ off: true })).toContain("line-through");
  });
});

describe("LessonFilters", () => {
  it("mostra i contatori e segna il filtro attivo", () => {
    const html = renderToStaticMarkup(
      React.createElement(LessonFilters<"all" | "unpaid">, {
        value: "unpaid",
        onChange: () => undefined,
        options: [
          { value: "all", label: "Tutte", count: 7 },
          { value: "unpaid", label: "Da pagare", count: 3 },
        ],
      }),
    );
    expect(html).toMatch(/aria-selected="true"[^>]*data-testid="lesson-filter-unpaid"/);
    expect(html).toMatch(/aria-selected="false"[^>]*data-testid="lesson-filter-all"/);
    expect(html).toContain(">7<");
    expect(html).toContain(">3<");
  });
});
