import { expect, test, type Page } from "@playwright/test";
import { markNewsSeen } from "./news-seen";

/**
 * REG-975 Sala quiz — il giro essenziale.
 *
 * 1. Il titolare, in Impostazioni › Sala quiz, crea il codice di collegamento.
 * 2. Un PC «nuovo» (contesto senza cookie) apre /sala-quiz e si collega col codice.
 * 3. In anonimo: esercitazione con la correzione, poi simulazione fino al risultato.
 * 3c. Il titolare rigenera le schede della sala quiz: la postazione ne vede 60.
 * 4. Se c'è un allievo di prova con i quiz attivi (E2E_SALA_STUDENT_ID): il
 *    titolare legge il suo codice quiz nel tab Quiz; sulla postazione un codice
 *    sbagliato viene rifiutato, quello giusto (minuscolo: maiuscole e minuscole
 *    non contano) collega il profilo. L'allievo lascia in corso la scheda 1
 *    del primo argomento (ricaricando la pagina: «Esci dal quiz» la
 *    abbandonerebbe, come nell'app), il titolare gli rigenera le schede, la
 *    scheda 1 resta «Da finire» e si riprende. Poi esce.
 * 5. Il titolare scollega la postazione (niente postazioni di prova lasciate in giro).
 *
 * Serve l'autoscuola dell'e2e col modulo Teoria acceso.
 */

test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ mode: "serial" });
test.setTimeout(420_000);

const SETTINGS = "/it/user/autoscuole?tab=settings&pane=salaQuiz";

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
  // il pannello laterale del codice si chiude con «Fatto»
  await page.getByTestId("sala-quiz-pairing-done").click();

  // 3a. esercitazione: correzione dopo la risposta, si esce col foglio
  await pc.getByTestId("sala-start-practice").first().click();
  await expect(pc.getByTestId("sala-question")).toBeVisible({ timeout: 30_000 });
  await pc.getByTestId("sala-answer-true").click();
  await expect(pc.getByText(/^(Giusto|Sbagliato: era (Vero|Falso))$/)).toBeVisible();
  await pc.getByLabel("Esci dal quiz").click();
  await pc.getByRole("dialog").getByRole("button", { name: "Esci dal quiz" }).click();
  await expect(pc.getByText("Quiz della patente")).toBeVisible();

  // 3b. simulazione come all'esame vero (REG-977): risposta cambiabile,
  // avanti e indietro, griglia numerata, «Consegna» con conferma se mancano
  // risposte (le vuote contano come errori).
  await pc.getByTestId("sala-start-exam").click();
  await expect(pc.getByText("Simulazione d'esame")).toBeVisible({ timeout: 30_000 });
  const grid = pc.getByTestId("sala-grid");
  await pc.getByTestId("sala-answer-true").click();
  await pc.getByTestId("sala-answer-false").click(); // cambia idea
  await expect(pc.getByText("Domanda 1 di")).toBeVisible(); // niente avanti da solo
  await expect(pc.getByTestId("sala-submit")).toHaveCount(0); // «Consegna» solo alla fine
  await pc.getByTestId("sala-next").click();
  await expect(pc.getByText("Domanda 2 di")).toBeVisible();
  await pc.getByTestId("sala-prev").click();
  await expect(pc.getByText("Domanda 1 di")).toBeVisible();
  await expect(grid.getByRole("button", { name: "Domanda 1, con risposta" })).toBeVisible();
  const last = await grid.getByRole("button").count();
  await grid.getByRole("button", { name: `Domanda ${last}`, exact: true }).click();
  await expect(pc.getByText(`Domanda ${last} di ${last}`)).toBeVisible();
  await pc.getByTestId("sala-submit").click();
  await expect(pc.getByText(`Mancano ${last - 1} risposte`)).toBeVisible();
  await pc.getByTestId("sala-submit-confirm").click();
  await expect(pc.getByTestId("sala-result")).toBeVisible({ timeout: 30_000 });
  await expect(pc.getByText("Simulazione non superata")).toBeVisible();
  await expect(pc.getByText("Senza profilo questo risultato non resta salvato.", { exact: false })).toBeVisible();
  await pc.getByTestId("sala-result-back").click();

  // 3c. schede della sala quiz rigenerate dal titolare
  await page.getByTestId("sala-quiz-schede-regenerate").click();
  await page.getByTestId("sala-quiz-schede-confirm").click();
  await expect(page.getByText("Rigenerate oggi")).toBeVisible({ timeout: 60_000 });
  await pc.getByText("Tutte le schede").click();
  await expect(pc.getByTestId("sala-scheda")).toHaveCount(60, { timeout: 30_000 });
  await pc.goto("/it/sala-quiz");
  await expect(pc.getByText("Quiz della patente")).toBeVisible({ timeout: 60_000 });

  // 4. profilo col codice quiz personale (solo con un allievo di prova)
  const studentId = process.env.E2E_SALA_STUDENT_ID;
  if (studentId) {
    const owner = await page.context().newPage();
    await owner.goto(`/it/user/autoscuole?tab=students&student=${studentId}&pane=quiz`);
    const codeEl = owner.getByTestId("student-quiz-code-value");
    await expect(codeEl).toBeVisible({ timeout: 90_000 });
    const quizCode = ((await codeEl.textContent()) ?? "").replace(/\s/g, "");
    expect(quizCode).toMatch(/^[A-HJKMNP-Z2-9]{6}$/);

    await pc.getByTestId("sala-open-link").click();
    const codeInput = pc.getByLabel("Il tuo codice quiz");
    await codeInput.focus();
    await pc.keyboard.type("zzzzzz");
    await expect(pc.getByText("Codice non valido. Controllalo e riprova.")).toBeVisible({ timeout: 30_000 });
    await codeInput.focus();
    await pc.keyboard.type(quizCode.toLowerCase());
    await expect(pc.getByText(/^Ciao /)).toBeVisible({ timeout: 30_000 });

    // scheda 1 del primo argomento lasciata in corso
    const topic = pc.getByText("Definizioni stradali e di traffico", { exact: true }).last();
    await topic.click();
    await pc.getByTestId("sala-scheda").first().click();
    await expect(pc.getByTestId("sala-question")).toBeVisible({ timeout: 30_000 });
    await pc.getByTestId("sala-answer-true").click();
    await expect(pc.getByTestId("sala-next")).toBeEnabled({ timeout: 10_000 });
    // Lascia la scheda senza «Esci» (che la abbandona, come nell'app): resta in corso.
    await pc.goto("/it/sala-quiz");
    await expect(pc.getByText(/^Ciao /)).toBeVisible({ timeout: 60_000 });
    await topic.click();
    await expect(pc.getByTestId("sala-scheda").first()).toContainText("Da finire", { timeout: 30_000 });

    // il titolare rigenera le schede dell'allievo
    await owner.getByTestId("student-schede-action").click();
    await owner.getByTestId("student-schede-confirm").click();
    await expect(owner.getByText(/rigenerate il /)).toBeVisible({ timeout: 60_000 });
    await owner.close();

    // la scheda in corso resta da finire e si riprende
    await pc.goto("/it/sala-quiz");
    await expect(pc.getByText(/^Ciao /)).toBeVisible({ timeout: 60_000 });
    await topic.click();
    await expect(pc.getByTestId("sala-scheda").first()).toContainText("Da finire", { timeout: 30_000 });
    await expect(pc.getByTestId("sala-scheda").nth(1)).toContainText("30 domande");
    await pc.getByTestId("sala-scheda").first().click();
    await expect(pc.getByTestId("sala-question")).toBeVisible({ timeout: 30_000 });
    await pc.getByLabel("Esci dal quiz").click();
    await pc.getByRole("dialog").getByRole("button", { name: "Esci dal quiz" }).click();

    await pc.goto("/it/sala-quiz");
    await pc.getByTestId("sala-logout").click();
    await expect(pc.getByText("Sei uscito")).toBeVisible();
  }
  await kiosk.close();

  // 5. scollega la postazione appena creata (l'ultima della lista)
  const rows = page.getByTestId("sala-quiz-station-row");
  await rows.last().getByRole("button", { name: "Scollega" }).click();
  await page.getByTestId("sala-quiz-revoke-confirm").click();
  await expect(rows).toHaveCount(before, { timeout: 30_000 });
});
