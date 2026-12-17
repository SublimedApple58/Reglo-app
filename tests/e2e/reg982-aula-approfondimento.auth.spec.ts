import { expect, test, type Page } from "@playwright/test";

/**
 * REG-982 fase 5 — approfondimento a fine «tutte insieme».
 *
 * Due allievi (via API) rispondono: Anna giusto alla prima e sbagliato alla
 * seconda, Bruno sbagliato alla prima e niente alla seconda. A quiz finito la
 * console mostra «Media N di T» e l'elenco dalla più sbagliata; il tocco apre
 * il foglio con domanda, risposta giusta, chi ha sbagliato e la spiegazione;
 * «Successiva»/«Precedente» scorrono l'elenco, Esc chiude. La pagina non
 * scorre mai (1440 e 390). Il telefono non riceve l'elenco con i nomi.
 *
 * Gira col titolare su un'autoscuola con Aula accesa (staging, E2E_COMPANY_ID).
 */

async function scrollers(page: Page) {
  return page.evaluate(() => {
    const out = Array.from(document.querySelectorAll<HTMLElement>("*"))
      .filter((el) => {
        const cs = getComputedStyle(el);
        return (
          /(auto|scroll)/.test(cs.overflowY) &&
          el.clientHeight > 0 &&
          el.scrollHeight > el.clientHeight + 1 &&
          !el.hasAttribute("data-scroll-ok")
        );
      })
      .map((el) => String(el.className).slice(0, 60));
    if (document.scrollingElement!.scrollHeight > innerHeight + 1) out.push("pagina");
    return out;
  });
}
async function noScrollAt(page: Page) {
  for (const [width, height] of [[1440, 900], [390, 844]] as const) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(400);
    expect(await scrollers(page), `scorre a ${width}`).toEqual([]);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
}

type Row = { id: string; n: number; text: string; pct: number; wrong: string[]; wrongChoice: number };

test("quiz in classe, tutte insieme: approfondimento a fine quiz", async ({ page, baseURL }) => {
  test.setTimeout(180_000);

  await page.goto("/it/aula/argomenti/14");
  await page.getByRole("button", { name: "Quiz in classe" }).first().click();
  await page.getByRole("tab", { name: "Tutte insieme" }).click();
  await page.getByRole("button", { name: "Prepara il quiz" }).click();
  await page.waitForURL(/\/aula\/live\/[A-Z0-9]+$/, { timeout: 60_000 });
  const code = page.url().split("/live/")[1];
  const api = (path: string, data?: unknown) =>
    data === undefined
      ? page.request.get(`${baseURL}/api/aula/live/${code}/${path}`)
      : page.request.post(`${baseURL}/api/aula/live/${code}/${path}`, { data });
  const join = async (name: string) => (await (await api("join", { name })).json()).data.participantId as string;
  const anna = await join("Anna E2E");
  const bruno = await join("Bruno E2E");

  await page.getByRole("button", { name: /Inizia con 2/ }).click({ timeout: 30_000 });
  // Lo stato passa a «in corso» qualche istante dopo il clic.
  let questions: { id: string }[] | null = null;
  await expect
    .poll(async () => (questions = (await (await api("state")).json()).data.questions), { timeout: 15_000 })
    .not.toBeNull();
  const [q1, q2] = questions!;
  await expect(page.getByTestId("live-question")).toBeVisible({ timeout: 30_000 });

  // Anna risponde a tutte e due, Bruno solo alla prima.
  await api("answer", { participantId: anna, answer: true, questionId: q1.id });
  await api("answer", { participantId: bruno, answer: false, questionId: q1.id });
  await api("answer", { participantId: anna, answer: false, questionId: q2.id });

  await page.getByRole("button", { name: "Termina il quiz" }).click();
  await expect(page.getByRole("heading", { name: /^Media \d+ di \d+$/ })).toBeVisible({ timeout: 30_000 });

  const ended = (await (await api("state")).json()).data;
  const rows = ended.summary.review as Row[];
  const total = ended.totalQuestions as number;
  expect(rows).toHaveLength(total);
  // Dalla più sbagliata: percentuali in ordine crescente.
  expect(rows.map((r) => r.pct)).toEqual([...rows.map((r) => r.pct)].sort((x, y) => x - y));
  const right = new Map((ended.questions as { id: string; correctAnswer: boolean }[]).map((q) => [q.id, q.correctAnswer]));
  const r2 = rows.find((r) => r.id === q2.id)!;
  // Seconda domanda: Bruno non ha risposto (errore), Anna giusta o sbagliata secondo la chiave.
  expect(r2.wrong).toContain("Bruno E2E");
  expect(r2.wrongChoice).toBe(right.get(q2.id) === false ? 0 : 1);
  // Il telefono non riceve l'elenco con i nomi.
  const phone = (await (await api(`state?participantId=${anna}`)).json()).data;
  expect(phone.summary.review).toBeNull();

  // Elenco a schermo uguale a quello del server; la pagina non scorre.
  await expect(page.getByTestId("review-list").getByRole("button")).toHaveCount(total);
  await noScrollAt(page);

  // Il tocco apre il foglio sulla più sbagliata.
  await page.getByTestId("review-list").getByRole("button").first().click();
  const sheet = page.getByTestId("review-sheet");
  await expect(sheet).toBeVisible();
  await expect(sheet.getByText(`Domanda ${rows[0].n} di ${total}`)).toBeVisible();
  await expect(sheet.getByText(rows[0].text)).toBeVisible();
  await expect(sheet.locator("[data-right]")).toHaveText(right.get(rows[0].id) ? /Vero/ : /Falso/);
  await expect(sheet.getByText(rows[0].wrong.length ? /sbagliato/ : "Nessuno ha sbagliato")).toBeVisible();
  await noScrollAt(page);

  // «Successiva» e «Precedente» scorrono l'elenco nello stesso guscio.
  await sheet.getByRole("button", { name: "Successiva" }).click();
  await expect(sheet.getByText(`Domanda ${rows[1].n} di ${total}`)).toBeVisible();
  await sheet.getByRole("button", { name: "Precedente" }).click();
  await expect(sheet.getByText(`Domanda ${rows[0].n} di ${total}`)).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(sheet.getByText(`Domanda ${rows[1].n} di ${total}`)).toBeVisible();

  // Esc chiude; poi la X.
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await page.getByTestId("review-list").getByRole("button").nth(1).click();
  await sheet.getByRole("button", { name: "Chiudi" }).click();
  await expect(sheet).toHaveCount(0);

  // «Torna ad Aula».
  await page.getByRole("button", { name: "Torna ad Aula" }).click();
  await page.waitForURL((u) => /\/aula\/?$/.test(u.pathname), { timeout: 30_000 });
});
