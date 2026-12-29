/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
/**
 * REG-882 — verifica della «Situazione candidati» sul Portale VERO, sulla
 * SESSIONE GIÀ APERTA (Hiro, 23/12 sera). Solo lettura.
 *
 * - Niente login: se la sessione salvata non è viva ci si ferma (`noLogin`).
 * - Ingresso già provato: «Richiesta patenti» (PIN dal Portachiavi solo se il
 *   Portale mostra il form, al massimo UNA volta), poi SUPE, poi «Situazione
 *   Candidati» con UNA ricerca. Niente sedute, pren. candidato, verbali.
 * - Nessun retry, stop al primo imprevisto.
 * - A schermo SOLO: passi, intestazioni delle colonne (mascherate se non
 *   sono etichette), numero di righe, paginazione, POST passati. Nessun nome,
 *   codice fiscale, data o altro valore delle righe; niente file salvati.
 *
 *   DOTENV_CONFIG_PATH=.env.dev NODE_OPTIONS=--require=dotenv/config npx ts-node --transpile-only \
 *     --compiler-options '{"module":"commonjs","moduleResolution":"node","target":"ES2021","esModuleInterop":true}' \
 *     scripts/gestionale/reg882-portale-situazione.ts [--date-nel-campo] [--con-sedute] [--login-se-serve] [--origin http://127.0.0.1:<porta>]
 *
 *   Giro delle 9:30 (approvato da Hiro il 23/12): --date-nel-campo --con-sedute --login-se-serve
 *   Giro del 24/12 (percorso a clic): --arrivo-situazione --login-se-serve --cattura-errore <dir>
 */
export {};
const NodeModule = require("module");
const nodePath = require("path");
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

const COMPANY = "d1c62f9b-7120-4dc9-b599-852261194653";
const STORE_DIR = nodePath.join(os.homedir(), ".reglo-portale", "sessioni");
const KEYCHAIN_SERVICE = "reglo-portale-pin-reg882";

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

const romeHour = () => Number(new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", hour: "2-digit", hourCycle: "h23" }).format(new Date()));

async function main() {
  const args = process.argv.slice(2);
  const i = args.indexOf("--origin");
  const origin = i >= 0 ? args[i + 1] : undefined;
  const finto = Boolean(origin);
  if (finto && !/^http:\/\/127\.0\.0\.1:\d+$/.test(origin!)) throw new Error("--origin vale solo per il Portale finto su 127.0.0.1");
  if (!finto && (romeHour() < 8 || romeHour() >= 20)) throw new Error("Fuori orario (8-20 ora di Roma).");

  const { PortaleSession, localProfileStore, memoryStore } = require("../../lib/portale/session");
  const { runPercorsoSuSessione } = require("../../lib/portale/reading/percorso");
  const prisma = finto ? null : require("../../db/prisma").prisma;
  const session = new PortaleSession({
    companyId: COMPANY,
    origin,
    // Sul finto MAI lo store vero: lo leggerebbe e, a sessione «scaduta», potrebbe toccarlo.
    store: finto ? memoryStore() : localProfileStore(STORE_DIR),
    screenshots: false,
    pinProvider: finto ? () => "000000" : pinFromKeychain,
    maxPinSubmits: 1,
    // `--login-nuovo` (24/12): la sessione salvata non si usa, si parte da un login (dalla home, a clic).
    staleAfterMs: process.argv.includes("--login-nuovo") ? 0 : undefined,
    log: (l: string) => console.log(`  · ${l}`),
  });
  try {
    // `--date-nel-campo`: SOLO col via di Hiro, se i campi data risultano calendari in sola lettura.
    const readonlyDates = args.includes("--date-nel-campo") ? "dom" : undefined;
    // `--con-sedute` (giro delle 9:30): anche le sedute d'esame, nello stesso browser.
    // `--login-se-serve` (giro delle 9:30): se la sessione della notte è morta, UN login (regole della coda).
    // `--arrivo-situazione` (24/12): dal menu fino alla pagina Situazione Candidati, nessuna ricerca.
    // `--ricognizione <dir> --clic "A>B>C"` (piano 015, fase 0): voci cliccate per etichetta, catture mascherate.
    const ri = args.indexOf("--ricognizione");
    const ricognizioneDir = ri >= 0 ? args[ri + 1] : undefined;
    const ki = args.indexOf("--clic");
    const clic = ki >= 0 ? args[ki + 1].split(">").map((x) => x.trim()).filter(Boolean) : undefined;
    const only = ricognizioneDir ? "ricognizione" : args.includes("--ricerca-situazione") ? "ricerca-situazione" : args.includes("--arrivo-situazione") ? "arrivo-situazione" : args.includes("--con-sedute") ? "sedute-situazione" : "situazione";
    const noLogin = !args.includes("--login-se-serve");
    // `--cattura-errore <dir>`: a un errore, screenshot e testo (mascherato) della pagina (Tiziano, 24/12).
    const ci = args.indexOf("--cattura-errore");
    const errorCaptureDir = ci >= 0 ? args[ci + 1] : undefined;
    // `--filtri-prenotati` (24/12, ok di Tiziano): CONSEGUIMENTO + PATENTE + PRENOTATI.
    const filtriSituazione = args.includes("--filtri-prenotati")
      ? { "Tipo Sessione": "CONSEGUIMENTO", "Conseguimento Esame": "PATENTE", "Stato Candidati": "PRENOTATI" }
      : undefined;
    // `--quiz-e-guida` (24/12): due ricerche nello stesso giro, prima QUIZ poi GUIDA.
    // `--guida-e-dettaglio` (24/12): GUIDA (QUIZ solo se GUIDA è vuota), poi «DETTAGLIO» di una seduta.
    const dettaglio = args.includes("--guida-e-dettaglio");
    const tipiEsame = dettaglio ? ["GUIDA", "QUIZ"] : args.includes("--quiz-e-guida") ? ["QUIZ", "GUIDA"] : undefined;
    const r = await runPercorsoSuSessione(session, { only, noLogin, readonlyDates, errorCaptureDir, filtriSituazione, tipiEsame, dettaglio, ricognizioneDir, clic, log: (l: string) => console.log(`  ${l}`) });
    console.log(
      JSON.stringify(
        {
          esito: r.outcome,
          login: r.login,
          stop: r.stop,
          passi: r.steps.map((s: any) => ({ passo: s.step, stato: s.status, nota: s.note ? JSON.parse(s.note.startsWith("{") ? s.note : JSON.stringify(s.note)) : undefined })),
          // 403/429: chi ha risposto (codice, URL senza query, intestazioni non sensibili).
          blocco: r.blocco,
          postPassati: r.run.allowedPosts,
          bloccate: r.run.blockedRequests,
        },
        null,
        2,
      ),
    );
  } finally {
    await session.close();
    await prisma?.$disconnect();
  }
}
main().catch((e: any) => {
  console.error(e instanceof Error ? e.message.split("\n")[0] : e);
  process.exit(1);
});
