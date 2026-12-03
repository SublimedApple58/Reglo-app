-- REG-832: chi ha modificato (o aggiunto) una segnalazione Road a guida finita, e quando.
-- Solo aggiunte: due colonne nullable.
ALTER TABLE "RoadMarker" ADD COLUMN "editedByUserId" UUID;
ALTER TABLE "RoadMarker" ADD COLUMN "editedAt" TIMESTAMP(6);
