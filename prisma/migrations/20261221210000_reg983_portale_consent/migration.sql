-- REG-983: autorizzazione del titolare all'accesso di Reglo al Portale (una riga per consenso, storico). Solo additiva.
CREATE TABLE "PortaleConsent" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "companyId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "textVersion" TEXT NOT NULL,
    "acceptedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),
    "revokedById" UUID,

    CONSTRAINT "PortaleConsent_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "PortaleConsent_companyId_acceptedAt_idx" ON "PortaleConsent"("companyId", "acceptedAt");

ALTER TABLE "PortaleConsent" ADD CONSTRAINT "PortaleConsent_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
