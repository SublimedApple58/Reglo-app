/* eslint-disable @typescript-eslint/no-require-imports */
/**
 * REG-882 — Portale dell'Automobilista FINTO per lo sviluppo in locale.
 * Il dev server lo usa come unica destinazione degli invii se ha
 * PORTALE_FINTO_ORIGIN=http://127.0.0.1:3883 (lib/portale/submit/target.ts).
 * Scenario: POST http://127.0.0.1:3883/__scenario {"submit":"ok|reject|hang","pin":"ok|wrong","login":"ok|wrong"}.
 *
 *   npx ts-node --transpile-only --compiler-options '{"module":"commonjs","moduleResolution":"node","esModuleInterop":true}' scripts/gestionale/portale-finto.ts [porta]
 */
export {};
const { startPortaleFinto } = require("../../tests/helpers/portale/portale-finto");

const port = Number(process.argv[2] ?? 3883);
startPortaleFinto({ login: "ok", pin: "ok", submit: "ok" }, port).then((f: { origin: string }) => {
  console.log(`Portale finto su ${f.origin}`);
});
