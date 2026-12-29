-- REG-1004: presenze degli allievi alle lezioni teoriche. Solo additiva.
CREATE TABLE "AutoscuolaTheoryAttendance" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "companyId" UUID NOT NULL,
    "blockId" UUID NOT NULL,
    "studentId" UUID NOT NULL,
    "status" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "markedByUserId" UUID,
    "markedAt" TIMESTAMP(6),
    "createdAt" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AutoscuolaTheoryAttendance_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AutoscuolaTheoryAttendance_blockId_studentId_key" ON "AutoscuolaTheoryAttendance"("blockId", "studentId");
CREATE INDEX "AutoscuolaTheoryAttendance_companyId_studentId_idx" ON "AutoscuolaTheoryAttendance"("companyId", "studentId");

ALTER TABLE "AutoscuolaTheoryAttendance" ADD CONSTRAINT "AutoscuolaTheoryAttendance_blockId_fkey" FOREIGN KEY ("blockId") REFERENCES "AutoscuolaInstructorBlock"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AutoscuolaTheoryAttendance" ADD CONSTRAINT "AutoscuolaTheoryAttendance_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AutoscuolaTheoryAttendance" ADD CONSTRAINT "AutoscuolaTheoryAttendance_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
