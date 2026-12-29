/**
 * REG-882 (piano 014) — catture della «Pratica sul Portale» nel fascicolo, a 1440 px,
 * sull'autoscuola di prova «Fascicolo Prova» (DB dev, dati di reg865-dati-prova.ts).
 * Solo letture: apre la scheda e l'anteprima, non salva niente.
 *
 *   BASE_URL=http://127.0.0.1:3882 STUDENT=<id> node scripts/gestionale/reg882-catture-pratica.mjs
 */
import { chromium } from "@playwright/test";
import fs from "node:fs";

const BASE = process.env.BASE_URL || "http://127.0.0.1:3882";
const OUT = process.env.OUT_DIR || "/tmp/hiro-anteprime/reg-882";
const STUDENT = process.env.STUDENT;
const TAG = process.env.TAG || "pratica";
const PASSWORD =
  process.env.SEED_PASSWORD || /E2E_SEED_PASSWORD \?\? *'([^']+)'/.exec(fs.readFileSync("scripts/seed-e2e.ts", "utf8"))?.[1];
if (!PASSWORD || !STUDENT) throw new Error("Servono la password di prova e STUDENT.");
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 });
await context.addInitScript(() => {
  try {
    window.localStorage.setItem("reglo-news-seen:agenda-pausa-2026-07", "1");
  } catch {}
});
const page = await context.newPage();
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
// La finestra REG-872 (allievi già iscritti) e il suo velo coprono la pagina: via con il CSS.
const hide = `nextjs-portal,[data-testid="existing-students-dialog"],.fixed.inset-0:has(+ [data-testid="existing-students-dialog"]){display:none!important}body{pointer-events:auto!important}`;
for (let attempt = 1; attempt <= 4; attempt++) {
  await page.goto(`${BASE}/it/user/autoscuole?tab=students&student=${STUDENT}&pane=fascicolo`, { waitUntil: "domcontentloaded" });
  const ok = await page.getByTestId("portale-pratica-card").waitFor({ timeout: 180_000 }).then(() => true).catch(() => false);
  if (ok) break;
  if (attempt === 4) throw new Error("La pratica non compare");
}
await page.addStyleTag({ content: hide });
page.on("pageerror", (e) => console.log("[pageerror]", e.message.slice(0, 300)));
await page.waitForTimeout(1200);
const section = page.getByTestId("portale-pratica");
await section.scrollIntoViewIfNeeded();
await page.waitForTimeout(500);
{
  const b = await section.boundingBox();
  await page.screenshot({ path: `${OUT}/${TAG}-sezione.png`, clip: { x: b.x - 24, y: b.y - 24, width: b.width + 48, height: b.height + 48 } });
}
await page.getByTestId("portale-pratica-card").click();
const sheet = page.getByTestId("portale-pratica-sheet");
await sheet.waitFor();
await page.waitForTimeout(700);
const dialog = page.locator('section[role="dialog"]').filter({ has: sheet });
await dialog.screenshot({ path: `${OUT}/${TAG}-anteprima.png` });
// la parte bassa dell'anteprima
await dialog.evaluate((el) => {
  for (const d of el.querySelectorAll("div")) if (d.scrollHeight > d.clientHeight + 20) d.scrollTop = d.scrollHeight;
});
await page.waitForTimeout(400);
await dialog.screenshot({ path: `${OUT}/${TAG}-anteprima-2.png` });

// Le altre pratiche (righe calme): stessa anteprima, una per una.
const rows = await page.locator('[data-testid^="portale-pratica-row-"]').evaluateAll((els) => els.map((e) => e.getAttribute("data-testid")));
for (const id of rows) {
  await page.keyboard.press("Escape");
  await sheet.waitFor({ state: "detached", timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(500);
  await page.getByTestId(id).click();
  await sheet.waitFor();
  await page.waitForTimeout(700);
  const kind = id.replace("portale-pratica-row-", "");
  const d = page.locator('section[role="dialog"]').filter({ has: sheet });
  await d.screenshot({ path: `${OUT}/${TAG}-${kind}.png` });
  const scrolled = await d.evaluate((el) => {
    let moved = false;
    for (const x of el.querySelectorAll("div")) if (x.scrollHeight > x.clientHeight + 20) { x.scrollTop = x.scrollHeight; moved = true; }
    return moved;
  });
  if (scrolled) {
    await page.waitForTimeout(400);
    await d.screenshot({ path: `${OUT}/${TAG}-${kind}-2.png` });
  }
}
await browser.close();
