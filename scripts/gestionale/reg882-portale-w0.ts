/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
/**
 * REG-882 W0 (piano gestionale 013): ricognizione in SOLA LETTURA dietro il PIN.
 *
 * - Solo di giorno (8-20 ora di Roma): di notte il Portale non autentica
 *   («Unknown LDAP exception», 23/12 all'1:50), lo script si rifiuta di partire.
 * - UN login, profilo persistente, pause 3-6 s, stop al primo 403 del firewall.
 * - PIN letto dal Portachiavi di macOS (servizio `reglo-portale-pin-reg882`)
 *   solo al momento dell'invio del form PIN, mai salvato né stampato. Al primo
 *   errore di PIN ci si ferma (il lettore registra l'accesso fallito).
 * - Dentro le app solo link GET, mai quelli che annullano, confermano, stampano,
 *   pagano o inviano. Nessun form compilato oltre al PIN.
 * - Da ogni pagina esce SOLO la struttura mascherata (`lib/portale/structure`):
 *   niente HTML, niente screenshot, niente valori. Il file va nella cartella
 *   indicata con --out (temporanea, da cancellare a fine lavoro).
 *
 *   DOTENV_CONFIG_PATH=.env.dev NODE_OPTIONS=--require=dotenv/config npx ts-node --transpile-only \
 *     --compiler-options '{"module":"commonjs","moduleResolution":"node","target":"ES2021","esModuleInterop":true}' \
 *     scripts/gestionale/reg882-portale-w0.ts --out <cartella temporanea> [--apps patenti,supe] [--max 10]
 */
export {};
const NodeModule = require("module");
const nodePath = require("path");
const fs = require("fs");
const os = require("os");
const { execFileSync } = require("child_process");
const REPO_ROOT = nodePath.join(__dirname, "..", "..");
const originalResolve = NodeModule._resolveFilename;
NodeModule._resolveFilename = function (request: string, ...rest: unknown[]) {
  if (request === "server-only") return originalResolve.call(this, "path", ...rest);
  const target = request.startsWith("@/") ? nodePath.join(REPO_ROOT, request.slice(2)) : request;
  return originalResolve.call(this, target, ...rest);
};
require("dotenv").config({ path: nodePath.join(REPO_ROOT, ".env.local"), override: false });

const COMPANY = "d1c62f9b-7120-4dc9-b599-852261194653"; // Reglo srl (dev)
const BASE = "https://www.ilportaledellautomobilista.it";
const PROFILE_DIR = nodePath.join(os.homedir(), ".reglo-portale", "profilo-reg882");
const KEYCHAIN_SERVICE = "reglo-portale-pin-reg882";

const APPS: Record<string, { entry: string; pathPrefix: RegExp }> = {
  patenti: { entry: "Richiesta patenti", pathPrefix: /^\/RichiestaPatenti\//i },
  supe: { entry: "Sistema Unico Prenotazione Esame", pathPrefix: /^\/prenotazione/i },
};

/** Link che non si aprono mai, nemmeno in GET. */
const UNSAFE = /annull|cancell|elimin|conferm|invia|invio|salva|stamp|pdf|paga|pagam|logout|logoff|esci|scarica|download|rinunc|revoc|abbina|chiudi|prenota(?!zion)|disdic|sposta|modific|cambia|password|javascript:/i;

const pause = () => new Promise((r) => setTimeout(r, 3000 + Math.floor(Math.random() * 3000)));

function pinFromKeychain(): string | null {
  try {
    const v = execFileSync("security", ["find-generic-password", "-s", KEYCHAIN_SERVICE, "-w"], { stdio: ["ignore", "pipe", "ignore"] })
      .toString()
      .trim();
    return v || null;
  } catch {
    return null;
  }
}

/** Di notte il Portale non autentica: login solo fra le 8 e le 20, ora di Roma. */
function daytimeInRome(d = new Date()) {
  const h = Number(new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", hour: "2-digit", hourCycle: "h23" }).format(d));
  return h >= 8 && h < 20;
}

async function main() {
  if (!daytimeInRome()) throw new Error("Fuori orario: il login al Portale si fa solo fra le 8 e le 20 (ora di Roma).");
  const args = process.argv.slice(2);
  const outIdx = args.indexOf("--out");
  if (outIdx < 0) throw new Error("Serve --out <cartella temporanea>");
  const outDir = args[outIdx + 1];
  const appsIdx = args.indexOf("--apps");
  const apps = (appsIdx >= 0 ? args[appsIdx + 1] : "patenti,supe").split(",").filter((a) => APPS[a]);
  const maxIdx = args.indexOf("--max");
  const maxPages = maxIdx >= 0 ? Number(args[maxIdx + 1]) : 10;
  fs.mkdirSync(outDir, { recursive: true });

  const { runPortaleReader, detectFirewallBlock } = require("../../lib/portale/reader");
  const { maskFrame, maskHref, collectRawFrameInBrowser, isSafeLabel, isSafeHeader, shape } = require("../../lib/portale/structure");
  const { TABLE_EXTRACTOR } = require("../../lib/portale/reading/parse");
  const { emptyReading, addTables, summarizeReading } = require("../../lib/portale/reading/collect");
  // Lettura SOLO in memoria: mai su DB né su file; esce solo il riepilogo di numeri.
  const reading = emptyReading(new Date().toISOString());
  const { prisma } = require("../../db/prisma");

  const pages: any[] = [];
  const log = (...a: unknown[]) => console.log(...a);
  let dispatchPermits = 0;
  const blocked: string[] = [];

  const snapshotPage = async (page: any, slug: string, status: number | null) => {
    const frames = [];
    for (const fr of page.frames()) {
      const raw = await fr.evaluate(collectRawFrameInBrowser).catch(() => null);
      if (raw) frames.push(maskFrame(raw));
    }
    for (const fr of page.frames()) {
      const tables = await fr.evaluate(TABLE_EXTRACTOR).catch(() => []);
      addTables(reading, tables);
    }
    const entry = { slug, status, url: maskHref(page.url()), frames };
    pages.push(entry);
    fs.writeFileSync(nodePath.join(outDir, "struttura.json"), JSON.stringify(pages, null, 2));
    const f0 = frames[0];
    log("PAGINA", slug, status, entry.url, `form=${frames.reduce((n, f) => n + f.forms.length, 0)}`, `tabelle=${frames.reduce((n, f) => n + f.tables.length, 0)}`, f0?.headings?.slice(0, 3)?.join(" | ") ?? "");
  };

  const goto = async (page: any, url: string, slug: string) => {
    await pause();
    const resp = await page.goto(url, { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("load").catch(() => null);
    await page.waitForTimeout(1500);
    const fw = await detectFirewallBlock(page, resp?.status() ?? null);
    if (fw) throw new Error(`firewall su ${slug}: ${fw}`);
    return resp?.status() ?? null;
  };

  const linkByText = async (page: any, text: string): Promise<string | null> =>
    page
      .$$eval("a[href]", (els: Element[], want: string) => {
        const a = els.find((e) => (e.textContent ?? "").replace(/\s+/g, " ").trim() === want);
        return a ? (a as HTMLAnchorElement).href : null;
      }, text)
      .catch(() => null);

  try {
    const res = await runPortaleReader({
      companyId: COMPANY,
      mode: "login",
      screenshots: false,
      profileDir: PROFILE_DIR,
      pinProvider: pinFromKeychain,
      maxPinSubmits: apps.length,
      takeDispatchPermit: () => {
        if (dispatchPermits <= 0) return false;
        dispatchPermits--;
        return true;
      },
      afterLogin: async (page: any, helpers: any) => {
        page.on("requestfailed", (r: any) => {
          if (r.failure()?.errorText?.includes("BLOCKED")) blocked.push(`${r.method()} ${maskHref(r.url())}`);
        });
        // Si parte dalla pagina d'arrivo del login (ricaricare la home è andato in timeout il 22/12).
        const servizi = await linkByText(page, "Accesso ai servizi");
        if (!servizi) throw new Error("Voce «Accesso ai servizi» non trovata nella pagina d'arrivo");
        for (const app of apps) {
          const { entry, pathPrefix } = APPS[app];
          await goto(page, servizi, `servizi-${app}`);
          const href = await linkByText(page, entry);
          if (!href) throw new Error(`Voce «${entry}» non trovata`);
          dispatchPermits = 1;
          const st = await goto(page, href, `${app}-ingresso`);
          dispatchPermits = 0;
          const askPin = await page.$("input[name='loginView.pin']");
          if (askPin) {
            const pin = await helpers.submitPin(page);
            log("PIN", app, pin.outcome);
            if (!pin.ok) throw new Error(`STOP PIN: ${pin.outcome} ${pin.message ?? ""}`);
          }
          await snapshotPage(page, `${app}-01-dopo-pin`, st);

          // Link GET sicuri dentro l'app, in ampiezza, al massimo maxPages pagine.
          const seen = new Set<string>([page.url().split("#")[0]]);
          const queue: { href: string; text: string }[] = [];
          const enqueue = async () => {
            const links: { text: string; href: string }[] = [];
            for (const fr of page.frames()) {
              const l = await fr
                .$$eval("a[href]", (els: Element[]) =>
                  els.map((a) => ({ text: (a.textContent ?? "").replace(/\s+/g, " ").trim(), href: (a as HTMLAnchorElement).href })),
                )
                .catch(() => []);
              links.push(...l);
            }
            for (const l of links) {
              let u: URL;
              try {
                u = new URL(l.href);
              } catch {
                continue;
              }
              if (u.origin !== BASE || !pathPrefix.test(u.pathname)) continue;
              if (UNSAFE.test(l.href) || UNSAFE.test(l.text)) continue;
              const key = l.href.split("#")[0];
              if (seen.has(key)) continue;
              seen.add(key);
              queue.push({ href: key, text: l.text });
            }
          };
          await enqueue();
          let n = 1;
          while (queue.length && n < maxPages) {
            const next = queue.shift()!;
            n++;
            const slug = `${app}-${String(n).padStart(2, "0")}`;
            try {
              const s = await goto(page, next.href, slug);
              await snapshotPage(page, slug, s);
              await enqueue();
            } catch (e) {
              const m = e instanceof Error ? e.message.split("\n")[0] : String(e);
              if (/firewall/i.test(m)) throw e;
              log("ERR", slug, m.slice(0, 160));
            }
          }
          log("CODA RIMASTA", app, queue.length);
        }
      },
    });
    const { links: _l, screenshot: _s, ...rest } = res;
    void _l;
    void _s;
    const masked = (h: string) => (isSafeLabel(h) || isSafeHeader(h) ? h : shape(h));
    const summary = { reading: summarizeReading(reading, masked), outcome: rest.outcome, message: rest.message, allowed: rest.allowedPosts, blocked: [...new Set([...rest.blockedRequests.map(maskHref), ...blocked])] };
    fs.writeFileSync(nodePath.join(outDir, "esito.json"), JSON.stringify(summary, null, 2));
    log(JSON.stringify(summary, null, 2));
  } finally {
    await prisma.$disconnect();
  }
}
main().catch((e) => {
  console.error(e instanceof Error ? e.message.split("\n")[0] : e);
  process.exit(1);
});
