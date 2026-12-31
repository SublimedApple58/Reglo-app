-- REG-882 piano 020 fase 5: escalation del bot consegnate al backoffice (additiva).
-- CreateTable
CREATE TABLE "PortaleEscalation" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "companyId" UUID NOT NULL,
    "operazioneId" UUID,
    "tipo" TEXT NOT NULL,
    "esito" TEXT NOT NULL,
    "flusso" TEXT NOT NULL,
    "motivo" TEXT NOT NULL,
    "percorso" TEXT,
    "titolo" TEXT,
    "testo" TEXT,
    "passi" JSONB NOT NULL,
    "stato" TEXT NOT NULL DEFAULT 'aperta',
    "nota" TEXT,
    "chiusaDa" TEXT,
    "chiusaAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PortaleEscalation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PortaleEscalation_stato_createdAt_idx" ON "PortaleEscalation"("stato", "createdAt");

-- CreateIndex
CREATE INDEX "PortaleEscalation_companyId_createdAt_idx" ON "PortaleEscalation"("companyId", "createdAt");

-- AddForeignKey
ALTER TABLE "PortaleEscalation" ADD CONSTRAINT "PortaleEscalation_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

