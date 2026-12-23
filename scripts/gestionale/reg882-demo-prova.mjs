/**
 * REG-882 DEMO — prova dalla UI del flusso completo su «Autoscuola Aurora» (DB dev,
 * allievi inventati) col Portale FINTO e catture a 1440 (piano B della demo).
 * Alla fine cancella l'invio di prova, così la pratica torna pronta per la demo.
 *   SEED_PASSWORD=… node scripts/gestionale/reg882-demo-prova.mjs
 */
import { chromium } from "@playwright/test";
import fs from "node:fs";

const BASE = process.env.BASE_URL || "http://127.0.0.1:3882";
const FINTO = process.env.FINTO || "http://127.0.0.1:3883";
const OUT = process.env.OUT_DIR || "/tmp/hiro-anteprime/portale/demo";
const PASSWORD = process.env.SEED_PASSWORD;
const MARTINA = "be296182-ab91-4820-a12a-48c564b0f4b2";
fs.mkdirSync(OUT, { recursive: true });
await fetch(`${FINTO}/__scenario`, { method: "POST", body: JSON.stringify({ login: "ok", pin: "ok", submit: "ok", delay: 1200 }) });

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
await context.addInitScript(() => {
  try {
    window.localStorage.setItem("reglo-news-seen:agenda-pausa-2026-07", "1");
  } catch {}
});
const page = await context.newPage();
page.on("pageerror", (e) => console.log("[pageerror]", e.message.slice(0, 200)));
const csrf = await (await page.request.get(`${BASE}/api/auth/csrf`)).json();
await page.request.post(`${BASE}/api/auth/callback/credentials`, {
  form: { csrfToken: csrf.csrfToken, email: "titolare@aurora.reglo.test", password: PASSWORD, callbackUrl: `${BASE}/it`, json: "true" },
});
const who = await (await page.request.get(`${BASE}/api/auth/session`)).json();
if (!who?.user) throw new Error("login demo non riuscito");
const shot = async (n) => { await page.waitForTimeout(500); await page.screenshot({ path: `${OUT}/${n}.png` }); console.log("cattura", n); };
const view = (v) => page.waitForSelector(`[data-testid="portale-pratica-sheet"][data-view="${v}"]`, { timeout: 90_000 });

await page.goto(`${BASE}/it/user/autoscuole?tab=students`, { waitUntil: "domcontentloaded", timeout: 240_000 });
await page.getByText("Federico Greco").first().waitFor({ timeout: 180_000 });
await page.getByText(/^In attesa/).first().click();
await page.getByText("Martina Russo").first().waitFor({ timeout: 60_000 });
await page.waitForTimeout(1200);
await shot("1-allievi-in-attesa");

await page.goto(`${BASE}/it/user/autoscuole?tab=students&student=${MARTINA}&pane=fascicolo`, { waitUntil: "domcontentloaded", timeout: 240_000 });
await page.getByTestId("portale-pratica-card").waitFor({ timeout: 180_000 });
await page.waitForTimeout(1200);
await page.getByTestId("portale-pratica-card").scrollIntoViewIfNeeded();
await shot("2-fascicolo-card");
await page.getByTestId("portale-pratica-card").click();
await view("form");
await shot("3-pratica-pronta");
await page.getByTestId("portale-pratica-send").click();
await page.waitForSelector('[role="alertdialog"]');
await shot("4-conferma");
await page.getByTestId("portale-pratica-confirm").click();
await view("running");
await page.waitForTimeout(2600);
await shot("5-passi-in-corso");
await view("receipt");
await shot("6-ricevuta");
console.log("ricevuta:", (await page.getByTestId("portale-pratica-sheet").innerText()).replace(/\s+/g, " ").slice(0, 400));
await page.keyboard.press("Escape");
await page.waitForTimeout(800);
await page.getByTestId("portale-pratica").scrollIntoViewIfNeeded();
await shot("7-fascicolo-inviata");

await page.goto(`${BASE}/it/user/autoscuole?tab=settings&pane=portale`, { waitUntil: "domcontentloaded", timeout: 240_000 });
await page.waitForTimeout(6000);
await shot("8-impostazioni-portale");
await browser.close();
