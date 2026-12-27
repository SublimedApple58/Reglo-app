-- REG-1006: argomento facoltativo della lezione teorica (additiva).
ALTER TABLE "AutoscuolaInstructorBlock" ADD COLUMN "topicId" UUID;
CREATE INDEX "AutoscuolaInstructorBlock_topicId_idx" ON "AutoscuolaInstructorBlock"("topicId");
ALTER TABLE "AutoscuolaInstructorBlock" ADD CONSTRAINT "AutoscuolaInstructorBlock_topicId_fkey" FOREIGN KEY ("topicId") REFERENCES "QuizTheoryTopic"("id") ON DELETE SET NULL ON UPDATE CASCADE;
