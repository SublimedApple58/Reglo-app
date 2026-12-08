/**
 * REG-840 — Autoscuola Burini passa «a tempo» (decisione di Burini via
 * Tiziano, 8/12/2026): 1 credito = 60 minuti, il limite settimanale resta 2 h.
 *
 * COME: chiama le due azioni del dialogo «Le guide si contano»
 * (`previewLessonCreditUnitSwitch` e `switchLessonCreditUnit`), quindi stessa
 * transazione, stessi movimenti `unit_conversion`, stessa riga di storico
 * `AutoscuolaCreditUnitSwitch` e stessa invalidazione della cache. L'unica
 * cosa finta è l'accesso: al posto della sessione del titolare c'è Burini
 * come autoscuola attiva, senza autore (actorUserId null: l'ha applicato
 * Reglo, non il titolare dal dialogo).
 *
 *   # anteprima, non scrive niente
 *   DOTENV_CONFIG_PATH=.env.prod NODE_OPTIONS=--require=dotenv/config \
 *     npx ts-node --transpile-only \
 *     --compiler-options '{"module":"commonjs","moduleResolution":"node","target":"ES2021","esModuleInterop":true,"jsx":"react-jsx"}' \
 *     scripts/reg-840-burini-unit-switch.ts
 *
 *   # scrittura vera (stesso comando + --apply)
 */
export {};

/* eslint-disable @typescript-eslint/no-var-requires */
const NodeModule = require("module");
const nodePath = require("path");
const REPO_ROOT = nodePath.join(__dirname, "..");
const COMPANY_ID = "5e51985f-8b1e-4c5d-aa77-63f5e16c3cf4"; // Autoscuola Burini
const STUB = nodePath.join(__dirname, ".reg-840-service-access-stub.js");

require("fs").writeFileSync(
  STUB,
  `exports.requireServiceAccess = async () => ({ membership: { companyId: ${JSON.stringify(
    COMPANY_ID,
  )}, userId: null, role: "admin", autoscuolaRole: "INSTRUCTOR_OWNER" } });\n`,
);

const originalResolve = NodeModule._resolveFilename;
NodeModule._resolveFilename = function (request: string, ...rest: unknown[]) {
  if (request === "server-only") return originalResolve.call(this, "path", ...rest);
  if (request === "@/lib/service-access") return STUB;
  const target = request.startsWith("@/") ? nodePath.join(REPO_ROOT, request.slice(2)) : request;
  return originalResolve.call(this, target, ...rest);
};

const {
  previewLessonCreditUnitSwitch,
  switchLessonCreditUnit,
} = require("../lib/actions/autoscuole-credit-unit.actions");
const { prisma } = require("../db/prisma");

const INPUT = { toUnit: "minutes" as const, minutesPerLesson: 60, remainderPolicy: "round" as const };
const apply = process.argv.includes("--apply");

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0]!.toUpperCase() + ".")
    .join(" ");

async function main() {
  const company = await prisma.company.findUnique({ where: { id: COMPANY_ID }, select: { name: true } });
  if (company?.name !== "Autoscuola Burini") throw new Error(`Autoscuola inattesa: ${company?.name}`);

  const preview = await previewLessonCreditUnitSwitch(INPUT);
  if (!preview.success) throw new Error(preview.message);
  const p = preview.data;
  console.log(`${company.name}: da «${p.fromUnit}» a «${p.toUnit}», 1 guida = ${p.minutesPerLesson} min`);
  console.log(`Limite settimanale: ${p.weeklyLimit ? `${p.weeklyLimit.before} → ${p.weeklyLimit.after}` : "spento"}`);
  console.log(`Blocco per debiti: ${p.blockThreshold ? `${p.blockThreshold.before} → ${p.blockThreshold.after}` : "spento"}`);
  console.log(`Guide future già pagate a credito (restano pagate): ${p.paidFutureLessons}`);
  console.log(`Saldi da convertire: ${p.rows.length}`);
  let before = 0;
  let after = 0;
  p.rows.forEach((row: { studentId: string; name: string; before: number; after: number; beforeLabel: string; afterLabel: string }, i: number) => {
    before += row.before;
    after += row.after;
    console.log(
      `${String(i + 1).padStart(2)}. ${initials(row.name).padEnd(8)} ${row.studentId.slice(0, 8)}  ${row.beforeLabel.padEnd(9)} → ${row.afterLabel}`,
    );
  });
  console.log(`Totale: ${before} guide → ${after} min (${after / 60} h)`);

  if (!apply) {
    console.log("\nANTEPRIMA: nessuna scrittura. Rilancia con --apply.");
    return;
  }
  const result = await switchLessonCreditUnit({ ...INPUT, fingerprint: p.fingerprint });
  console.log("\nSCRITTURA:", JSON.stringify(result.success ? { success: true, ...result.data, message: result.message } : result));
}

main()
  .catch((error) => {
    console.error("ERRORE", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    require("fs").rmSync(STUB, { force: true });
    await prisma.$disconnect();
  });
