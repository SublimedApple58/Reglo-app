-- REG-882 (piano 014, lotto pre-PIN): codici dell'autoscuola, registro degli invii,
-- nome e cognome degli istruttori, scadenze dei veicoli. Solo additiva.
CREATE TABLE "PortaleConfig" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "companyId" UUID NOT NULL,
    "officeCode" TEXT,
    "operatorCode" TEXT,
    "ciaProvince" TEXT,
    "ciaCode" TEXT,
    "paymentMode" TEXT NOT NULL DEFAULT 'decurtazione',
    "updatedById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PortaleConfig_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PortaleConfig_companyId_key" ON "PortaleConfig"("companyId");
ALTER TABLE "PortaleConfig" ADD CONSTRAINT "PortaleConfig_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "PortaleSubmission" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "companyId" UUID NOT NULL,
    "caseId" UUID,
    "kind" TEXT NOT NULL,
    "mode" TEXT NOT NULL DEFAULT 'dry_run',
    "status" TEXT NOT NULL DEFAULT 'pending',
    "dataHash" TEXT NOT NULL,
    "preview" JSONB,
    "confirmedById" UUID,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "marcaOperativa" TEXT,
    "errorCode" TEXT,
    "errorMessage" TEXT,
    "receiptKey" TEXT,
    CONSTRAINT "PortaleSubmission_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "PortaleSubmission_companyId_startedAt_idx" ON "PortaleSubmission"("companyId", "startedAt");
CREATE INDEX "PortaleSubmission_caseId_idx" ON "PortaleSubmission"("caseId");
ALTER TABLE "PortaleSubmission" ADD CONSTRAINT "PortaleSubmission_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "AutoscuolaInstructor" ADD COLUMN "firstName" TEXT, ADD COLUMN "lastName" TEXT;
ALTER TABLE "AutoscuolaVehicle" ADD COLUMN "insuranceExpiresAt" DATE, ADD COLUMN "revisionExpiresAt" DATE;
