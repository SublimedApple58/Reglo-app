/** REG-882 I3 — ritaglia gli 8 stati della tavola approvata (invio.html) per il confronto affiancato. */
import { chromium } from "@playwright/test";

const DIR = process.env.DIR || "/tmp/hiro-anteprime/reg-882/invio";
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1720, height: 1000 } });
await p.goto(`file://${DIR}/invio.html`);
await p.waitForTimeout(800);
const els = await p.$$(".board > div > .sheet, .board > div > .page");
let i = 1;
for (const e of els) await e.screenshot({ path: `${DIR}/tav-${i++}.png` });
await b.close();
