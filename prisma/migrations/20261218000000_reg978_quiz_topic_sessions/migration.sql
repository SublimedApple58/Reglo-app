-- REG-978 fase 7: quiz di un tema di teoria. Solo aggiunte, nessun dato toccato.

-- AlterEnum
ALTER TYPE "QuizSessionMode" ADD VALUE 'TOPIC';

-- AlterTable
ALTER TABLE "QuizSession" ADD COLUMN "topicId" UUID;

-- CreateIndex
CREATE INDEX "QuizSession_topicId_idx" ON "QuizSession"("topicId");

-- AddForeignKey
ALTER TABLE "QuizSession" ADD CONSTRAINT "QuizSession_topicId_fkey" FOREIGN KEY ("topicId") REFERENCES "QuizTheoryTopic"("id") ON DELETE SET NULL ON UPDATE CASCADE;
