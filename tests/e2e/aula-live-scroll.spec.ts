import { expect, test } from "@playwright/test";

/**
 * Quiz in classe, telefono dell'allievo, «tutte le domande insieme» (EXAM).
 *
 * Bug del 17/12/2026 in produzione: la pagina aperta dal QR (/aula-live/<CODICE>)
 * non scorreva e i ragazzi restavano fermi sulla domanda 1. Il telefono sta
 * dentro `.root` della sala quiz (100dvh, overflow nascosto): ora scorre la
 * zona delle domande.
 *
 * Il server è simulato (page.route): niente sessioni vere, gira uguale in
 * locale, su staging e in produzione.
 */
test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

const CODE = "SCROLL1";
const N = 12;
const questions = Array.from({ length: N }, (_, i) => ({
  id: `q${i + 1}`,
  text: `Domanda di prova numero ${i + 1}: il conducente deve moderare la velocità in prossimità di scuole e incroci.`,
  imageUrl: null,
  correctAnswer: null,
}));

test("tutte le domande insieme: dal telefono si scorre fino all'ultima e si risponde", async ({ page }) => {
  await page.route(`**/api/aula/live/${CODE}/join`, (route) =>
    route.fulfill({
      json: { success: true, data: { participantId: "p1", name: "Giulia", rejoinToken: "t1" } },
    }),
  );
  await page.route(`**/api/aula/live/${CODE}/answer`, (route) => route.fulfill({ json: { success: true } }));
  await page.route(`**/api/aula/live/${CODE}/state**`, (route) =>
    route.fulfill({
      json: {
        success: true,
        data: {
          code: CODE,
          title: "Prova scorrimento",
          names: ["Giulia"],
          answeredCount: null,
          summary: null,
          status: "IN_PROGRESS",
          mode: "EXAM",
          totalQuestions: N,
          currentIndex: null,
          participantCount: 1,
          question: null,
          reveal: null,
          questions,
          examProgress: null,
          examResults: null,
          you: { answers: {} },
        },
      },
    }),
  );

  await page.goto(`/aula-live/${CODE}`);
  await page.getByPlaceholder("Il tuo nome").fill("Giulia");
  await page.getByRole("button", { name: "Entra" }).click();

  const first = page.getByText("Domanda 1", { exact: true });
  const last = page.getByText(`Domanda ${N}`, { exact: true });
  await expect(first).toBeInViewport();
  await expect(last).not.toBeInViewport();

  // Si scorre come col dito: rotella sopra le domande, finché l'ultima entra.
  await page.mouse.move(195, 500);
  for (let i = 0; i < 40 && !(await isInViewport(last)); i++) {
    await page.mouse.wheel(0, 600);
    await page.waitForTimeout(80);
  }
  await expect(last).toBeInViewport();

  // La testata resta ferma e i bottoni dell'ultima domanda sono toccabili.
  await expect(page.getByText("Quiz in classe")).toBeInViewport();
  const lastItem = page.locator("section", { has: last });
  await lastItem.getByRole("button", { name: "Vero" }).tap();
  await expect(page.getByText(`1 di ${N}`)).toBeVisible();

  // Niente scroll orizzontale.
  const overflowX = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflowX).toBeLessThanOrEqual(0);

  if (process.env.AULA_SCROLL_SHOT) {
    await page.screenshot({ path: process.env.AULA_SCROLL_SHOT });
  }
});

async function isInViewport(locator: import("@playwright/test").Locator) {
  try {
    await expect(locator).toBeInViewport({ timeout: 50 });
    return true;
  } catch {
    return false;
  }
}
