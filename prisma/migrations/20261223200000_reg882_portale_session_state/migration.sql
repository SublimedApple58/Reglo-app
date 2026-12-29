-- REG-882 worker fase 2: stato cifrato della sessione del Portale, una riga per autoscuola (additiva).
CREATE TABLE "PortaleSessionState" (
    "companyId" UUID NOT NULL,
    "ciphertext" TEXT NOT NULL,
    "iv" TEXT NOT NULL,
    "tag" TEXT NOT NULL,
    "keyVersion" INTEGER NOT NULL DEFAULT 1,
    "savedAt" TIMESTAMP(6) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PortaleSessionState_pkey" PRIMARY KEY ("companyId")
);

ALTER TABLE "PortaleSessionState" ADD CONSTRAINT "PortaleSessionState_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
