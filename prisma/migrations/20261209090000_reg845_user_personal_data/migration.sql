-- REG-845 — anagrafica del fascicolo (gestionale 002 §8.1). Solo colonne
-- nuove, tutte facoltative: nessun dato esistente cambia.
ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "firstName" TEXT,
  ADD COLUMN IF NOT EXISTS "lastName" TEXT,
  ADD COLUMN IF NOT EXISTS "taxCode" TEXT,
  ADD COLUMN IF NOT EXISTS "sex" TEXT,
  ADD COLUMN IF NOT EXISTS "birthMunicipalityCode" TEXT,
  ADD COLUMN IF NOT EXISTS "birthProvince" TEXT,
  ADD COLUMN IF NOT EXISTS "birthCountry" TEXT,
  ADD COLUMN IF NOT EXISTS "birthForeignPlace" TEXT,
  ADD COLUMN IF NOT EXISTS "citizenship" TEXT,
  ADD COLUMN IF NOT EXISTS "residenceProvince" TEXT,
  ADD COLUMN IF NOT EXISTS "residenceMunicipalityCode" TEXT,
  ADD COLUMN IF NOT EXISTS "residenceStreetType" TEXT,
  ADD COLUMN IF NOT EXISTS "residenceStreet" TEXT,
  ADD COLUMN IF NOT EXISTS "residenceNumber" TEXT,
  ADD COLUMN IF NOT EXISTS "residencePostalCode" TEXT,
  ADD COLUMN IF NOT EXISTS "personalDataConfirmedAt" TIMESTAMP(6),
  ADD COLUMN IF NOT EXISTS "personalDataConfirmedById" UUID;

CREATE INDEX IF NOT EXISTS "user_tax_code_idx" ON "User"("taxCode");
