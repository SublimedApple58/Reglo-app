-- REG-865 — foto profilo verificata dalla segreteria (fascicolo, modulo
-- Gestionale): quale foto è stata guardata, quando e da chi. Colonne nuove,
-- facoltative: chi non ha il modulo non le usa mai.
ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "photoVerifiedKey" TEXT,
  ADD COLUMN IF NOT EXISTS "photoVerifiedAt" TIMESTAMP(6),
  ADD COLUMN IF NOT EXISTS "photoVerifiedById" UUID;
