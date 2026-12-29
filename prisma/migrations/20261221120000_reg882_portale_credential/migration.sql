-- REG-882: credenziali cifrate del Portale dell'Automobilista (una per autoscuola). Solo additiva.
CREATE TABLE "PortaleCredential" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "companyId" UUID NOT NULL,
    "username" TEXT NOT NULL,
    "secretCiphertext" TEXT NOT NULL,
    "secretIv" TEXT NOT NULL,
    "secretTag" TEXT NOT NULL,
    "keyVersion" INTEGER NOT NULL DEFAULT 1,
    "hasPin" BOOLEAN NOT NULL DEFAULT false,
    "lastCheckAt" TIMESTAMP(3),
    "lastCheckOk" BOOLEAN,
    "lastCheckError" TEXT,
    "updatedById" UUID,
    "createdAt" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PortaleCredential_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PortaleCredential_companyId_key" ON "PortaleCredential"("companyId");

ALTER TABLE "PortaleCredential" ADD CONSTRAINT "PortaleCredential_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
