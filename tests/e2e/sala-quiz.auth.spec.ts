import { expect, test, type Page } from "@playwright/test";
import { markNewsSeen } from "./news-seen";

/**
 * REG-975 Sala quiz — il giro essenziale.
 *
 * 1. Il titolare, in Impostazioni › Sala quiz, crea il codice di collegamento.
 * 2. Un PC «nuovo» (contesto senza cookie) apre /sala-quiz e si collega col codice.
 * 3. In anonimo: esercitazione con la correzione, poi simulazione fino al risultato.
 * 4. Se c'è un allievo di prova (E2E_SALA_STUDENT = telefono o email, con i quiz
 *    attivi) e il dev server gira con SALA_QUIZ_DEV_CODE: collega il profilo,
 *    vede la sua home, esce.
 * 5. Il titolare scollega la postazione (niente postazioni di prova lasciate in giro).
 *
 * Serve l'autoscuola dell'e2e col modulo Teoria acceso.
 */

test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ mode: "serial" });
test.setTimeout(240_000);

const SETTINGS = "/it/user/autoscuole?tab=settings&pane=salaQuiz";

async function answerUntilResult(page: Page, withFeedback: boolean) {
  for (let i = 0; i < 40; i++) {
    if (await page.getByTestId("sala-result").isVisible()) return;
    const answer = page.getByTestId(i % 2 ? "sala-answer-true" : "sala-answer-false");
    if ((await answer.isVisible()) && (await answer.isEnabled())) {
      await answer.click();
      if (withFeedback) {
        const next = page.getByTestId("sala-next");
        await expect(next).toBeEnabled({ timeout: 10_000 });
        await next.click();
      }
    }
    await page.waitForTimeout(450);
  }
  await expect(page.getByTestId("sala-result")).toBeVisible({ timeout: 30_000 });
}

test("sala quiz: collegamento, quiz in anonimo, profilo, uscita", async ({ page, browser }) => {
  await markNewsSeen(page);

  // 1. codice dalle impostazioni
  await page.goto(SETTINGS);
  await expect(page.getByTestId("sala-quiz-settings-pane")).toBeVisible({ timeout: 90_000 });
  // il bottone compare solo a elenco caricato
  await expect(page.getByTestId("sala-quiz-new-code")).toBeVisible({ timeout: 60_000 });
  const before = await page.getByTestId("sala-quiz-station-row").count();
  await page.getByTestId("sala-quiz-new-code").click();
  const codeBox = page.getByTestId("sala-quiz-pairing-code");
  await expect(codeBox).toBeVisible({ timeout: 30_000 });
  const code = ((await codeBox.textContent()) ?? "").match(/(\d{3}) (\d{3})/);
  expect(code, "codice a 6 cifre").not.toBeNull();

  // 2. il PC della sala
  const kiosk = await browser.newContext({ viewport: { width: 1440, height: 900 }, storageState: { cookies: [], origins: [] } });
  const pc = await kiosk.newPage();
  await pc.goto("/sala-quiz");
  await expect(pc.getByText("Collega questa postazione")).toBeVisible({ timeout: 90_000 });
  await pc.keyboard.type(`${code![1]}${code![2]}`);
  await pc.getByTestId("sala-pair").click();
  await expect(pc.getByText("Quiz della patente")).toBeVisible({ timeout: 60_000 });

  // la postazione compare nelle impostazioni (aggiornamento automatico)
  await expect(page.getByTestId("sala-quiz-station-row")).toHaveCount(before + 1, { timeout: 30_000 });

  // 3a. esercitazione: correzione dopo la risposta, si esce col foglio
  await pc.getByTestId("sala-start-practice").first().click();
  await expect(pc.getByTestId("sala-question")).toBeVisible({ timeout: 30_000 });
  await pc.getByTestId("sala-answer-true").click();
  await expect(pc.getByText(/^(Giusto|Sbagliato: era (Vero|Falso))$/)).toBeVisible();
  await pc.getByLabel("Esci dal quiz").click();
  await pc.getByRole("dialog").getByRole("button", { name: "Esci dal quiz" }).click();
  await expect(pc.getByText("Quiz della patente")).toBeVisible();

  // 3b. simulazione fino al risultato (alla 4ª sbagliata si chiude da sola)
  await pc.getByTestId("sala-start-exam").click();
  await expect(pc.getByText("Simulazione d'esame")).toBeVisible({ timeout: 30_000 });
  await answerUntilResult(pc, false);
  await expect(pc.getByText(/Simulazione (non )?superata/)).toBeVisible();
  await expect(pc.getByText("Senza profilo questo risultato non resta salvato.", { exact: false })).toBeVisible();
  await pc.getByTestId("sala-result-back").click();

  // 4. profilo (solo con allievo di prova e codice fisso del dev server)
  const student = process.env.E2E_SALA_STUDENT;
  const devCode = process.env.SALA_QUIZ_DEV_CODE;
  if (student && devCode) {
    await pc.getByTestId("sala-open-link").click();
    if (student.includes("@")) {
      await pc.getByRole("tab", { name: "Email" }).click();
      await pc.getByLabel("La tua email").fill(student);
    } else {
      await pc.keyboard.type(student.replace(/\D/g, "").replace(/^39(?=3)/, ""));
    }
    await pc.getByTestId("sala-send-code").click();
    await expect(pc.getByText("Controlla il telefono")).toBeVisible({ timeout: 30_000 });
    await pc.keyboard.type(devCode);
    await expect(pc.getByText(/^Ciao /)).toBeVisible({ timeout: 30_000 });
    await expect(pc.getByText("risposte giuste")).toBeVisible({ timeout: 30_000 });
    await pc.getByTestId("sala-logout").click();
    await expect(pc.getByText("Sei uscito")).toBeVisible();
  }
  await kiosk.close();

  // 5. scollega la postazione appena creata (l'ultima della lista)
  const rows = page.getByTestId("sala-quiz-station-row");
  await rows.last().getByRole("button", { name: "Scollega" }).click();
  await rows.last().getByRole("button", { name: "Scollega" }).click();
  await expect(rows).toHaveCount(before, { timeout: 30_000 });
});
