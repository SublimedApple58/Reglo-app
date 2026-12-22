/* eslint-disable @typescript-eslint/no-require-imports */
/**
 * REG-882 I3 — dati di PROVA per gli invii sul Portale finto, solo DB dev,
 * solo sull'autoscuola di prova «Fascicolo Prova» (allievi inventati).
 *   seed:    codici dell'autoscuola finti + data di iscrizione sulle pratiche che non l'hanno
 *   reset:   cancella gli invii di prova (per rifare le catture)
 *   cleanup: reset + toglie codici e date messi da seed (backup in plans/gestionale/backup-reg882-dati-invio.json)
 *
 * DOTENV_CONFIG_PATH=.env.dev NODE_OPTIONS=--require=dotenv/config npx ts-node --transpile-only \
 *   --compiler-options '{"module":"commonjs","moduleResolution":"node","esModuleInterop":true}' scripts/gestionale/reg882-dati-invio.ts seed|reset|cleanup
 */
export {};
const fs = require("fs");
const nodePath = require("path");
const os = require("os");

const COMPANY = "9807cf8a-9c80-431a-89e6-b2ad9746d905"; // Fascicolo Prova (dev)
const BACKUP = nodePath.join(os.homedir(), "Developer/reglo/plans/gestionale/backup-reg882-dati-invio.json");

async function main() {
  if (!(process.env.DATABASE_URL ?? "").includes("ep-royal-dew-a2n9xoz9")) throw new Error("Non è il DB dev: fermo.");
  const { PrismaClient } = require("@prisma/client");
  const prisma = new PrismaClient();
  const cmd = process.argv[2];
  try {
    if (cmd === "seed") {
      const existing = await prisma.portaleConfig.findUnique({ where: { companyId: COMPANY } });
      const cases = await prisma.autoscuolaCase.findMany({ where: { companyId: COMPANY, enrolledAt: null, status: { not: "closed" } }, select: { id: true } });
      if (!fs.existsSync(BACKUP)) fs.writeFileSync(BACKUP, JSON.stringify({ config: existing, enrolledNull: cases.map((c: { id: string }) => c.id) }, null, 2));
      await prisma.portaleConfig.upsert({
        where: { companyId: COMPANY },
        create: { companyId: COMPANY, officeCode: "TO", operatorCode: "A123", ciaProvince: "TO", ciaCode: "X123", paymentMode: "decurtazione" },
        update: { officeCode: "TO", operatorCode: "A123", ciaProvince: "TO", ciaCode: "X123", paymentMode: "decurtazione" },
      });
      const r = await prisma.autoscuolaCase.updateMany({ where: { id: { in: cases.map((c: { id: string }) => c.id) } }, data: { enrolledAt: new Date("2026-10-01T00:00:00Z") } });
      console.log("codici di prova salvati, pratiche con iscrizione:", r.count);
    } else if (cmd === "reset" || cmd === "cleanup") {
      const d = await prisma.portaleSubmission.deleteMany({ where: { companyId: COMPANY } });
      console.log("invii di prova cancellati:", d.count);
      if (cmd === "cleanup" && fs.existsSync(BACKUP)) {
        const b = JSON.parse(fs.readFileSync(BACKUP, "utf8"));
        if (b.config) await prisma.portaleConfig.update({ where: { companyId: COMPANY }, data: b.config });
        else await prisma.portaleConfig.deleteMany({ where: { companyId: COMPANY } });
        await prisma.autoscuolaCase.updateMany({ where: { id: { in: b.enrolledNull } }, data: { enrolledAt: null } });
        fs.unlinkSync(BACKUP);
        console.log("codici e date ripristinati");
      }
    } else throw new Error("seed | reset | cleanup");
  } finally {
    await prisma.$disconnect();
  }
}
main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
