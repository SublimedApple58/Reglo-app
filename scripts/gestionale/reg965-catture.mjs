/**
 * REG-965 — catture della finestra del documento con «Carica» e «Sostituisci»,
 * sull'autoscuola di prova del DB dev (`reg865-dati-prova.ts`).
 *
 *   BASE_URL=http://127.0.0.1:3637 node scripts/gestionale/reg965-catture.mjs
 *
 * Usa il Chrome installato (channel "chrome"). La password della titolare di
 * prova è quella dei dati di prova (`SEED_PASSWORD`, oppure letta da seed-e2e).
 */
import { chromium } from "@playwright/test";
import fs from "node:fs";

const BASE = process.env.BASE_URL || "http://127.0.0.1:3637";
const OUT = process.env.OUT_DIR || "/tmp/hiro-anteprime/reg-965/raw";
const STUDENTS = JSON.parse(fs.readFileSync(process.env.STUDENTS_JSON || "/tmp/hiro-anteprime/reg-865/raw/allievi.json", "utf8"));
const SAMPLE = process.env.SAMPLE_IMAGE || `${OUT}/documento-finto.jpg`;
const PASSWORD =
  process.env.SEED_PASSWORD || /E2E_SEED_PASSWORD \?\? *'([^']+)'/.exec(fs.readFileSync("scripts/seed-e2e.ts", "utf8"))?.[1];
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
  // Il DB dev ogni tanto non risponde al primo colpo: si riprova finché la sessione c'è.
  for (let attempt = 1; ; attempt++) {
    const csrf = await (await page.request.get(`${BASE}/api/auth/csrf`)).json();
    await page.request.post(`${BASE}/api/auth/callback/credentials`, {
      form: { csrfToken: csrf.csrfToken, email: "titolare.fascicolo@reglo.test", password: PASSWORD, callbackUrl: `${BASE}/it/user/autoscuole`, json: "true" },
    });
    const who = await (await page.request.get(`${BASE}/api/auth/session`)).json().catch(() => null);
    if (who?.user) break;
    if (attempt >= 4) throw new Error("Accesso di prova non riuscito");
    await page.waitForTimeout(3000);
  }
  page.on("pageerror", (e) => console.log("  [pageerror]", e.message.slice(0, 200)));
  return { context, page };
}

async function openEntry(page, slug, row) {
  await page.goto(`${BASE}/it/user/autoscuole?tab=students&student=${STUDENTS[slug]}&pane=fascicolo`, { waitUntil: "domcontentloaded" });
  await page.getByTestId("student-fascicolo").waitFor({ timeout: 180_000 });
  await page.getByTestId(`fascicolo-row-${row}`).click();
  const dialog = page.getByTestId("fascicolo-entry-dialog");
  await dialog.waitFor();
  await page.waitForTimeout(1400);
  return dialog;
}
const shot = async (target, name) => {
  await target.screenshot({ path: `${OUT}/${name}.png`, animations: "disabled" });
  console.log(`  ${name}.png`);
};

for (const [prefix, viewport] of [["d", { width: 1280, height: 800 }], ["m", { width: 390, height: 844 }]]) {
  const { context, page } = await session(viewport);
  const target = (dialog) => (prefix === "m" ? page : dialog);

  if (want("carica")) {
    // Documento che manca: «Carica il fronte».
    const dialog = await openEntry(page, "elena", "identity");
    await shot(target(dialog), `${prefix}1-carica`);
    // Immagine scelta: si vede subito, «Salva» in fondo. Non si salva.
    const [chooser] = await Promise.all([
      page.waitForEvent("filechooser"),
      dialog.getByTestId("fascicolo-upload-add-front").click(),
    ]);
    await chooser.setFiles(SAMPLE);
    await page.waitForTimeout(900);
    await shot(target(dialog), `${prefix}2-scelta`);
  }
  if (want("sostituisci")) {
    // Documento con il solo fronte: «Sostituisci» e il retro da aggiungere.
    const dialog = await openEntry(page, "omar", "identity");
    await shot(target(dialog), `${prefix}3-sostituisci`);
  }
  if (want("via")) {
    // Fascicolo incompleto: «Dai il via» spento, con il perché nella card.
    await page.goto(`${BASE}/it/user/autoscuole?tab=students&student=${STUDENTS.elena}&pane=fascicolo`, { waitUntil: "domcontentloaded" });
    await page.getByTestId("student-fascicolo").waitFor({ timeout: 180_000 });
    await page.waitForTimeout(1500);
    await shot(prefix === "m" ? page : page.getByTestId("student-detail-panel"), `${prefix}5-via-spento`);
  }
  if (want("todo")) {
    await page.goto(`${BASE}/it/user/autoscuole?tab=students`, { waitUntil: "domcontentloaded" });
    await page.getByTestId("students-view-tabs").getByText(/Da fare oggi/).click();
    await page.getByTestId("fascicolo-todo").waitFor({ timeout: 180_000 });
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `${OUT}/${prefix}6-da-fare-oggi.png`, fullPage: true, animations: "disabled" });
    console.log(`  ${prefix}6-da-fare-oggi.png`);
  }
  if (want("foto")) {
    const dialog = await openEntry(page, "luca", "photo");
    await shot(target(dialog), `${prefix}4-foto-firma`);
  }
  await context.close();
}
await browser.close();
