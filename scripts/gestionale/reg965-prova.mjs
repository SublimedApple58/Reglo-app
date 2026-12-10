/**
 * REG-965 — prova dal browser, sull'autoscuola di prova del DB dev, di ciò che
 * la segreteria scrive dalla scheda «Fascicolo»: residenza, documento
 * d'identità con l'immagine, certificato medico con la ricevuta, firma.
 * SCRIVE sui dati di prova (allieva «elena»): solo dev. Si può rilanciare.
 *
 *   BASE_URL=http://127.0.0.1:3637 node scripts/gestionale/reg965-prova.mjs
 */
import { chromium } from "@playwright/test";
import fs from "node:fs";

const BASE = process.env.BASE_URL || "http://127.0.0.1:3637";
if (!/127\.0\.0\.1|localhost/.test(BASE)) throw new Error("Solo in locale");
const OUT = "/tmp/hiro-anteprime/reg-965/raw";
const STUDENTS = JSON.parse(fs.readFileSync("/tmp/hiro-anteprime/reg-865/raw/allievi.json", "utf8"));
const SAMPLE = `${OUT}/documento-finto.jpg`;
const PASSWORD =
  process.env.SEED_PASSWORD || /E2E_SEED_PASSWORD \?\? *'([^']+)'/.exec(fs.readFileSync("scripts/seed-e2e.ts", "utf8"))?.[1];

const browser = await chromium.launch({ channel: "chrome", headless: true });
const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: "it-IT" });
await context.addInitScript(() => {
  try {
    window.localStorage.setItem("reglo-news-seen:agenda-pausa-2026-07", "1");
  } catch {}
});
const page = await context.newPage();
page.on("pageerror", (e) => console.log("  [pageerror]", e.message.slice(0, 200)));

async function login() {
  for (let attempt = 1; ; attempt++) {
    const csrf = await (await page.request.get(`${BASE}/api/auth/csrf`)).json();
    await page.request.post(`${BASE}/api/auth/callback/credentials`, {
      form: { csrfToken: csrf.csrfToken, email: "titolare.fascicolo@reglo.test", password: PASSWORD, callbackUrl: `${BASE}/it/user/autoscuole`, json: "true" },
    });
    const who = await (await page.request.get(`${BASE}/api/auth/session`)).json().catch(() => null);
    if (who?.user) return;
    if (attempt >= 4) throw new Error("Accesso di prova non riuscito");
    await page.waitForTimeout(3000);
  }
}
async function openFascicolo(slug = "elena") {
  const url = `${BASE}/it/user/autoscuole?tab=students&student=${STUDENTS[slug]}&pane=fascicolo`;
  for (let attempt = 1; attempt <= 6; attempt++) {
    await page.goto(url, { waitUntil: "domcontentloaded" });
    const ok = page.getByTestId("student-fascicolo");
    const state = await Promise.race([
      ok.waitFor({ timeout: 120_000 }).then(() => "ok").catch(() => "no"),
      page.getByTestId("fascicolo-error").waitFor({ timeout: 120_000 }).then(() => "no").catch(() => "no"),
      page.waitForURL(/sign-in/, { timeout: 120_000 }).then(() => "login").catch(() => "no"),
    ]);
    if (state === "ok") return;
    await page.waitForTimeout(2000);
    if (state === "login") await login();
  }
  throw new Error("Il fascicolo non si apre");
}
// Valori diversi a ogni giro: con dati identici la finestra non propone «Salva».
const N = String(10 + Math.floor(Math.random() * 89));
const results = [];
const check = (name, ok, detail = "") => {
  results.push(ok);
  console.log(`${ok ? "OK " : "NO "} ${name}${detail ? ` — ${detail}` : ""}`);
};
const rowText = async (id) => (await page.getByTestId(`fascicolo-row-${id}`).innerText()).replace(/\s+/g, " ").trim();
/** La scheda si rilegge dopo il salvataggio: si aspetta che la riga dica ciò che ci si attende. */
async function rowSays(id, pattern) {
  for (let i = 0; i < 40; i++) {
    if (pattern.test(await rowText(id))) return true;
    await page.waitForTimeout(500);
  }
  return false;
}
page.on("response", async (response) => {
  const url = response.url();
  if (!/\/api\/students\//.test(url) || response.request().method() === "GET" || response.ok()) return;
  console.log(`  [${response.status()}] ${response.request().method()} ${url.replace(BASE, "").slice(0, 90)} ${(await response.text().catch(() => "")).slice(0, 160)}`);
});
async function openRow(id) {
  await page.getByTestId(`fascicolo-row-${id}`).click();
  const dialog = page.getByTestId("fascicolo-entry-dialog");
  await dialog.waitFor();
  await page.waitForTimeout(600);
  return dialog;
}
async function save(dialog) {
  await dialog.getByTestId("fascicolo-entry-confirm").click();
  await dialog.waitFor({ state: "hidden", timeout: 60_000 }).catch(async () => {
    console.log("  la finestra non si è chiusa:", (await page.locator('[data-sonner-toast], [role="status"]').allInnerTexts()).join(" | ").slice(0, 200));
    await page.keyboard.press("Escape");
  });
  await page.waitForTimeout(1500);
}
/** Sceglie l'immagine: «Carica» se manca, «Sostituisci» se c'è già (la prova si può rilanciare). */
async function pick(dialog, slot) {
  const add = dialog.getByTestId(`fascicolo-upload-add-${slot}`);
  const button = (await add.count()) ? add : dialog.getByTestId(`fascicolo-upload-replace-${slot}`);
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), button.click()]);
  await chooser.setFiles(SAMPLE);
  await page.waitForTimeout(500);
}

await login();
await openFascicolo();
console.log("card all'inizio:", (await page.locator('[data-testid^="fascicolo-lead-"]').first().innerText()).replace(/\s+/g, " "));

// 1. Residenza
let dialog = await openRow("residence");
let fields = dialog.locator("input");
await fields.nth(0).fill("");
await fields.nth(0).pressSequentially("Bolog", { delay: 40 });
await dialog.getByRole("option").first().waitFor({ timeout: 20_000 });
await dialog.getByRole("option").first().dispatchEvent("mousedown");
await fields.nth(1).fill("Via");
await fields.nth(2).fill("Indipendenza");
await fields.nth(3).fill(N);
await fields.nth(4).fill("40121");
await save(dialog);
check("residenza salvata", await rowSays("residence", new RegExp(`Indipendenza ${N},`)), await rowText("residence"));

// 2. Documento d'identità: immagine, numero, scadenza
dialog = await openRow("identity");
await pick(dialog, "front");
fields = dialog.locator('input:not([type="file"])');
await fields.nth(2).fill(`CA000${N}AA`);
await fields.nth(3).fill("10/03/2031");
await save(dialog);
check("documento d'identità caricato", await rowSays("identity", new RegExp(`CA000${N}AA`)), await rowText("identity"));

// 3. Certificato medico: ricevuta, protocollo, visita, medico
dialog = await openRow("medical");
await pick(dialog, "front");
fields = dialog.locator('input:not([type="file"])');
await fields.nth(0).fill(`RM123456${N}`);
await fields.nth(1).fill("01/12/2026");
await dialog.getByRole("tab", { name: "Medico", exact: true }).click();
await page.waitForTimeout(300);
await save(dialog);
check("certificato medico scritto", await rowSays("medical", new RegExp(`RM123456${N}`)), await rowText("medical"));

// 4. Firma sostituita dalla segreteria
dialog = await openRow("photo");
await pick(dialog, "signature");
await save(dialog);
await page.waitForTimeout(4000);
dialog = await openRow("photo");
check("firma: «Caricata dalla segreteria»", /Caricata dalla segreteria/.test(await dialog.innerText()));
await page.keyboard.press("Escape");
await page.waitForTimeout(600);

// 5. Dati anagrafici: il sesso si cambia e si rimette com'era (due salvataggi).
for (const [label, expected] of [["Maschio", /Nato il/], ["Femmina", /Nata il/]]) {
  dialog = await openRow("name");
  await dialog.getByRole("tab", { name: label, exact: true }).click();
  await page.waitForTimeout(300);
  await save(dialog);
  check(`anagrafica: sesso «${label}»`, await rowSays("birth", expected), await rowText("birth"));
}

console.log("card alla fine:", (await page.locator('[data-testid^="fascicolo-lead-"]').first().innerText()).replace(/\s+/g, " "));
const go = page.getByTestId("fascicolo-give-go");
console.log("«Dai il via»:", (await go.count()) ? ((await go.isDisabled()) ? "spento" : "acceso") : "non c'è");
await page.screenshot({ path: `${OUT}/prova-fine.png` });

// 6. «Dai il via» a un fascicolo completo (Tommaso, in attesa). Al secondo giro è già partito.
await openFascicolo("tommaso");
const give = page.getByTestId("fascicolo-give-go");
if ((await give.count()) && !(await give.isDisabled())) {
  await give.click();
  const goDialog = page.getByTestId("give-go-dialog");
  await goDialog.waitFor();
  await page.waitForTimeout(1500);
  console.log("finestra del via:", (await goDialog.innerText()).replace(/\s+/g, " ").slice(0, 220));
  await goDialog.getByTestId("give-go-confirm").click();
  await goDialog.waitFor({ state: "hidden", timeout: 60_000 });
  let gone = false;
  for (let i = 0; i < 40 && !gone; i++) {
    gone = (await page.getByTestId("fascicolo-give-go").count()) === 0;
    if (!gone) await page.waitForTimeout(500);
  }
  check("via dato a Tommaso: il bottone non c'è più", gone, (await page.locator('[data-testid^="fascicolo-lead-"]').first().innerText()).replace(/\s+/g, " "));
} else {
  console.log("Tommaso: via già dato in un giro precedente, salto.");
}
await browser.close();
if (results.some((ok) => !ok)) process.exit(1);
