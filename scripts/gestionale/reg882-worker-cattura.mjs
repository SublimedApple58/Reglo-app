/**
 * REG-882 worker fase 4 — prova dalla UI col worker locale e il Portale FINTO
 * (dati di prova: reg882-worker-prova.ts seed). Sedute → «Aggiorna dal Portale»
 * (cattura a 1440 sui tre puntini) → lettura finita sul worker → Impostazioni ›
 * Portale › «Togli le credenziali» → il worker chiude la sessione e cancella il file.
 *   WORKER_TOKEN=… SESSION_DIR=… node scripts/gestionale/reg882-worker-cattura.mjs
 */
import { chromium } from "@playwright/test";
import fs from "node:fs";

const BASE = "http://127.0.0.1:3882";
const WORKER = "http://127.0.0.1:8090";
const FINTO = "http://127.0.0.1:3883";
const OUT = "/tmp/hiro-anteprime/portale";
const TOKEN = process.env.WORKER_TOKEN;
const DIR = process.env.SESSION_DIR;
const PASSWORD = /E2E_SEED_PASSWORD \?\? *'([^']+)'/.exec(fs.readFileSync("scripts/seed-e2e.ts", "utf8"))?.[1];
const COMPANY = "9807cf8a-9c80-431a-89e6-b2ad9746d905";
const stato = async () => (await fetch(`${WORKER}/stato`, { headers: { authorization: `Bearer ${TOKEN}` } })).json();
const ok = (c, what) => console.log(`${c ? "OK  " : "NO  "} ${what}`);

await fetch(`${FINTO}/__scenario`, { method: "POST", body: JSON.stringify({ login: "ok", pin: "ok", supe: "patenti-menu" }) });

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
await context.addInitScript(() => {
  try {
    for (const k of ["reglo-news-seen:agenda-pausa-2026-07"]) window.localStorage.setItem(k, "1");
  } catch {}
});
const page = await context.newPage();
page.on("pageerror", (e) => console.log("[pageerror]", e.message.slice(0, 200)));
// Il dialogo «già iscritti» di Fascicolo Prova (dato di prova): si chiude e basta.
const chiudiDialogo = async () => {
  if (await page.locator('[role="dialog"]:visible').count()) {
    await page.keyboard.press("Escape");
    await page.waitForTimeout(600);
  }
};
const csrf = await (await page.request.get(`${BASE}/api/auth/csrf`)).json();
await page.request.post(`${BASE}/api/auth/callback/credentials`, {
  form: { csrfToken: csrf.csrfToken, email: "titolare.fascicolo@reglo.test", password: PASSWORD, callbackUrl: `${BASE}/it`, json: "true" },
});
if (!(await (await page.request.get(`${BASE}/api/auth/session`)).json())?.user) throw new Error("login non riuscito");

if (!process.env.SOLO_TOGLI) {
await page.goto(`${BASE}/it/user/autoscuole?tab=sedute`, { waitUntil: "domcontentloaded", timeout: 240_000 });
const btn = page.locator("button:visible", { hasText: "Aggiorna dal Portale" });
await btn.waitFor({ timeout: 240_000 });
await page.waitForTimeout(1500);
await chiudiDialogo();
ok((await stato()).sessioni.length === 0, "prima: nessuna sessione sul worker");

const t0 = Date.now();
await btn.click();
await page.locator("button[data-loading]").waitFor({ timeout: 10_000 });
await page.waitForTimeout(900);
const box = await page.locator("button[data-loading]").boundingBox();
const head = await page.locator("h1", { hasText: "Sedute d'esame" }).boundingBox();
const x = Math.max(0, head.x - 24);
const y = Math.max(0, head.y - 24);
await page.screenshot({ path: `${OUT}/aggiorna-in-corso-1440.png`, clip: { x, y, width: box.x + box.width + 24 - x, height: box.y + box.height + 24 - y } });
console.log("cattura aggiorna-in-corso-1440.png");
const s1 = await stato();
ok(s1.lavori.totali === 1, `un lavoro sul worker (in coda ${s1.lavori.inCoda})`);

await page.waitForFunction(() => !document.querySelector("button[data-loading]"), null, { timeout: 180_000 });
const toastErr = await page.getByText(/non ha risposto|non è raggiungibile/).count();
ok(toastErr === 0, `lettura finita senza errori in ${Math.round((Date.now() - t0) / 1000)} s`);
const s2 = await stato();
ok(s2.sessioni.length === 1 && s2.sessioni[0].companyId === COMPANY && !s2.sessioni[0].ferma, "sessione aperta per Fascicolo Prova");
ok(fs.readdirSync(DIR).length === 1, `stato cifrato salvato (${fs.readdirSync(DIR).join(",")})`);

// Secondo tocco subito: niente seconda lettura (intervallo del worker), la pagina rilegge e basta.
await btn.click();
await page.waitForFunction(() => !document.querySelector("button[data-loading]"), null, { timeout: 30_000 });
ok((await stato()).lavori.totali === 1, "secondo tocco ravvicinato: nessun lavoro nuovo");

}

// Togli le credenziali → il worker chiude.
ok((await stato()).sessioni.length === 1, "prima di togliere: sessione aperta sul worker");
await page.goto(`${BASE}/it/user/autoscuole?tab=settings&pane=portale`, { waitUntil: "domcontentloaded", timeout: 240_000 });
const togli = page.locator(":visible", { hasText: /^Togli le credenziali$/ }).last();
await togli.waitFor({ timeout: 240_000 });
await page.waitForTimeout(1500);
await chiudiDialogo();
await togli.click();
await page.getByTestId("portale-remove-confirm").click();
await page.getByText("Togli le credenziali").first().waitFor({ state: "detached", timeout: 30_000 }).catch(() => null);
await page.waitForTimeout(2000);
const s3 = await stato();
ok(s3.sessioni.length === 0, "dopo «Togli le credenziali»: nessuna sessione sul worker");
ok(fs.readdirSync(DIR).length === 0, "dopo «Togli le credenziali»: file della sessione cancellato");
await browser.close();
