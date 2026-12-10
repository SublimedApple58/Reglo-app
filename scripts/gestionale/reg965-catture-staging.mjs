/**
 * REG-965 — verifica e catture su staging (`staging.reglo.it`, «Autoscuola
 * Reglo»). Sull'allievo di prova «Test REG422» SCRIVE due cose vere, per
 * provare ciò che in locale non si vede (limite di Vercel, bucket di staging):
 * il fronte del documento d'identità (immagine finta) e la residenza.
 *
 *   node scripts/gestionale/reg965-catture-staging.mjs [passo…]
 */
import { chromium } from "@playwright/test";
import fs from "node:fs";

const BASE = "https://staging.reglo.it";
const COMPANY = "655e408a-72f4-4595-839b-9b92b1170d9e";
const TEST = "11438d06-563d-4b0e-bc49-8c8814ac06c8"; // Test REG422
const OUT = "/tmp/hiro-anteprime/reg-965/staging/raw";
const SAMPLE = "/tmp/hiro-anteprime/reg-965/raw/documento-finto.jpg";
const row = fs.readFileSync("docs/STAGING.md", "utf8").split("\n").find((l) => l.startsWith("|") && l.includes("titolare@reglo.it"));
const PASSWORD = row.split("|")[3].trim().replace(/`/g, "");
fs.mkdirSync(OUT, { recursive: true });

const only = new Set(process.argv.slice(2));
const want = (name) => only.size === 0 || only.has(name);
const browser = await chromium.launch({ channel: "chrome", headless: true });

async function session(viewport) {
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: 2,
    locale: "it-IT",
    extraHTTPHeaders: { "x-reglo-company-id": COMPANY },
  });
  await context.addInitScript(() => {
    try {
      window.localStorage.setItem("reglo-news-seen:agenda-pausa-2026-07", "1");
    } catch {}
  });
  const page = await context.newPage();
  const csrf = await (await page.request.get(`${BASE}/api/auth/csrf`)).json();
  await page.request.post(`${BASE}/api/auth/callback/credentials`, {
    form: { csrfToken: csrf.csrfToken, email: "titolare@reglo.it", password: PASSWORD, callbackUrl: `${BASE}/it/user/autoscuole`, json: "true" },
  });
  page.on("pageerror", (e) => console.log("  [pageerror]", e.message.slice(0, 200)));
  page.on("response", async (response) => {
    const url = response.url();
    if (!/\/api\/students\//.test(url) || response.request().method() === "GET" || response.ok()) return;
    console.log(`  [${response.status()}] ${response.request().method()} ${url.replace(BASE, "").slice(0, 90)} ${(await response.text().catch(() => "")).slice(0, 160)}`);
  });
  return { context, page };
}
const shot = async (target, name) => {
  await target.screenshot({ path: `${OUT}/${name}.png`, animations: "disabled" });
  console.log(`  ${name}.png`);
};
async function openFascicolo(page, id) {
  await page.goto(`${BASE}/it/user/autoscuole?tab=students&student=${id}&pane=fascicolo`, { waitUntil: "domcontentloaded" });
  await page.getByTestId("student-fascicolo").waitFor({ timeout: 120_000 });
  await page.waitForTimeout(1500);
}
async function openRow(page, id) {
  await page.getByTestId(`fascicolo-row-${id}`).click();
  const dialog = page.getByTestId("fascicolo-entry-dialog");
  await dialog.waitFor();
  await page.waitForTimeout(1200);
  return dialog;
}
const rowText = async (page, id) => (await page.getByTestId(`fascicolo-row-${id}`).innerText()).replace(/\s+/g, " ").trim();
async function rowSays(page, id, pattern) {
  for (let i = 0; i < 60; i++) {
    if (pattern.test(await rowText(page, id))) return true;
    await page.waitForTimeout(500);
  }
  return false;
}
async function save(page, dialog) {
  await dialog.getByTestId("fascicolo-entry-confirm").click();
  await dialog.waitFor({ state: "hidden", timeout: 90_000 });
}
async function pick(page, dialog, slot) {
  const add = dialog.getByTestId(`fascicolo-upload-add-${slot}`);
  const button = (await add.count()) ? add : dialog.getByTestId(`fascicolo-upload-replace-${slot}`);
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), button.click()]);
  await chooser.setFiles(SAMPLE);
  await page.waitForTimeout(900);
}
const N = String(10 + Math.floor(Math.random() * 89));

/* ---------------------------------------------------------------- desktop */
if (want("desktop")) {
  const { context, page } = await session({ width: 1280, height: 800 });
  await openFascicolo(page, TEST);
  await shot(page.getByTestId("student-detail-panel"), "s1-via-spento");

  // Documento d'identità: carica il fronte (vero, immagine finta) e salva.
  let dialog = await openRow(page, "identity");
  await shot(dialog, "s2-carica");
  await pick(page, dialog, "front");
  const inputs = dialog.locator('input:not([type="file"])');
  await inputs.nth(2).fill(`CA000${N}ZZ`);
  await inputs.nth(3).fill("10/03/2031");
  await shot(dialog, "s3-scelta-sostituisci");
  await save(page, dialog);
  const identityOk = await rowSays(page, "identity", new RegExp(`CA000${N}ZZ`));
  console.log(`${identityOk ? "OK " : "NO "} documento caricato su staging — ${await rowText(page, "identity")}`);

  // Residenza: compila e salva.
  dialog = await openRow(page, "residence");
  let fields = dialog.locator("input");
  await fields.nth(0).fill("");
  await fields.nth(0).pressSequentially("Bolog", { delay: 40 });
  await dialog.getByRole("option").first().waitFor({ timeout: 20_000 });
  await dialog.getByRole("option").first().dispatchEvent("mousedown");
  await fields.nth(1).fill("Via");
  await fields.nth(2).fill("Indipendenza");
  await fields.nth(3).fill(N);
  await fields.nth(4).fill("40121");
  await dialog.getByText("Residenza").first().click();
  await page.waitForTimeout(400);
  await shot(dialog, "s4-residenza");
  await save(page, dialog);
  const residenceOk = await rowSays(page, "residence", new RegExp(`Indipendenza ${N},`));
  console.log(`${residenceOk ? "OK " : "NO "} residenza salvata su staging — ${await rowText(page, "residence")}`);

  // Anagrafica e certificato: solo aperti, niente scritto.
  dialog = await openRow(page, "name");
  await shot(dialog, "s5-anagrafica");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(600);
  dialog = await openRow(page, "medical");
  await shot(dialog, "s6-certificato");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(600);
  await shot(page.getByTestId("student-detail-panel"), "s7-dopo");
  await context.close();
}

/* ----------------------------------------------------------------- 390 px */
if (want("mobile")) {
  const { context, page } = await session({ width: 390, height: 844 });
  await openFascicolo(page, TEST);
  // Residenza: un campo cambiato, «Salva» nel piede fisso. Non si salva.
  let dialog = await openRow(page, "residence");
  await dialog.locator("input").nth(3).fill("12");
  await dialog.getByText("Residenza").first().click();
  await page.waitForTimeout(500);
  await shot(page, "m1-residenza-piede");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(600);
  // Documento: immagine scelta, non salvata.
  dialog = await openRow(page, "identity");
  await pick(page, dialog, "front");
  await shot(page, "m2-documento-piede");
  await context.close();
}

/* ------------------------------------------------------------ da fare oggi */
if (want("todo")) {
  const { context, page } = await session({ width: 1280, height: 800 });
  await page.goto(`${BASE}/it/user/autoscuole?tab=students`, { waitUntil: "domcontentloaded" });
  await page.getByTestId("students-view-tabs").getByText(/Da fare oggi/).click();
  await page.getByTestId("fascicolo-todo").waitFor({ timeout: 120_000 });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${OUT}/s8-da-fare-oggi.png`, fullPage: true, animations: "disabled" });
  console.log("  s8-da-fare-oggi.png");
  await context.close();
}
await browser.close();
