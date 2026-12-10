-- REG-965 — chi ha caricato le immagini del fascicolo (allievo o segreteria).
-- Additiva: colonne nuove, tutte facoltative. Serve alla regola del «Primo
-- accesso»: entra subito solo chi ha il fascicolo caricato tutto dalla segreteria.
ALTER TABLE "AutoscuolaDocument"
  ADD COLUMN IF NOT EXISTS "frontUploadedById" UUID,
  ADD COLUMN IF NOT EXISTS "backUploadedById" UUID;

ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "photoUploadedKey" TEXT,
  ADD COLUMN IF NOT EXISTS "photoUploadedById" UUID,
  ADD COLUMN IF NOT EXISTS "signatureUploadedKey" TEXT,
  ADD COLUMN IF NOT EXISTS "signatureUploadedById" UUID;
