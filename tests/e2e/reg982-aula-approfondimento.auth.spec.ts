import { expect, test, type Page } from "@playwright/test";

/**
 * REG-982 fase 5 — approfondimento a fine «tutte insieme».
 *
 * Due allievi (via API) rispondono: Anna giusto alla prima e sbagliato alla
 * seconda, Bruno sbagliato alla prima e niente alla seconda. A quiz finito la
 * console mostra «Com'è andata» come una alla volta (classifica: più giuste,
 * poi meno sbagliate); «Approfondisci le domande» porta a «Media N di T» e
 * all'elenco dalla più sbagliata; il tocco apre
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
  await expect(page.getByRole("heading", { name: "Com'è andata" })).toBeVisible({ timeout: 30_000 });

  const ended = (await (await api("state")).json()).data;
  // Classifica: più giuste, poi meno risposte sbagliate (le vuote non pesano), poi il nome.
  const ranking = ended.summary.rows as { name: string; score: number; answered: number }[];
  const sorted = [...ranking].sort(
    (x, y) => y.score - x.score || x.answered - x.score - (y.answered - y.score) || x.name.localeCompare(y.name, "it"),
  );
  expect(ranking.map((r) => r.name)).toEqual(sorted.map((r) => r.name));
  await expect(page.locator("[class*=rankRow]").first()).toContainText(ranking[0].name);
  await expect(page.getByRole("heading", { name: "Classifica" })).toBeVisible();
  await noScrollAt(page);

  await page.getByTestId("end-deepen").click();
  await expect(page.getByRole("heading", { name: /^Media \d+ di \d+$/ })).toBeVisible({ timeout: 30_000 });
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

  // Si torna a «Com'è andata», poi «Chiudi il quiz».
  await page.getByRole("button", { name: "Com'è andata" }).click();
  await expect(page.getByRole("heading", { name: "Com'è andata" })).toBeVisible();
  await page.getByRole("button", { name: "Chiudi il quiz" }).last().click();
  await page.waitForURL((u) => /\/aula\/?$/.test(u.pathname), { timeout: 30_000 });
});

test("quiz in classe, tutte insieme: «Rivedi le domande» accanto all'approfondimento, su console e telefono", async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(240_000);

  await page.goto("/it/aula/argomenti/14");
  await page.getByRole("button", { name: "Quiz in classe" }).first().click();
  await page.getByRole("tab", { name: "Tutte insieme" }).click();
  await page.getByRole("button", { name: "Prepara il quiz" }).click();
  await page.waitForURL(/\/aula\/live\/[A-Z0-9]+$/, { timeout: 60_000 });
  const code = page.url().split("/live/")[1];
  const api = () => page.request.get(`${baseURL}/api/aula/live/${code}/state`);

  // Il telefono di un ragazzo, vero: entra dal link pubblico.
  const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const phone = await phoneCtx.newPage();
  try {
    await phone.goto(`${baseURL}/aula-live/${code}`);
    await phone.getByPlaceholder("Il tuo nome").fill("Carla E2E");
    await phone.getByRole("button", { name: "Entra" }).click();

    await page.getByRole("button", { name: /Inizia con 1/ }).click({ timeout: 30_000 });
    await expect(phone.getByRole("button", { name: "Vero" }).first()).toBeVisible({ timeout: 30_000 });
    await phone.getByRole("button", { name: "Vero" }).first().click();

    await page.getByRole("button", { name: "Termina il quiz" }).click();
    await expect(page.getByRole("heading", { name: "Com'è andata" })).toBeVisible({ timeout: 30_000 });
    await page.getByTestId("end-deepen").click();
    await expect(page.getByRole("heading", { name: /^Media \d+ di \d+$/ })).toBeVisible({ timeout: 30_000 });

    // Le due strade stanno insieme: elenco e «Rivedi le domande»; la pagina non scorre.
    const start = page.getByTestId("review-start");
    await expect(start).toBeVisible();
    await expect(page.getByTestId("review-list").getByRole("button").first()).toBeVisible();
    await noScrollAt(page);

    await start.click();
    // Console: scena «una alla volta» sulla prima domanda, già corretta.
    const q = page.getByTestId("live-question");
    await expect(q).toBeVisible({ timeout: 30_000 });
    const s1 = (await (await api()).json()).data;
    expect(s1.status).toBe("REVIEWING");
    expect(s1.currentIndex).toBe(0);
    const total = s1.totalQuestions as number;
    await expect(q.locator("[data-right]").first()).toBeVisible();
    await noScrollAt(page);

    // Telefono: la correzione con le domande.
    await expect(phone.getByText("Le tue risposte giuste. Qui sotto la correzione.")).toBeVisible({ timeout: 15_000 });
    await expect(phone.getByText(s1.question.text).first()).toBeVisible();

    // Avanti fino in fondo: si torna alla fine con l'approfondimento.
    for (let i = 1; i < total; i++) {
      await page.getByRole("button", { name: "Prossima domanda" }).click();
      await expect
        .poll(async () => (await (await api()).json()).data.currentIndex, { timeout: 15_000 })
        .toBe(i);
    }
    await page.getByRole("button", { name: "Com'è andata" }).click();
    await expect(page.getByRole("heading", { name: "Com'è andata" })).toBeVisible({ timeout: 30_000 });
    await page.getByTestId("end-deepen").click();
    await expect(page.getByTestId("review-start")).toBeVisible();
    expect((await (await api()).json()).data.status).toBe("ENDED");
  } finally {
    await phoneCtx.close();
    // Dall'approfondimento si torna a «Com'è andata», da lì si chiude.
    await page.getByRole("button", { name: "Com'è andata" }).click({ timeout: 5_000 }).catch(() => {});
    await page.getByRole("button", { name: /Chiudi il quiz|Termina il quiz/ }).last().click({ timeout: 10_000 }).catch(() => {});
  }
});
