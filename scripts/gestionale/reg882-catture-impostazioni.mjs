/**
 * REG-882 (piano 014) — catture a 1440 px di Impostazioni sull'autoscuola di
 * prova «Fascicolo Prova» (DB dev): pannello dei codici aperto dal link del
 * fascicolo, scadenze del veicolo, scheda «Dati» dell'istruttore. Apre e
 * guarda, non salva niente.
 *
 *   BASE_URL=http://127.0.0.1:3882 node scripts/gestionale/reg882-catture-impostazioni.mjs
 */
import { chromium } from "@playwright/test";
import fs from "node:fs";

const BASE = process.env.BASE_URL || "http://127.0.0.1:3882";
const OUT = process.env.OUT_DIR || "/tmp/hiro-anteprime/reg-882";
const PASSWORD =
  process.env.SEED_PASSWORD || /E2E_SEED_PASSWORD \?\? *'([^']+)'/.exec(fs.readFileSync("scripts/seed-e2e.ts", "utf8"))?.[1];
if (!PASSWORD) throw new Error("Serve la password di prova.");
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 });
await context.addInitScript(() => {
  try {
    window.localStorage.setItem("reglo-news-seen:agenda-pausa-2026-07", "1");
  } catch {}
});
const page = await context.newPage();
page.on("pageerror", (e) => console.log("[pageerror]", e.message.slice(0, 300)));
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
const hide = `nextjs-portal,[data-testid="existing-students-dialog"],.fixed.inset-0:has(+ [data-testid="existing-students-dialog"]){display:none!important}body{pointer-events:auto!important}`;
const clip = async (loc, name, pad = 24) => {
  await loc.scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  const b = await loc.boundingBox();
  await page.screenshot({ path: `${OUT}/${name}.png`, clip: { x: Math.max(0, b.x - pad), y: Math.max(0, b.y - pad), width: b.width + pad * 2, height: b.height + pad * 2 } });
};
const go = async (q, ready) => {
  for (let attempt = 1; attempt <= 4; attempt++) {
    await page.goto(`${BASE}/it/user/autoscuole?tab=settings&${q}`, { waitUntil: "domcontentloaded" });
    const ok = await ready().waitFor({ timeout: 180_000 }).then(() => true).catch(() => false);
    if (ok) break;
    if (attempt === 4) throw new Error(`Non compare: ${q}`);
  }
  await page.addStyleTag({ content: hide });
  await page.waitForTimeout(900);
};

// 1. Il link «Impostazioni» del fascicolo: il pannello dei codici si apre da solo.
await go("pane=portale&sub=codici", () => page.getByTestId("portale-codes-save"));
await page.waitForTimeout(500);
await page.screenshot({ path: `${OUT}/impostazioni-codici.png`, clip: { x: 1440 - 560, y: 0, width: 560, height: 1000 } });
console.log("url dopo il link:", new URL(page.url()).search);

// 2. Veicolo: riga «Scadenze» aperta.
await go("pane=vehicles", () => page.getByText("Fiat Panda").first());
await page.getByText("Fiat Panda").first().click();
await page.getByRole("tab", { name: "Dettagli" }).or(page.getByRole("button", { name: "Dettagli", exact: true })).first().click();
const expiry = page.getByTestId("vehicle-row-expiry");
await expiry.waitFor();
await clip(expiry, "veicolo-scadenze-chiusa");
await expiry.getByText("Modifica").click();
await page.getByTestId("vehicle-expiry").waitFor();
await page.waitForTimeout(500);
await clip(expiry, "veicolo-scadenze");

// 3. Istruttore: scheda «Dati».
await go("pane=instructors", () => page.getByTestId("instructor-row").first());
await page.getByTestId("instructor-row").first().click();
await page.getByRole("tab", { name: "Dati" }).or(page.getByRole("button", { name: "Dati", exact: true })).first().click();
const data = page.getByTestId("instructor-row-legal-name");
await data.waitFor();
await clip(data, "istruttore-dati-chiusa");
await data.getByText("Inserisci").click();
await page.waitForTimeout(500);
await clip(data, "istruttore-dati");
await browser.close();
