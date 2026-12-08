-- REG-846 — documenti del fascicolo (gestionale 002 §8.1). Solo colonne e
-- indici nuovi; la tabella non ha mai avuto righe (verificato l'8/12/2026).
ALTER TABLE "AutoscuolaDocument"
  ADD COLUMN IF NOT EXISTS "kind" TEXT NOT NULL DEFAULT 'other',
  ADD COLUMN IF NOT EXISTS "documentType" TEXT,
  ADD COLUMN IF NOT EXISTS "number" TEXT,
  ADD COLUMN IF NOT EXISTS "issuer" TEXT,
  ADD COLUMN IF NOT EXISTS "issuedAt" DATE,
  ADD COLUMN IF NOT EXISTS "frontKey" TEXT,
  ADD COLUMN IF NOT EXISTS "backKey" TEXT,
  ADD COLUMN IF NOT EXISTS "readData" JSONB,
  ADD COLUMN IF NOT EXISTS "readAt" TIMESTAMP(6),
  ADD COLUMN IF NOT EXISTS "confirmedAt" TIMESTAMP(6),
  ADD COLUMN IF NOT EXISTS "confirmedById" UUID,
  ADD COLUMN IF NOT EXISTS "holder" TEXT NOT NULL DEFAULT 'student',
  ADD COLUMN IF NOT EXISTS "requirementKey" TEXT;

CREATE INDEX IF NOT EXISTS "AutoscuolaDocument_companyId_studentId_kind_idx" ON "AutoscuolaDocument"("companyId", "studentId", "kind");
CREATE INDEX IF NOT EXISTS "AutoscuolaDocument_companyId_expiresAt_idx" ON "AutoscuolaDocument"("companyId", "expiresAt");
