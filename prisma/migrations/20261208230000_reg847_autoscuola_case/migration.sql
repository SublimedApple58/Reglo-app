-- REG-847 (gestionale T-1.5): la pratica `AutoscuolaCase` riattivata.
-- Additiva: solo colonne nuove (nullable o con default), indici e FK. Nessuna
-- colonna o riga viene tolta. In fondo, la conversione dei dati:
--   1. ogni percorso patente si prende al massimo una pratica esistente;
--   2. gli stati storici («iscritto», «teoria_prenotata»…) diventano gli stati nuovi;
--   3. i percorsi senza pratica ne ricevono una.
-- Rieseguire i passi 1–3 non cambia niente (sono tutti condizionati).

-- AlterTable
ALTER TABLE "AutoscuolaCase" ADD COLUMN     "attempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "drivingAttempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "enrolledAt" TIMESTAMP(6),
ADD COLUMN     "lastErrorCode" TEXT,
ADD COLUMN     "lastErrorMessage" TEXT,
ADD COLUMN     "lastSyncedAt" TIMESTAMP(6),
ADD COLUMN     "licensePathId" UUID,
ADD COLUMN     "marcaOperativa" TEXT,
ADD COLUMN     "medicalDoctorType" TEXT,
ADD COLUMN     "medicalProtocol" TEXT,
ADD COLUMN     "medicalRestrictions" JSONB,
ADD COLUMN     "medicalVisitAt" TIMESTAMP(6),
ADD COLUMN     "ministryProtocol" TEXT,
ADD COLUMN     "ministryStatus" TEXT,
ADD COLUMN     "ministryVariant" TEXT,
ADD COLUMN     "paymentCode" TEXT,
ADD COLUMN     "pinkSheetIssuedAt" TIMESTAMP(6),
ADD COLUMN     "pinkSheetStatino" TEXT,
ADD COLUMN     "practiceType" TEXT,
ADD COLUMN     "readinessIssues" JSONB,
ADD COLUMN     "readyAt" TIMESTAMP(6),
ADD COLUMN     "sentDataHash" TEXT,
ADD COLUMN     "submittedAt" TIMESTAMP(6),
ADD COLUMN     "submittedByUserId" UUID,
ADD COLUMN     "theoryAttempts" INTEGER NOT NULL DEFAULT 0,
ALTER COLUMN "status" SET DEFAULT 'incomplete';

-- CreateIndex
CREATE UNIQUE INDEX "AutoscuolaCase_licensePathId_key" ON "AutoscuolaCase"("licensePathId");

-- CreateIndex
CREATE INDEX "AutoscuolaCase_companyId_status_idx" ON "AutoscuolaCase"("companyId", "status");

-- AddForeignKey
ALTER TABLE "AutoscuolaCase" ADD CONSTRAINT "AutoscuolaCase_licensePathId_fkey" FOREIGN KEY ("licensePathId") REFERENCES "AutoscuolaLicensePath"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutoscuolaCase" ADD CONSTRAINT "AutoscuolaCase_submittedByUserId_fkey" FOREIGN KEY ("submittedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- ── 1. Collegamento pratica ↔ percorso ──
-- Per ogni allievo: il percorso "corrente" (quello aperto, altrimenti l'ultimo
-- chiuso) prende la pratica piu' recente. In prod (8/12) 1465 allievi su 1466
-- hanno una sola pratica; le pratiche senza percorso (56) restano scollegate.
WITH ranked_paths AS (
  SELECT p."id", p."companyId", p."studentId", p."licenseCategory",
         row_number() OVER (
           PARTITION BY p."companyId", p."studentId"
           ORDER BY (p."status" = 'active') DESC,
                    COALESCE(p."closedAt", p."startedAt") DESC,
                    p."createdAt" DESC, p."id"
         ) AS rn
  FROM "AutoscuolaLicensePath" p
  WHERE NOT EXISTS (SELECT 1 FROM "AutoscuolaCase" x WHERE x."licensePathId" = p."id")
),
ranked_cases AS (
  SELECT c."id", c."companyId", c."studentId",
         row_number() OVER (
           PARTITION BY c."companyId", c."studentId"
           ORDER BY c."createdAt" DESC, c."id"
         ) AS rn
  FROM "AutoscuolaCase" c
  WHERE c."licensePathId" IS NULL
    AND NOT EXISTS (
      SELECT 1 FROM "AutoscuolaCase" y
      WHERE y."companyId" = c."companyId" AND y."studentId" = c."studentId"
        AND y."licensePathId" IS NOT NULL
    )
)
UPDATE "AutoscuolaCase" c
SET "licensePathId" = rp."id",
    "category" = COALESCE(c."category", rp."licenseCategory")
FROM ranked_cases rc
JOIN ranked_paths rp
  ON rp."companyId" = rc."companyId" AND rp."studentId" = rc."studentId" AND rp.rn = 1
WHERE c."id" = rc."id" AND rc.rn = 1;

-- ── 2. Stati storici → stati nuovi ──
-- Pratica di un percorso chiuso (conseguito/abbandonato) = `closed`.
-- Pratica scollegata ma con una "sorella" collegata (doppione) = `closed`.
-- Tutto il resto = `incomplete`: nessuna pratica storica ha i dati del fascicolo.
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
END
WHERE c."status" NOT IN (
  'incomplete', 'ready', 'sending', 'sent', 'to_fix',
  'payment_retry', 'blocked', 'pink_sheet', 'closed'
);

-- ── 3. Una pratica per ogni percorso che non ce l'ha ──
INSERT INTO "AutoscuolaCase" ("companyId", "studentId", "licensePathId", "category", "status", "createdAt", "updatedAt")
SELECT p."companyId", p."studentId", p."id", p."licenseCategory",
       CASE WHEN p."status" = 'active' THEN 'incomplete' ELSE 'closed' END,
       now(), now()
FROM "AutoscuolaLicensePath" p
WHERE NOT EXISTS (SELECT 1 FROM "AutoscuolaCase" c WHERE c."licensePathId" = p."id");
