/**
 * REG-882 (verifica contro le regole UI web del 31/12) — catture della sezione «Portale» sul dev locale
 * («Fascicolo Prova», letture inventate di `reg882-letture-prova.ts semina`), a 1440×900 e 1280×800, ritagliate
 * sul primo schermo. Solo lettura.
 *
 *   BASE_URL=http://127.0.0.1:3882 OUT_DIR=/tmp/hiro-anteprime/reg882/regole/prima PLAYWRIGHT_BROWSERS_PATH=~/Library/Caches/ms-playwright node scripts/gestionale/reg882-catture-regole.mjs
 */
import { chromium } from "@playwright/test";
import fs from "node:fs";

const BASE = process.env.BASE_URL || "http://127.0.0.1:3882";
const OUT = process.env.OUT_DIR || "/tmp/hiro-anteprime/reg882/regole";
const PASSWORD = process.env.SEED_PASSWORD || /E2E_SEED_PASSWORD \?\? *'([^']+)'/.exec(fs.readFileSync("scripts/seed-e2e.ts", "utf8"))?.[1];
if (!PASSWORD) throw new Error("Serve la password di prova.");
fs.mkdirSync(OUT, { recursive: true });
const SIZES = (process.env.SIZES || "1440x900,1280x800").split(",").map((s) => s.split("x").map(Number));

const browser = await chromium.launch({ headless: true });
for (const [w, h] of SIZES) {
  const context = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, locale: "it-IT" });
  await context.addInitScript(() => {
    try {
      window.localStorage.setItem("reglo-news-seen:agenda-pausa-2026-07", "1");
    } catch {}
  });
  // il dialog «allievi già iscritti» dell'autoscuola di prova non c'entra: nascosto nelle catture
  await context.addInitScript(() => {
    const css = `nextjs-portal,[data-testid="existing-students-dialog"],.fixed.inset-0:has(+ [data-testid="existing-students-dialog"]){display:none!important}body{pointer-events:auto!important}`;
    document.addEventListener("DOMContentLoaded", () => {
      const st = document.createElement("style");
      st.textContent = css;
      document.head.appendChild(st);
    });
  });
  const page = await context.newPage();
  page.on("pageerror", (e) => console.log("[pageerror]", e.message.slice(0, 200)));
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
  for (const [path, nome] of [["/it/user/autoscuole/portale", "sedute"], ["/it/user/autoscuole/portale/candidati", "candidati"], ["/it/user/autoscuole/portale/pagamenti", "pagamenti"]]) {
    await page.goto(`${BASE}${path}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
    await page.waitForLoadState("networkidle", { timeout: 90_000 }).catch(() => undefined);
    await page.waitForTimeout(2500);
    const m = await page.evaluate(() => ({ alt: document.documentElement.scrollHeight, larg: document.documentElement.scrollWidth }));
    await page.screenshot({ path: `${OUT}/${nome}-${w}.png`, clip: { x: 0, y: 0, width: w, height: h }, animations: "disabled" });
    console.log(`${nome}-${w}.png altezza=${m.alt} larghezza=${m.larg}`);
  }
  if (process.env.SKELETON) {
    await page.route("**/api/autoscuole/portale/**", () => undefined);
    await page.goto(`${BASE}/it/user/autoscuole/portale`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `${OUT}/skeleton-${w}.png`, clip: { x: 0, y: 0, width: w, height: h }, animations: "disabled" });
    await page.unroute("**/api/autoscuole/portale/**");
  }
  await context.close();
}
await browser.close();
