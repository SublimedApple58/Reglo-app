/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
/**
 * REG-882 (piano 011, fase b): un giro di esplorazione del Portale in SOLA
 * LETTURA. UN solo login, profilo persistente, user agent normale, navigazione
 * lenta (3-6 s tra le pagine, una alla volta), solo GET (più il sensore del
 * firewall, consentito da Tiziano). Al primo 403/challenge si ferma senza
 * riprovare. Per ogni pagina: cattura, testo, link, form (struttura, mai valori)
 * in /tmp/hiro-anteprime/reg-882/esplora-<ts>/. Nessun form inviato.
 *
 *   scripts/gestionale/reg882-portale-esplora.ts [/percorso ...] [--follow "Testo voce" ...]
 * (stesso comando di reg882-portale-login.ts)
 */
export {};
const NodeModule = require("module");
const nodePath = require("path");
const fs = require("fs");
const os = require("os");
const REPO_ROOT = nodePath.join(__dirname, "..", "..");
const originalResolve = NodeModule._resolveFilename;
NodeModule._resolveFilename = function (request: string, ...rest: unknown[]) {
  if (request === "server-only") return originalResolve.call(this, "path", ...rest);
  const target = request.startsWith("@/") ? nodePath.join(REPO_ROOT, request.slice(2)) : request;
  return originalResolve.call(this, target, ...rest);
};
require("dotenv").config({ path: nodePath.join(REPO_ROOT, ".env.local"), override: false });

const DEFAULT_COMPANY_DEV = "d1c62f9b-7120-4dc9-b599-852261194653";
const BASE = "https://www.ilportaledellautomobilista.it";
const PROFILE_DIR = nodePath.join(os.homedir(), ".reglo-portale", "profilo-reg882");

const pause = () => new Promise((r) => setTimeout(r, 3000 + Math.floor(Math.random() * 3000)));

async function dumpFrame(frame: any) {
  return frame.evaluate(() => {
    const vis = (e: Element) => (e as HTMLElement).getClientRects().length > 0;
    return {
      url: location.href.split("?")[0],
      title: document.title,
      text: (document.body.innerText ?? "").replace(/\n{3,}/g, "\n\n").slice(0, 15000),
      links: [...document.querySelectorAll("a[href]")]
        .filter(vis)
        .map((a) => ({ text: (a.textContent ?? "").replace(/\s+/g, " ").trim(), href: (a as HTMLAnchorElement).href.split("?")[0], hasQuery: (a as HTMLAnchorElement).href.includes("?") }))
        .filter((l) => l.text),
      forms: [...document.querySelectorAll("form")].map((f) => ({
        id: f.id,
        name: f.getAttribute("name"),
        action: (f.action ?? "").split("?")[0],
        method: (f.method ?? "get").toLowerCase(),
        fields: [...f.querySelectorAll("input,select,textarea,button")].map((i: any) => ({
          tag: i.tagName, type: i.type, name: i.name, id: i.id,
          label: ((i.labels?.[0]?.textContent ?? "") || (i.type === "submit" || i.tagName === "BUTTON" ? i.value || i.textContent : "")).replace(/\s+/g, " ").trim().slice(0, 80),
          options: i.tagName === "SELECT" ? [...i.options].slice(0, 40).map((o: any) => o.textContent.trim()) : undefined,
        })),
      })),
      iframes: [...document.querySelectorAll("iframe")].map((f) => (f as HTMLIFrameElement).src.split("?")[0]),
    };
  });
}

async function main() {
  const args = process.argv.slice(2);
  const i = args.indexOf("--company");
  const companyId = i >= 0 ? args[i + 1] : DEFAULT_COMPANY_DEV;
  const targets = args.filter((a) => a.startsWith("/"));
  const follow: string[] = [];
  for (let k = 0; k < args.length; k++) if (args[k] === "--follow") follow.push(args[k + 1]);
  const outDir = nodePath.join("/tmp/hiro-anteprime/reg-882", `esplora-${Date.now()}`);
  fs.mkdirSync(outDir, { recursive: true });

  const { runPortaleReader, detectFirewallBlock } = require("../../lib/portale/reader");
  const { prisma } = require("../../db/prisma");

  // Permesso per il POST di passaggio SSO: si arma solo aprendo queste voci, una volta per apertura.
  // Tiziano 21/12: ok anche per tutte le voci di «Accesso ai servizi» (--dispatch sui percorsi), mai per inviare form.
  const DISPATCH_OK = new Set(["Richiesta patenti", "Sistema Unico Prenotazione Esame"]);
  const dispatchPaths = args.includes("--dispatch");
  let dispatchPermits = 0;
  const takeDispatchPermit = () => {
    if (dispatchPermits <= 0) return false;
    dispatchPermits--;
    return true;
  };

  const findLinks = async (page: any, found: Map<string, string>) => {
    for (const t of follow) {
      if (found.has(t)) continue;
      const href = await page
        .$$eval("a[href]", (els: Element[], want: string) => {
          const a = els.find((e) => (e.textContent ?? "").replace(/\s+/g, " ").trim() === want);
          return a ? (a as HTMLAnchorElement).href : null;
        }, t)
        .catch(() => null);
      if (href && /^https?:/.test(href)) found.set(t, href);
    }
  };

  const SKIP = /modifica-dati|modifica-password|ChangePassword|logout|esci/i;
  const blockedLog: string[] = [];
  let hooked = false;
  const visit = async (page: any, url: string, slug: string) => {
    if (SKIP.test(url)) {
      console.log("SALTATO", slug);
      return;
    }
    if (!hooked) {
      hooked = true;
      page.on("requestfailed", (r: any) => {
        if (r.failure()?.errorText?.includes("BLOCKED")) blockedLog.push(`${slug}: ${r.method()} ${r.url().split("?")[0]}`);
      });
    }
    await pause();
    const resp = await page.goto(url, { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("load").catch(() => null);
    await page.waitForTimeout(1500);
    await page.screenshot({ path: nodePath.join(outDir, `${slug}.png`), fullPage: true });
    const blocked = await detectFirewallBlock(page, resp?.status() ?? null);
    if (blocked) throw new Error(`firewall su ${slug}: ${blocked}`);
    const frames = [];
    for (const fr of page.frames()) frames.push(await dumpFrame(fr).catch((e: Error) => ({ url: fr.url(), error: e.message })));
    fs.writeFileSync(nodePath.join(outDir, `${slug}.json`), JSON.stringify(frames, null, 2));
    console.log("OK", slug, resp?.status());
  };

  try {
    const res = await runPortaleReader({
      companyId,
      mode: "login",
      shotsDir: outDir,
      profileDir: PROFILE_DIR,
      takeDispatchPermit,
      afterLogin: async (page: any) => {
        const found = new Map<string, string>();
        for (const [n, path] of targets.entries()) {
          dispatchPermits = dispatchPaths ? 1 : 0;
          const name = `${String(n + 1).padStart(2, "0")}-${path.split("/").filter(Boolean).join("-").replace(/[^a-zA-Z0-9-]+/g, "").slice(0, 50)}`;
          try {
            await visit(page, BASE + path, name);
          } catch (e) {
            if (/firewall/i.test(String(e))) throw e;
            console.log("ERR", name, e instanceof Error ? e.message.split("\n")[0] : e);
          }
          dispatchPermits = 0;
          await findLinks(page, found);
        }
        // Le voci si aprono nell'ordine di --follow; i link trovati nelle pagine aperte valgono per le voci dopo.
        const done = new Set<string>();
        let m = 0;
        for (const t of follow) {
          const href = found.get(t);
          if (!href || done.has(t)) continue;
          done.add(t);
          m++;
          dispatchPermits = DISPATCH_OK.has(t) ? 1 : 0;
          console.log("FOLLOW", t, "->", href.split("?")[0], href.includes("?") ? "(con query)" : "");
          try {
            await visit(page, href, `f${m}-${t.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40)}`);
          } catch (e) {
            if (/firewall/i.test(String(e))) throw e;
            console.log("ERR", t, e instanceof Error ? e.message.split("\n")[0] : e);
          }
          dispatchPermits = 0;
          await findLinks(page, found);
        }
        for (const t of follow) if (!found.has(t)) console.log("NON TROVATO", t);
      },
    });
    const { links: _l, ...rest } = res;
    void _l;
    fs.writeFileSync(nodePath.join(outDir, "esito.json"), JSON.stringify(rest, null, 2));
    fs.writeFileSync(nodePath.join(outDir, "bloccati-per-pagina.txt"), blockedLog.join("\n"));
    console.log(JSON.stringify({ outcome: rest.outcome, message: rest.message, outDir, allowed: rest.allowedPosts, blocked: [...new Set(rest.blockedRequests)] }, null, 2));
  } finally {
    await prisma.$disconnect();
  }
}
main().catch((e) => { console.error(e instanceof Error ? e.message.split("\n")[0] : e); process.exit(1); });
