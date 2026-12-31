/**
 * REG-882 piano 018 fase 6 — il worker della coda sul Portale VERO, acceso in locale sul Mac (solo letture).
 *
 * È lo stesso `startPortaleWorkerFromEnv` del deploy, con tre differenze locali:
 * - il PIN arriva dal Portachiavi (`reglo-portale-pin-reg882`) e resta SOLO in memoria (sul DB dev non c'è);
 * - la chiave della sessione è generata in memoria: nessun file in chiaro, UN browser per tutto il processo;
 * - ascolta solo su 127.0.0.1 con un token casuale (nessuno lo chiama da fuori: lavora la coda).
 *
 * Regole (lib/portale/CLAUDE.md): un solo processo al giorno, MAI riavviarlo per caricare codice nuovo;
 * login solo se la sessione è davvero scaduta; al 403 la coda si ferma (famiglia B → interruttore).
 * Le scritture restano vietate: il runtime le esegue solo con `origin` del Portale finto.
 *
 *   node scripts/portale-worker/build.mjs && PLAYWRIGHT_BROWSERS_PATH=~/Library/Caches/ms-playwright \
 *     caffeinate -is node --env-file=.env.dev --env-file=.env.local dist/portale-worker/vero-locale.cjs
 */
import { execFileSync } from "child_process";
import crypto from "crypto";
import os from "os";
import path from "path";

import fs from "fs";

import dotenv from "dotenv";

import * as credenziali from "@/lib/portale/credentials";
import { closeOnSignals, startPortaleWorkerFromEnv } from "@/lib/portale/worker/main";

dotenv.config({ path: ".env.dev" });
dotenv.config({ path: ".env.local", override: false });

const dalPortachiavi = (servizio: string) => {
  try {
    return execFileSync("security", ["find-generic-password", "-s", servizio, "-w"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim() || null;
  } catch {
    return null;
  }
};

async function main() {
  if (process.env.PORTALE_ORIGIN) throw new Error("PORTALE_ORIGIN impostata: questo avvio è solo per il Portale vero.");
  if (!(process.env.DATABASE_URL ?? "").includes("ep-royal-dew-a2n9xoz9")) throw new Error("Non è il DB dev: fermo.");
  if (!process.env.PORTALE_CREDENTIALS_KEY) throw new Error("PORTALE_CREDENTIALS_KEY assente (.env.local): prima scripts/gestionale/reg882-dev.sh.");
  const pin = dalPortachiavi("reglo-portale-pin-reg882");
  if (!pin) throw new Error("PIN assente dal Portachiavi.");

  const env = {
    ...process.env,
    HOST: "127.0.0.1",
    PORT: process.env.PORT ?? "3884",
    PORTALE_WORKER_TOKEN: crypto.randomBytes(36).toString("base64url"),
    PORTALE_SESSION_STORE: "file",
    PORTALE_SESSION_DIR: path.join(os.homedir(), ".reglo-portale", "sessioni-coda"),
    PORTALE_SESSION_KEY: crypto.randomBytes(32).toString("base64"),
    PORTALE_CODA: "on",
    // Pausa fra le letture ~1 minuto (Tiziano, 30/12): un giro al minuto; l'esecutore tiene ~1 min fra due tentativi.
    PORTALE_CODA_GIRO_SEC: process.env.PORTALE_CODA_GIRO_SEC ?? "60",
    // 60 s fra due ricerche anche dentro una lettura (31/12): un tentativo può durare di più.
    PORTALE_CODA_TENTATIVO_MIN: process.env.PORTALE_CODA_TENTATIVO_MIN ?? "25",
    // Sul vero niente giro programmato né salvataggio dei dati veri nel DB dev (piano 020; regola del 22/12):
    // le letture le decide chi lancia il worker, una lista alla volta.
    PORTALE_GIRO_LETTURE: "off",
    PORTALE_APPLY_READING: "0",
    // Sul vero locale le escalation restano nei file di `~/.reglo-portale/escalation/`, non nel DB dev.
    PORTALE_ESCALATION_DB: "off",
  };
  // Regola di oggi (Tiziano, 29/12): al 403 si ferma TUTTO, senza il nuovo tentativo a 5 min che la coda
  // farebbe per la famiglia B. Il worker si chiude, il blocco `niente-login` torna al suo posto.
  // Lo stesso per un'eccezione: niente giri successivi alla cieca.
  let chiudi: (() => Promise<void>) | null = null;
  let fermato = false;
  const stopTutto = (perche: string) => {
    if (fermato) return;
    fermato = true;
    console.log(`${new Date().toISOString()} STOP DI TUTTO: ${perche}. Blocco dei login rimesso, worker chiuso.`);
    try {
      fs.writeFileSync(path.join(os.homedir(), ".reglo-portale", "niente-login"), `stop ${new Date().toISOString()} ${perche}\n`);
    } catch {
      /* il blocco si rimette a mano */
    }
    void (chiudi ? chiudi() : Promise.resolve()).finally(() => process.exit(2));
  };
  const log = (line: string) => {
    console.log(`${new Date().toISOString()} ${line}`);
    if (/famiglia B\b|\(blocco[,)]|\b403\b/.test(line)) stopTutto("403 dal Portale");
    else if (/finito con un'eccezione|famiglia C\b/.test(line)) stopTutto("eccezione o credenziali");
  };
  const { close } = await startPortaleWorkerFromEnv(env, {
    log,
    deps: {
      getStatus: credenziali.getPortaleCredentialStatus,
      // Il PIN si aggiunge al segreto solo per la durata del tentativo (il runtime lo azzera dopo).
      loadSecret: async (companyId: string) => {
        const s = (await credenziali.loadPortaleSecretForReader(companyId)) as Record<string, unknown> | null;
        return s ? { ...s, pin: (s.pin as string | null | undefined) ?? pin } : s;
      },
      recordCheck: credenziali.recordPortaleCheck,
    } as never,
  });
  chiudi = close;
  closeOnSignals(close);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : "avvio non riuscito");
  process.exit(1);
});
