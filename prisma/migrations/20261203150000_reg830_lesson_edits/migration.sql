-- REG-830: chi ha segnato la presenza + modifiche di un collega a una guida non sua.
-- Solo aggiunte: due colonne nullable e una tabella nuova.
ALTER TABLE "AutoscuolaAppointment" ADD COLUMN "outcomeByUserId" UUID;
ALTER TABLE "AutoscuolaAppointment" ADD COLUMN "outcomeAt" TIMESTAMP(6);

ALTER TABLE "AutoscuolaAppointment" ADD CONSTRAINT "AutoscuolaAppointment_outcomeByUserId_fkey" FOREIGN KEY ("outcomeByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "AutoscuolaAppointmentColleagueEdit" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "companyId" UUID NOT NULL,
    "appointmentId" UUID NOT NULL,
    "instructorId" UUID NOT NULL,
    "actorUserId" UUID,
    "fields" TEXT[],
    "presence" TEXT,
    "createdAt" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AutoscuolaAppointmentColleagueEdit_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AutoscuolaAppointmentColleagueEdit_companyId_instructorId_createdAt_idx" ON "AutoscuolaAppointmentColleagueEdit"("companyId", "instructorId", "createdAt");
CREATE INDEX "AutoscuolaAppointmentColleagueEdit_appointmentId_idx" ON "AutoscuolaAppointmentColleagueEdit"("appointmentId");

ALTER TABLE "AutoscuolaAppointmentColleagueEdit" ADD CONSTRAINT "AutoscuolaAppointmentColleagueEdit_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AutoscuolaAppointmentColleagueEdit" ADD CONSTRAINT "AutoscuolaAppointmentColleagueEdit_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "AutoscuolaAppointment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AutoscuolaAppointmentColleagueEdit" ADD CONSTRAINT "AutoscuolaAppointmentColleagueEdit_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
