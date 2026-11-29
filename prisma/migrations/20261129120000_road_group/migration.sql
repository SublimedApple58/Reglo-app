-- REG-801 Road per le guide di gruppo. Solo aggiunte.
-- Una sessione per uscita (`mode = 'group'`), partecipanti, turni «chi guida
-- adesso» (gruppi auto), segnalazioni per allievo, piazzale senza GPS.

ALTER TABLE "RoadSession" ADD COLUMN "groupLessonId" UUID;
ALTER TABLE "RoadSession" ADD COLUMN "surface" TEXT NOT NULL DEFAULT 'road';
CREATE UNIQUE INDEX "RoadSession_groupLessonId_key" ON "RoadSession"("groupLessonId");
ALTER TABLE "RoadSession" ADD CONSTRAINT "RoadSession_groupLessonId_fkey"
  FOREIGN KEY ("groupLessonId") REFERENCES "AutoscuolaGroupLesson"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "RoadMarker" ADD COLUMN "studentId" UUID;
CREATE INDEX "RoadMarker_companyId_studentId_recordedAt_idx" ON "RoadMarker"("companyId", "studentId", "recordedAt");

CREATE TABLE "RoadSessionParticipant" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "sessionId" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "appointmentId" UUID NOT NULL,
    "studentId" UUID NOT NULL,
    "joinedAt" TIMESTAMP(6) NOT NULL,
    "leftAt" TIMESTAMP(6),
    "createdAt" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RoadSessionParticipant_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "RoadSessionParticipant_appointmentId_key" ON "RoadSessionParticipant"("appointmentId");
CREATE INDEX "RoadSessionParticipant_sessionId_idx" ON "RoadSessionParticipant"("sessionId");
CREATE INDEX "RoadSessionParticipant_companyId_studentId_joinedAt_idx" ON "RoadSessionParticipant"("companyId", "studentId", "joinedAt");
ALTER TABLE "RoadSessionParticipant" ADD CONSTRAINT "RoadSessionParticipant_sessionId_fkey"
  FOREIGN KEY ("sessionId") REFERENCES "RoadSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RoadSessionParticipant" ADD CONSTRAINT "RoadSessionParticipant_appointmentId_fkey"
  FOREIGN KEY ("appointmentId") REFERENCES "AutoscuolaAppointment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "RoadSessionTurn" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "sessionId" UUID NOT NULL,
    "studentId" UUID NOT NULL,
    "startedAt" TIMESTAMP(6) NOT NULL,
    "endedAt" TIMESTAMP(6),
    "createdAt" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RoadSessionTurn_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "RoadSessionTurn_sessionId_startedAt_idx" ON "RoadSessionTurn"("sessionId", "startedAt");
ALTER TABLE "RoadSessionTurn" ADD CONSTRAINT "RoadSessionTurn_sessionId_fkey"
  FOREIGN KEY ("sessionId") REFERENCES "RoadSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;
