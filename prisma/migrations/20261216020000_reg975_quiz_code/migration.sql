-- REG-975: codice quiz personale dell'allievo per la sala quiz (solo aggiunte).
ALTER TABLE "CompanyMember" ADD COLUMN "quizCode" TEXT;

CREATE UNIQUE INDEX "CompanyMember_companyId_quizCode_key" ON "CompanyMember"("companyId", "quizCode");
