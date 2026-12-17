-- REG-981: revoca del via del fascicolo (solo colonne nuove, nullable).
ALTER TABLE "CompanyMember" ADD COLUMN "dossierRevokedAt" TIMESTAMP(6);
ALTER TABLE "CompanyMember" ADD COLUMN "dossierRevokedById" UUID;
ALTER TABLE "CompanyMember" ADD COLUMN "dossierRevokeNote" TEXT;
