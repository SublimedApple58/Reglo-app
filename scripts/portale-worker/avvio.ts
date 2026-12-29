/**
 * REG-882 — script d'avvio del worker del Portale (fase 3). È il punto
 * d'ingresso del contenitore: `pnpm worker:portale:build` lo impacchetta in
 * `dist/portale-worker/avvio.cjs` e il Dockerfile lo lancia con `node`.
 * Senza variabili giuste il processo esce con codice 1 e un messaggio corto.
 */
import { closeOnSignals, startPortaleWorkerFromEnv } from "@/lib/portale/worker/main";

startPortaleWorkerFromEnv().then(
  ({ close }) => closeOnSignals(close),
  (e: unknown) => {
    console.error(`worker del Portale non avviato: ${e instanceof Error ? e.message.split("\n")[0] : "errore"}`);
    process.exit(1);
  },
);
