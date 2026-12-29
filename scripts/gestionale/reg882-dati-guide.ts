/**
 * REG-882 (piano 014) — dati di prova per le catture di «Esercitazioni di guida»
 * e «Prenotazione dell'esame», SOLO sul DB dev e SOLO nell'autoscuola finta
 * «Fascicolo Prova» (quella di reg865-dati-prova.ts).
 *
 * `seed`: un istruttore senza nome e cognome separati, un veicolo, e per
 * l'allieva Giulia foglio rosa + 5 guide obbligatorie fatte (manca la notturna).
 * Prima salva lo stato della pratica in `plans/gestionale/014-dati-prova.json`.
 * `cleanup`: cancella ciò che ha creato e rimette la pratica com'era.
 *
 * Uso: DOTENV_CONFIG_PATH=.env.dev NODE_OPTIONS=--require=dotenv/config \
 *   npx ts-node --transpile-only --compiler-options '{"module":"commonjs","moduleResolution":"node"}' scripts/gestionale/reg882-dati-guide.ts seed|cleanup
 */
import fs from "fs";
import path from "path";

import { PrismaClient } from "@prisma/client";

const DEV_DB_HOST = "ep-royal-dew-a2n9xoz9";
const COMPANY_ID = "9807cf8a-9c80-431a-89e6-b2ad9746d905";
const STUDENT_ID = "a2f76521-3b77-48dd-b174-1aa3341a5d97";
const INSTRUCTOR_EMAIL = "istruttore.guide@fascicolo.reglo.test";
const BACKUP = path.resolve(__dirname, "../../../../plans/gestionale/014-dati-prova.json");

if (!(process.env.DATABASE_URL ?? "").includes(DEV_DB_HOST)) {
  console.error("Solo sul DB dev: DOTENV_CONFIG_PATH=.env.dev.");
  process.exit(1);
}
const prisma = new PrismaClient();

const CASE_FIELDS = {
  status: true,
  marcaOperativa: true,
  ministryStatus: true,
  pinkSheetIssuedAt: true,
  pinkSheetExpiresAt: true,
  pinkSheetStatino: true,
} as const;

async function studentCase() {
  const company = await prisma.company.findUnique({ where: { id: COMPANY_ID }, select: { name: true } });
  if (company?.name !== "Fascicolo Prova") throw new Error("Autoscuola di prova non trovata.");
  const member = await prisma.companyMember.findFirst({
    where: { companyId: COMPANY_ID, userId: STUDENT_ID, autoscuolaRole: "STUDENT" },
    select: { activeLicensePathId: true },
  });
  const kase = await prisma.autoscuolaCase.findFirst({
    where: member?.activeLicensePathId
      ? { companyId: COMPANY_ID, licensePathId: member.activeLicensePathId }
      : { companyId: COMPANY_ID, studentId: STUDENT_ID },
    orderBy: { createdAt: "desc" },
    select: { id: true, ...CASE_FIELDS },
  });
  if (!kase) throw new Error("Pratica dell'allieva non trovata.");
  return kase;
}

// Ora di Roma d'inverno = UTC+1.
const at = (ymd: string, hh: number) => new Date(`${ymd}T${String(hh - 1).padStart(2, "0")}:00:00.000Z`);

async function seed() {
  if (fs.existsSync(BACKUP)) throw new Error(`Esiste già ${BACKUP}: prima cleanup.`);
  const kase = await studentCase();
  const user = await prisma.user.create({
    data: { email: INSTRUCTOR_EMAIL, name: "Luca De Santis", role: "user", activeCompanyId: COMPANY_ID },
  });
  await prisma.companyMember.create({
    data: { companyId: COMPANY_ID, userId: user.id, role: "member", autoscuolaRole: "INSTRUCTOR" },
  });
  const instructor = await prisma.autoscuolaInstructor.create({
    data: { companyId: COMPANY_ID, userId: user.id, name: "Luca De Santis", status: "active" },
  });
  const vehicle = await prisma.autoscuolaVehicle.create({
    data: {
      companyId: COMPANY_ID,
      name: "Fiat Panda",
      plate: "GA123BC",
      status: "active",
      insuranceExpiresAt: new Date("2027-03-31T00:00:00.000Z"),
    },
  });
  fs.writeFileSync(
    BACKUP,
    JSON.stringify({ caseId: kase.id, before: kase, userId: user.id, instructorId: instructor.id, vehicleId: vehicle.id, appointmentIds: [] }, null, 2),
  );
  await prisma.autoscuolaCase.update({
    where: { id: kase.id },
    data: {
      status: "pink_sheet",
      marcaOperativa: "98TOA12345",
      ministryStatus: "ATTIVO",
      pinkSheetIssuedAt: new Date("2026-11-10T00:00:00.000Z"),
      pinkSheetExpiresAt: new Date("2027-11-10T00:00:00.000Z"),
      pinkSheetStatino: "AB12CD",
    },
  });
  const plan: Array<[string, number, string]> = [
    ["2026-11-18", 9, "extraurbano"],
    ["2026-11-25", 10, "extraurbano"],
    ["2026-12-02", 9, "extraurbano"],
    ["2026-12-09", 15, "autostrada"],
    ["2026-12-16", 9, "extraurbano"],
  ];
  const ids: string[] = [];
  for (const [ymd, hh, kind] of plan) {
    const a = await prisma.autoscuolaAppointment.create({
      data: {
        companyId: COMPANY_ID,
        studentId: STUDENT_ID,
        instructorId: instructor.id,
        vehicleId: vehicle.id,
        type: kind,
        types: [kind],
        startsAt: at(ymd, hh),
        endsAt: at(ymd, hh + 1),
        status: "completed",
      },
      select: { id: true },
    });
    ids.push(a.id);
  }
  const b = JSON.parse(fs.readFileSync(BACKUP, "utf8"));
  b.appointmentIds = ids;
  fs.writeFileSync(BACKUP, JSON.stringify(b, null, 2));
  console.log(`Fatto: istruttore, veicolo, foglio rosa e ${ids.length} guide. Ripristino in ${BACKUP}.`);
}

async function cleanup() {
  if (!fs.existsSync(BACKUP)) throw new Error("Nessun backup: niente da ripulire.");
  const b = JSON.parse(fs.readFileSync(BACKUP, "utf8"));
  const before = b.before;
  await prisma.autoscuolaAppointment.deleteMany({ where: { id: { in: b.appointmentIds }, companyId: COMPANY_ID } });
  await prisma.autoscuolaCase.update({
    where: { id: b.caseId },
    data: {
      status: before.status,
      marcaOperativa: before.marcaOperativa,
      ministryStatus: before.ministryStatus,
      pinkSheetIssuedAt: before.pinkSheetIssuedAt ? new Date(before.pinkSheetIssuedAt) : null,
      pinkSheetExpiresAt: before.pinkSheetExpiresAt ? new Date(before.pinkSheetExpiresAt) : null,
      pinkSheetStatino: before.pinkSheetStatino,
    },
  });
  await prisma.autoscuolaVehicle.deleteMany({ where: { id: b.vehicleId, companyId: COMPANY_ID } });
  await prisma.autoscuolaInstructor.deleteMany({ where: { id: b.instructorId, companyId: COMPANY_ID } });
  await prisma.companyMember.deleteMany({ where: { userId: b.userId, companyId: COMPANY_ID } });
  await prisma.user.deleteMany({ where: { id: b.userId, email: INSTRUCTOR_EMAIL } });
  fs.unlinkSync(BACKUP);
  console.log("Ripulito: pratica com'era, istruttore, veicolo e guide di prova cancellati.");
}

const cmd = process.argv[2];
(cmd === "seed" ? seed() : cmd === "cleanup" ? cleanup() : Promise.reject(new Error("seed | cleanup")))
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
