import { expect, test, type Page } from "@playwright/test";

/**
 * Allievi v2 (piano plans/ui/003-allievi-v2.md) — i flussi principali, in sola
 * lettura: niente allievi creati né percorsi avviati, così gira anche su staging.
 *
 * 1. lista → ricerca → scheda (dialog sopra la lista) → pill Guide e una sotto-vista → ritorno alla lista
 *    (che resta montata, con la ricerca com'era);
 * 2. «Nuovo allievo» apre il foglio nel pannello unico e si chiude;
 * 3. la chiave in testata («Chiave di accesso») mostra il codice.
 */

test.use({ viewport: { width: 1440, height: 900 } });

const LIST = "/it/user/autoscuole?tab=students";

const openList = async (page: Page) => {
  await page.goto(LIST);
  const list = page.getByTestId("students-v2-page");
  const rows = list.locator("tr.v2-row");
  await expect(rows.first()).toBeVisible({ timeout: 60_000 });
  return { list, rows };
};

test("lista, ricerca, scheda e ritorno", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  const { list, rows } = await openList(page);
  const name = (await rows.first().innerText()).split("\n").map((v) => v.trim()).find((v) => v.length > 3) ?? "";
  expect(name.length).toBeGreaterThan(0);

  await page.getByRole("button", { name: "Cerca allievo" }).click();
  await page.getByRole("textbox", { name: "Cerca allievo" }).fill(name);
  await expect(rows.first()).toContainText(name);

  await rows.first().click();
  const profile = page.getByTestId("student-dialog");
  await expect(profile).toBeVisible();
  await expect(profile).toContainText(name);
  await expect(page).toHaveURL(/student=/);
  // una sola protagonista, qualunque sia lo stato dell'allievo
  await expect(profile.getByTestId("student-hero")).toHaveCount(1, { timeout: 30_000 });
  await profile.getByRole("tab", { name: "Guide" }).click();
  await expect(profile.getByRole("heading", { name: "Guide fatte" })).toBeVisible();
  await expect(page).toHaveURL(/pane=lessons/);
  await profile.getByRole("tab", { name: "Panoramica" }).click();

  // la sotto-vista sta dentro il dialog e la freccia torna alla scheda
  await profile.getByRole("button", { name: "Modifica Percorso" }).click();
  await profile.getByRole("button", { name: "Indietro" }).click();
  await expect(profile.getByTestId("student-hero")).toBeVisible();

  await page.goBack();
  await expect(profile).toBeHidden();
  await expect(list).toBeVisible();
  await expect(page).not.toHaveURL(/student=/);
  await expect(page.getByRole("textbox", { name: "Cerca allievo" })).toHaveValue(name);

  expect(errors).toEqual([]);
});

test("Nuovo allievo apre il foglio e si chiude", async ({ page }) => {
  await openList(page);
  await page.getByRole("button", { name: /Nuovo allievo/ }).first().click();
  const first = page.getByPlaceholder("Nome", { exact: true });
  await expect(first).toBeVisible();
  await expect(page.getByPlaceholder("Cognome", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(first).toBeHidden();
});

test("Chiave di accesso mostra il codice", async ({ page }) => {
  await openList(page);
  await page.getByRole("button", { name: "Chiave di accesso" }).click();
  await expect(page.getByTestId("invite-code-value").locator("b")).toBeVisible({ timeout: 20_000 });
});
