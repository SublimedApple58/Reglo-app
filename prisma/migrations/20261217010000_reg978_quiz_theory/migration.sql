-- REG-978: teoria per argomento e tema. Solo tabelle nuove, nessun dato toccato.
-- Contenuto base Reglo (globale) + copie personalizzate per autoscuola.

-- CreateEnum
CREATE TYPE "QuizTheoryTopicKind" AS ENUM ('INTRO', 'TOPIC');

-- CreateEnum
CREATE TYPE "QuizTheoryVersionStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'RETIRED');

-- CreateEnum
CREATE TYPE "QuizTheorySourceKind" AS ENUM ('CDS', 'REGOLAMENTO', 'DLGS_59_2011', 'MIT_CIRCOLARE', 'FIGURA');

-- CreateTable
CREATE TABLE "QuizArgument" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" TEXT NOT NULL,
    "chapterId" UUID NOT NULL,
    "topicId" UUID,
    "sourceName" TEXT,
    "createdAt" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "QuizArgument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuizTheoryTopic" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "chapterId" UUID NOT NULL,
    "kind" "QuizTheoryTopicKind" NOT NULL DEFAULT 'TOPIC',
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "order" INTEGER NOT NULL,
    "publishedVersionId" UUID,
    "createdAt" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "QuizTheoryTopic_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuizTheoryVersion" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "topicId" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "blocks" JSONB NOT NULL,
    "sourceRefs" JSONB NOT NULL DEFAULT '[]',
    "checkReport" JSONB,
    "generatedBy" TEXT,
    "verifiedBy" TEXT,
    "status" "QuizTheoryVersionStatus" NOT NULL DEFAULT 'DRAFT',
    "publishedAt" TIMESTAMP(6),
    "createdAt" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "QuizTheoryVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuizTheorySource" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "kind" "QuizTheorySourceKind" NOT NULL,
    "title" TEXT NOT NULL,
    "ref" TEXT NOT NULL,
    "url" TEXT,
    "textSnapshot" TEXT NOT NULL,
    "textHash" TEXT NOT NULL,
    "vigenteAl" DATE,
    "fetchedAt" TIMESTAMP(6) NOT NULL,
    "createdAt" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "QuizTheorySource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuizTheoryCompanyTopic" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "companyId" UUID NOT NULL,
    "topicId" UUID NOT NULL,
    "blocks" JSONB NOT NULL,
    "baseVersionId" UUID NOT NULL,
    "updatedById" UUID,
    "createdAt" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "QuizTheoryCompanyTopic_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "QuizArgument_topicId_idx" ON "QuizArgument"("topicId");

-- CreateIndex
CREATE UNIQUE INDEX "QuizArgument_code_chapterId_key" ON "QuizArgument"("code", "chapterId");

-- CreateIndex
CREATE UNIQUE INDEX "QuizTheoryTopic_publishedVersionId_key" ON "QuizTheoryTopic"("publishedVersionId");

-- CreateIndex
CREATE INDEX "QuizTheoryTopic_chapterId_order_idx" ON "QuizTheoryTopic"("chapterId", "order");

-- CreateIndex
CREATE UNIQUE INDEX "QuizTheoryTopic_chapterId_slug_key" ON "QuizTheoryTopic"("chapterId", "slug");

-- CreateIndex
CREATE INDEX "QuizTheoryVersion_status_idx" ON "QuizTheoryVersion"("status");

-- CreateIndex
CREATE UNIQUE INDEX "QuizTheoryVersion_topicId_version_key" ON "QuizTheoryVersion"("topicId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "QuizTheorySource_ref_key" ON "QuizTheorySource"("ref");

-- CreateIndex
CREATE INDEX "QuizTheoryCompanyTopic_topicId_idx" ON "QuizTheoryCompanyTopic"("topicId");

-- CreateIndex
CREATE UNIQUE INDEX "QuizTheoryCompanyTopic_companyId_topicId_key" ON "QuizTheoryCompanyTopic"("companyId", "topicId");

-- AddForeignKey
ALTER TABLE "QuizArgument" ADD CONSTRAINT "QuizArgument_chapterId_fkey" FOREIGN KEY ("chapterId") REFERENCES "QuizChapter"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuizArgument" ADD CONSTRAINT "QuizArgument_topicId_fkey" FOREIGN KEY ("topicId") REFERENCES "QuizTheoryTopic"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuizTheoryTopic" ADD CONSTRAINT "QuizTheoryTopic_chapterId_fkey" FOREIGN KEY ("chapterId") REFERENCES "QuizChapter"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuizTheoryTopic" ADD CONSTRAINT "QuizTheoryTopic_publishedVersionId_fkey" FOREIGN KEY ("publishedVersionId") REFERENCES "QuizTheoryVersion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuizTheoryVersion" ADD CONSTRAINT "QuizTheoryVersion_topicId_fkey" FOREIGN KEY ("topicId") REFERENCES "QuizTheoryTopic"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuizTheoryCompanyTopic" ADD CONSTRAINT "QuizTheoryCompanyTopic_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuizTheoryCompanyTopic" ADD CONSTRAINT "QuizTheoryCompanyTopic_topicId_fkey" FOREIGN KEY ("topicId") REFERENCES "QuizTheoryTopic"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuizTheoryCompanyTopic" ADD CONSTRAINT "QuizTheoryCompanyTopic_baseVersionId_fkey" FOREIGN KEY ("baseVersionId") REFERENCES "QuizTheoryVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

