-- REG-840: watermark dello sblocco manuale anche in minuti (additiva, nullable).
ALTER TABLE "CompanyMember" ADD COLUMN "unpaidBlockClearedAtMinutes" INTEGER;
