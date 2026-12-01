import { expect, test, type Page } from "@playwright/test";
import { markNewsSeen } from "./news-seen";

const userEmail = process.env.E2E_USER_EMAIL;
const userPassword = process.env.E2E_USER_PASSWORD;

const missingCredentials = !userEmail || !userPassword;

// Quanto si aspetta di uscire dalla pagina di login dopo «Accedi». Con
// credenziali sbagliate non si esce mai: 30 s bastano a un login vero e non
// tengono fermo il job (REG-820: erano 90 s × 7 test × 2 tentativi, oltre 20 min).
const LOGIN_TIMEOUT_MS = 30_000;

/**
 * Un titolare con più autoscuole (su staging) dopo il login atterra su «Scegli
 * l'autoscuola da aprire»: entra nella prima, come farebbe chiunque.
 */
async function enterSchoolIfAsked(page: Page) {
  // Con E2E_COMPANY_ID l'autoscuola la sceglie l'header `x-reglo-company-id`
  // a ogni richiesta: non si tocca il selettore, che salverebbe l'autoscuola
  // attiva di un account condiviso (docs/STAGING.md).
  if (process.env.E2E_COMPANY_ID) return;
  const enter = page.getByRole("button", { name: "Entra nell'autoscuola" }).first();
  const asked = await enter
    .waitFor({ state: "visible", timeout: 5_000 })
    .then(() => true)
    .catch(() => false);
  if (asked) {
    await enter.click();
    await page.waitForURL(/\/user\/autoscuole/, { timeout: 90_000 });
  }
}

test.describe("Autoscuole smoke", () => {
  // In serie: ogni test rifà il login, quindi se il primo non entra gli altri
  // non possono passare. Così si fermano subito invece di scadere uno a uno.
  test.describe.configure({ mode: "serial" });

  test.skip(
    missingCredentials,
    "E2E_USER_EMAIL/E2E_USER_PASSWORD non configurati per smoke test.",
  );

  test.beforeEach(async ({ page }) => {
    await markNewsSeen(page);
  });

  test("login e navigazione agenda/allievi/pagamenti @smoke", async ({ page }, testInfo) => {
    test.setTimeout(180_000);
    const emailInput = page.locator('input[name="email"], input[type="email"]');
    const passwordInput = page.locator('input[name="password"], input[type="password"]');

    await page.goto("/it/sign-in", { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle").catch(() => undefined);
    const hasEmailOnLocalizedSignIn = await emailInput
      .first()
      .isVisible({ timeout: 5000 })
      .catch(() => false);

    if (!hasEmailOnLocalizedSignIn) {
      await page.goto("/sign-in", { waitUntil: "domcontentloaded" });
      await page.waitForLoadState("networkidle").catch(() => undefined);
    }

    const emailVisible = await emailInput.first().isVisible({ timeout: 60000 }).catch(() => false);
    const passwordVisible = await passwordInput
      .first()
      .isVisible({ timeout: 60000 })
      .catch(() => false);

    if (!emailVisible || !passwordVisible) {
      await testInfo.attach("login-debug", {
        contentType: "application/json",
        body: Buffer.from(
          JSON.stringify(
            {
              url: page.url(),
              title: await page.title().catch(() => null),
              hiddenEmailCount: await page.locator('[hidden] input[name="email"]').count(),
              visibleEmailCount: await page.locator('input[name="email"]').count(),
            },
            null,
            2,
          ),
        ),
      });
      test.skip(true, "Login form non interattivo nello staging target (likely hydration issue).");
    }

    await expect(emailInput.first()).toBeVisible({ timeout: 5000 });
    await expect(passwordInput.first()).toBeVisible({ timeout: 5000 });
    await emailInput.first().fill(userEmail!);
    await passwordInput.first().fill(userPassword!);
    await page.getByRole("button", { name: /accedi|sign in|login/i }).first().click();
    await page.waitForURL((url) => !url.pathname.includes("sign-in"), { timeout: LOGIN_TIMEOUT_MS });
    await enterSchoolIfAsked(page);

    // Redesign 2026-07: la Dashboard è stata ritirata — la landing è l'Agenda.
    await page.goto("/it/user/autoscuole");
    await expect(page.getByTestId("autoscuole-agenda-page").first()).toBeVisible({ timeout: 60000 });

    await page.goto("/it/user/autoscuole?tab=agenda");
    await expect(page.getByTestId("autoscuole-agenda-page").first()).toBeVisible();

    // REG-780: la vecchia pagina Pagamenti porta a Impostazioni → Crediti e annullamenti.
    await page.goto("/it/user/autoscuole?tab=payments");
    await page.waitForURL(/tab=settings&pane=bookings&sub=crediti/, { timeout: 60000 });
    await expect(page.getByText("Preavviso per annullare")).toBeVisible({ timeout: 60000 });
  });

  test("allievi: lista, dettaglio panel e cancellazioni tardive @smoke", async ({ page }) => {
    test.setTimeout(180_000);
    const emailInput = page.locator('input[name="email"], input[type="email"]');
    const passwordInput = page.locator('input[name="password"], input[type="password"]');

    await page.goto("/it/sign-in", { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle").catch(() => undefined);
    await emailInput.first().fill(userEmail!);
    await passwordInput.first().fill(userPassword!);
    await page.getByRole("button", { name: /accedi|sign in|login/i }).first().click();
    await page.waitForURL((url) => !url.pathname.includes("sign-in"), { timeout: LOGIN_TIMEOUT_MS });
    await enterSchoolIfAsked(page);

    await page.goto("/it/user/autoscuole?tab=students");
    await expect(page.getByTestId("autoscuole-students-page").first()).toBeVisible({ timeout: 60000 });
    await expect(page.getByTestId("autoscuole-students-page")).toHaveCount(1, { timeout: 30000 });

    // Tab a pillola Pratica visibile con conteggio
    await expect(page.getByRole("tab", { name: /Pratica/ })).toBeVisible({ timeout: 30000 });

    // Apertura detail panel dal primo Dettaglio (se ci sono allievi)
    const firstDetail = page.getByRole("button", { name: "Dettaglio" }).first();
    if (await firstDetail.isVisible({ timeout: 10000 }).catch(() => false)) {
      await firstDetail.click();
      const panel = page.getByTestId("student-detail-panel");
      await expect(panel).toBeVisible();
      await expect(panel.getByText("Contatti e accesso")).toBeVisible({ timeout: 20000 });
      // Tab Guide del panel
      await panel.getByRole("tab", { name: "Guide", exact: true }).click();
      await page.keyboard.press("Escape");
      await expect(panel).not.toBeVisible();
    }

    // Sotto-tab Cancellazioni tardive
    await page.getByRole("tab", { name: /Cancellazioni tardive/ }).click();
    await expect(
      page
        .getByText(/Nessuna cancellazione tardiva|Addebita/)
        .first(),
    ).toBeVisible({ timeout: 30000 });
  });

  test("utenti: lista, filtro ruoli e detail panel @smoke", async ({ page }) => {
    test.setTimeout(180_000);
    const emailInput = page.locator('input[name="email"], input[type="email"]');
    const passwordInput = page.locator('input[name="password"], input[type="password"]');

    await page.goto("/it/sign-in", { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle").catch(() => undefined);
    await emailInput.first().fill(userEmail!);
    await passwordInput.first().fill(userPassword!);
    await page.getByRole("button", { name: /accedi|sign in|login/i }).first().click();
    await page.waitForURL((url) => !url.pathname.includes("sign-in"), { timeout: LOGIN_TIMEOUT_MS });
    await enterSchoolIfAsked(page);

    await page.goto("/it/admin/users");
    // .first(): in dev, durante la transizione di route, Next monta per un
    // istante il DOM doppio → lo strict mode vedrebbe 2 nodi e fallirebbe.
    await expect(page.getByTestId("admin-users-page").first()).toBeVisible({ timeout: 60000 });
    await expect(page.getByText(/Sono registrati in autoscuola/).first()).toBeVisible({
      timeout: 30000,
    });
    // Lascia esaurire la transizione: il nodo doppio sparisce e i click
    // successivi colpiscono l'albero definitivo.
    await expect(page.getByTestId("admin-users-page")).toHaveCount(1, { timeout: 30000 });

    // Filtro ruoli
    await page.getByRole("button", { name: "Filtri" }).click();
    await page.getByRole("menuitem", { name: "Allievo" }).click();
    await page.waitForURL(/role=STUDENT/, { timeout: 30000 });

    // Detail panel dal primo Dettaglio (se ci sono utenti)
    const firstDetail = page.getByRole("button", { name: "Dettaglio" }).first();
    if (await firstDetail.isVisible({ timeout: 10000 }).catch(() => false)) {
      await firstDetail.click();
      const panel = page.getByTestId("user-detail-panel");
      await expect(panel).toBeVisible();
      // La scheda utente apre su «Anagrafica» (o «Invito in attesa» per chi non ha ancora accettato).
      await expect(panel.getByText(/^(Anagrafica|Invito in attesa)$/).first()).toBeVisible({ timeout: 20000 });
      await page.keyboard.press("Escape");
      await expect(panel).not.toBeVisible();
    }
  });

  test("area personale e centro assistenza @smoke", async ({ page }) => {
    test.setTimeout(180_000);
    const emailInput = page.locator('input[name="email"], input[type="email"]');
    const passwordInput = page.locator('input[name="password"], input[type="password"]');

    await page.goto("/it/sign-in", { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle").catch(() => undefined);
    await emailInput.first().fill(userEmail!);
    await passwordInput.first().fill(userPassword!);
    await page.getByRole("button", { name: /accedi|sign in|login/i }).first().click();
    await page.waitForURL((url) => !url.pathname.includes("sign-in"), { timeout: LOGIN_TIMEOUT_MS });
    await enterSchoolIfAsked(page);

    // Area personale: overlay + navigazione pane
    await page.goto("/it/user/autoscuole/area-personale");
    await expect(page.getByTestId("autoscuole-area-personale-page").first()).toBeVisible({ timeout: 60000 });
    await expect(page.getByTestId("autoscuole-area-personale-page")).toHaveCount(1, { timeout: 30000 });
    await page.getByRole("button", { name: "Contratto e fattura" }).click();
    // Indipendente dai dati: la sezione Fatture c'è sia vuota che popolata.
    await expect(page.getByRole("heading", { name: "Contratto e fattura" })).toBeVisible();
    await expect(page.getByText("Fatture", { exact: true })).toBeVisible();

    // Centro assistenza (mock): chat con messaggio di benvenuto
    await page.goto("/it/user/autoscuole/assistenza");
    await expect(page.getByTestId("autoscuole-assistenza-page").first()).toBeVisible({ timeout: 60000 });
    await expect(page.getByTestId("autoscuole-assistenza-page")).toHaveCount(1, { timeout: 30000 });
    await expect(page.getByText("Ciao! Qui parli direttamente").first()).toBeVisible();
  });

  test("segretaria: pagina e pannello impostazioni @smoke", async ({ page }) => {
    test.setTimeout(180_000);
    const emailInput = page.locator('input[name="email"], input[type="email"]');
    const passwordInput = page.locator('input[name="password"], input[type="password"]');

    await page.goto("/it/sign-in", { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle").catch(() => undefined);
    await emailInput.first().fill(userEmail!);
    await passwordInput.first().fill(userPassword!);
    await page.getByRole("button", { name: /accedi|sign in|login/i }).first().click();
    await page.waitForURL((url) => !url.pathname.includes("sign-in"), { timeout: LOGIN_TIMEOUT_MS });
    await enterSchoolIfAsked(page);

    await page.goto("/it/user/autoscuole/voice");
    await expect(page.getByTestId("autoscuole-voice-page").first()).toBeVisible({ timeout: 60000 });
    await expect(page.getByTestId("autoscuole-voice-page")).toHaveCount(1, { timeout: 30000 });

    // La feature può essere attiva o meno sull'ambiente target
    // Spenta: la pagina invita ad attivarla («Richiedi attivazione»).
    const featureOff = page.getByRole("button", { name: "Richiedi attivazione" });
    const callbacks = page.getByText("Chiamate in sospeso");
    await expect(featureOff.or(callbacks).first()).toBeVisible({ timeout: 60000 });

    if (await callbacks.isVisible().catch(() => false)) {
      // Impostazioni segretaria: pane dedicato nell'overlay Impostazioni
      await page.getByRole("button", { name: "Impostazioni" }).click();
      const pane = page.getByTestId("voice-settings-pane");
      await expect(pane).toBeVisible({ timeout: 60000 });

      // Linea attiva (sub-tabs) o onboarding di attivazione
      const subTabs = pane.getByRole("button", { name: "Comportamento ed azioni" });
      const onboarding = pane.getByText("Linea Telefonica");
      await expect(subTabs.or(onboarding).first()).toBeVisible({ timeout: 60000 });

      if (await subTabs.isVisible().catch(() => false)) {
        await expect(pane.getByText("Numero della segretaria")).toBeVisible();
        await subTabs.click();
        await expect(pane.getByText("Azioni consentite")).toBeVisible({ timeout: 10000 });
        await pane.getByRole("button", { name: "Orari e registrazioni" }).click();
        await expect(pane.getByText("Giorni attivi")).toBeVisible({ timeout: 10000 });
      }
    }
  });

  test("impostazioni: prenotazioni e allievi con sub-tab @smoke", async ({ page }) => {
    test.setTimeout(180_000);
    const emailInput = page.locator('input[name="email"], input[type="email"]');
    const passwordInput = page.locator('input[name="password"], input[type="password"]');

    await page.goto("/it/sign-in", { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle").catch(() => undefined);
    await emailInput.first().fill(userEmail!);
    await passwordInput.first().fill(userPassword!);
    await page.getByRole("button", { name: /accedi|sign in|login/i }).first().click();
    await page.waitForURL((url) => !url.pathname.includes("sign-in"), { timeout: LOGIN_TIMEOUT_MS });
    await enterSchoolIfAsked(page);

    // Il vecchio deep-link pane=students deve atterrare sul pane unificato
    await page.goto("/it/user/autoscuole?tab=settings&pane=students");
    const pane = page.getByTestId("bookings-pane");
    await expect(pane).toBeVisible({ timeout: 60000 });

    // Sub-tab Generali (default): motore prenotazioni
    await expect(pane.getByText("Chi può prenotare dall'app")).toBeVisible();
    await expect(pane.getByText("Durata prenotazione allievo")).toBeVisible();

    // Sub-tab Limiti
    await pane.getByRole("tab", { name: "Limiti", exact: true }).click();
    await expect(pane.getByText("Stop alle prenotazioni last-minute")).toBeVisible();
    await expect(pane.getByText("Massimo di guide a settimana")).toBeVisible();

    // Sub-tab Guide
    await pane.getByRole("tab", { name: "Guide", exact: true }).click();
    await expect(pane.getByText("Consenti scambi tra allievi")).toBeVisible();
    await expect(pane.getByText("Attiva guide di gruppo")).toBeVisible();

    // Sub-tab App allievi ("Notifica slot disponibili domani" è migrata nel
    // pane Promemoria e notifiche — verificata più sotto)
    await pane.getByRole("tab", { name: "App allievi", exact: true }).click();
    await expect(pane.getByText("Mostra note nell'app allievi")).toBeVisible();
    await expect(pane.getByText("Consenti scelta istruttore")).toBeVisible();

    // Sub-tab Crediti e annullamenti (REG-780: niente prezzi, auto-save)
    await pane.getByRole("tab", { name: "Crediti e annullamenti", exact: true }).click();
    await expect(pane.getByText("Crediti guida", { exact: true })).toBeVisible({ timeout: 20000 });
    await expect(pane.getByText("Preavviso per annullare")).toBeVisible();
    await expect(pane.getByText("Prezzi guida")).toHaveCount(0);

    // Tutte le impostazioni sono auto-save: la CTA "Salva configurazione" non esiste più
    await expect(pane.getByRole("button", { name: "Salva configurazione" })).toHaveCount(0);

    // ── Auto-save REALE (regressioni: patch singolo campo rifiutato dal backend) ──
    const expectNoSaveError = async () => {
      // le due bocciature note della server action updateAutoscuolaSettings
      await expect(page.getByText("Nessuna impostazione da aggiornare.")).toHaveCount(0);
      await expect(page.getByText(/Seleziona la modalità prenotazione istruttore/)).toHaveCount(0);
      await expect(page.getByText("Impossibile salvare l'impostazione.")).toHaveCount(0);
    };

    await pane.getByRole("tab", { name: "Generali", exact: true }).click();

    // 1) "Chi può prenotare dall'app": il backend pretende instructorBookingMode
    //    insieme a instructors/both — il patch deve allegarlo da solo.
    const actorsTrigger = pane.getByRole("combobox").first();
    const originalActors = ((await actorsTrigger.textContent()) ?? "").trim();
    const flipTo = originalActors === "Entrambi" ? "Solo allievi" : "Entrambi";
    await actorsTrigger.click();
    await page.getByRole("option", { name: flipTo, exact: true }).click();
    await page.waitForTimeout(2500);
    await expectNoSaveError();
    await actorsTrigger.click();
    await page.getByRole("option", { name: originalActors, exact: true }).click();
    await page.waitForTimeout(2500);
    await expectNoSaveError();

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

  test("impostazioni: istruttori lista + hub Gestisci @smoke", async ({ page }) => {
    test.setTimeout(180_000);
    const emailInput = page.locator('input[name="email"], input[type="email"]');
    const passwordInput = page.locator('input[name="password"], input[type="password"]');

    await page.goto("/it/sign-in", { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle").catch(() => undefined);
    await emailInput.first().fill(userEmail!);
    await passwordInput.first().fill(userPassword!);
    await page.getByRole("button", { name: /accedi|sign in|login/i }).first().click();
    await page.waitForURL((url) => !url.pathname.includes("sign-in"), { timeout: LOGIN_TIMEOUT_MS });
    await enterSchoolIfAsked(page);

    await page.goto("/it/user/autoscuole?tab=settings&pane=instructors");
    const pane = page.getByTestId("instructors-pane");
    await expect(pane).toBeVisible({ timeout: 60000 });

    // Lista flat: riga istruttore con Gestisci + riga Invita istruttore
    const gestisci = pane.getByRole("button", { name: "Gestisci" }).first();
    await expect(gestisci).toBeVisible({ timeout: 30000 });
    await expect(pane.getByText("Aggiungi istruttore")).toBeVisible();

    // Hub Gestisci: tab Disponibilità (default), Malattia, Gestione autonoma
    await gestisci.click();
    await expect(pane.getByText("Modalità disponibilità")).toBeVisible({ timeout: 20000 });
    await expect(pane.getByText("Tipo di pianificazione")).toBeVisible();
    // Settimana tipo: switch orari condivisi ⇄ orari indipendenti per giorno
    await expect(pane.getByText("Orari diversi per giorno")).toBeVisible();

    await pane.getByRole("tab", { name: "Malattia", exact: true }).click();
    await expect(pane.getByRole("button", { name: "Aggiungi assenza" })).toBeVisible();

    await pane.getByRole("tab", { name: "Gestione autonoma", exact: true }).click();
    await expect(pane.getByText("Orario di lavoro")).toBeVisible();
    await expect(pane.getByText("Modalità autonoma")).toBeVisible();

    // Back alla lista
    await pane.getByRole("button", { name: "Istruttori", exact: true }).click();
    await expect(pane.getByRole("button", { name: "Gestisci" }).first()).toBeVisible();
  });
});
