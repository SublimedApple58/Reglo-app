-- Lezioni di teoria v2: solo aggiunte (tabella nuova, colonne nullable, indici).

-- «Ci sarò» degli allievi.
CREATE TABLE "AutoscuolaTheoryRsvp" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "companyId" UUID NOT NULL,
    "blockId" UUID NOT NULL,
    "studentId" UUID NOT NULL,
    "createdAt" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AutoscuolaTheoryRsvp_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "AutoscuolaTheoryRsvp_blockId_studentId_key" ON "AutoscuolaTheoryRsvp"("blockId", "studentId");
CREATE INDEX "AutoscuolaTheoryRsvp_companyId_studentId_idx" ON "AutoscuolaTheoryRsvp"("companyId", "studentId");
ALTER TABLE "AutoscuolaTheoryRsvp" ADD CONSTRAINT "AutoscuolaTheoryRsvp_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AutoscuolaTheoryRsvp" ADD CONSTRAINT "AutoscuolaTheoryRsvp_blockId_fkey" FOREIGN KEY ("blockId") REFERENCES "AutoscuolaInstructorBlock"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AutoscuolaTheoryRsvp" ADD CONSTRAINT "AutoscuolaTheoryRsvp_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Blocco: stato della lezione in Aula.
ALTER TABLE "AutoscuolaInstructorBlock" ADD COLUMN "topicSource" TEXT;
ALTER TABLE "AutoscuolaInstructorBlock" ADD COLUMN "chapterSecs" JSONB;
ALTER TABLE "AutoscuolaInstructorBlock" ADD COLUMN "origin" TEXT;
ALTER TABLE "AutoscuolaInstructorBlock" ADD COLUMN "aulaStartedAt" TIMESTAMP(6);
ALTER TABLE "AutoscuolaInstructorBlock" ADD COLUMN "aulaEndedAt" TIMESTAMP(6);
ALTER TABLE "AutoscuolaInstructorBlock" ADD COLUMN "attendanceTakenAt" TIMESTAMP(6);

-- Quiz di Aula legato alla lezione.
ALTER TABLE "QuizSession" ADD COLUMN "blockId" UUID;
CREATE INDEX "QuizSession_blockId_idx" ON "QuizSession"("blockId");
ALTER TABLE "QuizSession" ADD CONSTRAINT "QuizSession_blockId_fkey" FOREIGN KEY ("blockId") REFERENCES "AutoscuolaInstructorBlock"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Messaggi legati a una lezione (anti-doppioni dei promemoria).
ALTER TABLE "AutoscuolaMessageLog" ADD COLUMN "blockId" UUID;
CREATE INDEX "AutoscuolaMessageLog_blockId_kind_studentId_idx" ON "AutoscuolaMessageLog"("blockId", "kind", "studentId");
