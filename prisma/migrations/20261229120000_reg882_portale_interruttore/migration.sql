-- REG-882 piano 018 fase 4: interruttore generale del Portale (una riga sola, additiva).
CREATE TABLE "PortaleInterruttore" (
    "id" TEXT NOT NULL DEFAULT 'portale',
    "stato" TEXT NOT NULL DEFAULT 'chiuso',
    "manuale" BOOLEAN NOT NULL DEFAULT false,
    "finoA" TIMESTAMP(3),
    "motivo" TEXT,
    "daQuando" TIMESTAMP(3),
    "colpite" JSONB,
    "riaperte" JSONB,
    "pauseDiFila" INTEGER NOT NULL DEFAULT 0,
    "turno" INTEGER NOT NULL DEFAULT 0,
    "ultimaRiapertura" TIMESTAMP(3),
    "aggiornatoDa" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PortaleInterruttore_pkey" PRIMARY KEY ("id")
);
