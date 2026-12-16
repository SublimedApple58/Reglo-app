-- REG-975 Sala quiz: postazioni, codici, sessioni allievo; QuizSession anonime (studentId facoltativo + stationId). Solo additiva.
-- AlterTable
ALTER TABLE "QuizSession" ADD COLUMN     "stationId" UUID,
ALTER COLUMN "studentId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "QuizStation" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "companyId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "createdById" UUID,
    "lastSeenAt" TIMESTAMP(6),
    "revokedAt" TIMESTAMP(6),
    "createdAt" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "QuizStation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuizStationPairingCode" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "companyId" UUID NOT NULL,
    "codeHash" TEXT NOT NULL,
    "createdById" UUID,
    "expiresAt" TIMESTAMP(6) NOT NULL,
    "usedAt" TIMESTAMP(6),
    "createdAt" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "QuizStationPairingCode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuizStationLoginCode" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "stationId" UUID NOT NULL,
    "studentId" UUID NOT NULL,
    "codeHash" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMP(6) NOT NULL,
    "usedAt" TIMESTAMP(6),
    "createdAt" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "QuizStationLoginCode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuizStationSession" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "stationId" UUID NOT NULL,
    "studentId" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "lastActivityAt" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(6) NOT NULL,
    "endedAt" TIMESTAMP(6),
    "createdAt" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "QuizStationSession_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "QuizStation_tokenHash_key" ON "QuizStation"("tokenHash");

-- CreateIndex
CREATE INDEX "QuizStation_companyId_idx" ON "QuizStation"("companyId");

-- CreateIndex
CREATE UNIQUE INDEX "QuizStationPairingCode_codeHash_key" ON "QuizStationPairingCode"("codeHash");

-- CreateIndex
CREATE INDEX "QuizStationPairingCode_companyId_idx" ON "QuizStationPairingCode"("companyId");

-- CreateIndex
CREATE INDEX "QuizStationLoginCode_stationId_createdAt_idx" ON "QuizStationLoginCode"("stationId", "createdAt");

-- CreateIndex
CREATE INDEX "QuizStationLoginCode_studentId_createdAt_idx" ON "QuizStationLoginCode"("studentId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "QuizStationSession_tokenHash_key" ON "QuizStationSession"("tokenHash");

-- CreateIndex
CREATE INDEX "QuizStationSession_stationId_idx" ON "QuizStationSession"("stationId");

-- CreateIndex
CREATE INDEX "QuizStationSession_studentId_idx" ON "QuizStationSession"("studentId");

-- CreateIndex
CREATE INDEX "QuizSession_stationId_idx" ON "QuizSession"("stationId");

-- AddForeignKey
ALTER TABLE "QuizSession" ADD CONSTRAINT "QuizSession_stationId_fkey" FOREIGN KEY ("stationId") REFERENCES "QuizStation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuizStation" ADD CONSTRAINT "QuizStation_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuizStationPairingCode" ADD CONSTRAINT "QuizStationPairingCode_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuizStationLoginCode" ADD CONSTRAINT "QuizStationLoginCode_stationId_fkey" FOREIGN KEY ("stationId") REFERENCES "QuizStation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuizStationLoginCode" ADD CONSTRAINT "QuizStationLoginCode_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuizStationSession" ADD CONSTRAINT "QuizStationSession_stationId_fkey" FOREIGN KEY ("stationId") REFERENCES "QuizStation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuizStationSession" ADD CONSTRAINT "QuizStationSession_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

