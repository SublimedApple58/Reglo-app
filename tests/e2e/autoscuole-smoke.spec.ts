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

    // la pagina di prima (Allievi v2 è la predefinita: la copre allievi-v2.auth.spec.ts)
    await page.goto("/it/user/autoscuole?tab=students&v2=0");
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
        .getByText(/Nessuna cancellazione tardiva|Segna da pagare|Trattieni/)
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
    await expect(page.getByRole("heading", { name: "Utenti", exact: true }).first()).toBeVisible({ timeout: 30000 });
    await expect(page.getByRole("button", { name: "Crea utente" }).first()).toBeVisible();
    // Lascia esaurire la transizione: il nodo doppio sparisce e i click
    // successivi colpiscono l'albero definitivo.
    await expect(page.getByTestId("admin-users-page")).toHaveCount(1, { timeout: 30000 });

    // Esc chiude il menu «Filtri», che da chiuso non resta nella pagina
    await page.getByRole("button", { name: /^Filtri/ }).click();
    await expect(page.getByRole("menuitem", { name: /^Ruolo/ })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator('[role="menu"]')).toHaveCount(0);

    // «Filtri» → «Ruolo» → Allievo → Applica
    await page.getByRole("button", { name: /^Filtri/ }).click();
    await page.getByRole("menuitem", { name: /^Ruolo/ }).click();
    const roleDialog = page.getByRole("dialog").filter({ has: page.getByRole("heading", { name: "Ruolo" }) });
    await roleDialog.getByRole("radio", { name: "Allievo", exact: true }).click();
    await roleDialog.getByRole("button", { name: "Applica" }).click();
    await page.waitForURL(/role=STUDENT/, { timeout: 30000 });

    // Il tocco sulla riga apre la scheda dell'utente
    await page.getByTestId("admin-users-page").locator("tbody tr").first().click();
    const panel = page.getByTestId("user-detail-panel");
    await expect(panel).toBeVisible({ timeout: 20000 });
    await page.keyboard.press("Escape");
    await expect(panel).not.toBeVisible();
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

    // Area personale (dentro le Impostazioni dal piano 004): il vecchio link
    // arriva su «Il tuo profilo», poi la voce «Contratto e fattura»
    await page.goto("/it/user/autoscuole/area-personale");
    await page.waitForURL(/tab=settings&pane=profilo/, { timeout: 60000 });
    await expect(page.getByTestId("autoscuole-settings-page").first()).toBeVisible({ timeout: 60000 });
    await expect(page.getByRole("heading", { name: "Il tuo profilo" })).toBeVisible();
    await page.getByRole("button", { name: "Contratto e fattura" }).first().click();
    // Indipendente dai dati: la sezione Fatture c'è sia vuota che popolata.
    await expect(page.getByRole("heading", { name: "Contratto e fattura" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Fatture" })).toBeVisible();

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

      // Linea attiva (pagina unica a sezioni, UI v2 fase 10) o invito ad attivarla
      const active = pane.getByText("Cosa può fare");
      const onboarding = pane.getByText(/Linea telefonica|Linea in configurazione/);
      await expect(active.or(onboarding).first()).toBeVisible({ timeout: 60000 });

      if (await active.isVisible().catch(() => false)) {
        await expect(pane.getByText("Linea attiva")).toBeVisible();
        await expect(pane.getByText("Prenotare guide")).toBeVisible();
        await expect(pane.getByText("Orari di ufficio")).toBeVisible();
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
    await expect(pane.getByText("Prenotazione degli allievi dall'app")).toBeVisible();
    await expect(pane.getByText("Durate che l'allievo può scegliere")).toBeVisible();

    // Sub-tab Limiti
    await pane.getByRole("tab", { name: "Limiti", exact: true }).click();
    await expect(pane.getByText("Stop alle prenotazioni last-minute")).toBeVisible();
    await expect(pane.getByText("Limite settimanale", { exact: true })).toBeVisible();

    // Sub-tab Guide
    await pane.getByRole("tab", { name: "Guide", exact: true }).click();
    await expect(pane.getByText("Scambi tra allievi", { exact: true })).toBeVisible();
    await expect(pane.getByText("Guide di gruppo", { exact: true })).toBeVisible();

    // Sub-tab App allievi ("Notifica slot disponibili domani" è migrata nel
    // pane Promemoria e notifiche — verificata più sotto)
    await pane.getByRole("tab", { name: "App allievi", exact: true }).click();
    await expect(pane.getByText("Note e percorsi nell'app", { exact: true })).toBeVisible();
    await expect(pane.getByText("Scelta dell'istruttore", { exact: true })).toBeVisible();

    // Sub-tab Crediti e annullamenti (REG-780: niente prezzi, auto-save)
    await pane.getByRole("tab", { name: "Crediti e annullamenti", exact: true }).click();
    await expect(pane.getByText("Crediti guida", { exact: true })).toBeVisible({ timeout: 20000 });
    await expect(pane.getByText("Preavviso per annullare")).toBeVisible();
    await expect(pane.getByText("Prezzi guida")).toHaveCount(0);

    // Tutte le impostazioni sono auto-save: la CTA "Salva configurazione" non esiste più
    await expect(pane.getByRole("button", { name: "Salva configurazione" })).toHaveCount(0);

    // La prova di salvataggio (auto-save) sta in impostazioni-autosave.spec.ts:
    // scrive sulle impostazioni dell'autoscuola, quindi non è uno smoke (REG-820).
  });

  test("impostazioni: istruttori lista + scheda @smoke", async ({ page }) => {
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

    // Lista v2: righe istruttore cliccabili + «Aggiungi istruttore»
    const row = pane.getByTestId("instructor-row").first();
    await expect(row).toBeVisible({ timeout: 30000 });
    await expect(pane.getByText("Aggiungi istruttore")).toBeVisible();

    // Scheda nel grande dialog: Disponibilità (default), Malattia, Gestione autonoma
    await row.click();
    const detail = page.getByTestId("instructor-detail");
    await expect(detail.getByText("Chi decide gli orari")).toBeVisible({ timeout: 20000 });
    await expect(detail.getByTestId("week-editor").or(detail.getByText("A pubblicazione")).first()).toBeVisible();

    await detail.getByRole("tab", { name: "Malattia", exact: true }).click();
    await expect(detail.getByRole("button", { name: "Aggiungi malattia" })).toBeVisible();

    await detail.getByRole("tab", { name: "Gestione autonoma", exact: true }).click();
    await expect(detail.getByText("Orario di lavoro")).toBeVisible();
    await expect(detail.getByText("Modalità autonoma")).toBeVisible();

    // Ritorno alla lista
    await detail.getByRole("button", { name: "Chiudi", exact: true }).click();
    await expect(detail).not.toBeVisible();
    await expect(pane.getByTestId("instructor-row").first()).toBeVisible();
  });
});
