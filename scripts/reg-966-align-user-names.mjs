#!/usr/bin/env node
// REG-966 — nome e cognome in un solo posto: allinea `User.name` a
// `firstName` + `lastName` (stessa regola di lib/user-name.ts).
//
//   - nome E cognome presenti → name = «Nome Cognome» (+ copia istruttore);
//   - solo `name` di ESATTAMENTE due parole → firstName/lastName da quelle;
//   - tutto il resto (una parola, tre o più, uno solo dei due campi,
//     NO_NAME, account eliminati) resta com'era: lo separa la segreteria.
//
// Non cancella niente. Di default è un'ANTEPRIMA (non scrive). Ogni giro
// salva il prima/dopo delle righe toccate in ~/Developer/reglo/backups/reg-966/
// (fuori da /tmp), da cui si torna indietro con --restore <file>.
//
//   DOTENV_CONFIG_PATH=../../reglo/.env.dev node -r dotenv/config scripts/reg-966-align-user-names.mjs
//   ... --apply                 scrive
//   ... --restore <file.json>   rimette i valori «prima» del file

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

const DELETED_USER_NAME = "Account eliminato";
const clean = (v) => (v ?? "").replace(/\s+/g, " ").trim();
const compose = (f, l) => [clean(f), clean(l)].filter(Boolean).join(" ");

const argv = process.argv.slice(2);
const apply = argv.includes("--apply");
const restoreIdx = argv.indexOf("--restore");
const prisma = new PrismaClient();
const host = (() => {
  try {
    return new URL(process.env.DATABASE_URL).host.split(".")[0];
  } catch {
    return "db";
  }
})();

const backupDir = path.join(os.homedir(), "Developer/reglo/backups/reg-966");

async function restore(file) {
  const rows = JSON.parse(fs.readFileSync(file, "utf8")).changes;
  for (const r of rows) {
    await prisma.user.update({
      where: { id: r.id },
      data: { name: r.before.name, firstName: r.before.firstName, lastName: r.before.lastName },
    });
    for (const i of r.instructorRows ?? []) {
      await prisma.autoscuolaInstructor.update({ where: { id: i.id }, data: { name: i.name } });
    }
  }
  console.error(`Ripristinate ${rows.length} righe da ${file}`);
}

async function main() {
  if (restoreIdx >= 0) return restore(argv[restoreIdx + 1]);

  const users = await prisma.user.findMany({
    select: { id: true, name: true, firstName: true, lastName: true, autoscuolaInstructors: { select: { id: true, name: true } } },
  });

  const changes = [];
  const skipped = { gia_allineati: 0, no_name: 0, eliminati: 0, una_parola: 0, tre_o_piu: 0, solo_uno_dei_due: 0 };

  for (const u of users) {
    const f = clean(u.firstName);
    const l = clean(u.lastName);
    const n = clean(u.name);
    if (n === DELETED_USER_NAME) { skipped.eliminati++; continue; }
    if (f && l) {
      const name = compose(f, l);
      if (name === u.name) { skipped.gia_allineati++; continue; }
      changes.push({ id: u.id, rule: "da_nome_e_cognome", before: { name: u.name, firstName: u.firstName, lastName: u.lastName }, after: { name, firstName: u.firstName, lastName: u.lastName }, instructorRows: u.autoscuolaInstructors });
      continue;
    }
    if (f || l) { skipped.solo_uno_dei_due++; continue; }
    if (!n || n === "NO_NAME") { skipped.no_name++; continue; }
    const words = n.split(" ");
    if (words.length === 1) { skipped.una_parola++; continue; }
    if (words.length > 2) { skipped.tre_o_piu++; continue; }
    changes.push({ id: u.id, rule: "separato_da_name", before: { name: u.name, firstName: u.firstName, lastName: u.lastName }, after: { name: n, firstName: words[0], lastName: words[1] }, instructorRows: [] });
  }

  fs.mkdirSync(backupDir, { recursive: true });
  const file = path.join(backupDir, `${host}-${apply ? "apply" : "dryrun"}-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
  fs.writeFileSync(file, JSON.stringify({ host, apply, at: new Date().toISOString(), totalUsers: users.length, skipped, changes }, null, 2));

  const byRule = changes.reduce((acc, c) => ((acc[c.rule] = (acc[c.rule] ?? 0) + 1), acc), {});
  console.log(JSON.stringify({ host, mode: apply ? "APPLY" : "dry-run", totalUsers: users.length, toChange: changes.length, byRule, skipped, file }, null, 2));

  if (!apply) return;
  for (const c of changes) {
    await prisma.user.update({ where: { id: c.id }, data: c.after });
    if (c.rule === "da_nome_e_cognome" && c.instructorRows.length) {
      await prisma.autoscuolaInstructor.updateMany({ where: { userId: c.id }, data: { name: c.after.name } });
    }
  }
  console.error(`Scritte ${changes.length} righe. Per tornare indietro: --restore ${file}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
