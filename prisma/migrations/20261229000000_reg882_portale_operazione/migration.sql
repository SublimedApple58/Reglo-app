-- REG-882 piano 018 fase 1: coda durevole delle operazioni sul Portale (additiva).
CREATE TABLE "PortaleOperazione" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "companyId" UUID NOT NULL,
    "natura" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "stato" TEXT NOT NULL DEFAULT 'in-coda',
    "chiave" TEXT NOT NULL,
    "parametri" JSONB,
    "dataHash" TEXT,
    "studentId" UUID,
    "submissionId" UUID,
    "requestedById" UUID,
    "urgente" BOOLEAN NOT NULL DEFAULT false,
    "scadenza" TIMESTAMP(3),
    "tentativi" INTEGER NOT NULL DEFAULT 0,
    "prossimoTentativo" TIMESTAMP(3),
    "primoTentativoAt" TIMESTAMP(3),
    "ultimoTentativoAt" TIMESTAMP(3),
    "ultimoEsito" TEXT,
    "ultimaFamiglia" TEXT,
    "avvisatoAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PortaleOperazione_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "PortaleOperazione_companyId_stato_prossimoTentativo_idx" ON "PortaleOperazione"("companyId", "stato", "prossimoTentativo");
CREATE INDEX "PortaleOperazione_companyId_chiave_idx" ON "PortaleOperazione"("companyId", "chiave");
CREATE INDEX "PortaleOperazione_studentId_idx" ON "PortaleOperazione"("studentId");

-- Garanzia: mai due operazioni ATTIVE con la stessa chiave per la stessa autoscuola
-- (niente doppioni, niente due scritture della stessa pratica in volo).
CREATE UNIQUE INDEX "PortaleOperazione_attiva_unica" ON "PortaleOperazione"("companyId", "chiave")
    WHERE "stato" IN ('in-coda', 'in-corso', 'da-verificare');

ALTER TABLE "PortaleOperazione" ADD CONSTRAINT "PortaleOperazione_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
