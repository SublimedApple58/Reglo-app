/**
 * REG-882 piano 018 fase 5 — catture REALI della coda del Portale (Playwright autenticato, headless),
 * ritagliate sull'elemento, su «Fascicolo Prova» (DB dev, allievi inventati).
 * Prima: reg882-coda-dati.ts semina (e alla fine pulisci).
 *
 *   BASE_URL=http://127.0.0.1:3882 node scripts/gestionale/reg882-catture-coda.mjs <pratica|impostazioni|campanella|backoffice> [nome]
 *   WIDTH=390 … backoffice
 */
import { chromium } from "@playwright/test";
import fs from "node:fs";

const BASE = process.env.BASE_URL || "http://127.0.0.1:3882";
const OUT = process.env.OUT_DIR || "/tmp/hiro-anteprime/coda-portale";
const W = Number(process.env.WIDTH || 1440);
const [cosa, nome = cosa] = process.argv.slice(2);
const PASSWORD = /E2E_SEED_PASSWORD \?\? *'([^']+)'/.exec(fs.readFileSync("scripts/seed-e2e.ts", "utf8"))?.[1];
const NADIA = "f3ef6316-24a9-46f1-8386-4db1c27d7a3b";
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: W, height: W < 600 ? 844 : 1000 }, deviceScaleFactor: W < 600 ? 2 : 1 });
await context.addInitScript(() => {
  try {
    window.localStorage.setItem("reglo-news-seen:agenda-pausa-2026-07", "1");
  } catch {}
});
const page = await context.newPage();
page.on("pageerror", (e) => console.log("[pageerror]", e.message.slice(0, 200)));
const hide = `nextjs-portal,[data-testid="existing-students-dialog"],.fixed.inset-0:has(+ [data-testid="existing-students-dialog"]){display:none!important}body{pointer-events:auto!important}`;

async function entraGestionale() {
  const csrf = await (await page.request.get(`${BASE}/api/auth/csrf`)).json();
  await page.request.post(`${BASE}/api/auth/callback/credentials`, {
    form: { csrfToken: csrf.csrfToken, email: "titolare.fascicolo@reglo.test", password: PASSWORD, callbackUrl: `${BASE}/it`, json: "true" },
  });
}
const clip = async (loc, file, pad = 24) => {
  await page.waitForTimeout(500);
  const b = await loc.boundingBox();
  await page.screenshot({ path: `${OUT}/${file}.png`, clip: { x: Math.max(0, b.x - pad), y: Math.max(0, b.y - pad), width: Math.min(W, b.width + pad * 2), height: b.height + pad * 2 } });
  console.log(`HIRO_SHOT: ${OUT}/${file}.png`);
};

if (cosa === "pratica") {
  await entraGestionale();
  await page.goto(`${BASE}/it/user/autoscuole?tab=students&student=${NADIA}&pane=fascicolo`, { waitUntil: "domcontentloaded", timeout: 240_000 });
  await page.getByTestId("portale-pratica-card").first().waitFor({ timeout: 180_000 });
  await page.addStyleTag({ content: hide });
  await page.getByTestId("portale-pratica-card").first().click();
  await page.waitForSelector('[data-testid="portale-pratica-sheet"][data-view="running"]', { timeout: 60_000 });
  await page.getByTestId("portale-coda-riga").waitFor();
  const dlg = page.locator('section[role="dialog"]').filter({ has: page.getByTestId("portale-pratica-sheet") });
  await clip(dlg, nome);
} else if (cosa === "impostazioni") {
  await entraGestionale();
  await page.goto(`${BASE}/it/user/autoscuole?tab=settings&pane=portale`, { waitUntil: "domcontentloaded", timeout: 240_000 });
  const sez = page.getByTestId("portale-operazioni");
  await sez.waitFor({ timeout: 180_000 });
  await page.addStyleTag({ content: hide });
  await sez.scrollIntoViewIfNeeded();
  await clip(sez, nome);
} else if (cosa === "campanella") {
  await entraGestionale();
  await page.goto(`${BASE}/it/user/autoscuole?tab=agenda`, { waitUntil: "domcontentloaded", timeout: 240_000 });
  await page.addStyleTag({ content: hide });
  const bell = page.locator('button[aria-label*="otific"], button[aria-label*="ampanella"]').first();
  await bell.waitFor({ timeout: 180_000 });
  await page.waitForTimeout(1500);
  await bell.click();
  const pop = page.locator("[data-radix-popper-content-wrapper]").first();
  await page.getByTestId("bell-portale").first().waitFor({ timeout: 30_000 });
  await page.waitForFunction(() => [...document.querySelectorAll("[data-testid=bell-portale] img")].every((i) => i.complete && i.naturalWidth > 0), null, { timeout: 30_000 });
  await clip(pop, nome, 16);
} else if (cosa === "backoffice") {
  const token = fs.readFileSync("/tmp/hiro-anteprime/coda-portale/.bo-token", "utf8").trim();
  const u = new URL(BASE);
  await context.addCookies([{ name: "reglo_backoffice_session", value: token, domain: u.hostname, path: "/", httpOnly: true, sameSite: "Lax" }]);
  await page.goto(`${BASE}/it/backoffice`, { waitUntil: "domcontentloaded", timeout: 240_000 });
  const sez = page.getByTestId("backoffice-portale-coda");
  await sez.waitFor({ timeout: 180_000 });
  if (W < 600) {
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    console.log("scroll orizzontale in più:", over);
  }
  await clip(sez, nome, W < 600 ? 8 : 24);
} else {
  console.log("pratica | impostazioni | campanella | backoffice");
}
await browser.close();
