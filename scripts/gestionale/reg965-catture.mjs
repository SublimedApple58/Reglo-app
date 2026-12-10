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
  await login(page);
  page.on("pageerror", (e) => console.log("  [pageerror]", e.message.slice(0, 200)));
  return { context, page };
}

/** Accesso della titolare di prova; si riprova finché la sessione c'è. */
async function login(page) {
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
}

/**
 * Apre una pagina dell'app. In sviluppo, mentre il server compila una rotta
 * per la prima volta, la sessione può saltare e l'app rimanda all'accesso: si
 * rientra e si riapre.
 */
async function open(page, url, ready) {
  for (let attempt = 1; attempt <= 5; attempt++) {
    await page.goto(url, { waitUntil: "domcontentloaded" });
    const ok = await Promise.race([
      ready().then(() => true).catch(() => false),
      page.waitForURL(/sign-in/, { timeout: 200_000 }).then(() => false).catch(() => false),
    ]);
    if (ok) return;
    await page.waitForTimeout(1500);
    await login(page);
  }
  throw new Error(`La pagina non si apre: ${url}`);
}

/** Il DB dev ogni tanto non risponde: se la scheda dice «Riprova», si riprova. */
async function fascicoloReady(page) {
  const ok = page.getByTestId("student-fascicolo");
  const failed = page.getByTestId("fascicolo-error");
  for (let attempt = 1; attempt <= 6; attempt++) {
    await ok.or(failed).first().waitFor({ timeout: 180_000 });
    if (await ok.count()) return;
    await page.waitForTimeout(2500);
    await failed.getByRole("button").click();
    await page.waitForTimeout(1500);
  }
  throw new Error("Il fascicolo non si apre");
}

async function openEntry(page, slug, row) {
  await open(page, `${BASE}/it/user/autoscuole?tab=students&student=${STUDENTS[slug]}&pane=fascicolo`, () => fascicoloReady(page));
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
    await open(page, `${BASE}/it/user/autoscuole?tab=students&student=${STUDENTS.elena}&pane=fascicolo`, () => fascicoloReady(page));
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
  if (want("anagrafica")) {
    const dialog = await openEntry(page, "elena", "name");
    await shot(target(dialog), `${prefix}7-anagrafica`);
  }
  if (want("residenza")) {
    // Residenza vuota: si compila. Il comune si sceglie dall'elenco.
    const dialog = await openEntry(page, "elena", "residence");
    await shot(target(dialog), `${prefix}8-residenza-vuota`);
    const fields = dialog.locator("input");
    await fields.nth(0).pressSequentially("Bolog", { delay: 40 });
    await dialog.getByRole("option").first().waitFor({ timeout: 15_000 });
    await page.waitForTimeout(400);
    await shot(target(dialog), `${prefix}8-residenza-comune`);
    await dialog.getByRole("option").first().dispatchEvent("mousedown");
    await fields.nth(1).fill("Via");
    await fields.nth(2).fill("Indipendenza");
    await fields.nth(3).fill("6");
    await fields.nth(4).fill("40121");
    await dialog.getByText("Residenza").first().click();
    await page.waitForTimeout(500);
    await shot(target(dialog), `${prefix}8-residenza-compilata`);
  }
  if (want("certificato")) {
    const dialog = await openEntry(page, "elena", "medical");
    await shot(target(dialog), `${prefix}9-certificato`);
  }
  if (want("foto")) {
    const dialog = await openEntry(page, "luca", "photo");
    await shot(target(dialog), `${prefix}4-foto-firma`);
  }
  await context.close();
}
await browser.close();
