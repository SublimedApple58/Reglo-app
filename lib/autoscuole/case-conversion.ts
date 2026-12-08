import type { Prisma, PrismaClient } from "@prisma/client";

// Niente alias `@/` qui: lo importa anche lo script
// scripts/gestionale/reg847-converti-pratiche.ts, che gira fuori da Next.
type Db = Prisma.TransactionClient | PrismaClient;

/**
 * Conversione delle pratiche di UNA autoscuola, da lanciare quando il modulo
 * «Gestionale» si accende (REG-961) o a mano con
 * `scripts/gestionale/reg847-converti-pratiche.ts`. Rieseguibile.
 *
 * 1. per ogni allievo il percorso corrente (aperto, altrimenti l'ultimo chiuso)
 *    si prende la pratica creata per ultima, e ne eredita la categoria se mancava;
 * 2. stati storici («iscritto», «teoria_prenotata»…) → `closed` se il percorso è
 *    chiuso o se la pratica è un doppione, altrimenti `incomplete`;
 * 3. ogni percorso senza pratica ne riceve una (`incomplete` se aperto, `closed` se no).
 * Restano scollegate solo le pratiche di allievi senza percorso e i doppioni.
 */
export async function convertCompanyCases(
  db: Db,
  companyId: string,
): Promise<{ linked: number; converted: number; created: number }> {
  const linked = await db.$executeRaw`
    WITH ranked_paths AS (
      SELECT p."id", p."companyId", p."studentId", p."licenseCategory",
             row_number() OVER (
               PARTITION BY p."companyId", p."studentId"
               ORDER BY (p."status" = 'active') DESC,
                        COALESCE(p."closedAt", p."startedAt") DESC,
                        p."createdAt" DESC, p."id"
             ) AS rn
      FROM "AutoscuolaLicensePath" p
      WHERE p."companyId" = ${companyId}::uuid
        AND NOT EXISTS (SELECT 1 FROM "AutoscuolaCase" x WHERE x."licensePathId" = p."id")
    ),
    ranked_cases AS (
      SELECT c."id", c."companyId", c."studentId",
             row_number() OVER (
               PARTITION BY c."companyId", c."studentId"
               ORDER BY c."createdAt" DESC, c."id"
             ) AS rn
      FROM "AutoscuolaCase" c
      WHERE c."companyId" = ${companyId}::uuid
        AND c."licensePathId" IS NULL
        AND NOT EXISTS (
          SELECT 1 FROM "AutoscuolaCase" y
          WHERE y."companyId" = c."companyId" AND y."studentId" = c."studentId"
            AND y."licensePathId" IS NOT NULL
        )
    )
    UPDATE "AutoscuolaCase" c
    SET "licensePathId" = rp."id",
        "category" = COALESCE(c."category", rp."licenseCategory"),
        "updatedAt" = now()
    FROM ranked_cases rc
    JOIN ranked_paths rp
      ON rp."companyId" = rc."companyId" AND rp."studentId" = rc."studentId" AND rp.rn = 1
    WHERE c."id" = rc."id" AND rc.rn = 1`;

  const converted = await db.$executeRaw`
    UPDATE "AutoscuolaCase" c
    SET "status" = CASE
      WHEN c."licensePathId" IS NOT NULL AND EXISTS (
        SELECT 1 FROM "AutoscuolaLicensePath" p
        WHERE p."id" = c."licensePathId" AND p."status" <> 'active'
      ) THEN 'closed'
      WHEN c."licensePathId" IS NULL AND EXISTS (
        SELECT 1 FROM "AutoscuolaCase" y
        WHERE y."companyId" = c."companyId" AND y."studentId" = c."studentId"
          AND y."licensePathId" IS NOT NULL
      ) THEN 'closed'
      ELSE 'incomplete'
    END,
    "updatedAt" = now()
    WHERE c."companyId" = ${companyId}::uuid
      AND c."status" NOT IN (
        'incomplete', 'ready', 'sending', 'sent', 'to_fix',
        'payment_retry', 'blocked', 'pink_sheet', 'closed'
      )`;

  const created = await db.$executeRaw`
    INSERT INTO "AutoscuolaCase" ("companyId", "studentId", "licensePathId", "category", "status", "createdAt", "updatedAt")
    SELECT p."companyId", p."studentId", p."id", p."licenseCategory",
           CASE WHEN p."status" = 'active' THEN 'incomplete' ELSE 'closed' END,
           now(), now()
    FROM "AutoscuolaLicensePath" p
    WHERE p."companyId" = ${companyId}::uuid
      AND NOT EXISTS (SELECT 1 FROM "AutoscuolaCase" c WHERE c."licensePathId" = p."id")`;

  return { linked, converted, created };
}
