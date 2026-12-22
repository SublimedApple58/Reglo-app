/**
 * REG-882 I3 — prova dalla UI degli invii sul Portale FINTO (127.0.0.1:3883) e
 * catture a 1440 degli 8 stati, su «Fascicolo Prova» (DB dev, allievi inventati).
 * Prima: reg882-dati-invio.ts seed (e reset tra un giro e l'altro).
 *
 *   BASE_URL=http://127.0.0.1:3882 FINTO=http://127.0.0.1:3883 node scripts/gestionale/reg882-catture-invio.mjs
 */
import { chromium } from "@playwright/test";
import fs from "node:fs";

const BASE = process.env.BASE_URL || "http://127.0.0.1:3882";
const FINTO = process.env.FINTO || "http://127.0.0.1:3883";
const OUT = process.env.OUT_DIR || "/tmp/hiro-anteprime/reg-882/invio/impl";
const PASSWORD = /E2E_SEED_PASSWORD \?\? *'([^']+)'/.exec(fs.readFileSync("scripts/seed-e2e.ts", "utf8"))?.[1];
const S = {
  sent: "9bed69f8-66ed-4761-bf96-db0b75955f45", // Tommaso Costa
  reject: "69eafdef-68d6-493f-8230-532cd7ad127a", // Luca Rossi
  hang: "f3ef6316-24a9-46f1-8386-4db1c27d7a3b", // Nadia De Luca
  pin: "48f6c1e9-f2fb-4f40-aa03-1e4865593316", // Elena Marini
};
fs.mkdirSync(OUT, { recursive: true });

const scenario = (sc) => fetch(`${FINTO}/__scenario`, { method: "POST", body: JSON.stringify(sc) }).then((r) => r.json());

const browser = await chromium.launch({ headless: true });
const W = Number(process.env.WIDTH || 1440);
const context = await browser.newContext({ viewport: { width: W, height: W < 600 ? 844 : 1000 }, deviceScaleFactor: 1 });
await context.addInitScript(() => {
  try {
    window.localStorage.setItem("reglo-news-seen:agenda-pausa-2026-07", "1");
  } catch {}
});
const page = await context.newPage();
page.on("pageerror", (e) => console.log("[pageerror]", e.message.slice(0, 200)));
const csrf = await (await page.request.get(`${BASE}/api/auth/csrf`)).json();
await page.request.post(`${BASE}/api/auth/callback/credentials`, {
  form: { csrfToken: csrf.csrfToken, email: "titolare.fascicolo@reglo.test", password: PASSWORD, callbackUrl: `${BASE}/it`, json: "true" },
});
const hide = `nextjs-portal,[data-testid="existing-students-dialog"],.fixed.inset-0:has(+ [data-testid="existing-students-dialog"]){display:none!important}body{pointer-events:auto!important}`;

const sheetBox = async () => {
  const dlg = page.locator('section[role="dialog"]').filter({ has: page.getByTestId("portale-pratica-sheet") });
  return dlg.boundingBox();
};
const shot = async (name) => {
  await page.waitForTimeout(450);
  const b = await sheetBox();
  if (W < 600) {
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    console.log("larghezza in più", name, Math.round(b.width), over);
    await page.screenshot({ path: `${OUT}/${name}.png` });
  } else await page.screenshot({ path: `${OUT}/${name}.png`, clip: { x: b.x - 24, y: b.y - 24, width: b.width + 48, height: b.height + 48 } });
  console.log("cattura", name);
};
const view = (v) => page.waitForSelector(`[data-testid="portale-pratica-sheet"][data-view="${v}"]`, { timeout: 60_000 });

async function open(student) {
  await page.goto(`${BASE}/it/user/autoscuole?tab=students&student=${student}&pane=fascicolo`, { waitUntil: "domcontentloaded", timeout: 240_000 });
  await page.getByTestId("portale-pratica-card").waitFor({ timeout: 180_000 });
  await page.addStyleTag({ content: hide });
  await page.waitForTimeout(800);
}
async function sendFromCard() {
  await page.getByTestId("portale-pratica-card").click();
  await view("form");
  await page.getByTestId("portale-pratica-send").click();
  await page.getByTestId("portale-pratica-confirm").click();
}

// 1-4 e 8: riuscito, con i passi rallentati per vederli.
await scenario({ login: "ok", pin: "ok", submit: "ok", delay: 1500 });
await open(S.sent);
await page.getByTestId("portale-pratica-card").click();
await view("form");
await shot("1-pronta");
await page.getByTestId("portale-pratica-send").click();
await page.waitForSelector('[role="alertdialog"]');
await page.waitForTimeout(400);
{
  const b = await sheetBox();
  if (W < 600) await page.screenshot({ path: `${OUT}/2-conferma.png` });
  else await page.screenshot({ path: `${OUT}/2-conferma.png`, clip: { x: b.x - 24, y: b.y - 24, width: b.width + 48, height: b.height + 48 } });
  console.log("cattura 2-conferma");
}
await page.getByTestId("portale-pratica-confirm").click();
await view("running");
await page.waitForFunction(() => document.querySelectorAll('[data-view="running"] svg path[d="M5 12l5 5 9-10"]').length >= 2, null, { timeout: 60_000 });
await shot("3-in-corso");
await view("receipt");
await shot("4-ricevuta");
await page.keyboard.press("Escape");
await page.waitForTimeout(600);
{
  const sec = page.getByTestId("portale-pratica");
  await sec.scrollIntoViewIfNeeded();
  const b = await sec.boundingBox();
  await page.screenshot({ path: `${OUT}/8-fascicolo.png`, clip: { x: b.x - 24, y: b.y - 24, width: b.width + 48, height: b.height + 48 } });
  console.log("cattura 8-fascicolo");
}

// 5: rifiutata.
await scenario({ submit: "reject", delay: 0 });
await open(S.reject);
await sendFromCard();
await view("fix");
await shot("5-da-correggere");

// 6: nessuna risposta dopo Conferma, poi «Cerca sul Portale».
await scenario({ submit: "hang" });
await open(S.hang);
await sendFromCard();
await view("verify");
await shot("6-da-verificare");
await page.getByRole("button", { name: "Cerca sul Portale" }).click();
await view("receipt");
console.log("verifica: trovata, ricevuta");

// 7: PIN rifiutato.
await scenario({ submit: "ok", pin: "wrong" });
await open(S.pin);
await sendFromCard();
await view("blocked");
await shot("7-accesso-fermo");

await scenario({ pin: "ok" });
await browser.close();
