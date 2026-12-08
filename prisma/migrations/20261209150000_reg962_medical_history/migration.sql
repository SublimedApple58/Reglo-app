-- REG-962 — certificato anamnestico verificato a mano dalla segreteria: solo
-- quando e chi (il contenuto non si salva). Colonne nuove, facoltative.
ALTER TABLE "AutoscuolaCase"
  ADD COLUMN IF NOT EXISTS "medicalHistoryVerifiedAt" TIMESTAMP(6),
  ADD COLUMN IF NOT EXISTS "medicalHistoryVerifiedById" UUID;
