import { expect, test } from "@playwright/test";

/**
 * REG-978 — Quiz in classe: «Chiudi il quiz» in alto a destra a metà quiz.
 *
 * Bug del 17/12/2026: il foglio di conferma si apriva SOTTO la console
 * proiettata (z-index 50/51 contro 60) e il bottone sembrava non fare niente.
 * Il test apre il quiz dall'argomento 14, fa entrare un telefono, arriva alla
 * domanda 2, chiude dal bottone in alto e controlla che:
 *  - il foglio «Chiudere il quiz?» si veda e la conferma sia cliccabile;
 *  - la console torni ad Aula;
 *  - la sessione sia chiusa (stato ENDED o sparita) e il telefono lo mostri.
 *
 * Gira col titolare (storageState) su un'autoscuola con Aula accesa, per
 * esempio staging con E2E_COMPANY_ID di «Autoscuola Reglo».
 */
test("quiz in classe: «Termina il quiz» a metà quiz chiede conferma, chiude la sessione e mostra com'è andata", async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(180_000);

  await page.goto("/it/aula/argomenti/14");
  await page.getByRole("button", { name: "Quiz in classe" }).first().click();
  await page.getByRole("button", { name: "Prepara il quiz" }).click();
  await page.waitForURL(/\/aula\/live\/[A-Z0-9]+$/, { timeout: 60_000 });
  const code = page.url().split("/live/")[1];

  // Un allievo dal telefono (pagina pubblica, senza sessione).
  const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, storageState: undefined });
  const phone = await phoneCtx.newPage();
  await phone.goto(`${baseURL}/aula-live/${code}`);
  await phone.locator("input").fill("Prova E2E");
  await phone.getByRole("button", { name: "Entra" }).click();

  // Domanda 1: risposta, rivelazione, poi la domanda 2.
  await page.getByRole("button", { name: /Inizia con 1/ }).click({ timeout: 30_000 });
  await phone.getByRole("button", { name: "Vero" }).click({ timeout: 30_000 });
  await page.getByRole("button", { name: "Mostra la risposta" }).click();
  await page.getByRole("button", { name: "Prossima domanda" }).click({ timeout: 30_000 });
  await expect(phone.getByText(/Domanda 2 di \d+/)).toBeVisible({ timeout: 30_000 });

  // REG-982: in alto a destra ora c'è «Termina il quiz»; il foglio di conferma
  // deve stare sopra la console (il bug di REG-978) e porta a «Com'è andata».
  await page.getByRole("button", { name: "Termina il quiz" }).first().click();
  await expect(page.getByRole("heading", { name: "Terminare il quiz?" })).toBeVisible();
  // click() fallisce se un altro elemento intercetta il puntatore (il bug).
  await page.getByRole("button", { name: "Termina il quiz" }).last().click({ timeout: 10_000 });
  await expect(page.getByRole("heading", { name: "Com'è andata" })).toBeVisible({ timeout: 30_000 });

  const res = await page.request.get(`/api/aula/live/${code}/state`);
  if (res.status() !== 404) {
    const json = await res.json();
    expect(json.data?.status).toBe("ENDED");
  }

  await page.getByRole("button", { name: "Chiudi il quiz" }).last().click();
  await page.waitForURL((u) => /\/aula\/?$/.test(u.pathname), { timeout: 30_000 });

  await expect(phone.getByText(/Fine del quiz|Questo quiz è chiuso/)).toBeVisible({ timeout: 30_000 });
  await phoneCtx.close();
});
