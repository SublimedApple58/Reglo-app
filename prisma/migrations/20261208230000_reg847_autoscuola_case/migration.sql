-- REG-847 (gestionale T-1.5): la pratica `AutoscuolaCase` riattivata.
-- SOLO DDL additivo: colonne nuove (nullable o con default), indici e FK.
-- Nessuna riga viene toccata: a modulo «Gestionale» spento tutto resta come
-- prima. La conversione delle pratiche si fa per autoscuola all'accensione del
-- modulo (`convertCompanyCases` in lib/autoscuole/cases.ts,
-- scripts/gestionale/reg847-converti-pratiche.ts).
-- Il default di `status` diventa 'incomplete': nessun codice esistente se ne
-- serve (scrivono tutti lo stato in chiaro, «iscritto» compreso).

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
