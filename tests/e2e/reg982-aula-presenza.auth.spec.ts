import { expect, test, type Page } from "@playwright/test";

/**
 * REG-982 fase 1 — chi è dove nel quiz in classe (base in tempo reale).
 *
 * Quiz «tutte insieme» con due telefoni: Anna risponde alla prima domanda,
 * Bruno esce dalla pagina e poi torna. Lo snapshot della console (poll senza
 * participantId) deve dire, per nome:
 *  - Anna alla 2 (indice 1), verde; Bruno alla 1, arancione; minima = 1ª;
 *  - Bruno fuori → rosso subito (beacon) e la minima passa alla 2ª;
 *  - Bruno rientra → torna arancione e la minima torna alla 1ª.
 * Il telefono non riceve la lista.
 *
 * Gira col titolare su un'autoscuola con Aula accesa (staging, E2E_COMPANY_ID
 * di «Autoscuola Reglo»).
 */

type Row = { name: string; state: "ok" | "wait" | "away"; at: number | null };

async function hide(phone: Page, hidden: boolean) {
  await phone.evaluate((h) => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (h ? "hidden" : "visible") });
    Object.defineProperty(document, "hidden", { configurable: true, get: () => h });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);
}

test("quiz in classe: presenza, a che domanda è e domanda minima", async ({ page, browser, baseURL }) => {
  test.setTimeout(180_000);

  await page.goto("/it/aula/argomenti/14");
  await page.getByRole("button", { name: "Quiz in classe" }).first().click();
  await page.getByRole("tab", { name: "Tutte insieme" }).click();
  await page.getByRole("button", { name: "Prepara il quiz" }).click();
  await page.waitForURL(/\/aula\/live\/[A-Z0-9]+$/, { timeout: 60_000 });
  const code = page.url().split("/live/")[1];

  const join = async (name: string) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, storageState: undefined });
    const phone = await ctx.newPage();
    await phone.goto(`${baseURL}/aula-live/${code}`);
    await phone.locator("input").fill(name);
    await phone.getByRole("button", { name: "Entra" }).click();
    return { ctx, phone };
  };
  const anna = await join("Anna E2E");
  const bruno = await join("Bruno E2E");

  const console = async () => {
    const json = await (await page.request.get(`/api/aula/live/${code}/state`)).json();
    return json.data as { participants: Row[]; minQuestionIndex: number | null };
  };
  const row = (rows: Row[], name: string) => rows.find((r) => r.name === name);

  try {
    await page.getByRole("button", { name: /Inizia con 2/ }).click({ timeout: 30_000 });
    await anna.phone.getByRole("button", { name: "Vero" }).first().click({ timeout: 30_000 });

    await expect
      .poll(async () => {
        const s = await console();
        return [row(s.participants, "Anna E2E"), row(s.participants, "Bruno E2E"), s.minQuestionIndex];
      }, { timeout: 15_000 })
      .toEqual([
        { name: "Anna E2E", state: "ok", at: 1 },
        { name: "Bruno E2E", state: "wait", at: 0 },
        0,
      ]);

    // Bruno esce dalla pagina: rosso subito, e non trattiene più la minima.
    await hide(bruno.phone, true);
    await expect
      .poll(async () => {
        const s = await console();
        return [row(s.participants, "Bruno E2E")?.state, s.minQuestionIndex];
      }, { timeout: 5_000 })
      .toEqual(["away", 1]);

    // Bruno torna: arancione, e la minima torna alla prima.
    await hide(bruno.phone, false);
    await expect
      .poll(async () => {
        const s = await console();
        return [row(s.participants, "Bruno E2E")?.state, s.minQuestionIndex];
      }, { timeout: 5_000 })
      .toEqual(["wait", 0]);

    // Il telefono non riceve la lista (gli id restano fuori: test unitario).
    const phoneSnap = await anna.phone.evaluate(async (c) => {
      const res = await fetch(`/api/aula/live/${c}/state?participantId=00000000-0000-4000-8000-000000000000`);
      return (await res.json()).data;
    }, code);
    expect(phoneSnap.participants).toBeNull();
  } finally {
    await page.getByRole("button", { name: "Chiudi il quiz" }).first().click().catch(() => {});
    await page.getByRole("button", { name: "Chiudi il quiz" }).last().click({ timeout: 10_000 }).catch(() => {});
    await anna.ctx.close();
    await bruno.ctx.close();
  }
});
