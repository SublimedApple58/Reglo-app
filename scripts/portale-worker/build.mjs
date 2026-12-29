/**
 * REG-882 — impacchetta il worker del Portale in un solo file CommonJS.
 * Il nostro codice (alias `@/`) entra nel pacchetto; i pacchetti npm restano
 * fuori e si caricano da node_modules (Playwright, Prisma, ...). `server-only`
 * diventa un modulo vuoto: il worker È un server.
 *
 *   node scripts/portale-worker/build.mjs
 */
import { build } from "esbuild";

// `vero-locale` (piano 018 fase 6) solo con `--vero-locale`: è un avvio del Mac, non del deploy.
const VERO_LOCALE = process.argv.includes("--vero-locale");

await build({
  entryPoints: [VERO_LOCALE ? "scripts/portale-worker/vero-locale.ts" : "scripts/portale-worker/avvio.ts"],
  outfile: VERO_LOCALE ? "dist/portale-worker/vero-locale.cjs" : "dist/portale-worker/avvio.cjs",
  bundle: true,
  platform: "node",
  target: "node22",
  format: "cjs",
  packages: "external",
  tsconfig: "tsconfig.json",
  sourcemap: true,
  logLevel: "info",
  logOverride: { "tsconfig.json": "silent" },
  plugins: [
    {
      name: "server-only-vuoto",
      setup(b) {
        b.onResolve({ filter: /^server-only$/ }, () => ({ path: "server-only", namespace: "vuoto" }));
        b.onLoad({ filter: /.*/, namespace: "vuoto" }, () => ({ contents: "", loader: "js" }));
      },
    },
  ],
});
