/**
 * REG-882 — catture della sezione «Portale» del gestionale su staging («Autoscuola Reglo», titolare), a 1440×900:
 * Sedute d'esame, Candidati, Pagamenti e il vecchio indirizzo `?tab=sedute` (deve rimandare alla sezione).
 * Solo lettura; i dati sono le letture INVENTATE di `reg882-letture-prova.ts semina` (da pulire dopo).
 *
 *   PLAYWRIGHT_BROWSERS_PATH=~/Library/Caches/ms-playwright node scripts/gestionale/reg882-catture-sezione.mjs
 */
import { chromium } from "@playwright/test";
import fs from "node:fs";

const BASE = "https://staging.reglo.it";
const COMPANY = "655e408a-72f4-4595-839b-9b92b1170d9e";
const OUT = "/tmp/hiro-anteprime/reg882/sezione";
const row = fs.readFileSync("docs/STAGING.md", "utf8").split("\n").find((l) => l.startsWith("|") && l.includes("titolare@reglo.it"));
const PASSWORD = row.split("|")[3].trim().replace(/`/g, "");
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, locale: "it-IT", extraHTTPHeaders: { "x-reglo-company-id": COMPANY } });
await context.addInitScript(() => {
  try {
    window.localStorage.setItem("reglo-news-seen:agenda-pausa-2026-07", "1");
  } catch {}
});
const page = await context.newPage();
page.on("pageerror", (e) => console.log("  [pageerror]", e.message.slice(0, 200)));
const csrf = await (await page.request.get(`${BASE}/api/auth/csrf`)).json();
await page.request.post(`${BASE}/api/auth/callback/credentials`, {
  form: { csrfToken: csrf.csrfToken, email: "titolare@reglo.it", password: PASSWORD, callbackUrl: `${BASE}/it/user/autoscuole`, json: "true" },
});

async function cattura(path, nome) {
  await page.goto(`${BASE}${path}`, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle", { timeout: 60_000 }).catch(() => undefined);
  await page.waitForTimeout(2500);
  const altezza = await page.evaluate(() => document.documentElement.scrollHeight);
  // Ritaglio: il primo schermo (1440×900), cioè ciò che si vede senza scorrere.
  await page.screenshot({ path: `${OUT}/${nome}-1440.png`, clip: { x: 0, y: 0, width: 1440, height: 900 }, animations: "disabled" });
  console.log(`  ${nome}-1440.png  url=${page.url().replace(BASE, "")}  altezza pagina=${altezza}`);
}

await cattura("/it/user/autoscuole/portale", "sedute");
await cattura("/it/user/autoscuole/portale/candidati", "candidati");
await cattura("/it/user/autoscuole/portale/pagamenti", "pagamenti");
await cattura("/it/user/autoscuole?tab=sedute&vista=candidati", "redirect-vecchio-indirizzo");
await browser.close();
