-- REG-866 — cancello del fascicolo: chi si registra dall'app con il modulo
-- Gestionale acceso aspetta l'approvazione della segreteria. Colonne nuove,
-- facoltative: null = mai passato dal cancello, non viene mai bloccato.
ALTER TABLE "CompanyMember"
  ADD COLUMN IF NOT EXISTS "dossierGate" TEXT,
  ADD COLUMN IF NOT EXISTS "dossierApprovedAt" TIMESTAMP(6),
  ADD COLUMN IF NOT EXISTS "dossierApprovedById" UUID;
