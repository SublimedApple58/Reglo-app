-- Flusso unico (10/12/2026): verifica della foto dell'allievo da parte della segreteria. Additiva.
ALTER TABLE "CompanyMember" ADD COLUMN "photoVerifiedKey" TEXT;
ALTER TABLE "CompanyMember" ADD COLUMN "photoVerifiedAt" TIMESTAMP(6);
ALTER TABLE "CompanyMember" ADD COLUMN "photoVerifiedById" UUID;
ALTER TABLE "CompanyMember" ADD COLUMN "photoRedoKey" TEXT;
