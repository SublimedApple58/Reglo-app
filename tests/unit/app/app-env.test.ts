/** Invii esterni per ambiente: su staging push e Live Activity aperte, mail/SMS/WhatsApp chiusi (29/12/2026). */
const load = (env: Record<string, string | undefined>) => {
  jest.resetModules();
  const saved = { APP_ENV: process.env.APP_ENV, DISABLE_EXTERNAL_SENDS: process.env.DISABLE_EXTERNAL_SENDS };
  Object.assign(process.env, env);
  for (const [k, v] of Object.entries(env)) if (v === undefined) delete process.env[k];
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const mod = require("@/lib/app-env") as typeof import("@/lib/app-env");
  const out = { external: mod.externalSendsDisabled(), push: mod.pushSendsDisabled() };
  for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  return out;
};

it("staging: push aperte, il resto chiuso", () => {
  expect(load({ APP_ENV: "staging", DISABLE_EXTERNAL_SENDS: undefined })).toEqual({ external: true, push: false });
});
it("interruttore d'emergenza: chiude anche le push", () => {
  expect(load({ APP_ENV: "staging", DISABLE_EXTERNAL_SENDS: "1" })).toEqual({ external: true, push: true });
});
it("prod: tutto aperto", () => {
  expect(load({ APP_ENV: "prod", DISABLE_EXTERNAL_SENDS: undefined })).toEqual({ external: false, push: false });
});
