/**
 * REG-865 — catture della scheda «Fascicolo», della finestra del documento e
 * di «Da fare oggi» sull'autoscuola di prova del DB dev (`reg865-dati-prova.ts`).
 *
 *   SEED_PASSWORD=… BASE_URL=http://127.0.0.1:3637 node scripts/gestionale/reg865-catture.mjs [passo…]
 *
 * Usa il Chrome installato (channel "chrome"): niente download di browser.
 */
import { chromium } from "@playwright/test";
import fs from "node:fs";

const BASE = process.env.BASE_URL || "http://127.0.0.1:3637";
const OUT = process.env.OUT_DIR || "/tmp/hiro-anteprime/reg-865/raw";
const EMAIL = "titolare.fascicolo@reglo.test";
const PASSWORD = process.env.SEED_PASSWORD;
if (!PASSWORD) throw new Error("SEED_PASSWORD mancante");
fs.mkdirSync(OUT, { recursive: true });

const only = new Set(process.argv.slice(2));
const want = (name) => only.size === 0 || only.has(name);

const browser = await chromium.launch({ channel: "chrome", headless: true });

async function session(viewport) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 2, locale: "it-IT" });
  await context.addInitScript(() => {
    try {
      window.localStorage.setItem("reglo-news-seen:agenda-pausa-2026-07", "1");
    } catch {}
  });
  const page = await context.newPage();
  const csrf = await (await page.request.get(`${BASE}/api/auth/csrf`)).json();
  await page.request.post(`${BASE}/api/auth/callback/credentials`, {
    form: { csrfToken: csrf.csrfToken, email: EMAIL, password: PASSWORD, callbackUrl: `${BASE}/it/user/autoscuole`, json: "true" },
  });
  return { context, page };
}

const settle = (page, ms = 450) => page.waitForTimeout(ms);
const shot = async (target, name) => {
  await target.screenshot({ path: `${OUT}/${name}.png`, animations: "disabled" });
  console.log(`  ${name}.png`);
};

async function openStudents(page) {
  await page.goto(`${BASE}/it/user/autoscuole/students`, { waitUntil: "domcontentloaded" });
  await page.getByTestId("autoscuole-students-page").waitFor({ timeout: 120_000 });
  await page.getByTestId("students-view-tabs").waitFor({ timeout: 60_000 });
}

/** Id degli allievi di prova: `pnpm db:dev:query` → `allievi.json` (slug → id). */
const STUDENTS = JSON.parse(fs.readFileSync(process.env.STUDENTS_JSON || `${OUT}/allievi.json`, "utf8"));

async function openFascicolo(page, slug) {
  // La pagina apre da sé il dettaglio e la scheda indicati nell'indirizzo.
  await page.goto(`${BASE}/it/user/autoscuole?tab=students&student=${STUDENTS[slug]}&pane=fascicolo`, {
    waitUntil: "domcontentloaded",
  });
  await page.getByTestId("student-detail-panel").waitFor({ timeout: 120_000 });
  await page.getByTestId("student-fascicolo").waitFor({ timeout: 60_000 });
  await settle(page, 1200);
}

/* ---------------------------------------------------------------- desktop */
if (want("desktop") || only.size === 0 || [...only].some((n) => !["mobile"].includes(n))) {
  const { context, page } = await session({ width: 1280, height: 800 });
  page.on("pageerror", (e) => console.log("  [pageerror]", e.message.slice(0, 200)));
  page.on("console", (m) => m.type() === "error" && console.log("  [console]", m.text().slice(0, 200)));
  await openStudents(page);

  if (want("lista")) {
    await settle(page, 800);
    await shot(page, "d00-allievi-tutti");
  }
  if (want("todo")) {
    await page.getByTestId("students-view-todo").click();
    await page.getByTestId("fascicolo-todo").waitFor({ timeout: 60_000 });
    await settle(page, 900);
    await page.screenshot({ path: `${OUT}/d04-da-fare-oggi.png`, fullPage: true, animations: "disabled" });
    console.log("  d04-da-fare-oggi.png");
  }
  if (want("sara")) {
    await openFascicolo(page, "sara");
    await shot(page, "d01-fascicolo-da-confermare");
    await shot(page.getByTestId("student-detail-panel"), "d01-fascicolo-da-confermare-pannello");
    await page.getByTestId("fascicolo-lead-cta").click();
    await page.getByTestId("fascicolo-entry-dialog").waitFor();
    await settle(page, 900);
    await shot(page, "d03-documento-accanto");
    await shot(page.getByTestId("fascicolo-entry-dialog"), "d03-documento-accanto-finestra");
    await page.getByTestId("fascicolo-entry-redo-open").click();
    await settle(page, 500);
    await shot(page.getByTestId("fascicolo-entry-dialog"), "d03b-chiedi-di-rifare");
    await page.keyboard.press("Escape");
    await settle(page);
  }
  if (want("stati")) {
    for (const [name, file] of [
      ["luca", "d02-fascicolo-completo-via"],
      ["elena", "d02b-fascicolo-via-manca"],
      ["omar", "d02c-fascicolo-piu-voci"],
      ["giulia", "d02d-fascicolo-completo"],
    ]) {
      await openFascicolo(page, name);
      await shot(page.getByTestId("student-detail-panel"), file);
    }
  }
  if (want("rifare")) {
    // «Chiedi di rifare» sulla foto di Omar: motivi, voce rimandata, poi si annulla (i dati tornano com'erano).
    await openFascicolo(page, "omar");
    await page.getByTestId("fascicolo-row-photo").click();
    await page.getByTestId("fascicolo-entry-dialog").waitFor();
    await settle(page, 900);
    await shot(page.getByTestId("fascicolo-entry-dialog"), "d05-foto-da-verificare");
    await page.getByTestId("fascicolo-entry-redo-open").click();
    await settle(page, 600);
    await page.getByText("Il viso non si vede bene").click();
    await page.getByText("Occhiali scuri o cappello").click();
    await page.locator("textarea").fill("Senza occhiali da sole, grazie.");
    await settle(page, 300);
    await shot(page.getByTestId("fascicolo-entry-dialog"), "d06-chiedi-di-rifare");
    await page.getByTestId("fascicolo-redo-send").click();
    await page.getByTestId("fascicolo-entry-dialog").waitFor({ state: "hidden" });
    await settle(page, 1500);
    await shot(page.getByTestId("student-detail-panel"), "d07-voce-da-rifare");
    await page.getByTestId("fascicolo-row-photo").click();
    await page.getByTestId("fascicolo-entry-dialog").waitFor();
    await settle(page, 900);
    await shot(page.getByTestId("fascicolo-entry-dialog"), "d08-in-attesa-dell-allievo");
    await page.keyboard.press("Escape");
    // Una voce rimandata su un fascicolo che era a posto: la card in alto dice che si aspetta l'allievo.
    await page.request.put(`${BASE}/api/students/${STUDENTS.giulia}/redo/identity`, {
      data: { reasons: ["back_missing"], note: null },
    });
    await openFascicolo(page, "giulia");
    await shot(page.getByTestId("student-detail-panel"), "d11-in-attesa-card");
    await page.goto(`${BASE}/it/user/autoscuole?tab=students`, { waitUntil: "domcontentloaded" });
    await page.getByTestId("students-view-todo").click();
    await page.getByTestId("fascicolo-todo-sent-back").waitFor({ timeout: 150_000 });
    await settle(page, 900);
    await page.screenshot({ path: `${OUT}/d12-da-fare-oggi-con-rimandate.png`, fullPage: true, animations: "disabled" });
    console.log("  d12-da-fare-oggi-con-rimandate.png");
    // Si rimette tutto com'era.
    await page.request.delete(`${BASE}/api/students/${STUDENTS.giulia}/redo/identity`);
    await page.request.delete(`${BASE}/api/students/${STUDENTS.omar}/redo/photo`);
  }
  if (want("via")) {
    await openFascicolo(page, "luca");
    await page.getByTestId("fascicolo-give-go").click();
    await page.getByTestId("give-go-dialog").waitFor();
    await settle(page, 700);
    await shot(page.getByTestId("give-go-dialog"), "d09-dai-il-via");
    await page.keyboard.press("Escape");
    await settle(page, 400);
    await page.goto(`${BASE}/it/user/autoscuole?tab=students`, { waitUntil: "domcontentloaded" });
    await page.getByTestId("students-view-tabs").waitFor({ timeout: 60_000 });
    await page.getByTestId("students-view-todo").click();
    await page.getByTestId("fascicolo-todo-ready").waitFor({ timeout: 90_000 });
    await page.getByTestId("fascicolo-todo-give-go").click();
    await page.getByTestId("give-go-dialog").waitFor();
    // La scelta della fase compare quando le impostazioni dell'autoscuola sono arrivate.
    await page.getByTestId("give-go-dialog").getByRole("tab", { name: "In attesa" }).waitFor({ timeout: 60_000 });
    await settle(page, 700);
    await shot(page.getByTestId("give-go-dialog"), "d10-dai-il-via-a-tutti");
    await page.keyboard.press("Escape");
  }
  if (want("spento")) {
    // Modulo spento (titolare delle fixture condivise): né schede né richieste del fascicolo.
    const off = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const p2 = await off.newPage();
    const calls = [];
    // Solo le chiamate ai dati: i file statici dell'app non contano.
    p2.on("request", (r) => r.url().includes("/api/") && /fascicolo|\/redo\//.test(r.url()) && calls.push(r.url()));
    const csrf = await (await p2.request.get(`${BASE}/api/auth/csrf`)).json();
    await p2.request.post(`${BASE}/api/auth/callback/credentials`, {
      form: { csrfToken: csrf.csrfToken, email: "titolare@reglo.it", password: PASSWORD, callbackUrl: `${BASE}/it/user/autoscuole`, json: "true" },
    });
    await p2.goto(`${BASE}/it/user/autoscuole?tab=students`, { waitUntil: "domcontentloaded" });
    await p2.getByTestId("autoscuole-students-page").waitFor({ timeout: 120_000 });
    await p2.waitForTimeout(6000);
    console.log(`  modulo spento → schede «Tutti / Da fare oggi»: ${await p2.getByTestId("students-view-tabs").count()} (atteso 0), scheda Fascicolo: ${await p2.getByRole("tab", { name: "Fascicolo" }).count()} (atteso 0), richieste al fascicolo: ${calls.length} (atteso 0) ${calls.join(" ")}`);
    await off.close();
  }
  await context.close();
}

/* ----------------------------------------------------------------- 390 px */
if (want("mobile")) {
  const { context, page } = await session({ width: 390, height: 844 });
  await openStudents(page);
  await page.getByTestId("students-view-todo").click();
  await page.getByTestId("fascicolo-todo").waitFor({ timeout: 150_000 });
  await settle(page, 900);
  await shot(page, "m05-da-fare-oggi-390");
  if (want("mobile")) {
    await openFascicolo(page, "sara");
    await shot(page, "m01-fascicolo-390");
    await page.getByTestId("fascicolo-lead-cta").click();
    await page.getByTestId("fascicolo-entry-dialog").waitFor();
    await settle(page, 1000);
    await shot(page, "m03-documento-390");
  }
  await context.close();
}

await browser.close();
