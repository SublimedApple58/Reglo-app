-- REG-882 I1: passi e ricevuta degli invii (additiva).
ALTER TABLE "PortaleSubmission" ADD COLUMN "steps" JSONB;
ALTER TABLE "PortaleSubmission" ADD COLUMN "protocollo" TEXT;
ALTER TABLE "PortaleSubmission" ADD COLUMN "portaleStatus" TEXT;
ALTER TABLE "PortaleSubmission" ADD COLUMN "verifiedAt" TIMESTAMP(3);
ALTER TABLE "PortaleSubmission" ADD COLUMN "studentId" UUID;
CREATE INDEX "PortaleSubmission_companyId_studentId_idx" ON "PortaleSubmission"("companyId", "studentId");
