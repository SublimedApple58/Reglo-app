-- REG-882 piano 020 fase 1: ultimo risultato delle letture della coda del Portale (additiva).
CREATE TABLE "PortaleLettura" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "companyId" UUID NOT NULL,
    "tipo" TEXT NOT NULL,
    "chiave" TEXT NOT NULL,
    "parametri" JSONB,
    "valore" JSONB NOT NULL,
    "operazioneId" UUID,
    "lettoAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PortaleLettura_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PortaleLettura_companyId_chiave_key" ON "PortaleLettura"("companyId", "chiave");
CREATE INDEX "PortaleLettura_companyId_tipo_lettoAt_idx" ON "PortaleLettura"("companyId", "tipo", "lettoAt");

ALTER TABLE "PortaleLettura" ADD CONSTRAINT "PortaleLettura_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
