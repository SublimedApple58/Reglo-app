-- REG-848 — genitore, contratto, firme, consensi (gestionale 002 §7.3, §7.6, F1.9–F1.11).
-- Solo tabelle, colonne e indici nuovi.
-- AlterTable
ALTER TABLE "AutoscuolaDocument" ADD COLUMN     "guardianId" UUID;

-- CreateTable
CREATE TABLE "AutoscuolaStudentGuardian" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "companyId" UUID NOT NULL,
    "studentId" UUID NOT NULL,
    "relationship" TEXT NOT NULL DEFAULT 'parent',
    "firstName" TEXT,
    "lastName" TEXT,
    "taxCode" TEXT,
    "sex" TEXT,
    "birthDate" DATE,
    "birthMunicipalityCode" TEXT,
    "birthProvince" TEXT,
    "birthCountry" TEXT,
    "birthForeignPlace" TEXT,
    "citizenship" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "status" TEXT NOT NULL DEFAULT 'invited',
    "linkTokenHash" TEXT,
    "linkExpiresAt" TIMESTAMP(6),
    "invitedAt" TIMESTAMP(6),
    "completedAt" TIMESTAMP(6),
    "createdAt" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AutoscuolaStudentGuardian_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AutoscuolaContractTemplate" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "companyId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "optionalConsents" JSONB,
    "publishedAt" TIMESTAMP(6),
    "createdById" UUID,
    "createdAt" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AutoscuolaContractTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AutoscuolaSignature" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "companyId" UUID NOT NULL,
    "studentId" UUID NOT NULL,
    "signerType" TEXT NOT NULL,
    "guardianId" UUID,
    "subject" TEXT NOT NULL,
    "templateId" UUID,
    "templateVersion" INTEGER,
    "caseId" UUID,
    "phone" TEXT NOT NULL,
    "signedAt" TIMESTAMP(6) NOT NULL,
    "ip" TEXT,
    "userAgent" TEXT,
    "pdfKey" TEXT,
    "pdfSha256" TEXT,
    "createdAt" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AutoscuolaSignature_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AutoscuolaStudentConsent" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "companyId" UUID NOT NULL,
    "studentId" UUID NOT NULL,
    "guardianId" UUID,
    "kind" TEXT NOT NULL,
    "granted" BOOLEAN NOT NULL,
    "policyVersion" INTEGER,
    "source" TEXT NOT NULL,
    "actorUserId" UUID,
    "createdAt" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AutoscuolaStudentConsent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AutoscuolaStudentGuardian_linkTokenHash_key" ON "AutoscuolaStudentGuardian"("linkTokenHash");

-- CreateIndex
CREATE INDEX "AutoscuolaStudentGuardian_studentId_idx" ON "AutoscuolaStudentGuardian"("studentId");

-- CreateIndex
CREATE UNIQUE INDEX "AutoscuolaStudentGuardian_companyId_studentId_key" ON "AutoscuolaStudentGuardian"("companyId", "studentId");

-- CreateIndex
CREATE INDEX "AutoscuolaContractTemplate_companyId_kind_publishedAt_idx" ON "AutoscuolaContractTemplate"("companyId", "kind", "publishedAt");

-- CreateIndex
CREATE UNIQUE INDEX "AutoscuolaContractTemplate_companyId_kind_version_key" ON "AutoscuolaContractTemplate"("companyId", "kind", "version");

-- CreateIndex
CREATE INDEX "AutoscuolaSignature_companyId_studentId_subject_idx" ON "AutoscuolaSignature"("companyId", "studentId", "subject");

-- CreateIndex
CREATE INDEX "AutoscuolaSignature_caseId_idx" ON "AutoscuolaSignature"("caseId");

-- CreateIndex
CREATE INDEX "AutoscuolaStudentConsent_companyId_studentId_kind_createdAt_idx" ON "AutoscuolaStudentConsent"("companyId", "studentId", "kind", "createdAt");

-- AddForeignKey
ALTER TABLE "AutoscuolaDocument" ADD CONSTRAINT "AutoscuolaDocument_guardianId_fkey" FOREIGN KEY ("guardianId") REFERENCES "AutoscuolaStudentGuardian"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutoscuolaStudentGuardian" ADD CONSTRAINT "AutoscuolaStudentGuardian_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutoscuolaStudentGuardian" ADD CONSTRAINT "AutoscuolaStudentGuardian_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutoscuolaContractTemplate" ADD CONSTRAINT "AutoscuolaContractTemplate_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutoscuolaSignature" ADD CONSTRAINT "AutoscuolaSignature_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutoscuolaSignature" ADD CONSTRAINT "AutoscuolaSignature_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutoscuolaSignature" ADD CONSTRAINT "AutoscuolaSignature_guardianId_fkey" FOREIGN KEY ("guardianId") REFERENCES "AutoscuolaStudentGuardian"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutoscuolaSignature" ADD CONSTRAINT "AutoscuolaSignature_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "AutoscuolaContractTemplate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutoscuolaSignature" ADD CONSTRAINT "AutoscuolaSignature_caseId_fkey" FOREIGN KEY ("caseId") REFERENCES "AutoscuolaCase"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutoscuolaStudentConsent" ADD CONSTRAINT "AutoscuolaStudentConsent_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutoscuolaStudentConsent" ADD CONSTRAINT "AutoscuolaStudentConsent_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutoscuolaStudentConsent" ADD CONSTRAINT "AutoscuolaStudentConsent_guardianId_fkey" FOREIGN KEY ("guardianId") REFERENCES "AutoscuolaStudentGuardian"("id") ON DELETE SET NULL ON UPDATE CASCADE;

