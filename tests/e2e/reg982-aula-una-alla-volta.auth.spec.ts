import { expect, test } from "@playwright/test";

/**
 * REG-982 fase 3 — console «una alla volta».
 * Due telefoni: Anna risponde, Bruno no. Durante la domanda: Anna verde,
 * Bruno arancione, «1 di 2 hanno risposto». Allo svelamento: risposta giusta
 * evidenziata, segno ✓/✕ solo accanto ad Anna, le righe non si spostano,
 * «N di 2 giuste». La domanda dopo entra una volta sola. «Termina il quiz»
 * chiede conferma e porta a «Com'è andata».
 */
test("quiz in classe, una alla volta: semaforo, svelamento e segni", async ({ page, browser, baseURL }) => {
  test.setTimeout(180_000);

  await page.goto("/it/aula/argomenti/14");
  await page.getByRole("button", { name: "Quiz in classe" }).first().click();
  await page.getByRole("button", { name: "Prepara il quiz" }).click();
  await page.waitForURL(/\/aula\/live\/[A-Z0-9]+$/, { timeout: 60_000 });

  const join = async (name: string) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, storageState: undefined });
    const phone = await ctx.newPage();
    await phone.goto(`${baseURL}/aula-live/${page.url().split("/live/")[1]}`);
    await phone.locator("input").fill(name);
    await phone.getByRole("button", { name: "Entra" }).click();
    return ctx;
  };
  const anna = await join("Anna E2E");
  const bruno = await join("Bruno E2E");
  const row = (name: string) => page.locator(`li[data-name="${name}"]`);

  try {
    await page.getByRole("button", { name: /Inizia con 2/ }).click({ timeout: 30_000 });
    await expect(page.getByText(/Domanda 1 di \d+/)).toBeVisible({ timeout: 30_000 });
    await expect(row("Bruno E2E")).toHaveAttribute("data-s", "wait", { timeout: 15_000 });

    const annaPhone = anna.pages()[0];
    await annaPhone.getByRole("button", { name: "Vero" }).click({ timeout: 30_000 });
    await expect(row("Anna E2E")).toHaveAttribute("data-s", "ok", { timeout: 10_000 });
    await expect(row("Bruno E2E")).toHaveAttribute("data-s", "wait");
    await expect(page.getByText(/1 di 2\s*hanno risposto/)).toBeVisible();

    await page.evaluate(() => {
      const w = window as unknown as { __enters: number };
      w.__enters = 0;
      document.addEventListener("animationstart", (e) => {
        if ((e as AnimationEvent).animationName.includes("exQIn")) w.__enters += 1;
      });
    });
    const tops = () => page.locator("li[data-name]").evaluateAll((els) => els.map((e) => (e as HTMLElement).offsetTop));
    const before = await tops();

    await page.getByRole("button", { name: "Mostra la risposta" }).click();
    await expect(page.locator("[data-right]")).toHaveCount(1, { timeout: 10_000 });
    await expect(row("Anna E2E")).toHaveAttribute("data-mark", /ok|ko/);
    await expect(row("Bruno E2E")).not.toHaveAttribute("data-mark", /.+/);
    await expect(page.getByText(/[01] di 2\s*giuste/)).toBeVisible();
    expect(await tops()).toEqual(before);

    await page.getByRole("button", { name: "Prossima domanda" }).click();
    await expect(page.getByText(/Domanda 2 di \d+/)).toBeVisible({ timeout: 10_000 });
    await expect(row("Anna E2E")).not.toHaveAttribute("data-mark", /.+/);
    await page.waitForTimeout(3_200);
    expect(await page.evaluate(() => (window as unknown as { __enters: number }).__enters)).toBe(1);

    // «Termina il quiz» chiede conferma, poi «Com'è andata».
    await page.getByRole("button", { name: "Termina il quiz" }).click();
    await expect(page.getByRole("heading", { name: "Terminare il quiz?" })).toBeVisible();
    await page.getByRole("button", { name: "Termina il quiz" }).last().click();
    await expect(page.getByRole("heading", { name: "Com'è andata" })).toBeVisible({ timeout: 15_000 });
  } finally {
    await page.getByRole("button", { name: "Chiudi il quiz" }).last().click({ timeout: 10_000 }).catch(() => {});
    await anna.close();
    await bruno.close();
  }
});
