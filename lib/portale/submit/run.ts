import "server-only";

import fs from "fs";
import os from "os";
import path from "path";

import type { Page } from "@playwright/test";

import { prisma } from "@/db/prisma";
import type { PortalePreview } from "@/lib/portale/preview";
import { runPortaleReader, type PortaleReaderDeps } from "@/lib/portale/reader";
import { TABLE_EXTRACTOR, parseExamRequests, type PortaleTable } from "@/lib/portale/reading/parse";

import { portaleSubmitOrigin } from "./target";
import type { SubmissionStepKey } from "./view";

/**
 * REG-882 I1 — invio di una pratica, SOLO verso il Portale finto in locale
 * (`portaleSubmitOrigin`). Il giro: accesso (login + PIN), form compilato coi
 * valori dell'anteprima, controllo che il form mostri gli stessi valori,
 * conferma (un solo POST), ricevuta. Dopo «Conferma» senza risposta l'esito è
 * `unknown` e non si rimanda mai da soli: si chiarisce con `verifyPortaleSubmission`.
 *
 * Le credenziali del Portale finto non sono quelle dell'autoscuola: il giro
 * non legge né scrive `PortaleCredential`.
 */

const FINTO_DEPS: PortaleReaderDeps = {
  getStatus: (async () => ({
    configured: true,
    consent: { textVersion: "finto", acceptedAt: new Date().toISOString(), acceptedByName: null },
    lastCheckOk: null,
  })) as unknown as PortaleReaderDeps["getStatus"],
  loadSecret: (async () => ({ username: "reglo-finto", password: "reglo-finto" })) as unknown as PortaleReaderDeps["loadSecret"],
  recordCheck: async () => undefined,
};
/** Ricevute del Portale finto: cartella temporanea, mai nel repo. */
export const FINTO_RECEIPTS_DIR = path.join(os.tmpdir(), "reglo-portale-finto-ricevute");
const FINTO_PIN = () => process.env.PORTALE_FINTO_PIN ?? "000000";
/** Attesa della ricevuta dopo «Conferma» sul Portale finto. */
const CONFIRM_WAIT_MS = Number(process.env.PORTALE_FINTO_CONFIRM_WAIT_MS ?? 12_000);

export { previewHash } from "./hash";

/** Campi che vanno sul form: valorizzati, senza i «Controlli di Reglo». */
function formFields(preview: PortalePreview) {
  const out: { name: string; label: string; value: string }[] = [];
  const seen = new Set<string>();
  for (const g of preview.groups) {
    if (g.key === "checks") continue;
    for (const f of g.fields) {
      if (!f.value || f.state === "missing" || f.state === "invalid") continue;
      const name = seen.has(f.key) ? `${g.key}.${f.key}` : f.key;
      seen.add(f.key);
      out.push({ name, label: f.label, value: f.value });
    }
  }
  return out;
}

async function setStep(id: string, steps: { key: SubmissionStepKey; at: string }[], key: SubmissionStepKey) {
  steps.push({ key, at: new Date().toISOString() });
  await prisma.portaleSubmission.update({ where: { id }, data: { steps } });
}

async function finish(id: string, data: Parameters<typeof prisma.portaleSubmission.update>[0]["data"]) {
  await prisma.portaleSubmission.update({ where: { id }, data: { ...data, finishedAt: new Date() } });
}

/** Ingresso nell'app «Richiesta patenti» del Portale finto: voci, passaggio SSO, PIN. */
async function enterApp(page: Page, submitPin: (p: Page) => Promise<{ ok: boolean; outcome: string }>, allowDispatch: () => void) {
  await page.click("text=Accesso ai servizi");
  await page.waitForLoadState("load");
  allowDispatch();
  await page.click("text=Richiesta patenti");
  await page.waitForLoadState("load");
  if (await page.$("input[name='loginView.pin']")) {
    const pin = await submitPin(page);
    if (!pin.ok) return pin.outcome;
  }
  return null;
}

export async function runPortaleSubmission(submissionId: string) {
  const sub = await prisma.portaleSubmission.findUnique({ where: { id: submissionId } });
  if (!sub || sub.status !== "pending") return;
  const origin = portaleSubmitOrigin();
  if (!origin) {
    await finish(submissionId, { status: "stopped", errorCode: "no-target", errorMessage: "Invio spento." });
    return;
  }
  const preview = sub.preview as unknown as PortalePreview;
  const steps: { key: SubmissionStepKey; at: string }[] = [];
  let permits = 0;
  let outcome: { status: string; data: Record<string, unknown> } | null = null;

  const res = await runPortaleReader({
    companyId: sub.companyId,
    mode: "login",
    origin,
    deps: FINTO_DEPS,
    screenshots: false,
    authWaitMs: 15_000,
    pinProvider: FINTO_PIN,
    takeDispatchPermit: () => permits-- > 0,
    afterLogin: async (page, helpers) => {
      const stop = await enterApp(page, helpers.submitPin, () => (permits = 1));
      if (stop) {
        outcome = { status: "stopped", data: { errorCode: stop } };
        return;
      }
      await setStep(submissionId, steps, "access");

      const fields = formFields(preview);
      const campi = fields.map((f) => `${f.name}|${f.label.replace(/[,|]/g, " ")}`).join(",");
      await page.goto(`${origin}/RichiestaPatenti/inserimento.jsp?tipo=${preview.kind}&campi=${encodeURIComponent(campi)}`, { waitUntil: "load" });
      for (const f of fields) await page.fill(`#ins [name="${f.name}"]`, f.value);
      await setStep(submissionId, steps, "compiled");

      // Il form deve mostrare esattamente i valori dell'anteprima, sennò non si conferma.
      const shown = await page.$$eval("#ins input:not([type=hidden]):not([type=submit])", (els) =>
        Object.fromEntries(els.map((e) => [(e as HTMLInputElement).name, (e as HTMLInputElement).value])),
      );
      const diff = fields.find((f) => shown[f.name] !== f.value);
      if (diff) {
        outcome = { status: "stopped", data: { errorCode: "mismatch", errorMessage: diff.label } };
        return;
      }
      await setStep(submissionId, steps, "check");

      const action = await page.$eval("#ins", (f) => (f as HTMLFormElement).action);
      if (!helpers.armSubmit(action)) {
        outcome = { status: "stopped", data: { errorCode: "no-target" } };
        return;
      }
      const navP = page.waitForNavigation({ waitUntil: "load", timeout: CONFIRM_WAIT_MS }).catch(() => null);
      await page.click("#ins input[type=submit]", { noWaitAfter: true });
      const nav = await navP;
      if (!nav) {
        outcome = { status: "unknown", data: {} };
        return;
      }
      const err = await page.$eval(".errorMessage", (e) => (e.textContent ?? "").trim()).catch(() => null);
      if (err) {
        const code = /^([A-Z]{2}\d{3,5})\b/.exec(err)?.[1] ?? null;
        outcome = { status: "rejected", data: { errorCode: code, errorMessage: err } };
        return;
      }
      const tables = (await page.evaluate(TABLE_EXTRACTOR)) as PortaleTable[];
      const row = tables.flatMap((t) => parseExamRequests(t))[0];
      if (!row) {
        outcome = { status: "unknown", data: {} };
        return;
      }
      await setStep(submissionId, steps, "confirm");
      // Ricevuta: cattura della pagina del Portale finto (dati di prova), fuori dal repo.
      const receiptPath = path.join(FINTO_RECEIPTS_DIR, `${submissionId}.png`);
      fs.mkdirSync(FINTO_RECEIPTS_DIR, { recursive: true });
      const shot = await page.screenshot({ path: receiptPath, fullPage: true }).then(() => true).catch(() => false);
      outcome = {
        status: "sent",
        data: { marcaOperativa: row.marcaOperativa, protocollo: row.protocollo, portaleStatus: row.status, receiptKey: shot ? `finto/${submissionId}.png` : null },
      };
    },
  });

  const final = outcome as { status: string; data: Record<string, unknown> } | null;
  if (final) {
    await finish(submissionId, { status: final.status, ...final.data });
    return;
  }
  // L'accesso non è arrivato all'app: login respinto, firewall, errore tecnico.
  const code = res.outcome === "logged-in" ? "error" : res.outcome;
  await finish(submissionId, { status: "stopped", errorCode: code, errorMessage: res.message });
}

/**
 * «Cerca sul Portale» dopo un esito incerto: si cerca la pratica per codice
 * fiscale. Trovata = `sent` con i suoi numeri; non trovata = `void` (la
 * pratica torna pronta). Nessun nuovo invio qui dentro.
 */
export async function verifyPortaleSubmission(submissionId: string) {
  const sub = await prisma.portaleSubmission.findUnique({ where: { id: submissionId } });
  if (!sub || sub.status !== "unknown") return;
  const origin = portaleSubmitOrigin();
  if (!origin) return;
  const preview = sub.preview as unknown as PortalePreview;
  const cf = preview.groups.flatMap((g) => g.fields).find((f) => f.key === "taxCode")?.value ?? "";
  let permits = 0;
  let found: ReturnType<typeof parseExamRequests>[number] | null | undefined;
  await runPortaleReader({
    companyId: sub.companyId,
    mode: "login",
    origin,
    deps: FINTO_DEPS,
    screenshots: false,
    authWaitMs: 15_000,
    pinProvider: FINTO_PIN,
    takeDispatchPermit: () => permits-- > 0,
    afterLogin: async (page, helpers) => {
      const stop = await enterApp(page, helpers.submitPin, () => (permits = 1));
      if (stop) return;
      await page.goto(`${origin}/RichiestaPatenti/ricerca-cf.jsp?cf=${encodeURIComponent(cf)}`, { waitUntil: "load" });
      const tables = (await page.evaluate(TABLE_EXTRACTOR)) as PortaleTable[];
      found = tables.flatMap((t) => parseExamRequests(t)).at(-1) ?? null;
    },
  });
  if (found === undefined) return; // accesso non riuscito: resta da verificare
  await prisma.portaleSubmission.update({
    where: { id: submissionId },
    data: found
      ? {
          status: "sent",
          marcaOperativa: found.marcaOperativa,
          protocollo: found.protocollo,
          portaleStatus: found.status,
          verifiedAt: new Date(),
          steps: [...((sub.steps as unknown[]) ?? []), { key: "confirm", at: new Date().toISOString() }] as object[],
          finishedAt: new Date(),
        }
      : { status: "void", verifiedAt: new Date() },
  });
}
