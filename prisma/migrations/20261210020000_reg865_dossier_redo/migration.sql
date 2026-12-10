-- REG-865 — «Chiedi di rifare»: una voce del fascicolo rimandata indietro dalla
-- segreteria, con motivi, nota, quando e chi. Tabella nuova: chi non ha il
-- modulo Gestionale non la riempie mai.
CREATE TABLE IF NOT EXISTS "AutoscuolaDossierRedo" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "companyId" UUID NOT NULL,
    "studentId" UUID NOT NULL,
    "target" TEXT NOT NULL,
    "reasons" TEXT[],
    "note" TEXT,
    "snapshot" TEXT NOT NULL,
    "requestedById" UUID,
    "requestedAt" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" TIMESTAMP(6),

    CONSTRAINT "AutoscuolaDossierRedo_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "AutoscuolaDossierRedo_companyId_studentId_closedAt_idx"
  ON "AutoscuolaDossierRedo"("companyId", "studentId", "closedAt");

ALTER TABLE "AutoscuolaDossierRedo"
  ADD CONSTRAINT "AutoscuolaDossierRedo_companyId_fkey"
  FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "AutoscuolaDossierRedo"
  ADD CONSTRAINT "AutoscuolaDossierRedo_studentId_fkey"
  FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
