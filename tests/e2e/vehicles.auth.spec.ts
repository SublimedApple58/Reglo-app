import { test, expect } from "@playwright/test";

/**
 * Vehicles module (M:N usage modes) — owner-facing e2e.
 *
 * Runs signed-in as the seeded owner (titolare@reglo.it). Requires the dev seed:
 *   pnpm seed:e2e:dev
 *
 * Verifies the "Modalità di utilizzo" control: switching a vehicle from Aperto
 * (open) to Esclusivo (exclusive owner) persists across a reload. Redesign
 * Impostazioni v2: la riga apre il veicolo; in «Dettagli» la riga «Chi lo usa»
 * si apre con «Modifica» e salva solo l'uso.
 */
const MOTO = "Yamaha MT (moto E2E)";

async function openVehiclesTab(page: import("@playwright/test").Page) {
  await page.goto("/it/user/autoscuole?tab=settings");
  // Retry-click the sub-tab: the first click can land before React hydration has
  // attached the handler (it would only focus the button).
  await expect(async () => {
    await page.getByRole("button", { name: "Veicoli", exact: true }).click();
    await expect(page.getByTestId("vehicle-card").first()).toBeVisible({
      timeout: 3_000,
    });
  }).toPass({ timeout: 120_000 });
}

async function openVehicleDetails(page: import("@playwright/test").Page, name: string) {
  const row = page.getByTestId("vehicle-card").filter({ hasText: name });
  await expect(row).toBeVisible();
  await row.click();
  await page.getByRole("tab", { name: "Dettagli", exact: true }).click();
  await page.getByTestId("vehicle-row-usage").getByRole("button", { name: "Modifica" }).click();
  await expect(page.getByTestId("vehicle-mode-open")).toBeVisible();
}

test.describe("Vehicles — usage mode", () => {
  test("switching Aperto → Esclusivo persists across reload @vehicles", async ({ page }) => {
    test.setTimeout(240_000);
    await openVehiclesTab(page);

    // Baseline: reset the moto to "Aperto" so the test is idempotent across runs.
    await openVehicleDetails(page, MOTO);
    await page.getByTestId("vehicle-mode-open").click();
    await page.getByTestId("vehicle-save").click();
    await expect(page.getByText("Veicolo aggiornato.", { exact: true }).first()).toBeVisible({ timeout: 20_000 });

    await openVehiclesTab(page);
    await openVehicleDetails(page, MOTO);
    await expect(page.getByTestId("vehicle-mode-open")).toHaveAttribute("data-active", "true");

    // Switch to Esclusivo and assign the seeded instructor.
    await page.getByTestId("vehicle-mode-exclusive").click();
    await page.getByTestId("vehicle-exclusive-instructor").getByRole("radio", { name: "Istruttore E2E" }).click();
    await page.getByTestId("vehicle-save").click();
    await expect(page.getByText("Veicolo aggiornato.", { exact: true }).first()).toBeVisible({ timeout: 20_000 });

    // Survives a fresh page load (persisted server-side, not just local state).
    await openVehiclesTab(page);
    await openVehicleDetails(page, MOTO);
    await expect(page.getByTestId("vehicle-mode-exclusive")).toHaveAttribute("data-active", "true");
  });
});

/**
 * Piano 004, fase 7: la disponibilità del veicolo ha la settimana per giorno
 * come l'istruttore (scheduleByDay) e l'interruttore «Orari dell'istruttore»
 * sta in Disponibilità. Lunedì con una fascia e sabato con due devono restare
 * tali dopo il reload; poi si rimette tutto com'era.
 */
test.describe("Vehicles — orari per giorno", () => {
  test("lunedì con una fascia e sabato con due restano dopo il reload @vehicles", async ({ page }) => {
    test.setTimeout(300_000);
    const openMoto = async () => {
      await openVehiclesTab(page);
      await page.getByTestId("vehicle-card").filter({ hasText: MOTO }).click();
      await expect(page.getByTestId("vehicle-availability")).toBeVisible();
      return page.getByTestId("vehicle-availability");
    };
    let disp = await openMoto();

    // Esclusivo che segue l'istruttore: si spegne per dargli orari suoi.
    const follow = disp.getByRole("switch");
    const followedBefore = (await follow.count()) > 0 && (await follow.getAttribute("aria-checked")) === "true";
    if (followedBefore) {
      await follow.click();
      await expect(page.getByText("Veicolo aggiornato.", { exact: true }).first()).toBeVisible({ timeout: 60_000 });
    }
    const week = () => disp.getByTestId("week-editor");
    const ranges = (day: number) => week().locator(`[data-day-row="${day}"]`).getByRole("group");
    await expect(week()).toBeVisible();
    const emptyBefore = (await week().getByRole("group").count()) === 0;
    test.skip(!emptyBefore, "Serve la moto E2E senza orari propri (seed).");

    await week().getByRole("button", { name: "Aggiungi una fascia a lunedì" }).click();
    await expect(ranges(1)).toHaveCount(1);
    await week().getByRole("button", { name: "Aggiungi una fascia a sabato" }).click();
    await expect(ranges(6)).toHaveCount(1);
    await week().getByRole("button", { name: "Aggiungi una fascia a sabato" }).click();
    await expect(ranges(6)).toHaveCount(2);
    // Ogni modifica si salva da sola: si lascia arrivare l'ultima.
    await page.waitForTimeout(5_000);

    await page.reload();
    disp = await openMoto();
    await expect(ranges(1)).toHaveCount(1, { timeout: 30_000 });
    await expect(ranges(6)).toHaveCount(2);
    await expect(ranges(2)).toHaveCount(0);

    // Ripristino: niente orari propri, poi di nuovo «Orari dell'istruttore».
    await week().getByRole("button", { name: "Rimuovi tutti gli orari" }).click();
    await week().getByRole("button", { name: "Rimuovi", exact: true }).click();
    await expect(week().getByRole("group")).toHaveCount(0, { timeout: 60_000 });
    if (followedBefore) {
      await disp.getByRole("switch").click();
      await expect(page.getByText("Veicolo aggiornato.", { exact: true }).first()).toBeVisible({ timeout: 60_000 });
    }
  });
});
