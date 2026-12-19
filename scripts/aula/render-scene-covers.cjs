/**
 * Piano 010 — miniature delle scene di Aula per l'app (WebP 512×512).
 *
 * Il web disegna la miniatura dei temi senza figura dal vivo (`SceneStill`);
 * l'app non può, quindi qui si fotografa una volta ogni scena che può fare da
 * miniatura e si salva in `public/aula/covers/<scena>.webp`, più l'elenco in
 * `lib/aula/scene-covers.json`. Il test `tests/unit/quiz/figure-media.test.ts`
 * fallisce se una scena-miniatura resta senza immagine.
 *
 * Uso (dev server locale su :3637, Chrome installato):
 *   DOTENV_CONFIG_PATH=.env.staging NODE_OPTIONS=--require=dotenv/config npx next dev -p 3637
 *   node scripts/aula/render-scene-covers.cjs [filtro]
 */
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { chromium } = require("@playwright/test");
const sharp = require("sharp");

const BASE = process.env.COVER_BASE_URL || "http://localhost:3637";
const OUT = path.join(process.cwd(), "public/aula/covers");
const MANIFEST = path.join(process.cwd(), "lib/aula/scene-covers.json");

(async () => {
  const keys = JSON.parse(
    execFileSync("npx", ["tsx", "--conditions=react-server", "scripts/aula/cover-scene-keys.ts"], { encoding: "utf8" }),
  ).filter((k) => k.startsWith("scena:") && (!process.argv[2] || k.includes(process.argv[2])));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "scene-covers-"));
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: "chrome" });
  const page = await browser.newPage({ viewport: { width: 400, height: 400 }, deviceScaleFactor: 2 });
  for (const k of keys) {
    await page.goto(`${BASE}/it/aula-live/cover-render?k=${encodeURIComponent(k)}`, { waitUntil: "networkidle" });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(400);
    const png = path.join(tmp, "cover.png");
    await page.locator("#cover").screenshot({ path: png });
    await sharp(png).webp({ quality: 82 }).toFile(path.join(OUT, `${k.slice("scena:".length)}.webp`));
  }
  await browser.close();
  const all = fs
    .readdirSync(OUT)
    .filter((f) => f.endsWith(".webp"))
    .map((f) => `scena:${f.slice(0, -5)}`)
    .sort();
  fs.writeFileSync(MANIFEST, JSON.stringify(all, null, 2) + "\n");
  console.log(`miniature: ${keys.length} fatte, ${all.length} in tutto`);
})();
