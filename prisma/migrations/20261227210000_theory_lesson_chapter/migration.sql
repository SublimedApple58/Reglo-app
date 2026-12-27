-- REG-1006: l'argomento della lezione teorica è il CAPITOLO (additiva; topicId resta, non più usato).
ALTER TABLE "AutoscuolaInstructorBlock" ADD COLUMN "chapterId" UUID;
CREATE INDEX "AutoscuolaInstructorBlock_chapterId_idx" ON "AutoscuolaInstructorBlock"("chapterId");
ALTER TABLE "AutoscuolaInstructorBlock" ADD CONSTRAINT "AutoscuolaInstructorBlock_chapterId_fkey" FOREIGN KEY ("chapterId") REFERENCES "QuizChapter"("id") ON DELETE SET NULL ON UPDATE CASCADE;
