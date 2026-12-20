import { expect, test } from "@playwright/test";
import { markNewsSeen } from "./news-seen";

const userEmail = process.env.E2E_USER_EMAIL;
const userPassword = process.env.E2E_USER_PASSWORD;

/**
 * Salvataggio automatico delle impostazioni (regressioni note: patch di un
 * solo campo rifiutato dal backend).
 *
 * Tolto dallo smoke con REG-820: cambia davvero le impostazioni dell'autoscuola
 * e poi le rimette, quindi non deve girare a ogni push contro lo staging
 * condiviso (se si interrompe a metà le lascia cambiate).
 *
 * DA RISCRIVERE (per questo è `fixme`): la sezione «Generali» è stata
 * ridisegnata. «Chi può prenotare dall'app» con Entrambi / Solo allievi non
 * esiste più: ora ci sono la tendina «Prenotazione degli allievi dall'app» e
 * l'interruttore «Anche gli istruttori prenotano dall'app». Va fatto girare
 * su un'autoscuola dedicata (Reglo E2E), non sulla demo.
 */
test.describe("Impostazioni: salvataggio automatico", () => {
  test.skip(!userEmail || !userPassword, "E2E_USER_EMAIL/E2E_USER_PASSWORD non configurati.");

  test.beforeEach(async ({ page }) => {
    await markNewsSeen(page);
  });

  test.fixme("prenotazioni e promemoria: un campo alla volta, senza errori", async ({ page }) => {
    test.setTimeout(180_000);
    await page.goto("/it/sign-in", { waitUntil: "domcontentloaded" });
    await page.locator('input[name="email"], input[type="email"]').first().fill(userEmail!);
    await page.locator('input[name="password"], input[type="password"]').first().fill(userPassword!);
    await page.getByRole("button", { name: /accedi|sign in|login/i }).first().click();
    await page.waitForURL((url) => !url.pathname.includes("sign-in"), { timeout: 30_000 });

    await page.goto("/it/user/autoscuole?tab=settings&pane=bookings");
    const pane = page.getByTestId("bookings-pane");
    await expect(pane).toBeVisible({ timeout: 60000 });

    // ── Auto-save REALE (regressioni: patch singolo campo rifiutato dal backend) ──
    const expectNoSaveError = async () => {
      // le due bocciature note della server action updateAutoscuolaSettings
      await expect(page.getByText("Nessuna impostazione da aggiornare.")).toHaveCount(0);
      await expect(page.getByText(/Seleziona la modalità prenotazione istruttore/)).toHaveCount(0);
      await expect(page.getByText("Impossibile salvare l'impostazione.")).toHaveCount(0);
    };

    await pane.getByRole("tab", { name: "Generali", exact: true }).click();

    // 1) "Anche gli istruttori prenotano dall'app" (students ↔ both): il backend
    //    pretende instructorBookingMode insieme a instructors/both — il patch
    //    deve allegarlo da solo. La riga c'è solo con la prenotazione «Attiva».
    const instructorsSwitch = pane
      .locator("div")
      .filter({ hasText: /^Anche gli istruttori prenotano dall'app/ })
      .filter({ has: page.locator('button[role="switch"]') })
      .last()
      .getByRole("switch")
      .first();
    if (await instructorsSwitch.count()) {
      await instructorsSwitch.click();
      await page.waitForTimeout(2500);
      await expectNoSaveError();
      await instructorsSwitch.click();
      await page.waitForTimeout(2500);
      await expectNoSaveError();
    }

    // 2) "Solo orari tondi" (roundedHoursOnly mancava dal refine dello schema)
    const roundedSwitch = pane
      .locator("div")
      .filter({ hasText: /^Solo orari tondi/ })
      .filter({ has: page.locator('button[role="switch"]') })
      .last()
      .getByRole("switch")
      .first();
    await roundedSwitch.click();
    await page.waitForTimeout(2500);
    await expectNoSaveError();
    await roundedSwitch.click();
    // il gotcha dev: lascia completare la server action prima di chiudere
    await page.waitForTimeout(4000);
    await expectNoSaveError();

    // ── "Notifica slot disponibili domani" è migrata in Promemoria e notifiche ──
    await page.goto("/it/user/autoscuole?tab=settings&pane=reminders");
    // REG-767: la riga si chiama «Posti liberi per domani», nella sezione Allievi.
    await expect(page.getByText("Posti liberi per domani").first()).toBeVisible({
      timeout: 30000,
    });
    // flip → auto-save senza errori → restore. Dal REG-767 l'interruttore è il
    // pulsante dell'app («App: acceso/spento»), non più uno switch.
    const slotToggle = page.getByTestId("empty-slot-row").getByRole("button", { name: /^App:/ });
    await slotToggle.click();
    await page.waitForTimeout(3000);
    await expectNoSaveError();
    await slotToggle.click();
    await page.waitForTimeout(4000);
    await expectNoSaveError();
  });
});
