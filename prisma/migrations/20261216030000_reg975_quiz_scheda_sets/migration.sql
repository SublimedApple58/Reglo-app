-- REG-975: giri di schede rigenerabili (sala quiz dell'autoscuola e singolo allievo).
-- Le schede standard restano com'erano (setId null). Nessun dato toccato: si
-- allargano i due indici unici delle schede al giro.

-- CreateTable
CREATE TABLE "QuizSchedaSet" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "companyId" UUID NOT NULL,
    "studentId" UUID,
    "createdById" UUID,
    "createdAt" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "replacedAt" TIMESTAMP(6),

    CONSTRAINT "QuizSchedaSet_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "QuizSchedaSet_companyId_studentId_replacedAt_idx" ON "QuizSchedaSet"("companyId", "studentId", "replacedAt");

ALTER TABLE "QuizSchedaSet" ADD CONSTRAINT "QuizSchedaSet_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "QuizSchedaSet" ADD CONSTRAINT "QuizSchedaSet_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AlterTable
ALTER TABLE "QuizScheda" ADD COLUMN "setId" UUID;
ALTER TABLE "QuizScheda" ADD CONSTRAINT "QuizScheda_setId_fkey" FOREIGN KEY ("setId") REFERENCES "QuizSchedaSet"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE INDEX "QuizScheda_setId_idx" ON "QuizScheda"("setId");

-- Indici unici allargati al giro. NULLS NOT DISTINCT: le schede standard
-- (setId null) restano uniche come prima. Prisma non sa esprimerlo: va
-- preservato a mano se qualcuno tocca il modello.
DROP INDEX "QuizScheda_type_chapterId_schedaNumber_key";
CREATE UNIQUE INDEX "QuizScheda_setId_type_chapterId_schedaNumber_key"
    ON "QuizScheda" ("setId", "type", "chapterId", "schedaNumber") NULLS NOT DISTINCT;

DROP INDEX "QuizScheda_exam_schedaNumber_key";
CREATE UNIQUE INDEX "QuizScheda_exam_schedaNumber_key"
    ON "QuizScheda" ("setId", "schedaNumber") NULLS NOT DISTINCT
    WHERE "type" = 'EXAM';
