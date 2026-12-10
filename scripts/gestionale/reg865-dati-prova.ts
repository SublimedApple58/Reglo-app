/**
 * REG-865 / REG-866 / REG-868 — dati di prova del fascicolo, SOLO sul DB dev.
 *
 * Crea un'autoscuola a parte, «Fascicolo Prova», con il modulo «Gestionale»
 * acceso, una titolare e alcuni allievi nei casi che la web app deve mostrare:
 * un dato da confermare, più voci da confermare, fascicolo completo in attesa
 * del via, fascicolo con qualcosa che manca, scadenze vicine, documento
 * scaduto. Non tocca le autoscuole di prova condivise («Autoscuola Reglo»,
 * «Reglo E2E») né i loro account.
 *
 * Le immagini sono disegni neutri generati qui (nessun documento vero) e
 * finiscono su R2 sotto le cartelle dell'autoscuola di prova; `cleanup` le
 * cancella insieme a tutte le righe.
 *
 * Uso (dalla cartella del repo):
 *   SEED_PASSWORD=… DOTENV_CONFIG_PATH=.env.dev NODE_OPTIONS=--require=dotenv/config \
 *     npx ts-node --compiler-options '{"module":"commonjs"}' scripts/gestionale/reg865-dati-prova.ts seed
 *   … reg865-dati-prova.ts cleanup
 */
import "dotenv/config";
import crypto from "crypto";
import { DeleteObjectsCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { PrismaClient } from "@prisma/client";
import sharp from "sharp";

const DEV_DB_HOST = "ep-royal-dew-a2n9xoz9";
const COMPANY_NAME = "Fascicolo Prova";
const OWNER_EMAIL = "titolare.fascicolo@reglo.test";
const STUDENT_DOMAIN = "fascicolo.reglo.test";

if (!(process.env.DATABASE_URL ?? "").includes(DEV_DB_HOST)) {
  console.error("Questo script gira solo sul DB dev. Controlla DOTENV_CONFIG_PATH=.env.dev.");
  process.exit(1);
}

const prisma = new PrismaClient();

const bucket = process.env.R2_BUCKET || process.env.R2_BUCKET_NAME || "";
const s3 = new S3Client({
  region: process.env.R2_REGION || "auto",
  endpoint: process.env.R2_ENDPOINT,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID || "",
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY || "",
  },
});

/* ------------------------------------------------------------- utilità */

const hashPassword = (plain: string) => {
  const key = process.env.ENCRYPTION_KEY;
  if (!key) throw new Error("ENCRYPTION_KEY mancante (carica .env.dev).");
  return crypto.createHmac("sha256", key).update(plain).digest("hex");
};

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const addDays = (date: Date, days: number) => new Date(date.getTime() + days * 86_400_000);
const iso = (date: Date) => date.toISOString().slice(0, 10);
const addMonths = (isoDay: string, months: number) => {
  const d = day(isoDay);
  d.setUTCMonth(d.getUTCMonth() + months);
  return iso(d);
};
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome" }).format(new Date());

/** Codice fiscale (algoritmo ufficiale): serve coerente, o sbagliato apposta. */
function taxCode(p: { firstName: string; lastName: string; birthDate: string; sex: "M" | "F"; place: string }) {
  const letters = (s: string) => s.toUpperCase().replace(/[^A-Z]/g, "");
  const consonants = (s: string) => letters(s).replace(/[AEIOU]/g, "");
  const vowels = (s: string) => letters(s).replace(/[^AEIOU]/g, "");
  const surname = (consonants(p.lastName) + vowels(p.lastName) + "XXX").slice(0, 3);
  const nameConsonants = consonants(p.firstName);
  const name =
    nameConsonants.length >= 4
      ? nameConsonants[0] + nameConsonants[2] + nameConsonants[3]
      : (nameConsonants + vowels(p.firstName) + "XXX").slice(0, 3);
  const [year, month, dayOfMonth] = p.birthDate.split("-").map(Number);
  const body =
    surname +
    name +
    String(year).slice(2) +
    "ABCDEHLMPRST"[month - 1] +
    String(dayOfMonth + (p.sex === "F" ? 40 : 0)).padStart(2, "0") +
    p.place;
  const odd: Record<string, number> = {
    "0": 1, "1": 0, "2": 5, "3": 7, "4": 9, "5": 13, "6": 15, "7": 17, "8": 19, "9": 21,
    A: 1, B: 0, C: 5, D: 7, E: 9, F: 13, G: 15, H: 17, I: 19, J: 21, K: 2, L: 4, M: 18, N: 20, O: 11, P: 3, Q: 6,
    R: 8, S: 12, T: 14, U: 16, V: 10, W: 22, X: 25, Y: 24, Z: 23,
  };
  const even = (c: string) => (/\d/.test(c) ? Number(c) : c.charCodeAt(0) - 65);
  const sum = [...body].reduce((acc, c, i) => acc + (i % 2 === 0 ? odd[c] : even(c)), 0);
  return body + String.fromCharCode(65 + (sum % 26));
}

/* ------------------------------------------------------------ immagini */

const jpeg = (svg: string) => sharp(Buffer.from(svg)).jpeg({ quality: 84 }).toBuffer();

/** Tessera neutra: fondo caldo, un riquadro e qualche riga. `tone` cambia appena la tinta. */
const cardImage = (tone: number, back = false) =>
  jpeg(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="757" viewBox="0 0 1200 757">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="hsl(${40 + tone}, 24%, 95%)"/><stop offset="1" stop-color="hsl(${36 + tone}, 20%, 87%)"/>
  </linearGradient></defs>
  <rect width="1200" height="757" rx="44" fill="url(#g)"/>
  ${
    back
      ? `<rect x="84" y="120" width="1032" height="92" rx="14" fill="rgba(17,17,17,.16)"/>
         <rect x="84" y="300" width="620" height="30" rx="12" fill="rgba(17,17,17,.12)"/>
         <rect x="84" y="366" width="480" height="30" rx="12" fill="rgba(17,17,17,.12)"/>
         <rect x="84" y="520" width="1032" height="34" rx="10" fill="rgba(17,17,17,.10)"/>
         <rect x="84" y="576" width="1032" height="34" rx="10" fill="rgba(17,17,17,.10)"/>
         <rect x="84" y="632" width="1032" height="34" rx="10" fill="rgba(17,17,17,.10)"/>`
      : `<rect x="84" y="136" width="264" height="394" rx="20" fill="hsl(${38 + tone}, 16%, 80%)"/>
         <circle cx="216" cy="280" r="62" fill="hsl(${38 + tone}, 12%, 70%)"/>
         <path d="M108 530c0-84 48-134 108-134s108 50 108 134z" fill="hsl(${38 + tone}, 12%, 70%)"/>
         <rect x="420" y="166" width="480" height="34" rx="12" fill="rgba(17,17,17,.13)"/>
         <rect x="420" y="250" width="360" height="34" rx="12" fill="rgba(17,17,17,.13)"/>
         <rect x="420" y="386" width="456" height="34" rx="12" fill="rgba(17,17,17,.13)"/>
         <rect x="420" y="484" width="312" height="34" rx="12" fill="rgba(17,17,17,.13)"/>`
  }
</svg>`);

/** Ricevuta del medico: un foglio chiaro con righe. */
const receiptImage = () =>
  jpeg(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="757" viewBox="0 0 1200 757">
  <rect width="1200" height="757" fill="#ECE9E2"/>
  <rect x="250" y="40" width="700" height="677" rx="10" fill="#FBFAF7"/>
  <rect x="310" y="104" width="300" height="30" rx="8" fill="rgba(17,17,17,.20)"/>
  ${[190, 244, 298, 352, 440, 494, 548]
    .map((y, i) => `<rect x="310" y="${y}" width="${[520, 440, 560, 380, 500, 300, 420][i]}" height="20" rx="8" fill="rgba(17,17,17,.11)"/>`)
    .join("")}
  <circle cx="800" cy="600" r="56" fill="none" stroke="rgba(17,17,17,.16)" stroke-width="8"/>
</svg>`);

/** Volto neutro di fronte, sfondo chiaro. */
const portraitImage = (hue: number) =>
  jpeg(`<svg xmlns="http://www.w3.org/2000/svg" width="780" height="945" viewBox="0 0 780 945">
  <rect width="780" height="945" fill="hsl(${hue}, 14%, 93%)"/>
  <circle cx="390" cy="372" r="158" fill="hsl(${hue}, 22%, 68%)"/>
  <path d="M96 945c0-206 132-330 294-330s294 124 294 330z" fill="hsl(${hue}, 24%, 56%)"/>
</svg>`);

const signatureImage = (seed: number) =>
  sharp(
    Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="708" height="141" viewBox="0 0 708 141">
  <path d="M40 ${96 - seed}c38-58 70-74 86-40s-30 62-8 58 54-96 88-86 4 70 30 64 44-58 74-52 18 48 44 46 60-42 96-44 70 22 110 14 68-30 100-26"
        fill="none" stroke="#1a1a1a" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`),
  )
    .png()
    .toBuffer();

async function upload(key: string, body: Buffer, contentType: string) {
  await s3.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ContentType: contentType }));
  return key;
}

async function deletePrefix(prefix: string) {
  let token: string | undefined;
  let deleted = 0;
  do {
    const page = await s3.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix, ContinuationToken: token }));
    const keys = (page.Contents ?? []).map((o) => ({ Key: o.Key! }));
    if (keys.length) {
      await s3.send(new DeleteObjectsCommand({ Bucket: bucket, Delete: { Objects: keys } }));
      deleted += keys.length;
    }
    token = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (token);
  return deleted;
}

/* --------------------------------------------------------------- allievi */

type Place = { code: string; province: string };
const MILANO: Place = { code: "F205", province: "MI" };
const ROMA: Place = { code: "H501", province: "RM" };
const TORINO: Place = { code: "L219", province: "TO" };
const BOLOGNA: Place = { code: "A944", province: "BO" };
const NAPOLI: Place = { code: "F839", province: "NA" };
const BERGAMO: Place = { code: "A794", province: "BG" };

type StudentSpec = {
  slug: string;
  firstName: string;
  lastName: string;
  sex: "M" | "F";
  birthDate: string;
  /** Nato in Italia. */
  birthPlace?: Place;
  /** Nato all'estero: codice Z e località. */
  birthCountry?: { code: string; place: string };
  citizenship: string;
  /** Il luogo scritto nel codice fiscale, se diverso da quello di nascita (🟡 voluto). */
  taxCodePlace?: string;
  residence: { place: Place; street: string; number: string; cap: string };
  license: string;
  phase: "AWAITING" | "TEORIA" | "PRATICA";
  hue: number;
  identity?: { type: string; number: string; expiresAt: string; confirmed: boolean };
  healthCard?: { expiresAt: string; confirmed: boolean };
  permit?: { number: string; expiresAt: string; confirmed: boolean };
  medical?: { protocol: string; visitAt: string; verified: boolean; lenses?: boolean };
  pinkSheetExpiresAt?: string;
  photo?: { verified: boolean };
  signature?: boolean;
  contractSignedDaysAgo?: number;
  dataConfirmedBySchool?: boolean;
  guardian?: { firstName: string; lastName: string; birthDate: string; status: "invited" | "completed"; reviewed?: boolean };
};

const res = (place: Place, street: string, number: string, cap: string) => ({ place, street, number, cap });
/** Visita fatta in modo che il certificato (3 mesi) scada fra `days` giorni. */
const visitExpiringIn = (days: number) => addMonths(iso(addDays(day(today), days)), -3);

const STUDENTS: StudentSpec[] = [
  {
    // Un solo dato da confermare: il codice fiscale non torna con il luogo di nascita.
    slug: "sara", firstName: "Sara", lastName: "Bianchi", sex: "F", birthDate: "2010-04-12",
    birthPlace: MILANO, taxCodePlace: "F704", citizenship: "ITA",
    residence: res(MILANO, "Giuseppe Verdi", "14", "20121"), license: "A1", phase: "PRATICA", hue: 22,
    identity: { type: "identity_card", number: "CA12345AB", expiresAt: "2031-04-12", confirmed: true },
    healthCard: { expiresAt: "2029-06-30", confirmed: false },
    medical: { protocol: "2026/48211", visitAt: iso(addDays(day(today), -8)), verified: true, lenses: true },
    photo: { verified: true }, signature: true, contractSignedDaysAgo: 3,
    guardian: { firstName: "Marco", lastName: "Bianchi", birthDate: "1978-09-21", status: "completed", reviewed: true },
  },
  {
    // Tutto a posto, in attesa del via.
    slug: "luca", firstName: "Luca", lastName: "Rossi", sex: "M", birthDate: "2004-09-03",
    birthPlace: ROMA, citizenship: "ITA", residence: res(ROMA, "Appia Nuova", "231", "00183"),
    license: "B", phase: "AWAITING", hue: 120,
    identity: { type: "identity_card", number: "CA77120LR", expiresAt: "2032-09-03", confirmed: true },
    healthCard: { expiresAt: "2030-01-31", confirmed: true },
    medical: { protocol: "2026/51977", visitAt: iso(addDays(day(today), -5)), verified: true },
    photo: { verified: true }, signature: true, contractSignedDaysAgo: 2, dataConfirmedBySchool: true,
  },
  {
    slug: "tommaso", firstName: "Tommaso", lastName: "Costa", sex: "M", birthDate: "2005-05-17",
    birthPlace: BERGAMO, citizenship: "ITA", residence: res(BERGAMO, "Borgo Palazzo", "40", "24125"),
    license: "B", phase: "AWAITING", hue: 150,
    identity: { type: "identity_card", number: "CA40518TC", expiresAt: "2033-05-17", confirmed: true },
    healthCard: { expiresAt: "2030-08-31", confirmed: true },
    medical: { protocol: "2026/52040", visitAt: iso(addDays(day(today), -4)), verified: true },
    photo: { verified: true }, signature: true, contractSignedDaysAgo: 1, dataConfirmedBySchool: true,
  },
  {
    slug: "nadia", firstName: "Nadia", lastName: "De Luca", sex: "F", birthDate: "2006-03-09",
    birthPlace: MILANO, citizenship: "ITA", residence: res(MILANO, "Lorenteggio", "88", "20146"),
    license: "B", phase: "AWAITING", hue: 290,
    identity: { type: "identity_card", number: "CA60309ND", expiresAt: "2034-03-09", confirmed: true },
    healthCard: { expiresAt: "2031-02-28", confirmed: true },
    medical: { protocol: "2026/52101", visitAt: iso(addDays(day(today), -3)), verified: true },
    photo: { verified: true }, signature: true, contractSignedDaysAgo: 1, dataConfirmedBySchool: true,
  },
  {
    // In attesa del via, ma manca qualcosa: il via si può dare lo stesso.
    slug: "elena", firstName: "Elena", lastName: "Marini", sex: "F", birthDate: "2002-11-08",
    birthPlace: BOLOGNA, citizenship: "ITA", residence: res(BOLOGNA, "Indipendenza", "6", "40121"),
    license: "B", phase: "AWAITING", hue: 205,
    identity: { type: "identity_card", number: "CA21108EM", expiresAt: "2030-11-08", confirmed: true },
    healthCard: { expiresAt: "2028-12-31", confirmed: true },
    photo: { verified: true }, signature: true, dataConfirmedBySchool: true,
  },
  {
    // Più voci da confermare: passaporto, permesso di soggiorno, foto. Il genitore non ha ancora firmato.
    slug: "omar", firstName: "Omar", lastName: "Kane", sex: "M", birthDate: "2011-06-15",
    birthCountry: { code: "Z343", place: "Dakar" }, citizenship: "SEN",
    residence: res(MILANO, "Padova", "120", "20127"), license: "AM", phase: "TEORIA", hue: 46,
    identity: { type: "passport", number: "A02193345", expiresAt: "2029-03-10", confirmed: false },
    healthCard: { expiresAt: "2027-09-30", confirmed: true },
    permit: { number: "I12345678", expiresAt: "2027-05-20", confirmed: false },
    photo: { verified: false }, signature: true, dataConfirmedBySchool: true,
    guardian: { firstName: "Awa", lastName: "Kane", birthDate: "1984-02-11", status: "invited" },
  },
  {
    // Foglio rosa in scadenza.
    slug: "giulia", firstName: "Giulia", lastName: "Ferri", sex: "F", birthDate: "2003-02-20",
    birthPlace: TORINO, citizenship: "ITA", residence: res(TORINO, "Nizza", "52", "10126"),
    license: "B", phase: "PRATICA", hue: 300,
    identity: { type: "identity_card", number: "CA30220GF", expiresAt: "2031-02-20", confirmed: true },
    healthCard: { expiresAt: "2029-10-31", confirmed: true },
    medical: { protocol: "2026/31870", visitAt: iso(addDays(day(today), -40)), verified: true },
    pinkSheetExpiresAt: "2027-01-20",
    photo: { verified: true }, signature: true, contractSignedDaysAgo: 60, dataConfirmedBySchool: true,
  },
  {
    // Certificato medico in scadenza fra 9 giorni.
    slug: "davide", firstName: "Davide", lastName: "Gallo", sex: "M", birthDate: "2007-07-27",
    birthPlace: ROMA, citizenship: "ITA", residence: res(ROMA, "Tuscolana", "310", "00181"),
    license: "B", phase: "PRATICA", hue: 172,
    identity: { type: "identity_card", number: "CA70727DG", expiresAt: "2035-07-27", confirmed: true },
    healthCard: { expiresAt: "2030-04-30", confirmed: true },
    medical: { protocol: "2026/27714", visitAt: visitExpiringIn(9), verified: true },
    photo: { verified: true }, signature: true, contractSignedDaysAgo: 80, dataConfirmedBySchool: true,
  },
  {
    // Carta d'identità scaduta.
    slug: "paolo", firstName: "Paolo", lastName: "Viola", sex: "M", birthDate: "2001-01-30",
    birthPlace: NAPOLI, citizenship: "ITA", residence: res(NAPOLI, "Toledo", "156", "80134"),
    license: "B", phase: "PRATICA", hue: 60,
    identity: { type: "identity_card", number: "AX1130PV", expiresAt: iso(addDays(day(today), -6)), confirmed: true },
    healthCard: { expiresAt: "2028-03-31", confirmed: true },
    medical: { protocol: "2026/30112", visitAt: iso(addDays(day(today), -30)), verified: true },
    photo: { verified: true }, signature: true, contractSignedDaysAgo: 45, dataConfirmedBySchool: true,
  },
];

/* --------------------------------------------------------------- pulizia */

async function cleanup() {
  const company = await prisma.company.findFirst({ where: { name: COMPANY_NAME } });
  const users = await prisma.user.findMany({
    where: { OR: [{ email: OWNER_EMAIL }, { email: { endsWith: `@${STUDENT_DOMAIN}` } }] },
    select: { id: true },
  });
  let files = 0;
  if (company) {
    files += await deletePrefix(`fascicolo/${company.id}/`);
    // Firme, pratiche e percorsi tengono l'allievo (Restrict): prima loro.
    await prisma.autoscuolaSignature.deleteMany({ where: { companyId: company.id } });
    await prisma.autoscuolaDocument.deleteMany({ where: { companyId: company.id } });
    await prisma.autoscuolaStudentConsent.deleteMany({ where: { companyId: company.id } });
    await prisma.autoscuolaStudentGuardian.deleteMany({ where: { companyId: company.id } });
    await prisma.companyMember.updateMany({ where: { companyId: company.id }, data: { activeLicensePathId: null } });
    await prisma.autoscuolaCase.deleteMany({ where: { companyId: company.id } });
    await prisma.autoscuolaLicensePath.deleteMany({ where: { companyId: company.id } });
    await prisma.companyMember.deleteMany({ where: { companyId: company.id } });
    await prisma.companyService.deleteMany({ where: { companyId: company.id } });
  }
  for (const user of users) files += await deletePrefix(`users/${user.id}/`);
  if (users.length) await prisma.user.deleteMany({ where: { id: { in: users.map((u) => u.id) } } });
  if (company) await prisma.company.delete({ where: { id: company.id } });
  console.log(`Pulizia: autoscuola ${company ? "tolta" : "assente"}, ${users.length} utenti, ${files} file.`);
}

/* ------------------------------------------------------------------ seed */

async function seed() {
  const password = process.env.SEED_PASSWORD;
  if (!password) throw new Error("SEED_PASSWORD mancante: la password della titolare di prova.");
  await cleanup();

  const company = await prisma.company.create({ data: { name: COMPANY_NAME } });
  await prisma.companyService.create({
    data: {
      companyId: company.id,
      serviceKey: "AUTOSCUOLE",
      status: "ACTIVE",
      limits: {
        gestionaleEnabled: true,
        phasesEnabled: ["TEORIA", "PRATICA"],
        quizSeats: 20,
        signupStartPhase: "AWAITING",
        defaultLicenseCategory: "B",
        defaultTransmission: "manual",
      },
    },
  });
  const owner = await prisma.user.create({
    data: {
      email: OWNER_EMAIL,
      name: "Anna Esposito",
      password: hashPassword(password),
      role: "user",
      activeCompanyId: company.id,
    },
  });
  await prisma.companyMember.create({
    data: { companyId: company.id, userId: owner.id, role: "admin", autoscuolaRole: "OWNER" },
  });

  const now = new Date();
  for (const [index, s] of STUDENTS.entries()) {
    const code = taxCode({
      firstName: s.firstName,
      lastName: s.lastName,
      birthDate: s.birthDate,
      sex: s.sex,
      place: s.taxCodePlace ?? s.birthPlace?.code ?? s.birthCountry!.code,
    });
    const user = await prisma.user.create({
      data: {
        email: `${s.slug}@${STUDENT_DOMAIN}`,
        name: `${s.firstName} ${s.lastName}`,
        role: "user",
        // Stessa password della titolare: serve a provare l'endpoint dell'app come allievo.
        password: hashPassword(password),
        firstName: s.firstName,
        lastName: s.lastName,
        taxCode: code,
        sex: s.sex,
        birthDate: day(s.birthDate),
        birthMunicipalityCode: s.birthPlace?.code ?? null,
        birthProvince: s.birthPlace?.province ?? null,
        birthCountry: s.birthCountry?.code ?? null,
        birthForeignPlace: s.birthCountry?.place ?? null,
        citizenship: s.citizenship,
        residenceMunicipalityCode: s.residence.place.code,
        residenceProvince: s.residence.place.province,
        residenceStreetType: "Via",
        residenceStreet: s.residence.street,
        residenceNumber: s.residence.number,
        residencePostalCode: s.residence.cap,
        ...(s.dataConfirmedBySchool ? { personalDataConfirmedAt: now, personalDataConfirmedById: owner.id } : {}),
      },
    });

    // Foto profilo e firma (cartella dell'utente, come le carica l'app).
    const photoKey = s.photo
      ? await upload(`users/${user.id}/photo-prova.jpg`, await portraitImage(s.hue), "image/jpeg")
      : null;
    const signatureKey = s.signature
      ? await upload(`users/${user.id}/signature-prova.png`, await signatureImage(index * 3), "image/png")
      : null;
    await prisma.user.update({
      where: { id: user.id },
      data: {
        image: photoKey,
        signatureKey,
        ...(photoKey && s.photo?.verified
          ? { photoVerifiedKey: photoKey, photoVerifiedAt: addDays(now, -1), photoVerifiedById: owner.id }
          : {}),
      },
    });

    const path = await prisma.autoscuolaLicensePath.create({
      data: { companyId: company.id, studentId: user.id, licenseCategory: s.license, transmission: "manual", status: "active" },
    });
    await prisma.companyMember.create({
      data: {
        companyId: company.id,
        userId: user.id,
        role: "member",
        autoscuolaRole: "STUDENT",
        studentPhase: s.phase,
        phaseClassifiedAt: now,
        licenseCategory: s.license,
        transmission: "manual",
        activeLicensePathId: path.id,
        selfRegistered: true,
        ...(s.phase === "TEORIA" ? { quizSeatGrantedAt: now } : {}),
        // REG-866: registrato dall'app con il modulo acceso → aspetta l'approvazione.
        ...(s.phase === "AWAITING" ? { dossierGate: "pending_review" } : {}),
        // Iscritti in giorni diversi: l'elenco ha un ordine stabile.
        createdAt: addDays(now, -index),
      },
    });
    await prisma.autoscuolaCase.create({
      data: {
        companyId: company.id,
        studentId: user.id,
        licensePathId: path.id,
        category: s.license,
        status: "incomplete",
        pinkSheetExpiresAt: s.pinkSheetExpiresAt ? day(s.pinkSheetExpiresAt) : null,
        ...(s.medical
          ? {
              medicalProtocol: s.medical.protocol,
              medicalVisitAt: day(s.medical.visitAt),
              medicalDoctorType: "monocratic",
              medicalExpiresAt: day(addMonths(s.medical.visitAt, 3)),
              medicalRestrictions: { codes: s.medical.lenses ? ["01.01"] : [] },
              ...(s.medical.verified
                ? { medicalHistoryVerifiedAt: addDays(now, -1), medicalHistoryVerifiedById: owner.id }
                : {}),
            }
          : {}),
      },
    });

    const docKey = async (body: Buffer) =>
      upload(`fascicolo/${company.id}/${user.id}/${crypto.randomUUID()}.jpg`, body, "image/jpeg");
    const document = async (data: {
      kind: string;
      name: string;
      holder?: "student" | "guardian";
      guardianId?: string;
      documentType?: string;
      number?: string;
      expiresAt?: string;
      confirmed: boolean;
      confirmedById?: string | null;
      twoSided?: boolean;
      receipt?: boolean;
    }) =>
      prisma.autoscuolaDocument.create({
        data: {
          companyId: company.id,
          studentId: user.id,
          name: data.name,
          kind: data.kind,
          holder: data.holder ?? "student",
          guardianId: data.guardianId ?? null,
          documentType: data.documentType ?? null,
          number: data.number ?? null,
          expiresAt: data.expiresAt ? day(data.expiresAt) : null,
          frontKey: await docKey(data.receipt ? await receiptImage() : await cardImage(index * 2)),
          backKey: data.twoSided ? await docKey(await cardImage(index * 2, true)) : null,
          confirmedAt: data.confirmed ? addDays(now, -1) : null,
          confirmedById: data.confirmed ? (data.confirmedById === undefined ? owner.id : data.confirmedById) : null,
          status: data.expiresAt && data.expiresAt < today ? "expired" : data.confirmed ? "ok" : "review",
        },
      });

    if (s.identity) {
      await document({
        kind: "identity", name: "Documento d'identità", documentType: s.identity.type, number: s.identity.number,
        expiresAt: s.identity.expiresAt, confirmed: s.identity.confirmed, twoSided: s.identity.type !== "passport",
      });
    }
    if (s.healthCard) {
      await document({ kind: "health_card", name: "Tessera sanitaria", expiresAt: s.healthCard.expiresAt, confirmed: s.healthCard.confirmed, twoSided: true });
    }
    if (s.permit) {
      await document({ kind: "residence_permit", name: "Permesso di soggiorno", number: s.permit.number, expiresAt: s.permit.expiresAt, confirmed: s.permit.confirmed, twoSided: true });
    }
    if (s.medical) {
      await document({ kind: "medical_receipt", name: "Certificato medico", confirmed: s.medical.verified, receipt: true });
    }

    // Contratto e informativa base di Reglo (versione 1), firmati dall'app.
    const signedAt = s.contractSignedDaysAgo !== undefined ? addDays(now, -s.contractSignedDaysAgo) : null;
    if (signedAt) {
      await prisma.autoscuolaSignature.createMany({
        data: ["contract", "privacy"].map((subject) => ({
          companyId: company.id, studentId: user.id, signerType: "student", subject,
          templateId: null, templateVersion: 1, method: "app_confirm", signedAt,
        })),
      });
      await prisma.autoscuolaStudentConsent.create({
        data: { companyId: company.id, studentId: user.id, kind: "privacy", granted: true, policyVersion: 1, source: "app", actorUserId: user.id },
      });
    }

    if (s.guardian) {
      const completed = s.guardian.status === "completed";
      const guardian = await prisma.autoscuolaStudentGuardian.create({
        data: {
          companyId: company.id,
          studentId: user.id,
          firstName: s.guardian.firstName,
          lastName: s.guardian.lastName,
          status: s.guardian.status,
          invitedAt: addDays(now, -2),
          linkExpiresAt: addDays(now, 28),
          ...(completed
            ? {
                taxCode: taxCode({ firstName: s.guardian.firstName, lastName: s.guardian.lastName, birthDate: s.guardian.birthDate, sex: "M", place: "F205" }),
                sex: "M",
                birthDate: day(s.guardian.birthDate),
                completedAt: addDays(now, -1),
              }
            : {}),
        },
      });
      if (completed) {
        await document({
          kind: "identity", name: "Documento d'identità del genitore", holder: "guardian", guardianId: guardian.id,
          documentType: "identity_card", number: "CA55021MB", expiresAt: "2030-09-21", confirmed: true, confirmedById: null, twoSided: true,
        });
        await prisma.autoscuolaSignature.createMany({
          data: ["contract", "privacy"].map((subject) => ({
            companyId: company.id, studentId: user.id, signerType: "guardian", guardianId: guardian.id, subject,
            templateId: null, templateVersion: 1, method: "link_confirm", signedAt: addDays(now, -1),
            ...(s.guardian!.reviewed ? { reviewedAt: now, reviewedById: owner.id } : {}),
          })),
        });
      }
    }
    console.log(`  ${s.firstName} ${s.lastName} · ${s.license} · ${s.phase}`);
  }
  console.log(`Fatto: «${COMPANY_NAME}» (${company.id}), titolare ${OWNER_EMAIL}, ${STUDENTS.length} allievi.`);
}

const command = process.argv[2];
(command === "seed" ? seed() : command === "cleanup" ? cleanup() : Promise.reject(new Error("Uso: seed | cleanup")))
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
