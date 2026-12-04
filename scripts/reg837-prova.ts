/**
 * REG-837 — prova dal vivo «le disponibilità si chiedono solo a chi prenota
 * dall'app», SOLO su dev o staging (mai prod).
 *
 * Crea un'autoscuola usa-e-getta («REG-837 prova») con cinque allievi senza
 * password (si entra con un token dell'app creato qui), cambia «Chi prenota
 * dall'app» nei quattro casi e legge dal server vero cosa chiede l'app:
 * `/api/mobile/me` (onboarding), `first-access/start`, `student-register/check`.
 * Alla fine cancella tutto (anche se una verifica fallisce).
 *
 *   DOTENV_CONFIG_PATH=.env.staging NODE_OPTIONS=--require=dotenv/config \
 *     npx tsx scripts/reg837-prova.ts --base https://staging.reglo.it
 *   ... scripts/reg837-prova.ts --keep        # lascia l'autoscuola (per percorso) e stampa il codice
 *   ... scripts/reg837-prova.ts --cleanup     # toglie un'eventuale prova rimasta
 */

import crypto from "crypto";
import { PrismaClient } from "@prisma/client";
import { Redis } from "@upstash/redis";

const prisma = new PrismaClient();
const NAME = "REG-837 prova (da cancellare)";
// Numero diverso a ogni giro: il Primo accesso ha un limite di tentativi per numero.
const PHONE_ONLY = `+39333${String(crypto.randomInt(1000000, 9999999))}`;
const flagValue = (flag: string) => {
  const i = process.argv.indexOf(flag);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const BASE = flagValue("--base") ?? "http://127.0.0.1:3000";

async function cleanup() {
  const companies = await prisma.company.findMany({ where: { name: NAME }, select: { id: true } });
  for (const { id: companyId } of companies) {
    const members = await prisma.companyMember.findMany({ where: { companyId }, select: { userId: true } });
    const userIds = members.map((m) => m.userId);
    await prisma.autoscuolaWeeklyAvailability.deleteMany({ where: { companyId } });
    await prisma.companyMember.updateMany({ where: { companyId }, data: { activeLicensePathId: null } });
    await prisma.autoscuolaLicensePath.deleteMany({ where: { companyId } });
    await prisma.mobileAccessToken.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.companyMember.deleteMany({ where: { companyId } });
    await prisma.user.deleteMany({ where: { id: { in: userIds }, email: { endsWith: "@reg837.reglo.test" } } });
    await prisma.companyService.deleteMany({ where: { companyId } });
    await prisma.company.delete({ where: { id: companyId } });
  }
  return companies.length;
}

type Student = { id: string; token: string | null };

async function createStudent(
  companyId: string,
  key: string,
  opts: {
    phase: "PRATICA" | "TEORIA";
    license: string;
    openPath?: boolean;
    availability?: boolean;
    phoneOnly?: boolean;
  },
): Promise<Student> {
  const user = await prisma.user.create({
    data: {
      email: `${key}@reg837.reglo.test`,
      name: `Prova ${key}`,
      role: "user",
      activeCompanyId: companyId,
      ...(opts.phoneOnly
        ? { loginPhone: PHONE_ONLY, phone: PHONE_ONLY }
        : { phone: "+393330000830", profileCompletedAt: new Date() }),
    },
  });
  await prisma.companyMember.create({
    data: {
      companyId,
      userId: user.id,
      role: "member",
      autoscuolaRole: "STUDENT",
      studentPhase: opts.phase,
      licenseCategory: opts.license,
      transmission: "manual",
    },
  });
  if (opts.openPath) await openPath(companyId, user.id, opts.license);
  if (opts.availability) {
    await prisma.autoscuolaWeeklyAvailability.create({
      data: {
        companyId,
        ownerType: "student",
        ownerId: user.id,
        daysOfWeek: [1, 3],
        startMinutes: 480,
        endMinutes: 780,
      },
    });
  }
  if (opts.phoneOnly) return { id: user.id, token: null };
  const token = crypto.randomBytes(32).toString("hex");
  await prisma.mobileAccessToken.create({
    data: {
      userId: user.id,
      companyId,
      tokenHash: crypto.createHash("sha256").update(token).digest("hex"),
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    },
  });
  return { id: user.id, token };
}

/** Nuovo percorso patente attivo (chiude quello di prima), con lo specchio sull'allievo. */
async function openPath(companyId: string, studentId: string, licenseCategory: string) {
  await prisma.autoscuolaLicensePath.updateMany({
    where: { companyId, studentId, status: "active" },
    data: { status: "completed" },
  });
  const path = await prisma.autoscuolaLicensePath.create({
    data: { companyId, studentId, licenseCategory, transmission: "manual", status: "active" },
  });
  await prisma.companyMember.update({
    where: { companyId_userId: { companyId, userId: studentId } },
    data: { activeLicensePathId: path.id, licenseCategory },
  });
}

async function setLimits(companyId: string, limits: Record<string, unknown>) {
  await prisma.companyService.update({
    where: { companyId_serviceKey: { companyId, serviceKey: "AUTOSCUOLE" } },
    data: { limits: limits as never },
  });
  // Le impostazioni passano dalla cache Redis (5 min): si invalida come fa l'app.
  await Redis.fromEnv().incr(`autoscuole:v1:${companyId}:settings:version`);
}

const call = async (path: string, init: RequestInit = {}) => {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { "content-type": "application/json", ...(init.headers ?? {}) },
  });
  return { status: res.status, body: (await res.json().catch(() => null)) as { data?: Record<string, never> & { onboarding?: { steps?: { key: string; required: boolean }[] }; availability?: { required: boolean; due?: boolean; dueByLicense?: Record<string, boolean> } } } | null };
};

/** «bloccante» | «rimandabile» | «nessuno»: lo step Disponibilità che il server manda all'app. */
async function stepOf(student: Student): Promise<string> {
  const res = await call("/api/mobile/me", { headers: { authorization: `Bearer ${student.token}` } });
  if (res.status !== 200) return `errore ${res.status}`;
  const step = (res.body?.data?.onboarding?.steps ?? []).find((s: { key: string }) => s.key === "availability");
  return step ? (step.required ? "bloccante" : "rimandabile") : "nessuno";
}

let failed = 0;
const rows: string[] = [];
const expect = (label: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed += 1;
  rows.push(`${ok ? "OK  " : "NO  "} ${label}: ${JSON.stringify(got)}${ok ? "" : ` (atteso ${JSON.stringify(want)})`}`);
};

async function main() {
  if (!/\.env\.(dev|staging)$/.test(process.env.DOTENV_CONFIG_PATH ?? "")) {
    throw new Error("reg837-prova gira solo su dev o staging (DOTENV_CONFIG_PATH=.env.dev|.env.staging).");
  }
  console.log(`→ ripulite ${await cleanup()} prove precedenti`);
  if (process.argv.includes("--cleanup")) return;

  const inviteCode = `R8${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
  const company = await prisma.company.create({ data: { name: NAME, inviteCode } });
  await prisma.companyService.create({
    data: { companyId: company.id, serviceKey: "AUTOSCUOLE", status: "ACTIVE", limits: {} },
  });
  const cid = company.id;
  // `--keep`: lascia l'autoscuola nel caso «per percorso» (moto prenota, auto
  // no) e stampa il codice, per provare la registrazione dall'app. Poi `--cleanup`.
  if (process.argv.includes("--keep")) {
    await setLimits(cid, {
      appBookingActors: "instructors",
      studentBookingExceptions: { enabled: false },
      appBookingActorsByPath: { moto: "students" },
    });
    console.log(`→ autoscuola di prova pronta, codice ${inviteCode} (auto: non si chiedono, moto: sì)`);
    return;
  }
  try {
    const auto = await createStudent(cid, "auto", { phase: "PRATICA", license: "B", openPath: true });
    const moto = await createStudent(cid, "moto", { phase: "PRATICA", license: "A2", openPath: true });
    const teoria = await createStudent(cid, "teoria", { phase: "TEORIA", license: "B" });
    const gia = await createStudent(cid, "gia", { phase: "PRATICA", license: "B", openPath: true, availability: true });
    await createStudent(cid, "telefono", { phase: "PRATICA", license: "B", openPath: true, phoneOnly: true });

    const firstAccess = async () => {
      const res = await call("/api/mobile/auth/first-access/start", {
        method: "POST",
        body: JSON.stringify({ phone: PHONE_ONLY }),
      });
      const a = res.body?.data?.availability;
      return a ? { required: a.required, due: a.due } : `errore ${res.status}`;
    };
    const signup = async () => {
      const res = await call("/api/mobile/auth/student-register/check", {
        method: "POST",
        body: JSON.stringify({ schoolCode: inviteCode }),
      });
      const a = res.body?.data?.availability;
      return a ? { required: a.required, due: a.due, B: a.dueByLicense?.B, A2: a.dueByLicense?.A2 } : `errore ${res.status}`;
    };

    // 1 — aperta a tutti: niente cambia.
    await setLimits(cid, { appBookingActors: "students" });
    expect("1 aperta · allievo in pratica (B)", await stepOf(auto), "bloccante");
    expect("1 aperta · allievo in teoria", await stepOf(teoria), "rimandabile");
    expect("1 aperta · chi le ha già date", await stepOf(gia), "nessuno");
    expect("1 aperta · Primo accesso", await firstAccess(), { required: true, due: true });
    expect("1 aperta · registrazione", await signup(), { required: true, due: true, B: true, A2: true });

    // 2 — prenota solo l'autoscuola («Disattiva»).
    await setLimits(cid, { appBookingActors: "instructors", studentBookingExceptions: { enabled: false } });
    expect("2 solo autoscuola · allievo in pratica (B)", await stepOf(auto), "nessuno");
    expect("2 solo autoscuola · allievo in teoria", await stepOf(teoria), "nessuno");
    expect("2 solo autoscuola · Primo accesso", await firstAccess(), { required: false, due: false });
    expect("2 solo autoscuola · registrazione", await signup(), { required: false, due: false, B: false, A2: false });

    // 3 — solo casi speciali (slot liberato + ultimo minuto).
    await setLimits(cid, {
      appBookingActors: "instructors",
      studentBookingExceptions: { enabled: true, slotFill: true, groupSeats: true, lastMinute: true, lastMinuteHours: 24 },
    });
    expect("3 casi speciali · allievo in pratica (B)", await stepOf(auto), "nessuno");
    expect("3 casi speciali · allievo in pratica (A2)", await stepOf(moto), "nessuno");
    expect("3 casi speciali · Primo accesso", await firstAccess(), { required: false, due: false });
    expect("3 casi speciali · registrazione", await signup(), { required: false, due: false, B: false, A2: false });

    // 4 — per percorso patente: moto prenota, auto no.
    await setLimits(cid, {
      appBookingActors: "instructors",
      studentBookingExceptions: { enabled: false },
      appBookingActorsByPath: { moto: "students" },
    });
    expect("4 per percorso · allievo auto (B)", await stepOf(auto), "nessuno");
    expect("4 per percorso · allievo moto (A2)", await stepOf(moto), "bloccante");
    expect("4 per percorso · chi le ha già date", await stepOf(gia), "nessuno");
    expect("4 per percorso · registrazione", await signup(), { required: true, due: true, B: false, A2: true });
    // Cambio percorso: l'allievo auto apre un percorso moto → il passo ricompare.
    await openPath(cid, auto.id, "A2");
    expect("4 cambio percorso · ex auto ora moto (A2)", await stepOf(auto), "bloccante");
    // Cambio impostazione: il titolare chiude anche la moto, poi riapre a tutti.
    await setLimits(cid, { appBookingActors: "instructors", studentBookingExceptions: { enabled: false } });
    expect("4 cambio impostazione · chiusa a tutti (A2)", await stepOf(moto), "nessuno");
    await setLimits(cid, { appBookingActors: "both" });
    expect("4 cambio impostazione · riaperta a tutti (A2)", await stepOf(moto), "bloccante");
  } finally {
    console.log(`→ ripulite ${await cleanup()} prove`);
  }
  console.log(rows.join("\n"));
  console.log(failed ? `\n${failed} verifiche NON passate` : "\nTutte le verifiche passate");
  if (failed) process.exitCode = 1;
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
