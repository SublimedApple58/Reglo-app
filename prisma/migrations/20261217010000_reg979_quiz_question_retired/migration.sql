-- REG-979: domande ritirate dal listato ministeriale. Solo colonne nuove e
-- facoltative: nessuna riga cancellata, lo storico (risposte, sessioni,
-- statistiche) resta com'è. Le ritirate non entrano più in schede e quiz.

ALTER TABLE "QuizQuestion" ADD COLUMN "retiredAt" TIMESTAMP(6);
ALTER TABLE "QuizQuestion" ADD COLUMN "retiredReason" TEXT;

CREATE INDEX "QuizQuestion_retiredAt_idx" ON "QuizQuestion"("retiredAt");
